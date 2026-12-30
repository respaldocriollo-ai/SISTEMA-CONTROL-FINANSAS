import {test} from "node:test";
import assert from "node:assert/strict";
import {adapter,fixture} from "./planning-fixture.ts";
import worker from "../src/worker.ts";
import {tokenHash} from "../src/identity/crypto.ts";
import {cashNotebookRoute} from "../src/cash-notebook.ts";

const day="2025-01-02";
async function setup(){
  const {sql}=await fixture();
  sql.exec(`
    INSERT INTO ledger_accounts (family_id,book_id,id,name,kind) VALUES
      ('home','one','visit','Consulta','income'),('home','one','box2','Second','cash');
    INSERT INTO cashier_grants VALUES ('g','home','one','c','a',1,NULL);
    INSERT INTO cashier_accounts VALUES ('g','home','one','cash'),('g','home','one','visit'),('g','home','one','expense');
  `);
  const db=adapter(sql);
  async function read(user="c",date=day,cursor?:string,method="GET"){
    const params=new URLSearchParams({familyId:"home",date});
    if(cursor!==undefined)params.set("cursor",cursor);
    const req=new Request("https://app.test/api/v1/books/one/cash-notebook?"+params,
      {method,headers:{cookie:"__Host-finansas_session="+user.repeat(64)}});
    const res=await cashNotebookRoute(req,db,new Headers());
    assert.ok(res);
    return res;
  }
  function charge(id:string,actor="c",cash="cash",note="Referencia local"){
    sql.prepare(`INSERT INTO journal_entries(family_id,book_id,id,actor_id,effective_date,created_at,currency,
      amount_minor,kind,cash_account_id,category_account_id,note,idempotency_key,request_hash,payment_lines,
      cashier_grant_id,attendance_record) VALUES('home','one',?,?,?,100,'USD',3000,'income',?,'visit',?,?,'h',?,?,1)`)
      .run(id,actor,day,cash,note,id,JSON.stringify([{accountId:cash,method:"cash",amountMinor:2000},
        {accountId:cash,method:"transfer",amountMinor:1000}]),actor==="c"?"g":null);
  }
  return {sql,read,charge};
}

test("the notebook returns the authorized cashier's own note and one visit per split receipt",async t=>{
  const {sql,read,charge}=await setup();
  t.after(()=>sql.close());
  assert.equal((await read("x")).status,401);
  assert.equal((await read("b")).status,404);
  assert.equal((await read("c","2025-02-30")).status,400);
  assert.equal((await read("c",day,"bad")).status,400);
  assert.equal((await read("c",day,undefined,"POST")).status,405);
  assert.deepEqual(await (await read()).json(),{rows:[],nextCursor:null,generalAccountId:null});
  charge("a","a","cash","PRIVATE");
  charge("c");
  charge("other","c","box2","PRIVATE");
  const res=await read();
  assert.match(res.headers.get("cache-control")??"",/no-store/);
  const body=await res.json();
  assert.equal(body.rows.length,1);
  assert.doesNotMatch(JSON.stringify(body),/PRIVATE/);
  const [visit]=body.rows;
  assert.equal(visit.note,"Referencia local");
  assert.equal(visit.accountName,"Cash");
  assert.equal(visit.category,"Consulta");
  assert.equal(visit.amountMinor,"3000");
  assert.equal(visit.countsVisit,true);
  assert.equal(visit.countsMoney,true);
  assert.deepEqual(visit.payments,[{method:"cash",amountMinor:"2000"},{method:"transfer",amountMinor:"1000"}]);
  assert.equal((await (await read("a")).json()).rows.length,3);
  sql.exec("DELETE FROM cashier_accounts WHERE account_id='visit'");
  assert.equal((await (await read()).json()).rows.length,0);
  sql.exec("UPDATE cashier_grants SET revoked_at=101");
  assert.equal((await read()).status,404);
});

test("current general account is available to authorized users only, even on a quiet day",async t=>{
  const {sql,read}=await setup();
  t.after(()=>sql.close());
  const configure=sql.prepare(`INSERT INTO reception_events(family_id,book_id,effective_date,recorded_at,actor,action,accounts,amount,note)
    VALUES('home','one',?,1,'a','configure',?,0,'PRIVATE')`);
  configure.run(day,'["box2","cash"]');
  assert.equal((await (await read()).json()).generalAccountId,null);
  assert.equal((await (await read("a")).json()).generalAccountId,"box2");
  configure.run(day,'["cash"]');
  assert.deepEqual(await (await read()).json(),{rows:[],nextCursor:null,generalAccountId:"cash"});
});

