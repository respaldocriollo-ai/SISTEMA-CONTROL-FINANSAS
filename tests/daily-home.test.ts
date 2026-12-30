import {test} from "node:test";
import assert from "node:assert/strict";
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
