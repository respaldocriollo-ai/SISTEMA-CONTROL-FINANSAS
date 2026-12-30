import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture,adapter} from './planning-fixture.ts';
import {catalogRoute} from "../src/catalog.ts";
import {cashActivityRoute} from '../src/cash-activity.ts';
import {cashClosuresRoute} from '../src/cash-closures.ts';
import {accountStatementSql} from '../src/account-statement.ts';

async function setup(){
  const {sql,call}=await fixture();
  sql.exec(`INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
    ('home','one','income','Consulta','income'),('home','one','another','Otra','cash'),
    ('home','one','other','Otra actividad','income');
    INSERT INTO cashier_grants VALUES ('grant1','home','one','c','a',1,NULL);
    INSERT INTO cashier_accounts VALUES ('grant1','home','one','cash'),('grant1','home','one','income');`);
  const date=new Date().toISOString().slice(0,10);
  const db=adapter(sql);
  const request=async(mode:string,body?:unknown,actor="c",id="operation1",accountId="cash",day=date)=>{
    const close=mode==="close";
    const response=await (close?cashClosuresRoute:cashActivityRoute)(new Request(
      "https://app.test/api/v1/books/one/"+(close?"cash-closure":"cash-activity")+"?familyId=home&accountId="+accountId+"&date="+day+"&mode="+mode,
      {method:body?"POST":"GET",headers:{origin:"https://app.test","content-type":"application/json","idempotency-key":id,
        cookie:"__Host-finansas_session="+actor.repeat(64)},body:JSON.stringify(body)}),db,new Headers());
    assert.ok(response);
    return {status:response.status,data:await response.json()};
  };
  const payment={kind:"income",categoryAccountId:"income",cashAccountId:"cash",amountMinor:"3000",effectiveDate:date,
    currency:"USD",attendanceRecord:true,payments:[{accountId:"cash",amountMinor:"3000",method:"cash"}]};
  const charge=(deltaMinor:string,id:string)=>call("entries","POST",{...payment,change:{reference:"TK-12",deltaMinor}},"c",id);
  return {sql,request,call,charge,date,payment};
}
test("non-cash visits count without payment, check grant, preserve cancellation and retries",async()=>{
  const {sql,request}=await setup();
  try {
    const item={categoryId:"income",reason:"family",note:"Control",reference:"C-8"};
    assert.equal((await request("visits",item)).status,201);
    assert.equal((await request("visits",item)).status,201);
    assert.equal((await request("visits",{...item,reason:"staff"})).status,409);
    assert.equal((await request("visits",{...item,categoryId:"other"},"c","another1")).status,409);
    assert.equal((await request("visits",item,"c","another1","another")).status,404);
    assert.equal((await request("visits",item,"b")).status,404);
    assert.equal((await request("visits",{...item,amountMinor:"1"})).status,422);
    assert.equal((await request("visits",item,"c","another2","cash","2020-01-01")).status,422);
    assert.equal((await request("visits")).data.visits.length,1);
    const cancel={cancelId:"operation1",cancelReason:"Duplicado"};
    assert.equal((await request("visits",cancel)).status,409);
    assert.equal((await request("visits",cancel,"a")).status,200);
    assert.ok((await request("visits")).data.visits[0].cancelledAt);
    assert.equal(sql.prepare("SELECT count(*) n FROM journal_entries").get()!.n,0);
  }finally{sql.close()}
});
test("40 cash for a 30 service is 30 income and 10 liability, account balance and closure 40",async()=>{
  const {sql,request,charge,call,date}=await setup();
  try{
    assert.equal((await charge("1000","ticket1")).status,201);
    assert.equal((await charge("1000","ticket1")).status,201);
    assert.equal((await charge("1000","ticket2")).status,409);
    assert.equal((await request("change")).data.tickets[0].balance,"1000");
    const statement=sql.prepare(accountStatementSql).get(date,date,"a","home","one","cash")!;
    assert.equal(statement.inflow,"4000");
    const trial=await call("trial-balance?from="+date+"&to="+date);
    assert.equal(trial.status,200);
    assert.equal(sql.prepare("SELECT SUM(result_minor) n FROM result_lines_v2").get()!.n,3000);
    assert.equal(sql.prepare("SELECT SUM(amount_minor) n FROM book_postings_v2 WHERE account_kind='liability'").get()!.n,1000);
    const result=await request("close",{date,openingCashMinor:"0",countedCashMinor:"4000"});
    assert.equal(result.data.closure.differenceMinor,"0");
  }finally{sql.close()}
});
test("return part, apply remaining once, prevent overspending or replaying refunds",async()=>{
  const {sql,request,charge}=await setup();
  try{
    await charge("1000","ticket1");
    const refund={reference:"TK-12",amountMinor:"400"};
    assert.equal((await request("change",refund)).status,201);
    assert.equal((await request("change",refund)).status,201);
    assert.equal((await charge("-601","ticket2")).status,409);
    assert.equal((await charge("-600","ticket3")).status,201);
    assert.equal((await request("change",refund,"c","operation2")).status,409);
    assert.deepEqual((await request("change")).data.tickets,[]);
    assert.equal(sql.prepare("SELECT SUM(signed_minor) n FROM cash_lines_v2").get()!.n,6000);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM journal_entries").get()!.n,2);
  }finally{sql.close()}
});

