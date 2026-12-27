import {test} from "node:test";
import assert from "node:assert/strict";
import {adapter,fixture} from "./planning-fixture.ts";
import worker from "../src/worker.ts";

const source={establishment:"001",pointOfSale:"002"};
const common={...source,issuerTaxId:"TEST-001",currency:"USD",invoiceId:"invoice-A",date:"2024-02-28"};
const issued={...common,eventId:"issue",kind:"issued",version:1,number:"001-002-0001",
  baseMinor:"10000",taxMinor:"1500",amountMinor:"11500",dueDate:"2024-03-31",fiscalKey:"synthetic-key"};
const paid={...common,eventId:"payment",kind:"paid",version:2,paymentId:"pay-1",amountMinor:"6000",
  lines:[{method:"transfer",amountMinor:"5000"},{method:"cash",amountMinor:"1000"}]};
const credit={...common,eventId:"adjust",kind:"credit",version:3,creditId:"adj-1",
  baseMinor:"5000",taxMinor:"750",amountMinor:"5750"};
const refund={...common,eventId:"return",kind:"refunded",version:4,refundId:"r1",paymentId:"pay-1",
  amountMinor:"250",lines:[{method:"cash",amountMinor:"250"}]};
const body={...source,events:[issued]};
const local="https://app.test";
const extra=(n:number)=>({...issued,invoiceId:"i"+n,eventId:"e"+n,number:"n"+n,fiscalKey:"k"+n});

async function setup() {
  const {sql}=await fixture();
  sql.exec(`
    INSERT INTO legal_entities(family_id,id,name,country,tax_identifier) VALUES
      ('home','entity','Local','EC','TEST-001'), ('away','entity','Away','EC','TEST-001'),
      ('home','other','Other','EC','TEST-002');
    UPDATE books SET legal_entity_id='entity' WHERE id='one';
    INSERT INTO cashier_grants VALUES ('g','home','one','c','a',1,NULL);
  `);
  const DB=adapter(sql);
  async function call(method="GET",input?:unknown,options:{user?:string;key?:string;origin?:string;family?:string;book?:string;offset?:string}={}) {
    const {user="a",key="key",origin=local,family="home",book="one",offset="0"}=options;
    const path="/api/v1/books/"+book+"/invoice-inbox"+(method==="preview"?"/preview":"");
    const request=new Request(local+path+"?familyId="+family+"&offset="+offset,{
      method:method==="preview"?"POST":method,body:JSON.stringify(input),
      headers:{origin,"content-type":"application/json","idempotency-key":key,cookie:"__Host-finansas_session="+user.repeat(64)},
    });
    const response=await worker.fetch(request,{DB});
    assert.equal(response.headers.get("cache-control"),"no-store");
    return {status:response.status,body:await response.json()};
  }
  async function prepare(events:unknown[],options:Parameters<typeof call>[2]={}) {
    const data={...source,events};
    const result=await call("preview",data,options);
    assert.equal(result.status,200,JSON.stringify(result.body));
    assert.equal(result.body.reviewRequired,true);
    assert.match(result.body.previewHash,/^[a-f0-9]{64}$/);
    return {...data,previewHash:result.body.previewHash};
  }
  const count=(table:string)=>sql.prepare("SELECT COUNT(*) n FROM "+table).get()!.n;
  return {sql,call,prepare,count};
}