test("cursor handles tied timestamps, free visits and revoked permissions without repeating entries",async t=>{
  const {sql,read,charge}=await setup();
  t.after(()=>sql.close());
  for(let n=0;n<104;n++)charge("payment"+n);
  sql.exec(`INSERT INTO free_visits(family_id,book_id,account_id,id,effective_date,category_id,category_name,
    reason,reference,authorized_by,note,late_reason,actor_id,created_at) VALUES
    ('home','one','cash','free','2025-01-02','visit','Consulta','control','PRIVATE','PRIVATE','Ref 1','','c',100),
    ('home','one','cash','cancel','2025-01-02','visit','Consulta','staff','PRIVATE','PRIVATE','Ref 2','','c',100),
    ('home','one','cash','before','2025-01-02','visit','Consulta','staff','','','PRIVATE','','c',0),
    ('home','one','cash','another','2025-01-02','visit','Consulta','control','','','PRIVATE','','a',100);
    UPDATE free_visits SET cancelled_at=200,cancelled_by='a',cancel_reason='PRIVATE' WHERE id='cancel'`);
  const first=await (await read()).json();
  assert.equal(first.rows.length,100);
  assert.ok(first.nextCursor);
  const second=await (await read("c",day,first.nextCursor)).json();
  assert.equal(second.rows.length,6);
  assert.equal(second.nextCursor,null);
  assert.doesNotMatch(JSON.stringify(second),/PRIVATE/);
  const rows=[...first.rows,...second.rows];
  assert.equal(new Set(rows.map(r=>r.id)).size,106);
  assert.equal(rows.filter(r=>r.countsVisit).length,105);
  assert.equal(rows.filter(r=>r.countsMoney).length,104);
  assert.equal(rows.find(r=>r.id==="cancel").status,"cancelled");
  assert.equal(rows.find(r=>r.id==="free").note,"Ref 1");
  sql.exec("UPDATE cashier_grants SET revoked_at=110");
  assert.equal((await read("c",day,first.nextCursor)).status,404);
});

test("corrections, refunds and reprogrammed visits preserve history without counting twice",async t=>{
  const {sql,read,charge}=await setup();
  t.after(()=>sql.close());
  for(const id of ["refund","method","discard","later","prepaid","pending"])charge(id);
  sql.exec(`INSERT INTO visit_adjustments (family_id,book_id,entry_id,actor_id,grant_id,operation,reason,billed,
    recorded_at,request_key,fingerprint,reversal_id,replacement_id,new_lines,reference,lookup_label,search_key)
    SELECT 'home','one',id,'c','g',CASE WHEN id IN ('method','refund') THEN id ELSE 'defer' END,
      'Corrección',0,101,id,'hash',CASE WHEN id IN ('method','refund') THEN 'rev-'||id END,
      CASE WHEN id='method' THEN 'fixed' END,
      CASE WHEN id='method' THEN '[{"method":"transfer","amountMinor":3000,"accountId":"cash"}]' END,
      CASE WHEN id NOT IN ('method','refund') THEN id END,
      CASE WHEN id NOT IN ('method','refund') THEN 'PRIVATE' END,
      CASE WHEN id NOT IN ('method','refund') THEN 'private' END
      FROM journal_entries WHERE family_id='home' AND book_id='one';
    INSERT INTO visit_resolutions VALUES
      ('home','one','discard','discard','2025-01-02',102,'a','Cierre','PRIVATE',NULL,0,'key1','h'),
      ('home','one','later','refund','2025-01-03',110,'a','Devolución','PRIVATE','return1',0,'key2','h');
    INSERT INTO free_visits(family_id,book_id,account_id,id,effective_date,category_id,category_name,
      reason,reference,authorized_by,note,late_reason,actor_id,created_at,cancelled_at,cancelled_by,cancel_reason,prepaid_entry) VALUES
      ('home','one','cash','used','2025-01-02','visit','Consulta','prepaid','prepaid','','Ref','','c',105,NULL,NULL,NULL,'prepaid')`);
  const {rows}=await (await read()).json();
  assert.equal(rows.length,8);
  const items=new Map<string,{status:string;countsMoney:boolean;countsVisit:boolean}>(rows.map((r:{id:string})=>[r.id,r]));
  assert.deepEqual([...items].filter(([,r])=>r.countsVisit).map(([id])=>id),["used","fixed"]);
  assert.equal(items.get("refund")?.status,"refunded");
  assert.equal(items.get("method")?.status,"corrected");
  assert.equal(items.get("discard")?.status,"discarded");
  assert.equal(items.get("pending")?.status,"deferred");
  assert.equal(items.get("prepaid")?.status,"used");
  assert.equal(items.get("later")?.status,"refunded");
  assert.deepEqual([...items].filter(([,r])=>r.countsMoney).map(([id])=>id).sort(),
    ["discard","fixed","later","pending","prepaid"]);
  assert.doesNotMatch(JSON.stringify(rows),/PRIVATE/);
  const next=await (await read("a","2025-01-03")).json();
  assert.equal(next.rows.length,1);
  assert.equal(next.rows[0].isReversal,true);
  assert.equal(next.rows[0].kind,"expense");
  assert.equal(next.rows[0].countsMoney,true);
  assert.equal(next.rows[0].countsVisit,false);
  assert.equal(next.rows[0].status,"refunded");
  assert.equal((await (await read("c","2025-01-03")).json()).rows.length,0);
});