test("purchase and inventory receipt commit and reverse together, including replays and invalid stock",async()=>{
  const {sql,call,payment,date}=await setup();
  try{
    const item=await call("inventory","POST",{name:"Gasa",sku:"G",unit:"caja",minimumMilli:"0"});
    const purchase={...payment,attendanceRecord:false,kind:"expense",categoryAccountId:"expense",
      purchaseItemId:item.body.id,purchaseQuantity:"2,125"};
    const stock=()=>sql.prepare("SELECT stock_milli n FROM inventory_items").get()!.n;
    assert.equal((await call("entries","POST",{...purchase,purchaseItemId:"foreign"},"a","invalid")).status,422);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM journal_entries").get()!.n,0);
    const r=await call("entries","POST",purchase,"a","purchase1");
    assert.equal(r.status,201);
    assert.equal((await call("entries","POST",purchase,"a","purchase1")).status,201);
    assert.equal(stock(),2125);
    const reversed=await call("entries/"+r.body.entry.id+"/reverse","POST",{effectiveDate:date,reason:"Devolución"},"a","return1");
    assert.equal(reversed.status,201);
    assert.equal(stock(),0);
  }finally{sql.close()}
});

test("a change receipt cannot be cancelled after handing back the cash",async()=>{
  const {sql,request,charge,call,date}=await setup();
  try{
    const r=await charge("1000","ticket1");
    await request("change",{reference:"TK-12",amountMinor:"1000"});
    const reversed=await call("entries/"+r.body.entry.id+"/reverse","POST",{effectiveDate:date,reason:"Duplicado"},"a","rev1");
    assert.equal(reversed.status,409);
    assert.equal(sql.prepare("SELECT SUM(signed_minor) n FROM cash_lines_v2").get()!.n,3000);
  }finally{sql.close()}
});

test("one expense receives multiple distinct products atomically, including all lines on reversal",async()=>{
  const {sql,call,payment,date}=await setup();
  try{
    const create=async(sku:string)=>(await call("inventory","POST",{name:sku,sku,unit:"kg",minimumMilli:"0"},"a",sku)).body.id;
    const first=await create("UN"),second=await create("DOS");
    const purchase={...payment,attendanceRecord:false,kind:"expense",categoryAccountId:"expense",
      purchaseItemId:first,purchaseQuantity:"1",additionalItems:[{item:second,quantity:"0.25"}]};
    const stock=()=>sql.prepare("SELECT SUM(stock_milli) n FROM inventory_items").get()!.n;
    for(const item of [first,"missing"]){
      const r=await call("entries","POST",{...purchase,additionalItems:[{item,quantity:"2"}]},"a","invalid");
      assert.equal(r.status,422);
      assert.equal(stock(),0);
    }
    const r=await call("entries","POST",purchase,"a","many");
    assert.equal(r.status,201);
    assert.equal(stock(),1250);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM journal_entries").get()!.n,1);
    const reversed=await call("entries/"+r.body.entry.id+"/reverse","POST",{effectiveDate:date,reason:"Devolución"},"a","return");
    assert.equal(reversed.status,201);
    assert.equal(stock(),0);
  }finally{sql.close()}
});