test("manual inbox requires a current holder and family manager, a bounded payload and explicit preview",async()=>{
  const {sql,call,count}=await setup();
  try {
    assert.equal((await call("GET",undefined,{user:"x"})).status,401);
    for (const user of ["b","c"]) {
      assert.equal((await call("GET",undefined,{user})).status,404);
      assert.equal((await call("preview",body,{user})).status,404);
      assert.equal((await call("POST",body,{user})).status,404);
    }
    assert.equal((await call("preview",body,{origin:"https://other.test"})).status,403);
    assert.equal((await call("GET",undefined,{book:"two"})).body.ready,false);
    assert.equal((await call("preview",body,{book:"two"})).status,422);
    assert.equal((await call("POST",body,{key:""})).status,400);
    assert.equal((await call("POST",body)).status,400);
    assert.equal((await call("POST",{...body,previewHash:"0".repeat(64)})).status,409);
    assert.equal((await call("preview",{...body,events:Array(21).fill(issued)})).status,400);
    assert.equal((await call("preview",{...body,padding:"x".repeat(49152)})).status,413);
    for (const patch of [{issuerTaxId:"TEST-002"},{pointOfSale:"003"},{establishment:"abc"},{date:"2999-01-01"},
        {currency:"PEN"},{customer:"secret"},{note:"secret"},{legalEntityId:"other"},{accountId:"cash"},{taxMinor:"1"}]) {
      const result=await call("preview",{...body,events:[{...issued,...patch}]});
      assert.equal(result.status,422);
      assert.doesNotMatch(JSON.stringify(result.body),/secret|TEST-00/);
    }
    assert.equal((await call("preview",{...body,events:[paid]})).body.code,"MISSING_INVOICE");
    assert.equal(count("invoice_inbox_batches"),0);
    assert.equal(count("invoice_inbox_events"),0);
    sql.exec("UPDATE family_memberships SET role='administrator' WHERE user_id='b'");
    assert.equal((await call("preview",body,{user:"b"})).status,200);
    sql.exec("UPDATE family_memberships SET revoked_at=1 WHERE user_id='b'");
    assert.equal((await call("GET",undefined,{user:"b"})).status,404);
    sql.exec("UPDATE books SET archived_at='2025-01-01' WHERE family_id='home' AND id='one'");
    assert.equal((await call()).status,404);
  } finally {sql.close();}
});

test("manual invoice events merge persisted history, preserve audit receipts and never mutate accounting",async()=>{
  const {sql,call,prepare,count}=await setup();
  try {
    const draft=await prepare([paid,issued,paid]);
    assert.equal(count("invoice_inbox_batches"),0);
    const [a,b]=await Promise.all([call("POST",draft),call("POST",draft)]);
    assert.deepEqual(a,b);
    assert.equal(a.status,201);
    assert.equal(a.body.accepted,2);
    assert.equal(a.body.duplicates,1);
    assert.equal(a.body.invoices[0].dueMinor,"5500");
    assert.equal(count("invoice_inbox_batches"),1);
    const same={...paid,lines:[...paid.lines].reverse()};
    assert.deepEqual(await call("POST",{...draft,events:[issued,same,paid]}),a);
    const dup=await call("POST",await prepare([same]),{key:"duplicate"});
    assert.equal(dup.body.duplicates,1);
    assert.equal(dup.body.accepted,0);
    const creditDraft=await prepare([credit]);
    assert.equal((await call("POST",creditDraft)).body.code,"IDEMPOTENCY_CONFLICT");
    const oldPreview=await prepare([issued]);
    const adjustment=await call("POST",creditDraft,{key:"adjust"});
    assert.equal(adjustment.body.invoices[0].refundDueMinor,"250");
    assert.equal((await call("POST",oldPreview,{key:"stale"})).status,409);
    assert.equal((await call("POST",await prepare([refund]),{key:"refund"})).status,201);
    assert.deepEqual(await call("POST",draft),a);
    const list=(await call()).body;
    assert.equal(list.invoices.length,1);
    assert.equal(list.reviewRequired,true);
    const invoice=list.invoices[0];
    assert.equal(invoice.version,4);
    assert.equal(invoice.netCollectedMinor,"5750");
    assert.equal(invoice.settlementStatus,"settled");
    assert.equal(invoice.pointOfSale,"002");
    assert.equal(invoice.fiscalKey,undefined);
    assert.equal(count("invoice_inbox_batches"),4);
    assert.equal(count("invoice_inbox_events"),4);
    assert.equal(sql.prepare("SELECT DISTINCT actor_id FROM invoice_inbox_batches").get()?.actor_id,"a");
    for (const table of ["invoice_inbox_events","invoice_inbox_batches"]) {
      assert.throws(()=>sql.exec("DELETE FROM "+table),/IMMUTABLE_INVOICE_INBOX/);
      assert.throws(()=>sql.exec("UPDATE "+table+" SET received_at=0"),/IMMUTABLE_INVOICE_INBOX/);
    }
    for (const table of ["journal_entries","journal_postings","obligations"]) assert.equal(count(table),0);
    assert.deepEqual(sql.prepare("PRAGMA foreign_key_check").all(),[]);
  } finally {sql.close();}
});

