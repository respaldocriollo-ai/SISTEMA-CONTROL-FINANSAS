import {test} from "node:test";
import assert from "node:assert/strict";
import {fixture} from "./planning-fixture.ts";
const {drawerSnapshot,chartScale,confirmedDay}=await import("../public/daily-home.js" as string);

test("the shared drawer is independent of the operator's own income and expenses",()=>{
  const date="2026-04-11";
  const drawer={date,active:date,accounts:["desk","one","two"],expected:"5000",events:[{action:"open",amount:2500}]};
  assert.deepEqual(drawerSnapshot(drawer,date),{status:"open",opening:2500,cash:"5000"});
  const payment={countsVisit:true,countsMoney:true,kind:"income",amountMinor:"3000",payments:[{},{}]};
  const data=confirmedDay({rows:[
    payment,{...payment,countsVisit:false,countsMoney:false,status:"refunded"},
    {countsVisit:false,countsMoney:true,kind:"expense",amountMinor:"500"},
    {countsVisit:true,countsMoney:false,amountMinor:"0",kind:"free"}
  ],nextCursor:null});
  assert.equal(data.visits,2);
  assert.equal(data.income,3000n);
  assert.equal(data.expense,500n);
  assert.equal(data.partial,false);
  assert.equal(confirmedDay({rows:[payment],nextCursor:"older"}).partial,true);
  assert.deepEqual(drawerSnapshot({...drawer,active:null,changed:true,
    events:[...drawer.events,{action:"close",amount:4800}]},date),{status:"closed",opening:2500,cash:4800,changed:true});
});

test("no guessed cash amounts before opening, outside permissions or with a prior shift",()=>{
  const date="2026-04-11", drawer={date,accounts:["desk"],expected:"9999",events:[]};
  assert.deepEqual(drawerSnapshot({...drawer,restricted:true},date),{status:"restricted"});
  assert.deepEqual(drawerSnapshot({...drawer,active:"2026-04-10"},date),{status:"prior"});
  assert.deepEqual(drawerSnapshot({...drawer,accounts:[]},date),{status:"setup"});
  assert.deepEqual(drawerSnapshot(drawer,date),{status:"ready"});
  assert.deepEqual(drawerSnapshot({},date),{status:"unknown"});
  assert.deepEqual(drawerSnapshot({...drawer,active:date,events:[{action:"open",amount:0}]},date),{status:"open",opening:0,cash:"9999"});
});

test("daily chart compares exact minor units and does not misrepresent a negative adjustment",()=>{
  assert.equal(chartScale(3000n,500n),4000n);
  assert.equal(chartScale(0n,0n),0n);
  assert.equal(chartScale(-500n,4000n),null);
  for(const amount of [1n,9n,800000000000000025n]){
    const max=chartScale(amount,0n);
    assert.ok(max>=amount);
    assert.equal(max%4n,0n);
  }
});


test("journal authors are only identified to the managers of the selected family",async()=>{
  const {sql,call}=await fixture();
  try{
    const body={currency:"USD",kind:"expense",amountMinor:"450",effectiveDate:"2024-02-28",
      lateReason:"Historical posting",cashAccountId:"cash",categoryAccountId:"expense",note:"Turno A-042"};
    assert.equal((await call("entries","POST",body)).status,201);
    const path="entries?from=2024-02-28&to=2024-02-28";
    const current=async(user:string)=>(await call(path,"GET",undefined,user)).body.entries[0];
    assert.equal((await current("a")).recordedBy,"Owner");
    const reader=await current("b");
    assert.equal(reader.note,body.note);
    assert.equal("recordedBy" in reader,false);
    assert.equal("actorId" in reader,false);
    assert.equal((await call(path,"GET",undefined,"c")).status,404);
    sql.exec("INSERT INTO cashier_grants VALUES ('g','home','one','c','a',1,NULL)");
    assert.equal((await call(path,"GET",undefined,"c")).status,404);
    sql.exec("UPDATE family_memberships SET role='administrator' WHERE user_id='b' AND family_id='home'");
    assert.equal((await current("b")).recordedBy,"Owner");
  }finally{sql.close();}
});
