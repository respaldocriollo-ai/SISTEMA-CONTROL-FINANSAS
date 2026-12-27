import assert from "node:assert/strict";
import {test} from "node:test";
import {runFiscalYearValidation} from "../scripts/validate-fiscal-year-ecuador.mjs";

test("two synthetic Ecuador RUC scopes reconcile twelve 2024 months and leap-day events independently",async()=>{
  const result=await runFiscalYearValidation();
  assert.equal(result.status,"PASS");
  assert.equal(result.year,2024);
  assert.equal(result.months,12);
  assert.equal(result.leapDay,"2024-02-29");
  assert.deepEqual(result.syntheticRucs,["synthetic-format-only-not-verified-A","synthetic-format-only-not-verified-B"]);
  assert.equal(result.officialValidity,"NOT_CHECKED — synthetic 13-digit values only; no SRI call, legal determination, tax calculation, or filing");
  assert.deepEqual(result.annualReports.map(row=>[row.holder,row.format]),[
    ["holder-a","xlsx"],["holder-a","pdf"],["holder-b","xlsx"],["holder-b","pdf"],
  ]);
  assert.ok(result.annualReports.every(row=>row.bytes>500));
  assert.equal(result.checks.length,8);
});

test("annual reports retain mixed collections, credit notes and currency separation per RUC",async()=>{
  const result=await runFiscalYearValidation();
  const holderA=result.reconciliation.find(row=>row.holder==="holder-a");
  const holderB=result.reconciliation.find(row=>row.holder==="holder-b");
  assert.ok(holderA && holderB);
  const aUsd=holderA.totals.find(row=>row.currency==="USD");
  const aMxn=holderA.totals.find(row=>row.currency==="MXN");
  const bUsd=holderB.totals.find(row=>row.currency==="USD");
  assert.ok(aUsd && aMxn && bUsd);
  assert.deepEqual([aUsd.invoiceCount,aUsd.incomeMinor,aUsd.expenseMinor,aUsd.netMinor,
    aUsd.issuedMinor,aUsd.creditedMinor,aUsd.documentNetMinor,aUsd.collectedMinor],
    [12,"127800","31950","95850","127800","13560","114240","48780"]);
  assert.deepEqual([aMxn.invoiceCount,aMxn.incomeMinor,aMxn.expenseMinor,aMxn.netMinor,
    aMxn.issuedMinor,aMxn.creditedMinor,aMxn.documentNetMinor,aMxn.collectedMinor],
    [12,"307800","61950","245850","367800","61560","306240","120780"]);
  assert.deepEqual([bUsd.invoiceCount,bUsd.incomeMinor,bUsd.expenseMinor,bUsd.netMinor,
    bUsd.issuedMinor,bUsd.creditedMinor,bUsd.documentNetMinor,bUsd.collectedMinor],
    [12,"151800","49950","101850","255600","24780","230820","86340"]);
  assert.notEqual(aUsd.netMinor,aUsd.documentNetMinor,"ledger and document values stay separate");
  assert.equal(holderB.totals.some(row=>row.currency==="MXN"),false,"RUC B cannot inherit RUC A's MXN project");
});