test("unsettled change blocks archiving only that drawer and cannot be reversed before the service",async()=>{
  const {sql,request,charge,call}=await setup();
  try {
    const archive=(id:string)=>catalogRoute(new Request("https://app.test/api/v1/books/one/accounts/"+id+"?familyId=home",
      {method:"PATCH",headers:{origin:"https://app.test","content-type":"application/json",
        cookie:"__Host-finansas_session="+"a".repeat(64)},body:JSON.stringify({archived:true})}),adapter(sql),new Headers());
    const r=await charge("1000","ticket1");
    const reversed=await call("entries/"+r.body.entry.id+"/reverse","POST",{effectiveDate:"2020-01-01",reason:"Fecha incorrecta"},"a","rev1");
    assert.equal(reversed.status,409);
    assert.equal((await archive("cash"))?.status,409);
    assert.equal((await archive("another"))?.status,200);
    assert.equal((await request("change",{reference:"TK-12",amountMinor:"1000"})).status,201);
    assert.equal((await archive("cash"))?.status,200);
  } finally {sql.close()}
});

test("operator corrects tender atomically, same total and one service, then refunds once",async()=>{
  const {sql,request,call,payment,date}=await setup();
  try{
    const entryId=(await call("entries","POST",payment,"c","sale")).body.entry.id;
    const update={entryId,operation:"method",billed:false,reason:"Returned cash, transfer verified",
      payments:[{method:"transfer",accountId:"cash",amountMinor:"3000"}]};
    const send=(body:object)=>request("adjustments",body);
    assert.equal((await send({...update,reason:" "})).status,422);
    assert.equal((await send({...update,billed:true})).status,409);
    assert.equal((await send({...update,payments:payment.payments})).status,422);
    assert.equal((await send({...update,payments:[{...update.payments[0],amountMinor:"1"}]})).status,422);
    assert.equal((await send({...update,payments:[{...update.payments[0],accountId:"another"}]})).status,422);
    assert.equal((await request("adjustments",update,"b")).status,404);
    assert.equal((await request("adjustments",update,"c","badgrant","another")).status,404);
    const race=await Promise.all([send(update),send(update)]);
    assert.deepEqual(race.map(r=>r.status),[201,201]);
    const rows=(await request("adjustments")).data.charges;
    assert.equal(rows.length,2);
    assert.equal(rows[0].payments[0].method,"transfer");
    assert.equal(rows[1].operation,"method");
    assert.equal(rows[1].reversed,1);
    const balance=()=>sql.prepare("SELECT SUM(result_minor) n FROM result_lines_v2").get()!.n;
    assert.equal(balance(),3000);
    assert.equal(sql.prepare("SELECT SUM(CASE WHEN j.kind='income' THEN p.amount_minor ELSE -p.amount_minor END) n FROM journal_entries j JOIN journal_payments p ON p.entry_id=j.id WHERE p.method='cash'").get()!.n,0);
    assert.equal((await send({...update,reason:"Other reason"})).status,409);
    const refund={entryId:rows[0].id,operation:"refund",billed:false,reason:"Left before visit"};
    assert.equal((await request("adjustments",refund,"c","refund01")).status,201);
    assert.equal((await request("adjustments",refund,"c","refund02")).status,409);
    assert.equal(balance(),0);
    assert.equal(sql.prepare("SELECT count(*) n FROM journal_entries").get()!.n,4);
    const feed=(await call("notifications")).body.notifications;
    assert.ok(feed.some((e:{kind:string})=>e.kind==="visit_refund"));
    assert.doesNotMatch(JSON.stringify(feed),/Left before visit/);
    assert.equal((await request("close",{date,openingCashMinor:"0",countedCashMinor:"0"})).data.closure.differenceMinor,"0");
  }finally{sql.close()}
});

