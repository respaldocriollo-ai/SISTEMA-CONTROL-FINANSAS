import assert from "node:assert/strict";
import {test} from "node:test";
import worker from "../src/worker.ts";
import {fixture,adapter} from "./planning-fixture.ts";
const {parseImportCsv,importCsvTemplate}=await import("../public/imports.js" as string) as {
  parseImportCsv:(value:string)=>Record<string,string>[];
  importCsvTemplate:()=>string;
};
function file(amount="1,25"){
  return importCsvTemplate()+'2024-01-02;expense;'+amount+';USD;Cash;Goods;cash;"Note; A";history\r\n'+
    '2024-01-03;expense;7;USD;Cash;Goods;transfer;Second;history\r\n';
}
async function setup(){
  const {sql}=await fixture();
  const DB=adapter(sql);
  const origin="https://app.test";
  const rows=parseImportCsv(file());
  async function call(path:string,body:object,user="a"){
    const req=new Request(origin+"/api/v1/books/one/"+path+"?familyId=home",{method:"POST",
      headers:{origin,"content-type":"application/json","idempotency-key":"reverse-1",
        cookie:"__Host-finansas_session="+user.repeat(64)},body:JSON.stringify(body)});
    const res=await worker.fetch(req,{DB});
    return {status:res.status,body:await res.json()};
  }
  const preview=async()=>call("imports/preview",{rows});
  const commit=async(id:string)=>call("imports/"+id+"/commit",{rows});
  const count=()=>sql.prepare("SELECT COUNT(*) n FROM journal_entries").get()?.n;
  return {sql,DB,rows,call,preview,commit,count};
}

test("a malformed amount with trailing digits outside quotes cannot silently become a larger valid amount",()=>{
  assert.throws(()=>parseImportCsv(file('"1"2')),/INVALID_CSV_QUOTE/);
  const valid=file('"1,25"').trimEnd().replace('Second;history','"Second ""quoted""";"history"');
  const rows=parseImportCsv(valid);
  assert.equal(rows[0].amount,"1,25");
  assert.equal(rows[1].note,'Second "quoted"');
  assert.equal(rows[1].late_reason,"history");
});

test("closed file validation, rollback, same-order retries and an individual reversal preserve the journal",async()=>{
  const {sql,call,rows,preview,commit,count}=await setup();
  try{
    for(const user of ["b","c"])assert.equal((await call("imports/preview",{rows},user)).status,404);
    const mixed=await call("imports/preview",{rows:[rows[0],{...rows[1],currency:"PEN"}]});
    assert.equal(mixed.status,422);
    assert.equal(mixed.body.errors[0].code,"CURRENCY_MISMATCH");
    const {batchId}= (await preview()).body;
    assert.ok(batchId);
    assert.equal(count(),0);
    sql.exec(`CREATE TRIGGER test_import_failure BEFORE INSERT ON journal_entries WHEN NEW.import_row_number=2
      BEGIN SELECT RAISE(ABORT,'test-failure'); END`);
    assert.equal((await commit(batchId)).status,500);
    sql.exec("DROP TRIGGER test_import_failure");
    assert.equal(count(),0);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM journal_payments").get()?.n,0);
    assert.equal(sql.prepare("SELECT status FROM journal_import_batches").get()?.status,"preview");
    const commits=await Promise.all([commit(batchId),commit(batchId),commit(batchId)]);
    assert.deepEqual(commits.map(row=>row.status).sort(),[200,200,201]);
    assert.equal(count(),2);
    const first=sql.prepare("SELECT * FROM journal_entries WHERE import_row_number=1").get();
    assert.equal(first?.note,"Note; A");
    const reverse=()=>call("entries/"+first?.id+"/reverse",{effectiveDate:"2024-01-04",reason:"Correction"});
    const a=await reverse(),b=await reverse();
    assert.equal(a.status,201);
    assert.equal(a.body.entry.id,b.body.entry.id);
    assert.equal((await preview()).body.alreadyApplied,true);
    assert.equal((await commit(batchId)).body.alreadyApplied,true);
    assert.equal(count(),3);
    assert.equal(sql.prepare("SELECT SUM(signed_minor) n FROM result_lines_v2").get()?.n,700);
    assert.deepEqual(sql.prepare("SELECT * FROM journal_entries WHERE import_row_number=1").get(),first);
  }finally{sql.close();}
});

