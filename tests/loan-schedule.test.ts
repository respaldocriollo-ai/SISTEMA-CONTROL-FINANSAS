import assert from "node:assert/strict";
import {test} from "node:test";
import {currencyCatalog} from "../src/currency.ts";
const {loanSchedule}=await import("../public/loan-schedule-model.js" as string);
const base=Object.freeze({currency:"USD",principalMinor:"100000",annualRate:"12",months:12,
  firstDueDate:"2024-01-31",method:"fixed_payment",feeMinor:"25"});
test("annuity at one percent monthly and civil dates with a leap February",()=>{
  const result=loanSchedule(base);
  assert.equal(result.totalInterestMinor,"6619");
  assert.equal(result.totalFeeMinor,"300");
  assert.equal(result.totalPaymentMinor,"106919");
  assert.equal(result.rows[0].interestMinor,"1000");
  assert.equal(result.rows[0].principalMinor,"7885");
  assert.equal(result.rows[1].dueDate,"2024-02-29");
  assert.equal(result.rows[2].dueDate,"2024-03-31");
  for(const row of result.rows.slice(0,-1)) assert.equal(row.paymentMinor,"8910");
  assert.equal(result.rows.at(-1).paymentMinor,"8909");
  assert.equal(result.rows.at(-1).balanceMinor,"0");
  assert.deepEqual(loanSchedule(base),result);
});
test("constant principal distributes cents, optional fee is never capitalized, ties round up",()=>{
  const result=loanSchedule({...base,method:"fixed_principal"});
  assert.equal(result.totalInterestMinor,"6500");
  assert.equal(result.totalPaymentMinor,"106800");
  assert.equal(result.rows[1].principalMinor,"8334");
  const single=loanSchedule({...base,principalMinor:"50",months:1,feeMinor:undefined});
  assert.equal(single.totalPaymentMinor,"51");
  const zero=loanSchedule({...base,annualRate:"0",months:3});
  assert.equal(zero.rows[2].principalMinor,"33334");
  assert.equal(zero.totalInterestMinor,"0");
});
test("exact minor units across catalog and long terms",()=>{
  for(const {code} of currencyCatalog){
    const s=loanSchedule({...base,currency:code,annualRate:"0,1234",principalMinor:"1000000000000"});
    const result=s.rows.reduce((sum:bigint,row:{paymentMinor:string})=>sum+BigInt(row.paymentMinor),0n);
    assert.equal(String(result),s.totalPaymentMinor);
    assert.equal(s.rows.at(-1).balanceMinor,"0");
  }
  const max=loanSchedule({...base,months:600,method:"fixed_principal",annualRate:"100",principalMinor:"1000000000000"});
  assert.equal(max.rows.at(-1).dueDate,"2073-12-31");
  assert.equal(max.rows.at(-1).balanceMinor,"0");
});
test("unsafe boundaries and non-amortizing schedules fail before producing a table",()=>{
  for(const invalid of [{months:0},{months:2.5},{months:601},{currency:"XYZ"},{method:"flat"},
    {firstDueDate:"2025-02-29"},{firstDueDate:"9999-12-01"},{principalMinor:"0"},{principalMinor:"1000000000001"},
    {annualRate:"100.0001"},{annualRate:"1.00001"},{annualRate:"-1"},{annualRate:12},{feeMinor:"1.50"},{extra:true}])
    assert.throws(()=>loanSchedule({...base,...invalid}),RangeError);
  assert.throws(()=>loanSchedule({...base,principalMinor:"11"}),/INSUFFICIENT_PRECISION/);
});
