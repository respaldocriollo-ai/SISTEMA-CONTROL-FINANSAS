import assert from "node:assert/strict";
import test from "node:test";
const {dailyPurchases}=await import(new URL("../public/spending-pattern.js",import.meta.url).href);
const {runningTotals}=await import(new URL("../public/calendar-trend.js",import.meta.url).href);

test("scatter counts split payments once, excludes cancellations and rounds average in minor units",()=>{
  const expense={kind:"expense",effectiveDate:"2026-03-01",amountMinor:"201",payments:[{},{}]};
  assert.deepEqual(dailyPurchases([expense,{...expense,amountMinor:"200"},
    {...expense,isReversal:true},{...expense,isReversed:true},{...expense,kind:"income"},
    {...expense,financeOperation:"refund"}]),[{date:expense.effectiveDate,count:2,total:401n,average:201n}]);
  assert.deepEqual(dailyPurchases([]),[]);
});

test("running series preserves precise reversals and gaps and rejects partial data",()=>{
  const dates=["2024-02-26","2024-02-27","2024-02-28","2024-02-29"];
  const days=[{date:dates[0],incomeMinor:"9007199254740993",expenseMinor:"8"},
    {date:dates[2],incomeMinor:"-9007199254740994",expenseMinor:"-8"}];
  const result=runningTotals({days},dates,dates[2]);
  assert.deepEqual(result?.map((row:{income:bigint,expense:bigint})=>[row.income,row.expense]),[[9007199254740993n,8n],[9007199254740993n,8n],[-1n,0n]]);
  for(const invalid of [{days,truncated:true},{days,nextOffset:1},{days:[...days,days[0]]},{days:[{...days[0],date:"2024-03-01"}]}])
    assert.equal(runningTotals(invalid,dates,dates[3]),null);
});
