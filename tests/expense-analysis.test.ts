import assert from "node:assert/strict";
import {test} from "node:test";
const {smallExpenses,validateProjectReport} = await import("../public/expense-analysis.js" as string);
const range = {from:"2026-01-01",to:"2026-01-31",currency:"USD"};
const row = {id:"a",effectiveDate:range.from,kind:"expense",categoryName:"Bus",
  amountMinor:"100",signedMinor:"100",isReversal:false,payments:[
    {amountMinor:"40",signedMinor:"40"},{amountMinor:"60",signedMinor:"60"}]};
const report = {...range,expenseMinor:"100",incomeMinor:"0",netMinor:"-100",transactions:[row],
  categories:[{name:"Bus",expenseMinor:"100",incomeMinor:"0",netMinor:"-100",entryCount:"1"}]};

test("small expenses count mixed payments once, group categories and deduct dated reversals",()=>{
  const rows = [row,{...row,id:"b"}, {...row,id:"c",kind:"income"},
    {...row,id:"d",amountMinor:"101",signedMinor:"101"},
    {...row,id:"e",categoryName:"Parking",isReversal:true,signedMinor:"-100"}];
  assert.deepEqual(smallExpenses(rows,"100"),{purchases:2,reversals:1,net:100n,
    categories:[["Bus",200n],["Parking",-100n]]});
  assert.equal(smallExpenses(rows,"99").net,0n);
  assert.throws(()=>smallExpenses(rows,"0"),/INVALID_LIMIT/);
});

test("project exports require matching totals, detail, period and split payments",()=>{
  assert.equal(validateProjectReport(report,range),report);
  for (const bad of [{transactions:[{...row,categoryName:"Other"}]},{currency:"PEN"},{to:range.from},{netMinor:"0"},{transactions:[]},
    {transactions:[{...row,payments:[row.payments[0]]}]},{transactions:[{...row,isReversal:true}]},
    {transactions:[{...row,effectiveDate:"2025-12-31"}]}]) {
    assert.throws(()=>validateProjectReport({...report,...bad},range),/INVALID_PROJECT_REPORT/);
  }
});

test("a spending scenario rounds down to the currency unit and leaves records untouched",async()=>{
  const {expenseScenario}=await import("../public/expense-analysis.js" as string);
  assert.deepEqual(expenseScenario("1234","-234",20),{saving:246n,remaining:988n,projected:12n});
  assert.deepEqual(expenseScenario(1n,0n,50),{saving:0n,remaining:1n,projected:0n});
  assert.equal(expenseScenario("123456789123456789","0",100).projected,123456789123456789n);
  assert.equal(expenseScenario("10","-15",0).projected,-15n);
  for(const rate of [-1,101,NaN,0.1]) assert.throws(()=>expenseScenario(10,0,rate));
  assert.throws(()=>expenseScenario(-1,0,10));
});
