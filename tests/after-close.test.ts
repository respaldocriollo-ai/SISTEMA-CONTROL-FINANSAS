import {test} from "node:test";
import assert from "node:assert/strict";
import {fixture,adapter} from "./planning-fixture.ts";
import worker from "../src/worker.ts";

const origin="https://app.test";
const today=new Date().toISOString().slice(0,10);
const historic="2024-02-29";
const close={date:today,openingCashMinor:"50",countedCashMinor:"50"};
const transfer={currency:"USD",effectiveDate:today,amountMinor:"105",fromAccountId:"cash",toAccountId:"bank",note:"Private note"};
const disburse={currency:"USD",effectiveDate:today,operation:"disbursement",cashId:"cash",
  method:"transfer",principalMinor:"15000",reason:"Private reason",reference:"Private reference",sequence:1};

async function setup() {
  const {sql,call}=await fixture();
  const db=adapter(sql);
  sql.exec(`INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
    ('home','one','bank','Bank','cash'),('home','one','third','Private account','cash'),
    ('away','one','cash','Away','cash'),('away','one','bank','Away bank','cash')`);
  const {body:{id}}=await call("finance/contracts","POST",{currency:"USD",kind:"borrowed",name:"Private loan",
    counterparty:"Private bank",startDate:"2020-01-01",limitMinor:"100000"});
  const events="finance/contracts/"+id+"/events";
  async function api(path:string,input?:unknown,key="key",user="a",scope="home",query="") {
    const request=new Request(origin+"/api/v1/books/one/"+path+"?familyId="+scope+query,{
      method:input?"POST":"GET",body:JSON.stringify(input),
      headers:{cookie:"__Host-finansas_session="+user.repeat(64),origin,"idempotency-key":key,"content-type":"application/json"}});
    const response=await worker.fetch(request,{DB:db,FINANCE_EVENTS_ENABLED:"true"});
    return {status:response.status,body:await response.json()};
  }
  async function save(account="",day=today,user="a") {
    const response=await api("cash-closure",{...close,date:day,lateReason:"Delayed"},"close",user,"home",
      account?"&accountId="+account:"");
    assert.equal(response.status,201);
    return response.body.closure;
  }
  async function feed() {
    const result=await api("notifications");
    assert.equal(result.status,200);
    return result.body.notifications as {entryId:string;kind:string;effectiveDate:string;reason:string|null}[];
  }
  return {sql,api,save,feed,events};
}

test("source and destination closure together produce one private notification on each internal transfer",async()=>{
  const {sql,api,save,feed}=await setup();
  try {
    await save("third");
    assert.equal((await api("transfers",transfer,"before")).status,201);
    assert.deepEqual(await feed(),[]);
    await save("bank");
    const first=await api("transfers",transfer,"to-closed");
    assert.equal(first.status,201);
    assert.deepEqual(await api("transfers",transfer,"to-closed"),first);
    assert.equal((await feed()).length,1);
    await save("cash");
    await save();
    assert.equal((await api("transfers",transfer,"both")).status,201);
    const notices=await feed();
    assert.equal(notices.length,2);
    assert.ok(notices.every(n=>n.kind==="transfer_after_close" && n.reason===null && n.effectiveDate===today));
    assert.ok(notices.some(n=>n.entryId==="transfer:"+first.body.transfer.id));
    assert.doesNotMatch(JSON.stringify(notices),/Private|amountMinor|accountId":"cash/);
    assert.equal((await api("notifications",undefined,"key","b")).status,404);
    assert.equal((await api("transfers",transfer,"elsewhere","c","away")).status,201);
    assert.deepEqual((await api("notifications",undefined,"key","c","away")).body.notifications,[]);
    sql.exec("UPDATE family_memberships SET role='administrator' WHERE user_id='b'");
    assert.deepEqual((await api("notifications",undefined,"key","b")).body.notifications,notices);
    assert.throws(()=>sql.exec("UPDATE transfer_after_close SET created_at=0"),/IMMUTABLE/);
    assert.throws(()=>sql.exec("DELETE FROM transfer_after_close"),/IMMUTABLE/);
  } finally {sql.close();}
});

