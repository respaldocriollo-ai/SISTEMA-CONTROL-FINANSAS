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
  assert.equal(result.checks.length,9);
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
    aUsd.issuedMinor,aUsd.creditedMinor,aUsd.voidedMinor,aUsd.documentNetMinor,aUsd.collectedMinor,aUsd.refundedMinor],
    [12,"127800","31950","95850","127800","13560","9960","104280","48780","412"]);
  assert.deepEqual(aUsd.taxBreakdown,{issuedBaseMinor:"115800",issuedTaxMinor:"12000",creditedBaseMinor:"12360",creditedTaxMinor:"1200",
    voidedBaseMinor:"9060",voidedTaxMinor:"900",documentBaseNetMinor:"94380",documentTaxNetMinor:"9900"});
  assert.deepEqual([aMxn.invoiceCount,aMxn.incomeMinor,aMxn.expenseMinor,aMxn.netMinor,
    aMxn.issuedMinor,aMxn.creditedMinor,aMxn.voidedMinor,aMxn.documentNetMinor,aMxn.collectedMinor,aMxn.refundedMinor],
    [12,"307800","61950","245850","367800","61560","25960","280280","120780","1012"]);
  assert.deepEqual(aMxn.taxBreakdown,{issuedBaseMinor:"331800",issuedTaxMinor:"36000",creditedBaseMinor:"55560",creditedTaxMinor:"6000",
    voidedBaseMinor:"23460",voidedTaxMinor:"2500",documentBaseNetMinor:"252780",documentTaxNetMinor:"27500"});
  assert.deepEqual([bUsd.invoiceCount,bUsd.incomeMinor,bUsd.expenseMinor,bUsd.netMinor,
    bUsd.issuedMinor,bUsd.creditedMinor,bUsd.voidedMinor,bUsd.documentNetMinor,bUsd.collectedMinor,bUsd.refundedMinor],
    [12,"151800","49950","101850","255600","24780","20280","210540","86340","736"]);
  assert.deepEqual(bUsd.taxBreakdown,{issuedBaseMinor:"231600",issuedTaxMinor:"24000",creditedBaseMinor:"22380",creditedTaxMinor:"2400",
    voidedBaseMinor:"18480",voidedTaxMinor:"1800",documentBaseNetMinor:"190740",documentTaxNetMinor:"19800"});
  assert.deepEqual(aUsd.collectionsByMethod.map(row=>[row.method,row.amountMinor]).slice(0,2),[["cash","12192"],["transfer","36588"]]);
  assert.deepEqual(aUsd.refundsByMethod.map(row=>[row.method,row.amountMinor]).slice(0,2),[["cash","103"],["transfer","309"]]);
  assert.notEqual(aUsd.netMinor,aUsd.documentNetMinor,"ledger and document values stay separate");
  assert.equal(holderB.totals.some(row=>row.currency==="MXN"),false,"RUC B cannot inherit RUC A's MXN project");
});