test("invoice conflicts persist across requests and scope changes, without crossing family boundaries",async()=>{
  const {sql,call,prepare,count}=await setup();
  try {
    const original=await prepare([issued,paid,credit,refund]);
    const other=await prepare([extra(9)]);
    assert.equal((await call("POST",original)).status,201);
    for (const events of [[{...issued,number:"different"}],[{...extra(1),number:issued.number}],
        [{...extra(1),fiscalKey:issued.fiscalKey}],[{...extra(1),eventId:issued.eventId}],
        [extra(1),{...paid,invoiceId:"i1",eventId:"other"}],
        [extra(1),{...credit,invoiceId:"i1",version:2,eventId:"other"}]]) {
      assert.equal((await call("preview",{...source,events})).status,409);
    }
    const away={user:"c",family:"away"};
    assert.equal((await call("GET",undefined,away)).body.invoices.length,0);
    assert.equal((await call("POST",original,away)).status,409);
    assert.equal((await call("POST",await prepare([issued],away),away)).status,201);
    sql.exec("UPDATE books SET legal_entity_id='entity' WHERE family_id='home' AND id='two'");
    assert.equal((await call("preview",body,{book:"two"})).status,409);
    sql.exec("UPDATE books SET legal_entity_id='other' WHERE family_id='home' AND id='one'");
    assert.equal((await call()).body.invoices.length,0);
    sql.exec("UPDATE books SET legal_entity_id='entity' WHERE family_id='home' AND id='one'");
    assert.equal((await call("POST",other,{key:"later"})).status,409);
    assert.equal(count("invoice_inbox_events"),5);
  } finally {sql.close();}
});

test("manual inbox pagination and atomic rollback on an interrupted batch",async()=>{
  const {sql,call,prepare,count}=await setup();
  try {
    const events=Array.from({length:20},(_,i)=>extra(i));
    const payload=await prepare(events);
    sql.exec(`CREATE TRIGGER fail_event BEFORE INSERT ON invoice_inbox_events WHEN NEW.event_id='e8'
      BEGIN SELECT RAISE(ABORT,'INBOX_VERSION_CONFLICT'); END`);
    assert.equal((await call("POST",payload)).status,409);
    assert.equal(count("invoice_inbox_events"),0);
    assert.equal(count("invoice_inbox_batches"),0);
    sql.exec("DROP TRIGGER fail_event");
    assert.equal((await call("POST",payload)).status,201);
    const more=await prepare(events.slice(0,6).map((_,i)=>extra(i+20)));
    assert.equal((await call("POST",more,{key:"more"})).status,201);
    const first=(await call()).body;
    const second=(await call("GET",undefined,{offset:"25"})).body;
    assert.equal(first.nextOffset,25);
    assert.equal(second.nextOffset,null);
    assert.equal(new Set([...first.invoices,...second.invoices].map(i=>i.invoiceId)).size,26);
  } finally {sql.close();}
});

test("accepted documents lock fiscal identity before any journal posting, while names remain editable",async()=>{
  const {sql,call,prepare}=await setup();
  try{
    const DB=adapter(sql);
    const patch=async(path:string,data:object)=>{
      const res=await worker.fetch(new Request(local+"/api/v1/"+path,{method:"PATCH",
        headers:{origin:local,"content-type":"application/json",cookie:"__Host-finansas_session="+"a".repeat(64)},
        body:JSON.stringify({...data,reason:"Verify fiscal scope"})}),{DB});
      return {status:res.status,body:await res.json()};
    };
    const entity="families/home/legal-entities/entity";
    const project="books/one?familyId=home";
    const identity={country:"EC",name:"Local Plus",taxIdentifier:"TEST-001"};
    const draft=await prepare([issued]);
    assert.equal((await call("POST",draft)).status,201);
    assert.equal((await patch(project,{legalEntityId:"other"})).body.code,"PROJECT_ENTITY_HISTORY_LOCKED");
    assert.equal((await patch(entity,{...identity,taxIdentifier:"TEST-003"})).body.code,"LEGAL_ENTITY_HISTORY_LOCKED");
    assert.equal((await patch(entity,{...identity,country:"PE"})).status,409);
    assert.equal((await patch(entity,identity)).status,200);
    assert.equal((await patch(project,{name:"Shop Plus"})).status,200);
  }finally{sql.close();}
});
