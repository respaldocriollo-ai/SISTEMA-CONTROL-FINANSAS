import assert from "node:assert/strict";
import {test} from "node:test";
import {fixture} from "./planning-fixture.ts";

async function setup(){
  const {call,sql}=await fixture();
  sql.exec(`INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
    ('home','one','general','General','cash'),('home','one','visit','Service','income'),('home','one','paid','Fees','expense');
    INSERT INTO users VALUES ('d','Manager','x',NULL);
    INSERT INTO family_memberships VALUES ('home','d','administrator',NULL)`);
  const date="2025-03-04",from="2025-03-01",to="2025-03-07";
  const path="fees?cashId=cash&month=2025-03",url=path+"&mode=settlements&from="+from+"&to="+to;
  const terms={payment:"paid",currency:"USD",revision:0,rules:[
    {income:"visit",bps:5000,costs:["expense"],template:[{amount:"500",label:"Materials"}]}]};
  assert.equal((await call(path,"POST",terms)).status,201);
  const entry=async(category:string,cash:string,amount:string,day=date)=>{
    const res=await call("entries","POST",{kind:category==="visit"?"income":"expense",categoryAccountId:category,
      amountMinor:amount,cashAccountId:cash,currency:"USD",effectiveDate:day,lateReason:"Starting balance"},"a",crypto.randomUUID());
    assert.equal(res.status,201);
    return res.body.entry.id;
  };
  const receipt=await entry("visit","cash","6000"),cost=await entry("expense","general","900");
  const item={id:receipt,bps:5000,reason:"Consult + test",costs:[{amount:"500",label:"Materials"},{amount:"900",label:"Shipping",source:cost}]};
  const snapshot={items:[item],expected:"2300",note:"Week 1"};
  const send=(seq:number,action:string,body:object,key=crypto.randomUUID() as string)=>call(url,"POST",{action,revision:1,currency:"USD",seq,...body},"a",key);
  const get=async()=> (await call(url)).body;
  const summary=async()=> (await call("summary?from="+from+"&to="+to)).body;
  return {call,sql,url,send,get,item,snapshot,date,summary,entry};
}
test("draft, review, advance, close, partial and cross-month payment post only actual expenses",async()=>{
  const {call,sql,url,send,get,snapshot,date,summary}=await setup();
  try{
    const {seq,services,expenses}=await get();
    assert.equal(services[0].costs[0].amount,"500");
    assert.equal(expenses[0].account,"General");
    assert.equal((await send(seq,"draft",snapshot)).status,201);
    assert.equal((await send((await get()).seq,"review",snapshot)).status,201);
    assert.equal((await get()).earned,"0");
    const pay={amount:"1000",day:date,method:"cash",note:"Early payment"};
    const before=(await get()).seq;
    assert.equal((await send(before,"advance",pay,"advance01")).status,201);
    assert.equal((await send(before,"advance",pay,"advance01")).status,201);
    assert.equal((await send(before,"advance",pay)).status,409);
    assert.equal((await summary()).fees.advance,"1000");
    const approved=await send((await get()).seq,"approve",snapshot);
    assert.equal(approved.status,201);
    const event=(await call(url+"&event="+approved.body.id)).body;
    assert.equal(event.items[0].fee,"2300");
    assert.equal(event.active.length,1);
    assert.equal(event.payments[0].amount,"1000");
    assert.deepEqual((await get()).services,[]);
    assert.equal((await send((await get()).seq,"approve",snapshot)).status,409);
    assert.deepEqual((await summary()).fees,{due:"1300",advance:"0",adjusted:"2800"});
    assert.equal((await send((await get()).seq,"pay",{...pay,amount:"1301"})).status,409);
    assert.equal((await send((await get()).seq,"pay",pay)).status,201);
    assert.equal((await summary()).fees.due,"300");
    assert.equal((await send((await get()).seq,"pay",{...pay,amount:"300",day:"2025-04-03",method:"transfer"})).status,201);
    assert.equal((await summary()).fees.adjusted,"2800");
    assert.equal((await get()).paid,"2300");
    assert.equal((await summary()).fees.due,"0");
    assert.equal(sql.prepare("SELECT count(*) n FROM journal_entries").get()!.n,5);
    const paid=(await call(url+"&event="+approved.body.id)).body;
    assert.deepEqual(paid.payments.map((v:{amount:string})=>v.amount),["1000","1000","300"]);
    const payment=(await get()).events[0].paymentId;
    assert.equal((await call("entries/"+payment+"/reverse","POST",{effectiveDate:"2025-04-03",reason:"Mistake"},"a","reversal1")).status,201);
    assert.equal((await summary()).fees.due,"300");
  }finally{sql.close();}
});
test("existing payout linked once, manager scope, cost caps and server validation",async()=>{
  const {call,sql,url,send,get,item,snapshot,date,entry}=await setup();
  try{
    assert.equal((await call(url,"GET",undefined,"b")).status,404);
    assert.equal((await call(url,"GET",undefined,"c")).status,404);
    assert.equal((await call(url,"POST",{},"a","example01","one","https://example.invalid")).status,403);
    const id=await entry("paid","cash","1400");
    const reserved={...item,costs:[{source:id,amount:"1400",label:"Reserved"}]};
    assert.equal((await send(0,"approve",{...snapshot,items:[reserved]})).body.code,"FEE_COST");
    const link={entryId:id,amount:"1400",day:date,note:"Voucher 03"};
    assert.equal((await send(0,"link",link)).status,201);
    assert.equal((await send((await get()).seq,"link",link)).status,409);
    assert.equal(sql.prepare("SELECT count(*) n FROM journal_entries").get()!.n,3);
    const seq=(await get()).seq;
    assert.equal((await send(seq,"approve",{...snapshot,expected:"1000"})).status,409);
    assert.equal((await send(seq,"approve",{...snapshot,items:[{...item,bps:5100,reason:""}]})).status,422);
    const costs=[{...item.costs[1],amount:"1000"}];
    assert.equal((await send(seq,"approve",{...snapshot,items:[{...item,costs}],expected:"2500"})).body.code,"FEE_COST");
    assert.equal((await get()).seq,seq);
    assert.equal((await send(seq,"approve",snapshot)).status,201);
    assert.equal((await get()).earned,"2300");
    assert.equal((await get()).paid,"1400");
  }finally{sql.close();}
});
test("administrator approves, another receipt in the same week stays available and payouts use oldest first",async()=>{
  const {sql,url,call,send,get,entry,snapshot,date}=await setup();
  try{
    const {tokenHash}=await import("../src/identity/crypto.ts");
    sql.prepare("INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES (?,?,?,?)")
      .run(await tokenHash("d".repeat(64)),"d",Date.now(),Date.now()+60000);
    const approval=await call(url,"POST",{action:"approve",revision:1,currency:"USD",seq:0,...snapshot},"d","firstitem");
    assert.equal(approval.status,201);
    const receipt=await entry("visit","cash","3000");
    const next=await get();
    assert.deepEqual(next.services.map((s:{id:string})=>s.id),[receipt]);
    const second=await send(next.seq,"approve",{expected:"1500",items:[{id:receipt,bps:5000,costs:[],reason:""}],note:"Later"});
    assert.equal(second.status,201);
    assert.equal((await send((await get()).seq,"pay",{day:date,method:"transfer",amount:"3000",note:"Combined"})).status,201);
    const read=async(id:string)=>(await call(url+"&event="+id)).body;
    assert.equal((await read(approval.body.id)).payments[0].amount,"2300");
    assert.equal((await read(second.body.id)).payments[0].amount,"700");
    assert.equal((await read(second.body.id)).payments[0].method,"transfer");
    assert.equal((await get()).paid,"3000");
    sql.exec("UPDATE family_memberships SET revoked_at=1 WHERE user_id='d'");
    assert.equal((await call(url+"&event="+approval.body.id,"GET",undefined,"d")).status,404);
  }finally{sql.close();}
});
test("a closed account refuses advances and payments without creating an event or journal expense",async()=>{
  const {sql,send,get,snapshot,date}=await setup();
  try{
    assert.equal((await send(0,"approve",snapshot)).status,201);
    const {seq}=await get();
    sql.exec("INSERT INTO cash_account_closures VALUES ('home','one','cash','2025-03-04','closed','a',1,'USD',0,0,0,0,0,0,0,0,0,0,0,NULL,'')");
    for(const action of ["advance","pay"]){
      assert.equal((await send(seq,action,{day:date,method:"cash",amount:"100",note:"Late"})).status,409);
    }
    assert.equal((await get()).seq,seq);
    assert.equal(sql.prepare("SELECT count(*) n FROM journal_entries").get()!.n,2);
  }finally{sql.close();}
});
