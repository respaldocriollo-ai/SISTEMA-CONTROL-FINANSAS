import assert from "node:assert/strict";
import {test} from "node:test";
import {runFiscalValidation} from "../scripts/validate-fiscal-ecuador.mjs";

test("synthetic Ecuador report independently reconciles USD and MXN by RUC without combining document and journal totals",async()=>{
  const result=await runFiscalValidation();
  assert.equal(result.status,"PASS");
  assert.equal(result.month,"2024-02");
  assert.equal(result.projects,3);
  assert.deepEqual(result.currencies,["MXN","USD"]);
  assert.equal(result.officialValidity,"NOT_CHECKED — no SRI call, legal determination, tax calculation, or filing");
  const mxn=result.totals.find(row=>row.currency==="MXN");
  const usd=result.totals.find(row=>row.currency==="USD");
  assert.ok(mxn && usd);
  assert.deepEqual([mxn.bookCount,mxn.incomeMinor,mxn.expenseMinor,mxn.netMinor],
    [1,"40000","10000","30000"]);
  assert.deepEqual([usd.bookCount,usd.invoiceCount,usd.incomeMinor,usd.expenseMinor,usd.netMinor],
    [2,2,"28000","5000","23000"]);
  assert.deepEqual([usd.issuedMinor,usd.creditedMinor,usd.voidedMinor,usd.documentNetMinor,usd.collectedMinor,usd.refundedMinor],
    ["25000","13000","5000","7000","11000","1000"]);
  assert.deepEqual(usd.taxBreakdown,{issuedBaseMinor:"21000",issuedTaxMinor:"4000",creditedBaseMinor:"11500",creditedTaxMinor:"1500",
    voidedBaseMinor:"4000",voidedTaxMinor:"1000",documentBaseNetMinor:"5500",documentTaxNetMinor:"1500"});
  assert.notEqual(usd.netMinor,usd.documentNetMinor,"journal result and net documents must remain separate measures");
  assert.equal(result.checks.length,11);
  assert.ok(result.checks.includes("collection/refund method sums reconciled by currency"));
  assert.ok(result.checks.includes("document bases and stated taxes reconcile by event date and currency"));
});

test("anomalous RUC, mixed issuer and reassigned project all block unsafe totals",async()=>{
  const result=await runFiscalValidation();
  assert.deepEqual(result.anomalies.map(item=>[item.case,item.status,item.code]),[
    ["invoice issuer belongs to a different synthetic RUC",422,"ISSUER_SCOPE_MISMATCH"],
    ["registered RUC does not match 13-digit shape",422,"RUC_REQUIRED"],
    ["project assignment changed after manual invoice intake",409,"FISCAL_SCOPE_CHANGED"],
  ]);
  assert.equal(result.anomalies[1].totalsProduced,false);
});