test("a preview replay must not identify rows by new UUIDs that will never appear in the journal",async()=>{
  const {sql,preview,commit}=await setup();
  try{
    const concurrent=await Promise.all([preview(),preview(),preview()]);
    const a=concurrent[0].body,b=(await preview()).body;
    for(const result of concurrent) assert.deepEqual(result.body,b);
    assert.equal(a.batchId,b.batchId);
    assert.equal((await commit(a.batchId)).status,201);
    const saved=sql.prepare("SELECT id FROM journal_entries ORDER BY import_row_number").all();
    assert.deepEqual(saved.map(row=>row.id),b.rows.map((row:{id:string})=>row.id));
  }finally{sql.close();}
});

test("a session blocked at commit cannot write the import batch",async()=>{
  const {sql,preview,commit,DB,count}=await setup();
  try{
    const a=(await preview()).body;
    const original=DB.batch.bind(DB);
    DB.batch=async statements=>{
      sql.exec("UPDATE sessions SET revoked_at=created_at+1 WHERE user_id='a'");
      return original(statements);
    };
    const response=await commit(a.batchId);
    assert.equal(count(),0);
    assert.equal(response.status,401);
    assert.equal(sql.prepare("SELECT status FROM journal_import_batches").get()?.status,"preview");
  }finally{sql.close();}
});

test("JSON import rejects a payment method provided as a list before preparing any rows",async()=>{
  const {sql,call,rows}=await setup();
  try{
    const result=await call("imports/preview",{rows:[{...rows[0],payment_method:["cash"]}]});
    assert.equal(result.status,422);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM journal_import_batches").get()?.n,0);
  }finally{sql.close();}
});

test("two orders racing share the saved preview, without collapsing legitimate identical sales",async()=>{
  const {sql,rows,call,count}=await setup();
  try{
    const original=[rows[0],rows[0],rows[1]];
    const reverse=original.slice().reverse();
    const previews=await Promise.all([original,reverse].map(rows=>call("imports/preview",{rows})));
    const [a,b]=previews.map(r=>r.body);
    assert.ok(a.batchId);
    assert.equal(a.batchId,b.batchId);
    assert.deepEqual(a.rows,b.rows);
    const commit="imports/"+a.batchId+"/commit";
    assert.equal((await call(commit,{rows})).status,409);
    assert.equal((await call(commit,{rows:reverse})).status,201);
    assert.equal(count(),3);
    for(const order of [original,reverse]){
      const retry=await call("imports/preview",{rows:order});
      assert.equal(retry.body.alreadyApplied,true);
      assert.equal(retry.body.batchId,a.batchId);
    }
    assert.equal((await call("imports/preview",{rows})).body.alreadyApplied,false);
    assert.equal(count(),3);
  }finally{sql.close();}
});

test("an unchanged pre-upgrade preview remains confirmable and recognizable",async()=>{
  const {tokenHash}=await import("../src/identity/crypto.ts");
  const {sql,rows,preview,commit,count,call}=await setup();
  try{
    const source=await setup();
    const {batchId,rows:saved}=(await source.preview()).body;
    const legacy=await tokenHash(JSON.stringify(saved.map(({id,...rest}:{id:string})=>rest)));
    // Rewrite only the synthetic staging record before re-inserting it as a v1 fixture.
    const record=source.sql.prepare("SELECT * FROM journal_import_batches WHERE id=?").get(batchId)!;
    source.sql.close();
    record.payload_hash=legacy;
    const keys=Object.keys(record);
    sql.prepare("INSERT INTO journal_import_batches ("+keys.join(",")+") VALUES ("+keys.map(()=>"?").join(",")+")").run(...Object.values(record));
    const reordered=await call("imports/preview",{rows:[...rows].reverse()});
    assert.equal(reordered.status,409);
    assert.equal(reordered.body.code,"IMPORT_LEGACY_ORDER");
    assert.equal((await preview()).body.batchId,batchId);
    assert.equal((await commit(batchId)).status,201);
    assert.equal((await preview()).body.alreadyApplied,true);
    assert.equal(count(),rows.length);
  }finally{sql.close();}
});
