import {test} from "node:test";
import assert from "node:assert/strict";
import {adapter,fixture} from "./planning-fixture.ts";
import {invoiceMatchesRoute} from "../src/integrations/invoice-matches.ts";
import {invoiceInboxRoute} from "../src/integrations/invoice-inbox.ts";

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
const local="https://app.test";
const income={currency:"USD",kind:"income",amountMinor:"6000",effectiveDate:common.date,lateReason:"Delayed",
  categoryAccountId:"sales",cashAccountId:"cash",note:'Ref "abc" <A>',
  payments:[{method:"cash",accountId:"cash",amountMinor:"1000"},
    {method:"transfer",accountId:"bank",amountMinor:"3500"},{method:"transfer",accountId:"cash",amountMinor:"1500"}]};
const expense={...income,kind:"expense",categoryAccountId:"expense",amountMinor:"250",
  payments:[{method:"cash",accountId:"cash",amountMinor:"250"}]};
const link=(entryId:string,revision=0,eventId="payment")=>({action:"link",entryId,eventId,revision});

async function setup(extra=0) {
  const {sql,call}=await fixture();
  sql.exec(`INSERT INTO legal_entities(family_id,id,name,country,tax_identifier) VALUES
    ('home','entity','Local','EC','TEST-001'),('away','entity','Other','EC','TEST-001'),
    ('home','another','Other','EC','TEST-002');
    UPDATE books SET legal_entity_id='entity' WHERE id='one';
    INSERT INTO cashier_grants VALUES ('g','home','one','c','a',1,NULL);
    INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
      ('home','one','bank','Bank','cash'),('home','one','sales','Sales','income')`);
  const db=adapter(sql);
  async function send(data?:unknown,key="k",user="a",query="date="+common.date,book="one",origin=local,
    path="invoice-matches",family="home") {
    const req=new Request(local+"/api/v1/books/"+book+"/"+path+"?familyId="+family+"&"+query,{
      method:data?"POST":"GET",body:JSON.stringify(data),
      headers:{origin,"content-type":"application/json","idempotency-key":key,cookie:"__Host-finansas_session="+user.repeat(64)}});
    const response=await (path==="invoice-matches"?invoiceMatchesRoute:invoiceInboxRoute)(req,db,new Headers());
    assert.ok(response);
    return {status:response.status,body:await response.json()};
  }
  const events=[issued,paid,credit,refund];
  for (let i=0;i<extra;i++) {
    const invoiceId="other"+i;
    events.push({...issued,invoiceId,eventId:"issue"+i,number:"other"+i,fiscalKey:"f"+i},
      {...paid,invoiceId,eventId:"p"+i,paymentId:"paid"+i});
  }
  for (let i=0;i<events.length;i+=20) {
    const data={...source,events:events.slice(i,i+20)};
    const preview=await send(data,"key"+i,"a","","one",local,"invoice-inbox/preview");
    assert.equal(preview.status,200,JSON.stringify(preview.body));
    const result=await send({...data,previewHash:preview.body.previewHash},"key"+i,"a","","one",local,"invoice-inbox");
    assert.equal(result.status,201,JSON.stringify(result.body));
  }
  let n=0;
  async function post(body:unknown=income):Promise<string>{
    const result=await call("entries","POST",body,"a","entry"+(++n));
    assert.equal(result.status,201,JSON.stringify(result.body));
    return result.body.entry.id;
  }
  return {send,post,sql,call};
}

