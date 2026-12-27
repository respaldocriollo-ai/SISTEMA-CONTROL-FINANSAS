import assert from "node:assert/strict";
import {test} from "node:test";
import {fixture} from "./planning-fixture.ts";

const report="trial-balance?from=2024-02-01&to=2024-02-29";
const expense={currency:"USD",kind:"expense",amountMinor:"1000",effectiveDate:"2024-01-31",
  lateReason:"Historical posting",cashAccountId:"cash",categoryAccountId:"expense",note:"Goods"};

test("trial balance separates opening, mixed payment, transfers, archived categories and closing",async()=>{
  const {sql,call}=await fixture();
  try{
    sql.exec("INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES('home','one','bank','Bank','cash')");
    assert.equal((await call("entries","POST",expense)).status,201);
    const mixed={...expense,effectiveDate:"2024-02-01",payments:[
      {method:"cash",amountMinor:"400",accountId:"cash"},{method:"deposit",amountMinor:"600",accountId:"bank"}]};
    assert.equal((await call("entries","POST",mixed,"a","mix")).status,201);
    assert.equal((await call("transfers","POST",{currency:"USD",amountMinor:"50",effectiveDate:"2024-02-29",
      fromAccountId:"bank",toAccountId:"cash",lateReason:"Historical posting"})).status,201);
    assert.equal((await call("entries","POST",{...expense,effectiveDate:"2024-03-01"},"a","march")).status,201);
    sql.exec("UPDATE ledger_accounts SET archived_at=100 WHERE id='expense'");
    const res=await call(report,"GET",undefined,"b");
    assert.equal(res.status,200);
    assert.equal(res.body.postingCount,7);
    assert.deepEqual(res.body.totals,{openingMinor:"0",debitMinor:"1050",creditMinor:"1050",closingDebitMinor:"2000",closingCreditMinor:"2000"});
    const rows=Object.fromEntries(res.body.rows.map((row:{id:string})=>[row.id,row]));
    assert.equal(rows.cash.openingMinor,"-1000");
    assert.equal(rows.cash.closingCreditMinor,"1350");
    assert.equal(rows.bank.closingCreditMinor,"650");
    assert.equal(rows.expense.archived,true);
    assert.equal(rows.expense.closingDebitMinor,"2000");
    assert.equal((await call(report,"GET",undefined,"a","k","two")).body.rows.length,0);
  }finally{sql.close();}
});
test("trial balance rejects unauthorized readers, cashiers, bad periods and missing lines",async()=>{
  const {sql,call}=await fixture();
  try {
    sql.exec("INSERT INTO cashier_grants VALUES ('g','home','one','c','a',1,NULL)");
    assert.equal((await call(report,"GET",undefined,"c")).status,404);
    assert.equal((await call(report,"GET",undefined,"x")).status,401);
    assert.equal((await call(report,"POST",{})).status,405);
    for(const end of ["2023-12-31","2024-02-30","2025-02-01"]) assert.equal((await call(report.replace("2024-02-29",end))).status,400);
    assert.equal((await call("entries","POST",expense)).status,201);
    sql.exec("DROP VIEW book_postings_v2; CREATE VIEW book_postings_v2 AS SELECT family_id,book_id,'ledger:'||cash_account_id account_id,effective_date,amount_minor,'credit' side FROM journal_entries");
    assert.equal((await call(report)).body.code,"TRIAL_IMBALANCE");
  } finally {sql.close();}
});

test("trial exports refuse altered lines, duplicate accounts and inconsistent totals",async()=>{
  const {sql,call}=await fixture();
  try{
    const {checkTrial,trialFile}=await import("../public/trial-balance.js" as string);
    await call("entries","POST",expense);
    const data=(await call(report)).body;
    checkTrial(data);
    assert.equal(trialFile(data,"es","pdf").type,"application/pdf");
    assert.ok(trialFile(data,"en","xlsx").size>1000);
    const corrupt=structuredClone(data);
    corrupt.rows[0].closingDebitMinor="1";
    assert.throws(()=>checkTrial(corrupt),/TRIAL_IMBALANCE/);
    assert.throws(()=>checkTrial({...data,rows:[...data.rows,...data.rows]}),/TRIAL_IMBALANCE/);
    data.totals.creditMinor="1";
    assert.throws(()=>trialFile(data,"es","xlsx"),/TRIAL_IMBALANCE/);
  } finally{sql.close();}
});

test("trial query scopes each posting branch by family, book and end date before aggregation",async()=>{
  const {trial}=await import("../src/trial-balance.ts");
  const {sql}=await fixture();
  try {
    const plan=sql.prepare("EXPLAIN QUERY PLAN "+trial).all("a","home","one","home","one","2024-02-29",
      "2024-02-01","2024-02-01","2024-02-01").map(r=>String(r.detail));
    assert.ok(!plan.includes("MATERIALIZE book_postings_v2"));
    for(const [index,expected] of [["journal_by_date",2],["journal_transfers_by_date",2],["finance_by_date",1]] as const){
      const searches=plan.filter(line=>line.includes(index) && line.includes("family_id=? AND book_id=? AND effective_date<"));
      assert.equal(searches.length,expected,index);
    }
  } finally { sql.close(); }
});