test("one query bounds financial reads to the day and payment lines to each entry",async t=>{
  const {sql}=await setup();
  t.after(()=>sql.close());
  const db=adapter(sql);
  const prepare=db.prepare.bind(db);
  let plan="";
  db.prepare=query=>{
    plan+=sql.prepare("EXPLAIN QUERY PLAN "+query).all(...Array(query.split("?").length-1).fill(null))
      .map(row=>row.detail).join("\n");
    return prepare(query);
  };
  const req=new Request("https://app.test/api/v1/books/one/cash-notebook?familyId=home&date="+day,
    {headers:{cookie:"__Host-finansas_session="+"c".repeat(64)}});
  assert.equal((await cashNotebookRoute(req,db,new Headers()))?.status,200);
  assert.match(plan,/SEARCH j USING INDEX journal_by_date .*effective_date=\?/);
  assert.match(plan,/SEARCH p USING INDEX .*entry_id=\?/);
  assert.match(plan,/SEARCH f USING INDEX free_visits_day .*account_id=\? AND effective_date=\?/);
});

test("credits do not inflate cash and multiple-account expenses only show the paid amount per account",async t=>{
  const {sql,read}=await setup();
  t.after(()=>sql.close());
  sql.exec(`
    INSERT INTO journal_entries(family_id,book_id,id,actor_id,effective_date,created_at,currency,amount_minor,
      kind,cash_account_id,category_account_id,note,idempotency_key,request_hash,payment_lines,attendance_record)
    VALUES ('home','one','box','a','2025-01-02',2,'USD',3000,'expense','cash','expense','Compra','a','h',
      '[{"method":"cash","amountMinor":500,"accountId":"cash"},{"method":"transfer","amountMinor":2500,"accountId":"box2"}]',0),
      ('home','one','base','a','2025-01-02',3,'USD',3000,'income','cash','visit','','b','h',
      '[{"method":"cash","amountMinor":3000,"accountId":"cash"}]',1),
      ('home','one','later','a','2025-01-02',4,'USD',3000,'income','cash','visit','','c','h',
      '[{"method":"cash","amountMinor":3000,"accountId":"cash"}]',1);
    INSERT INTO change_events VALUES
      ('home','one','cash','base','2025-01-02','PRIVATE','hold',1000,'base','a',NULL,3),
      ('home','one','cash','later','2025-01-02','PRIVATE','apply',-1000,'later','a',NULL,4);
  `);
  const {rows}=await (await read("a")).json();
  assert.equal(rows.length,4);
  assert.deepEqual(rows[0].payments,[{method:"cash",amountMinor:"2000"},{method:"credit_applied",amountMinor:"1000"}]);
  assert.deepEqual(rows[1].payments,[{method:"cash",amountMinor:"3000"}]);
  assert.equal(rows[2].countsVisit,false);
  assert.equal(rows[2].kind,"expense");
  assert.equal(rows[2].accountId,"cash");
  assert.equal(rows[2].amountMinor,"500");
  assert.equal(rows[3].accountId,"box2");
  assert.equal(rows[3].amountMinor,"2500");
  assert.doesNotMatch(JSON.stringify(rows),/PRIVATE/);
});

test("worker excludes report-only supervisors, household books, archived books and unrelated families",async t=>{
  const {sql,charge}=await setup();
  t.after(()=>sql.close());
  charge("test");
  sql.exec(`INSERT INTO users VALUES ('s','Supervisor','x',NULL);
    INSERT INTO supervisor_grants VALUES ('sup','home','one','s','a',1,'["cash"]',NULL,NULL,NULL);
    INSERT INTO books(family_id,id,kind,name,currency,time_zone)
      VALUES ('home','h','household','Private','USD','UTC');
    UPDATE books SET archived_at='2025-01-01' WHERE family_id='home' AND id='two';
    UPDATE family_memberships SET role='administrator' WHERE user_id='b';`);
  sql.prepare("INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES (?,'s',?,?)")
    .run(await tokenHash("d".repeat(64)),Date.now(),Date.now()+60000);
  const request=(user:string,book="one",family="home")=>worker.fetch(
    new Request("https://app.test/api/v1/books/"+book+"/cash-notebook?familyId="+family+"&date="+day,
      {headers:{cookie:"__Host-finansas_session="+user.repeat(64)}}),{DB:adapter(sql)});
  assert.equal((await request("d")).status,404);
  assert.equal((await request("a","h")).status,404);
  assert.equal((await request("a","two")).status,404);
  assert.equal((await request("a","one","away")).status,404);
  assert.equal((await (await request("c","one","away")).json()).rows.length,0);
  assert.equal((await (await request("b")).json()).rows[0].note,"Referencia local");
});
