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