test("project closure includes post-close transfers but no backfill, no other date and no amount changes",async()=>{
  const {sql,api,save,feed}=await setup();
  try {
    assert.equal((await api("transfers",transfer,"before")).status,201);
    const snapshot=await save();
    assert.deepEqual(await feed(),[]);
    const delayed={...transfer,effectiveDate:historic,lateReason:"Private delay"};
    assert.equal((await api("transfers",delayed,"another")).status,201);
    assert.deepEqual(await feed(),[]);
    assert.equal((await api("transfers",transfer,"project")).status,201);
    await save("cash",historic);
    assert.equal((await api("transfers",delayed,"historical")).status,201);
    assert.deepEqual((await feed()).map(n=>n.kind).sort(),["late_closure","transfer_after_close","transfer_after_close"]);
    const after=(await api("cash-closure",undefined,"key","a","home","&date="+today)).body.closure;
    assert.equal(after.expectedCashMinor,snapshot.expectedCashMinor);
    assert.equal(after.differenceMinor,snapshot.differenceMinor);
    assert.equal(after.id,snapshot.id);
  } finally {sql.close();}
});

test("finance cash flows after close omit private details and do not duplicate late or reversed notices",async()=>{
  const {sql,api,save,feed,events}=await setup();
  try {
    await save("third");
    assert.equal((await api(events,disburse,"before")).status,201);
    assert.deepEqual(await feed(),[]);
    await save("cash");
    await save();
    const payment={...disburse,operation:"payment",sequence:2,principalMinor:"1250",reference:"Private settlement"};
    const receipt=await api(events,payment,"pay");
    assert.equal(receipt.status,201);
    assert.deepEqual(await api(events,payment,"pay"),receipt);
    const notices=await feed();
    assert.equal(notices.length,1);
    assert.equal(notices[0].kind,"finance_after_close");
    assert.equal(notices[0].entryId,"finance:"+receipt.body.id);
    assert.doesNotMatch(JSON.stringify(notices),/Private|principalMinor|reference|actorId/);
    const reversal={effectiveDate:today,currency:"USD",reason:"Reverse",reversalOf:receipt.body.id,sequence:3};
    assert.equal((await api(events,reversal,"rev")).status,201);
    assert.deepEqual((await feed()).map(n=>n.kind).sort(),["finance_after_close","finance_reversal"]);
    assert.throws(()=>sql.exec("DELETE FROM finance_after_close"),/IMMUTABLE/);
    assert.throws(()=>sql.exec("UPDATE finance_after_close SET recorded_at=1"),/IMMUTABLE/);
  } finally {sql.close();}
});

test("historical financing after closure already has a late notice and never creates a second one",async()=>{
  const {sql,api,save,feed,events}=await setup();
  try {
    await save("cash",historic);
    const first=await api(events,{...disburse,effectiveDate:historic},"draw");
    assert.equal(first.status,201);
    const reversal={effectiveDate:historic,currency:"USD",reason:"Reverse",reversalOf:first.body.id,sequence:2};
    assert.equal((await api(events,reversal,"rev")).status,201);
    assert.deepEqual((await feed()).map(n=>n.kind).sort(),["late_closure","late_finance","late_finance_reversal"]);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM finance_after_close").get()!.n,0);
  } finally {sql.close();}
});

test("a saved shift stays scoped to its cash accounts after withdrawal, without granting the employee dashboard access",async()=>{
  const {sql,api,save,feed,events}=await setup();
  try {
    sql.exec(`INSERT INTO cashier_grants VALUES ('g','home','one','c','a',1,NULL);
      INSERT INTO cashier_accounts VALUES ('g','home','one','cash')`);
    await save("",today,"c");
    assert.equal((await api("notifications",undefined,"key","c")).status,404);
    sql.exec("UPDATE cashier_grants SET revoked_at=2 WHERE id='g'");
    const bank={...disburse,cashId:"bank"};
    assert.equal((await api(events,bank,"bank")).status,201);
    assert.deepEqual(await feed(),[]);
    assert.equal((await api(events,{...disburse,operation:"payment",sequence:2,reference:"Private pay"},"cash")).status,201);
    assert.deepEqual((await feed()).map(n=>n.kind),["finance_after_close"]);
    assert.equal((await api("notifications",undefined,"key","c")).status,404);
  } finally {sql.close();}
});