test("rescheduling keeps a single payment, protects it and consumes a scoped service ticket only once",async()=>{
  const {sql,request,call,payment,date}=await setup();
  try{
    const entryId=(await call("entries","POST",payment,"c","sale")).body.entry.id;
    const defer={entryId,operation:"defer",billed:true,reason:"Reschedule",scheduled:date,label:"Turno Águila 04"};
    assert.equal((await request("adjustments",{...defer,label:" "})).status,422);
    const first=await request("adjustments",defer);
    assert.equal(first.status,201);
    assert.deepEqual(first,await request("adjustments",defer));
    const reference=first.data.reference;
    assert.match(reference,/^RP-[A-F0-9]{12}$/);
    assert.equal((await call("entries/"+entryId+"/reverse","POST",{reason:"test",effectiveDate:date},"a","reverse")).status,409);
    assert.equal((await request("adjustments",{...defer,label:undefined,operation:"refund",scheduled:null,billed:false},"a","otherkey")).status,409);
    for(const account of ["cash","income"])
      assert.throws(()=>sql.prepare("UPDATE ledger_accounts SET archived_at=1 WHERE id=?").run(account),/VISIT_PENDING/);
    const pending=async(query="",user="c")=>(await request("tickets",{query},user)).data.tickets;
    assert.equal((await pending("aguila"))[0].reference,reference);
    assert.equal((await pending(reference,"a"))[0].label,defer.label);
    assert.equal((await pending())[0].reason,undefined);
    assert.deepEqual(await pending("","b"),[]);
    assert.deepEqual(await pending("zzz"),[]);
    sql.exec("DELETE FROM cashier_accounts WHERE grant_id='grant1' AND account_id='income'");
    assert.deepEqual(await pending(),[]);
    sql.exec("INSERT INTO cashier_accounts VALUES('grant1','home','one','income')");
    const visit={reference,reason:"prepaid",categoryId:"income",note:"Returned"};
    assert.equal((await request("visits",{...visit,categoryId:"other"})).status,409);
    assert.equal((await request("visits",visit,"a","otherbox","another")).status,409);
    assert.equal((await request("visits",{...visit,reason:"staff"})).status,422);
    const race=await Promise.all(["redeem01","redeem02"].map(k=>request("visits",visit,"c",k)));
    assert.deepEqual(race.map(r=>r.status).sort(),[201,409]);
    const id=race.find(r=>r.status===201)!.data.id;
    assert.equal((await request("visits",visit,"c",id)).status,201);
    assert.equal((await request("adjustments")).data.charges[0].used,1);
    assert.deepEqual(await pending(),[]);
    assert.equal((await request("visits",{cancelId:id,cancelReason:"Wrong visit"},"a","cancel01")).status,200);
    assert.equal((await pending()).length,1);
    assert.equal((await request("visits",visit,"c","redeem03")).status,201);
    assert.equal(sql.prepare("SELECT count(*) n FROM journal_entries").get()!.n,1);
    assert.equal(sql.prepare("SELECT count(*) n FROM free_visits WHERE cancelled_at IS NULL").get()!.n,1);
    assert.equal(sql.prepare("SELECT SUM(result_minor) n FROM result_lines_v2").get()!.n,3000);
  }finally{sql.close()}
});

test("closed shifts, revoked access, another operator's sale and outstanding change cannot be refunded",async()=>{
  const {sql,request,call,payment,date,charge}=await setup();
  try{
    const sale=(await call("entries","POST",payment,"a","boss")).body.entry.id;
    const own=(await call("entries","POST",payment,"c","staff")).body.entry.id;
    const ticket=(await charge("1000","extra")).body.entry.id;
    const refund=(entryId:string)=>request("adjustments",{entryId,operation:"refund",billed:false,reason:"Cancelled"});
    assert.equal((await refund(sale)).status,404);
    assert.equal((await refund(ticket)).status,409);
    assert.equal((await request("adjustments")).data.charges.length,2);
    assert.equal((await request("close",{date,openingCashMinor:"0",countedCashMinor:"10000"})).status,201);
    assert.equal((await refund(own)).data.code,"VISIT_CLOSED");
    sql.exec("UPDATE cashier_grants SET revoked_at=1");
    assert.equal((await refund(own)).status,404);
    assert.equal(sql.prepare("SELECT count(*) n FROM visit_adjustments").get()!.n,0);
  }finally{sql.close()}
});

test("dismissal retires the code without recording a visit or changing income, even after a close",async()=>{
  const {sql,request,call,payment,date}=await setup();
  try{
    const entryId=(await call("entries","POST",payment,"c","sale")).body.entry.id;
    const deferred=await request("adjustments",{entryId,operation:"defer",billed:true,label:"Turno 01",reason:"Reschedule"});
    const reference=deferred.data.reference;
    const resolve={entryId,operation:"discard",reason:"Declined service",confirmed:true,evidence:""};
    assert.equal((await request("adjustments",resolve,"c","staffclose")).status,409);
    assert.equal((await request("adjustments",{...resolve,reason:""},"a","invalid01")).status,422);
    assert.equal((await request("close",{date,openingCashMinor:"0",countedCashMinor:"3000"})).status,201);
    const refund={...resolve,operation:"refund_ticket",evidence:"Refund receipt 25"};
    assert.equal((await request("adjustments",refund,"a","refund001")).status,409);
    assert.equal((await request("adjustments",resolve,"a","close001")).status,201);
    assert.equal((await request("adjustments",resolve,"a","close001")).status,201);
    assert.equal((await request("adjustments",resolve,"a","close002")).status,409);
    assert.equal((await request("adjustments")).data.charges[0].discardedOn,date);
    assert.deepEqual((await request("tickets",{})).data.tickets,[]);
    assert.equal((await request("visits",{reason:"prepaid",reference,categoryId:"income"},"c","redeem04")).status,409);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM free_visits").get()!.n,0);
    assert.equal(sql.prepare("SELECT SUM(result_minor) n FROM result_lines_v2").get()!.n,3000);
    sql.prepare("UPDATE ledger_accounts SET archived_at=1 WHERE id='income'").run();
  }finally{sql.close()}
});

