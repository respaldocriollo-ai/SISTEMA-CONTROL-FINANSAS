import {test} from "node:test";
import assert from "node:assert/strict";
import {fixture,adapter} from "./planning-fixture.ts";
import {cashClosuresRoute} from "../src/cash-closures.ts";
import {cashActivityRoute} from "../src/cash-activity.ts";
import {cashiersRoute} from "../src/cashiers.ts";
import {catalogRoute} from "../src/catalog.ts";

const origin="https://app.test";
const day="2024-02-29";
const account="accountId=cash";
const close={date:day,openingCashMinor:"100",countedCashMinor:"130",note:"Private internal note",lateReason:"Delayed count"};
const shift="shifts=1";
async function setup(){
  const {sql,call}=await fixture();
  const db=adapter(sql);
  sql.exec(`INSERT INTO cashier_grants VALUES('g','home','one','c','a',1,NULL);
    INSERT INTO cashier_accounts VALUES('g','home','one','cash'),('g','home','one','expense');
    INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES ('home','one','private','Private','cash');
    INSERT INTO legal_entities(family_id,id,name,country) VALUES ('home','entity','Holder','EC')`);
  async function request(query="",body?:unknown,user="a",date=day,book="one",family="home",resource="cash-closure"){
    const method=resource==="cashiers/g"?"DELETE":!resource?"PATCH":body?"POST":"GET";
    const path="/api/v1/books/"+book+(resource?"/"+resource:"")+"?familyId="+family+"&date="+date+"&"+query;
    const route=resource==="cash-activity"?cashActivityRoute:resource==="cashiers/g"?cashiersRoute:resource?cashClosuresRoute:catalogRoute;
    const res=await route(new Request(origin+path,{method,headers:{origin,"content-type":"application/json",
      cookie:"__Host-finansas_session="+user.repeat(64)},body:JSON.stringify(body)}),db,new Headers());
    assert.ok(res);
    return {status:res.status,body:await res.json()};
  }
  const changeHolder=()=>request("",{legalEntityId:"entity",reason:"New ownership"},"a",day,"one","home","");
  return {sql,call,request,changeHolder};
}

test("managers see all three late closure scopes with one notice per receipt and private detail only on receipt",async()=>{
  const {sql,call,request,changeHolder}=await setup();
  try {
    assert.equal((await request(account,{...close,lateReason:" "},"c")).body.code,"LATE_REASON_REQUIRED");
    assert.equal((await request("accountId=private",close,"c")).status,404);
    const saved=await request(account,close,"c");
    assert.equal(saved.status,201);
    assert.equal(saved.body.closure.closedByUsername,null);
    assert.deepEqual(await request(account,close,"c"),saved);
    assert.equal((await request(account,{...close,note:"different"},"c")).status,409);
    assert.equal((await changeHolder()).body.code,"PROJECT_ENTITY_HISTORY_LOCKED");
    const book=await request("",close);
    assert.equal(book.body.closure.closedByUsername,"Owner");
    assert.equal((await request("",close,"c")).status,201);
    const feed=(await call("notifications")).body.notifications;
    assert.equal(feed.length,3);
    assert.deepEqual(feed.map((n:{closureScope:string})=>n.closureScope).sort(),["account","book","shift"]);
    for(const n of feed) {
      assert.equal(n.effectiveDate,day);
      assert.equal(n.kind,"late_closure");
      assert.equal(n.reason,close.lateReason);
      assert.equal(n.entryId,"closure:"+n.closureId);
      assert.equal(n.accountName,n.closureScope==="account"?"Cash":null);
      assert.equal(n.accountId,n.closureScope==="account"?"cash":null);
      assert.ok(n.createdAt>Date.parse(day));
    }
    assert.doesNotMatch(JSON.stringify(feed),/Private internal note|Owner|Other/);
    assert.equal((await call("notifications","GET",undefined,"c")).status,404);
    assert.equal((await call("notifications","GET",undefined,"b")).status,404);
    assert.deepEqual((await call("notifications","GET",undefined,"a","key","two")).body.notifications,[]);
    const details=(await request(account)).body.closure;
    assert.equal(details.closedByUsername,"Other");
    assert.equal(details.lateReason,close.lateReason);
    assert.equal(details.note,close.note);
    assert.equal(details.differenceMinor,"30");
    sql.exec("UPDATE ledger_accounts SET archived_at=1 WHERE family_id='home' AND book_id='one' AND id='cash'");
    assert.equal((await request(account)).status,200);
    assert.equal((await request(account,undefined,"c")).status,404);
    assert.equal((await request(account,close)).status,404);
    for(const table of ["cash_account_closures","cashier_shift_closures","cash_closures"]){
      assert.throws(()=>sql.exec("DELETE FROM "+table),/IMMUTABLE/);
      assert.throws(()=>sql.exec("UPDATE "+table+" SET note='Changed'"),/IMMUTABLE/);
    }
  } finally {sql.close();}
});