test("matches use exact dates, methods aggregated across accounts, directions and signed journal reversals",async()=>{
  const {send,post,sql,call}=await setup();
  try {
    const id=await post(),refundId=await post(expense);
    const wrong=await post({...income,payments:[{method:"transfer",amountMinor:"6000",accountId:"cash"}]});
    await post({...income,effectiveDate:"2024-02-29"});
    await post({...income,kind:"expense",categoryAccountId:"expense"});
    const entries=()=>sql.prepare("SELECT * FROM journal_entries ORDER BY id").all();
    const before=entries();
    const page=(await send()).body;
    assert.equal(page.holderName,"Local");
    assert.equal(page.events.length,2);
    const [p,r]=page.events;
    assert.equal(p.number,issued.number);
    assert.equal(p.amountMinor,"6000");
    assert.deepEqual(p.lines,paid.lines.slice().reverse());
    assert.equal(p.state,"unmatched");
    assert.equal(p.candidates.length,1);
    assert.equal(p.candidates[0].entryId,id);
    assert.equal(p.candidates[0].note,income.note);
    assert.deepEqual(p.candidates[0].accounts,["Bank","Cash"]);
    assert.deepEqual(r.candidates.map((e:{entryId:string})=>e.entryId),[refundId]);
    assert.equal((await send(link(wrong))).status,409);
    assert.equal((await send(link(refundId,0,"return"),"refund")).status,201);
    const saved=await send(link(id));
    assert.equal(saved.status,201);
    assert.deepEqual(await send(link(id)),saved);
    assert.equal((await send(link(wrong))).body.code,"IDEMPOTENCY_CONFLICT");
    assert.deepEqual(entries(),before);
    assert.equal((await send()).body.events[0].state,"matched");
    assert.deepEqual((await send()).body.events[0].candidates,[]);
    const reverse=await call("entries/"+id+"/reverse","POST",{reason:"Reversal",effectiveDate:common.date},"a","rev");
    assert.equal(reverse.status,201);
    const reversed=(await send()).body.events[0];
    assert.equal(reversed.state,"reversed");
    assert.deepEqual(reversed.candidates,[]);
    assert.equal((await send(link(id,1),"invalid")).status,409);
    assert.equal((await send(link(await post(),1),"replacement")).status,201);
    assert.throws(()=>sql.exec("UPDATE invoice_match_events SET reason='X'"),/IMMUTABLE_MATCH/);
    assert.throws(()=>sql.exec("DELETE FROM invoice_match_events"),/IMMUTABLE_MATCH/);
  } finally {sql.close();}
});

test("one active link, stale revisions and reciprocal obligation conflicts, without deleting history",async()=>{
  const {send,post,sql,call}=await setup(1);
  try {
    const entryId=await post(),other=await post();
    const wins=await Promise.all([send(link(entryId),"a"),send(link(entryId,0,"p0"),"b")]);
    assert.deepEqual(wins.map(v=>v.status).sort(),[201,409]);
    const eventId=wins.find(v=>v.status===201)!.body.eventId;
    assert.equal((await send(link(other,1,eventId),"duplicate")).status,409);
    const unlink={...link(entryId,1,eventId),action:"unlink",reason:"Incorrect reference"};
    assert.equal((await send({...unlink,entryId:other},"wrong")).status,409);
    assert.equal((await send({...unlink,reason:" "},"empty")).status,400);
    const bill=await call("obligations","POST",{currency:"USD",direction:"receivable",kind:"invoice",
      counterparty:"Local",amountMinor:"6000",dueDate:"2024-02-29"});
    assert.equal(bill.status,201);
    const pay=()=>call("obligations/"+bill.body.id+"/payments","POST",{revision:1,entryId,currency:"USD"});
    const conflict=await pay();
    assert.equal(conflict.status,409);
    assert.equal(conflict.body.code,"OBLIGATION_CONFLICT");
    const saved=await send(unlink,"unlink");
    assert.equal(saved.status,201);
    assert.deepEqual(await send(unlink,"unlink"),saved);
    const row=(await send()).body.events.find((e:{eventId:string})=>e.eventId===eventId);
    assert.equal(row.state,"unlinked");
    assert.equal(row.revision,2);
    assert.equal(row.entryId,null);
    assert.equal((await pay()).status,201);
    assert.equal((await send(link(entryId,2,eventId),"busy")).status,409);
    assert.equal((await send(link(other,0,eventId),"stale")).status,409);
    assert.equal((await send(link(other,2,eventId),"fixed")).status,201);
    assert.equal(sql.prepare("SELECT count(*) n FROM invoice_match_events").get()!.n,3);
  } finally {sql.close();}
});