test("an authorized refund after the original close posts once on the later open date and preserves the prior count",async t=>{
  const {sql,request,call,payment,date}=await setup();
  try{
    const entryId=(await call("entries","POST",payment,"c","sale")).body.entry.id;
    const deferred=await request("adjustments",{entryId,operation:"defer",billed:true,label:"Turno 01",reason:"Reschedule"});
    const reference=deferred.data.reference;
    assert.equal((await request("close",{date,openingCashMinor:"0",countedCashMinor:"3000"})).status,201);
    const tomorrow=new Date(Date.parse(date)+86400000).toISOString().slice(0,10);
    sql.exec("UPDATE sessions SET expires_at=expires_at+172800000");
    t.mock.timers.enable({apis:["Date"],now:Date.parse(tomorrow+"T12:00:00Z")});
    const refund={entryId,operation:"refund_ticket",reason:"Funds returned",confirmed:true,evidence:"Refund receipt 25"};
    const send=(body:object,key:string)=>request("adjustments",body,"a",key,"cash",tomorrow);
    assert.equal((await send({...refund,evidence:""},"noevidence")).status,422);
    assert.equal((await send({...refund,confirmed:false},"notconfirmed")).status,422);
    assert.equal((await send({...refund,operation:"discard",evidence:""},"discard01")).status,201);
    assert.equal((await send(refund,"refund01")).status,201);
    assert.equal((await send(refund,"refund01")).status,201);
    assert.equal((await send(refund,"refund02")).status,409);
    assert.equal((await request("visits",{reason:"prepaid",reference,categoryId:"income"},"c","redeem04","cash",tomorrow)).status,409);
    assert.equal((await request("adjustments")).data.charges[0].refundedOn,tomorrow);
    assert.equal(sql.prepare("SELECT SUM(result_minor) n FROM result_lines_v2").get()!.n,0);
    assert.deepEqual(sql.prepare("SELECT effective_date,kind,amount_minor FROM journal_entries ORDER BY effective_date").all().map(r=>[r.effective_date,r.kind,r.amount_minor]),
      [[date,"income",3000],[tomorrow,"expense",3000]]);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM free_visits").get()!.n,0);
  }finally{sql.close()}
});

test("correcting a tender carries the frozen supply through to fees without a second stock withdrawal",async()=>{
  const {sql,call,request,payment,date}=await setup();
  try{
    const fees="fees?cashId=cash&month="+date.slice(0,7);
    assert.equal((await call(fees,"POST",{revision:0,currency:"USD",payment:"expense",rules:[{income:"income",bps:5000,costs:[]}]})).status,201);
    const {body:{id}}=await call("inventory","POST",{name:"Model",sku:"T",unit:"ud",minimumMilli:"0"});
    assert.equal((await call("inventory/"+id+"/movements","POST",{kind:"in",revision:1,quantityMilli:"2000",effectiveDate:date,reason:"Purchase"})).status,201);
    await call("inventory/"+id,"PATCH",{revision:2,servicePrice:"1250"});
    const sale=await call("entries","POST",{...payment,supplies:[{itemId:id,quantityMilli:"1000",version:3}]},"c","sale");
    const entryId=sale.body.entry.id;
    const update={entryId,operation:"method",billed:false,reason:"Returned cash, transfer verified",
      payments:[{method:"transfer",accountId:"cash",amountMinor:"3000"}]};
    assert.equal((await request("adjustments",update)).status,201);
    const services=(await call(fees+"&mode=settlements&from="+date+"&to="+date)).body.services;
    assert.equal(services.length,1);
    assert.notEqual(services[0].id,entryId);
    assert.equal(services[0].costs[0].amount,"1250");
    assert.equal((await call("inventory")).body.items[0].stockMilli,"1000");
    assert.equal((await request("adjustments",{entryId:services[0].id,operation:"refund",billed:false,reason:"Refund"},"c","refund01")).status,201);
    assert.equal((await call("inventory")).body.items[0].stockMilli,"1000");
    assert.equal((await call(fees+"&mode=settlements&from="+date+"&to="+date)).body.services.length,0);
  }finally{sql.close();}
});
