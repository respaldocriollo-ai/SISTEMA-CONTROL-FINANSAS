import {test} from "node:test";
import assert from "node:assert/strict";
const {previousPeriod, analyzeFlow, validateSummary} = await import("../public/monitor.js" as string);
const range = {from:"2024-03-01", to:"2024-03-31"};
const row = {currency:"USD", bookCount:1, incomeMinor:"100", expenseMinor:"150", netMinor:"-50"};

test("monitor uses the preceding inclusive period across leap years and year boundaries", () => {
  assert.deepEqual(previousPeriod(range), {from:"2024-01-30", to:"2024-02-29"});
  assert.deepEqual(previousPeriod({from:"2026-01-01", to:"2026-01-01"}), {from:"2025-12-31", to:"2025-12-31"});
  assert.equal(previousPeriod({from:"0001-01-01", to:"0001-01-01"}), null);
});

test("monitor keeps exact integer flows and compares like currencies only", () => {
  assert.deepEqual(analyzeFlow(row, {...row, expenseMinor:"90"}), {status:"deficit",net:"-50",expenseChange:"60"});
  for (const other of [undefined, {...row, currency:"PEN"}, {...row, bookCount:2},
    {...row, incomeMinor:"0",expenseMinor:"0"}, {...row, expenseMinor:"-1"}]) {
    assert.equal(analyzeFlow(row,other).expenseChange,null);
  }
  assert.equal(analyzeFlow({...row, incomeMinor:"9007199254740993"}).net,"9007199254740843");
  assert.equal(analyzeFlow({...row, incomeMinor:"150"}).status,"balanced");
  assert.equal(analyzeFlow({...row, incomeMinor:"0"}).status,"deficit");
  assert.equal(analyzeFlow({...row, expenseMinor:"-1"}).status,"adjustments");
  assert.equal(analyzeFlow({...row, incomeMinor:"0",expenseMinor:"0"}).status,"empty");
});

test("summary rejects incorrect totals, repeated currencies and non-integer money", () => {
  for (const totals of [[], [row,row], [{...row, netMinor:"50"}], [{...row, incomeMinor:100}],
    [{...row, incomeMinor:"1.00"}], [{...row, currency:"usd"}]]) {
    assert.throws(() => validateSummary({...range, totals}, range), /INVALID_SUMMARY/);
  }
  const report = {...range, totals:[row,{...row,currency:"PEN"}]};
  assert.equal(validateSummary(report,range),report);
});

test("concentration is checked against the same currency and exact 80% threshold", () => {
  const data = {...range, totals:[{...row,bookCount:2}]};
  const source = {currency:"USD",source:"Proyecto",incomeMinor:"80"};
  assert.doesNotThrow(()=>validateSummary({...data,concentration:[source]},range));
  for (const concentration of [[source,source],[{...source,currency:"PEN"}],
    [{...source,incomeMinor:"79"}],[{...source,incomeMinor:"101"}]]) {
    assert.throws(()=>validateSummary({...data,concentration},range),/INVALID_SUMMARY/);
  }
});