test("only active managers with current holder and assignment can read, link or replay",async()=>{
  const {send,post,sql}=await setup();
  try {
    const payload=link(await post());
    for (const user of ["b","c","x"]) {
      assert.equal((await send(undefined,"k",user)).status,user==="x"?401:404);
      assert.equal((await send(payload,"k",user)).status,user==="x"?401:404);
    }
    assert.equal((await send(payload,"k","a","","two")).status,422);
    assert.equal((await send(payload,"k","a","","one","https://wrong.test")).status,403);
    assert.equal((await send(payload,"")).status,400);
    assert.equal((await send({...payload,revision:"0"})).status,400);
    assert.equal((await send({...payload,bypass:true})).status,400);
    assert.equal((await send(payload,"k","c","","one",local,"invoice-matches","away")).status,409);
    sql.exec("UPDATE family_memberships SET role='administrator' WHERE user_id='b'");
    const saved=await send(payload,"k","b");
    assert.equal(saved.status,201);
    assert.equal((await send(payload,"k","a")).status,409);
    sql.exec("UPDATE family_memberships SET revoked_at=1 WHERE user_id='b'");
    assert.equal((await send(payload,"k","b")).status,404);
    sql.exec("UPDATE books SET legal_entity_id='another' WHERE family_id='home' AND id='one';"+
      "UPDATE books SET legal_entity_id='entity' WHERE family_id='home' AND id='one'");
    assert.deepEqual((await send()).body.events,[]);
    assert.equal((await send({...payload,revision:1,action:"unlink",reason:"Reset"},"different")).status,409);
  } finally {sql.close();}
});

test("event pages and scoped candidate pages are independent and bounded",async()=>{
  const {send,post,sql}=await setup(9);
  try {
    for (let i=0;i<11;i++) await post({...income,note:"Ref "+i});
    const page=(query:string)=>send(undefined,"k","a",query);
    for (const query of ["date=2023-02-29","date=2024-02-30","date=2024-02-28&offset=01",
      "date=2024-02-28&candidateOffset=10","date=2024-02-28&eventId=payment&offset=1"]) {
      assert.equal((await page(query)).status,400);
    }
    const first=(await send()).body;
    assert.equal(first.events.length,10);
    assert.equal(first.nextOffset,10);
    const last=(await page("date=2024-02-28&offset=10")).body;
    assert.equal(last.events.length,1);
    assert.equal(last.nextOffset,null);
    const row=first.events[0];
    assert.equal(row.candidates.length,10);
    assert.equal(row.nextCandidateOffset,10);
    const second=(await page("date=2024-02-28&eventId="+row.eventId+"&candidateOffset=10")).body;
    assert.equal(second.nextOffset,null);
    assert.equal(second.events.length,1);
    assert.equal(second.events[0].candidates.length,1);
    assert.equal(second.events[0].nextCandidateOffset,null);
    assert.equal(new Set([...row.candidates,...second.events[0].candidates].map(e=>e.entryId)).size,11);
  } finally {sql.close();}
});

test("daily export reads a single snapshot beyond the UI page and omits candidate details",async()=>{
  const {send,post,sql}=await setup(10);
  try {
    const id=await post();
    assert.equal((await send(link(id))).status,201);
    const query="date="+common.date+"&export=daily";
    const result=await send(undefined,"k","a",query);
    assert.equal(result.status,200);
    assert.equal(result.body.events.length,12);
    assert.equal(result.body.nextOffset,null);
    assert.ok(result.body.events.every((event:any)=>!("candidates" in event) && !("note" in event)));
    assert.equal(result.body.events.find((event:any)=>event.eventId==="payment").entryId,id);
    assert.equal((await send(undefined,"k","a",query+"&offset=10")).status,400);
    assert.equal((await send(undefined,"k","c",query)).status,404);
  } finally {sql.close();}
});

test("a matched visit cannot be reversed from the general ledger",async()=>{
  const {post,send,sql,call}=await setup();
  try{
    const id=await post({...income,attendanceRecord:true,payments:[
      {method:"cash",accountId:"cash",amountMinor:"1000"},{method:"transfer",accountId:"cash",amountMinor:"5000"}]});
    assert.equal((await send(link(id))).status,201);
    const reverse=await call("entries/"+id+"/reverse","POST",{reason:"Refund",effectiveDate:common.date},"a","reverse");
    assert.equal(reverse.status,409);
    assert.equal(reverse.body.code,"VISIT_PROTECTED");
    assert.equal((await send()).body.events[0].state,"matched");
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM journal_entries").get()!.n,1);
  }finally{sql.close()}
});