test("an employee shift is isolated by grant while managers can retrieve the exact receipt after revocation",async()=>{
  const {sql,request}=await setup();
  try {
    const result=await request("",close,"c");
    assert.equal(result.status,201);
    const {id,closedAt}=result.body.closure;
    const get="shiftId="+id;
    assert.deepEqual((await request(shift)).body,{date:day,shifts:[{id,date:day,closedAt,closedByUsername:"Other",late:true}],nextOffset:null});
    for(const user of ["c","b"]) {
      assert.equal((await request(shift,undefined,user)).status,404);
      assert.equal((await request(get,undefined,user)).status,404);
    }
    assert.equal((await request(get,undefined,"a",day,"two")).status,404);
    assert.equal((await request(get,undefined,"c",day,"one","away")).status,404);
    assert.equal((await request(get,undefined,"a","2024-02-28")).status,404);
    assert.equal((await request(get,close)).status,405);
    for(const q of ["shifts=0","offset=1",shift+"&offset=-1",shift+"&"+account,get+"&"+account,get+"&"+shift,get+"&"+get])
      assert.equal((await request(q)).status,400);
    sql.exec(`INSERT INTO telegram_links(id,user_id,chat_id,language,created_at,challenge_expires_at,linked_at,expires_at,start_update_id)
      VALUES('link','c',777,'es',1,300001,2,500000,1);
      INSERT INTO telegram_book_permissions(link_id,user_id,family_id,book_id,alias,role,grant_id,expense,report,updated_at) VALUES('link','c','home','one','alias','cashier','g',1,0,1);`);
    assert.equal((await request("",undefined,"a",day,"one","home","cashiers/g")).status,200);
    assert.equal(sql.prepare("SELECT expense FROM telegram_book_permissions").get()!.expense,0);
    assert.equal((await request("",undefined,"c")).status,404);
    sql.exec("UPDATE family_memberships SET role='administrator' WHERE user_id='b'");
    const receipt=(await request(get,undefined,"b")).body.closure;
    assert.equal(receipt.id,id);
    assert.equal(receipt.closedByUsername,"Other");
    assert.equal(receipt.closedAt,closedAt);
    assert.equal(receipt.note,close.note);
    assert.equal(receipt.laterEntries,0);
    sql.exec(`INSERT INTO cashier_grants VALUES ('g2','home','one','c','a',2,NULL);
      INSERT INTO cashier_accounts VALUES('g2','home','one','cash');`);
    assert.equal((await request("",undefined,"c")).status,404);
  } finally {sql.close();}
});

test("punctual shifts paginate by closure id for equal timestamps, including former employees",async()=>{
  const {sql,request}=await setup();
  try {
    for(let i=0;i<21;i++) {
      const id="row"+String(i).padStart(2,"0");
      sql.prepare("INSERT INTO cashier_grants VALUES(?,'home','one','c','a',1,2)").run(id);
      sql.prepare(`INSERT INTO cashier_shift_closures(grant_id,family_id,book_id,effective_date,id,closed_by,
        closed_at,currency,opening_cash_minor,counted_cash_minor,cash_net_minor,transfer_net_minor,card_net_minor,
        other_net_minor,unspecified_count) VALUES(?,'home','one',?,?,'c',1,'USD',0,0,0,0,0,0,0)`).run(id,day,id);
    }
    const first=(await request(shift)).body;
    assert.equal(first.shifts.length,20);
    assert.equal(first.nextOffset,20);
    assert.equal(first.shifts[0].id,"row20");
    assert.equal(first.shifts[0].late,false);
    const end=(await request(shift+"&offset=20")).body;
    assert.equal(end.nextOffset,null);
    assert.equal(end.shifts[0].id,"row00");
  } finally {sql.close();}
});

test("activity and same-day movements after closure reach the audit feed exactly once",async()=>{
  const {sql,request,changeHolder,call}=await setup();
  try {
    const record=(revision:number)=>request(account,{revision,count:revision+1,reason:"Review",detail:"No personal data"},
      "c",day,"one","home","cash-activity");
    assert.equal((await record(0)).status,201);
    assert.equal((await changeHolder()).body.code,"PROJECT_ENTITY_HISTORY_LOCKED");
    assert.equal((await record(1)).status,201);
    const today=new Date().toISOString().slice(0,10);
    assert.equal((await request(account,{...close,date:today},"c",today)).status,201);
    const entry={kind:"expense",currency:"USD",amountMinor:"100",effectiveDate:today,cashAccountId:"private",
      categoryAccountId:"expense",payments:[{accountId:"private",method:"cash",amountMinor:"60"},
        {accountId:"cash",method:"transfer",amountMinor:"40"}]};
    const saved=await call("entries","POST",entry);
    assert.equal(saved.status,201,JSON.stringify(saved.body));
    assert.equal((await call("entries","POST",entry)).status,201);
    const notices=(await call("notifications")).body.notifications;
    assert.deepEqual(notices.map((n:{kind:string})=>n.kind).sort(),["cash_activity","cash_activity","entry_after_close"]);
    assert.equal(notices.find((n:{kind:string})=>n.kind==="entry_after_close").entryId,saved.body.entry.id);
  } finally {sql.close();}
});

test("mixed late closures keep only the ten most recent notices across scopes",async()=>{
  const {sql,call,request}=await setup();
  try {
    const saved=[];
    for(let i=1;i<=15;i++){
      const date="2024-02-"+String(i).padStart(2,"0");
      const result=await request(i%3===0?account:"",{...close,date},i%3===1?"a":"c",date);
      assert.equal(result.status,201);
      saved.push(result.body.closure);
    }
    const rows=(await call("notifications")).body.notifications;
    assert.equal(rows.length,10);
    const ordered=saved.sort((a,b)=>b.closedAt-a.closedAt || b.id.localeCompare(a.id)).slice(0,10);
    assert.deepEqual(rows.map((r:{closureId:string})=>r.closureId),ordered.map(r=>r.id));
    for(const row of rows) assert.equal(row.accountName,row.closureScope==="account"?"Cash":null);
    assert.doesNotMatch(JSON.stringify(rows),/Private internal note|Owner|Other/);
  } finally {sql.close();}
});
