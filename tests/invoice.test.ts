import { test } from "node:test";
import assert from "node:assert/strict";
import {InvoiceInputError,normalizeInvoiceEvent,projectInvoiceBatch,type InvoiceScope} from "../src/integrations/invoice.ts";

const issuer={issuerTaxId:"TEST-001",establishment:"001",pointOfSale:"002",currency:"USD"};
const scope:InvoiceScope={...issuer,enabled:true,familyId:"family",legalEntityId:"holder",
  bookId:"book",connectionId:"external",today:"2024-03-01"};
const common={...issuer,invoiceId:"invoice-A",date:"2024-02-28"};
const invoice={...common,eventId:"issue",kind:"issued",version:1,number:"001-002-0001",
  baseMinor:"10000",taxMinor:"1500",amountMinor:"11500",dueDate:"2024-03-31",fiscalKey:"synthetic-key"};
const paid={...common,eventId:"payment",kind:"paid",version:2,paymentId:"pay-1",amountMinor:"6000",
  lines:[{method:"transfer",amountMinor:"5000"},{method:"cash",amountMinor:"1000"}]};
const credit={...common,eventId:"adjust",kind:"credit",version:3,creditId:"adj-1",
  baseMinor:"5000",taxMinor:"750",amountMinor:"5750"};
const refund={...common,eventId:"return",kind:"refunded",version:4,refundId:"r1",paymentId:"pay-1",
  amountMinor:"250",lines:[{method:"cash",amountMinor:"250"}]};
const voided={...common,eventId:"void",kind:"voided",version:3};
const project=(...events:unknown[])=>projectInvoiceBatch(scope,events).invoices[0];
const rejected=(error:string,...events:unknown[])=>assert.throws(()=>project(...events),
  (e:unknown)=>e instanceof InvoiceInputError && e.code===error && e.message===error);

test("issuer mapping, project and currency come only from a verified scope",()=>{
  for(const field of ["familyId","bookId","legalEntityId","connectionId","enabled","accountId","supplierId",
    "customer","name","description","note","details","webhookSecret","__proto__"]) {
    rejected("UNEXPECTED_FIELD",{...invoice,[field]:"not-accepted"});
  }
  for(const field of ["issuerTaxId","establishment","pointOfSale"]) {
    rejected("ISSUER_SCOPE_MISMATCH",{...invoice,[field]:"unknown"});
  }
  rejected("BOOK_CURRENCY_MISMATCH",{...invoice,currency:"PEN"});
  for(const patch of [{enabled:false},{familyId:""},{legalEntityId:"_/"},{currency:"BAD"},{today:"2023-02-29"}]) {
    assert.throws(()=>normalizeInvoiceEvent({...scope,...patch} as InvoiceScope,invoice),/INVALID_CONNECTOR_SCOPE/);
  }
  const clean=projectInvoiceBatch(scope,[invoice]);
  assert.equal(clean.reviewRequired,true);
  assert.deepEqual(clean.scope,{familyId:"family",bookId:"book",legalEntityId:"holder",connectionId:"external",currency:"USD"});
  assert.deepEqual(Object.keys(clean).sort(),["duplicates","events","invoices","reviewRequired","scope"]);
});

test("only validated minor unit amounts, dates and payment methods pass normalization",()=>{
  for(const amountMinor of ["0","-1","1.50","001","1e2",1000,"1000000000001",null]) {
    rejected("INVALID_AMOUNT",{...invoice,amountMinor});
  }
  rejected("TOTAL_MISMATCH",{...invoice,taxMinor:"1499"});
  rejected("INVALID_DUE_DATE",{...invoice,dueDate:"2024-02-27"});
  rejected("INVALID_EVENT_DATE",{...invoice,date:"2024-02-30"});
  rejected("INVALID_EVENT_DATE",{...invoice,date:"2024-03-02"});
  rejected("INVALID_EXTERNAL_ID",{...invoice,eventId:" identifier "});
  rejected("INVALID_VERSION",{...invoice,version:"1"});
  rejected("INVALID_VERSION",{...paid,version:1});
  rejected("INVALID_PAYMENT_LINES",invoice,{...paid,lines:[]});
  rejected("INVALID_PAYMENT_LINES",invoice,{...paid,lines:Array(11).fill(paid.lines[0])});
  rejected("PAYMENT_TOTAL_MISMATCH",invoice,{...paid,amountMinor:"6001"});
  rejected("INVALID_PAYMENT_METHOD",invoice,{...paid,lines:[{method:"unknown",amountMinor:"6000"}]});
  rejected("INVALID_PAYMENT_METHOD",invoice,{...paid,lines:[paid.lines[0],paid.lines[0]]});
  rejected("UNEXPECTED_FIELD",invoice,{...paid,lines:[{...paid.lines[0],accountId:"other-book"}]});
  for(const currency of ["JPY","USD","KWD","CLF"]) {
    const amountMinor="1000000000000";
    const result=projectInvoiceBatch({...scope,currency},[{...invoice,currency,baseMinor:amountMinor,taxMinor:"0",amountMinor}]);
    assert.equal(result.invoices[0].dueMinor,amountMinor);
  }
});

test("issue, partial mixed collection and final payment keep commercial and cash amounts distinct",()=>{
  const open=project(invoice);
  assert.deepEqual([open.documentStatus,open.settlementStatus,open.dueMinor,open.paidMinor],["issued","pending","11500","0"]);
  const partial=project(invoice,paid);
  assert.deepEqual([partial.settlementStatus,partial.dueMinor,partial.netCollectedMinor,partial.netMinor],
    ["partial","5500","6000","11500"]);
  const final={...paid,version:3,eventId:"paid2",paymentId:"p2",amountMinor:"5500",lines:[{method:"deposit",amountMinor:"5500"}]};
  const settled=project(final,invoice,paid);
  assert.deepEqual([settled.settlementStatus,settled.netMinor,settled.netCollectedMinor,settled.dueMinor],
    ["settled","11500","11500","0"]);
  rejected("PAYMENT_EXCEEDS_DUE",invoice,paid,{...final,amountMinor:"5501",lines:[{method:"cash",amountMinor:"5501"}]});
});

test("provider replays are deterministic, conflicting IDs and missing history require review",()=>{
  const replay={...paid,lines:[...paid.lines].reverse()};
  const result=projectInvoiceBatch(scope,[credit,replay,invoice,paid,invoice]);
  assert.equal(result.duplicates,2);
  assert.deepEqual(result.events.map(e=>e.kind),["issued","paid","credit"]);
  assert.deepEqual(result.invoices,[project(invoice,paid,credit)]);
  assert.equal(paid.lines[0].method,"transfer");
  rejected("MISSING_INVOICE",paid);
  rejected("MISSING_VERSION",invoice,credit);
  rejected("EVENT_ID_CONFLICT",invoice,{...invoice,number:"new"});
  rejected("VERSION_CONFLICT",invoice,{...invoice,eventId:"new"});
  rejected("PAYMENT_ID_CONFLICT",invoice,paid,{...paid,version:3,eventId:"p2"});
  rejected("CREDIT_ID_CONFLICT",invoice,paid,credit,{...credit,version:4,eventId:"c2"});
  rejected("EVENT_BEFORE_ISSUE",invoice,{...paid,date:"2024-02-27"});
  rejected("EVENT_DATE_REGRESSION",invoice,{...paid,date:"2024-02-29"},credit);
  const second={...invoice,invoiceId:"B",eventId:"B-issue"};
  rejected("FISCAL_KEY_CONFLICT",invoice,second);
  rejected("DOCUMENT_NUMBER_CONFLICT",invoice,{...second,fiscalKey:"other"});
  rejected("FISCAL_KEY_CONFLICT",invoice,paid,{...credit,fiscalKey:invoice.fiscalKey});
});

test("credit notes preserve collected money until an actual matching refund",()=>{
  const adjusted=project(invoice,paid,credit);
  assert.deepEqual([adjusted.netBaseMinor,adjusted.netTaxMinor,adjusted.netMinor,adjusted.netCollectedMinor,
    adjusted.refundDueMinor,adjusted.dueMinor,adjusted.settlementStatus],["5000","750","5750","6000","250","0","refund_due"]);
  const returned=project(invoice,paid,credit,refund);
  assert.deepEqual([returned.refundDueMinor,returned.netCollectedMinor,returned.settlementStatus],["0","5750","settled"]);
  rejected("UNKNOWN_PAYMENT",invoice,paid,credit,{...refund,paymentId:"unknown"});
  rejected("REFUND_EXCEEDS_DUE",invoice,paid,credit,{...refund,amountMinor:"251",lines:[{method:"cash",amountMinor:"251"}]});
  rejected("REFUND_ID_CONFLICT",invoice,paid,credit,refund,{...refund,eventId:"other",version:5});
  rejected("CREDIT_EXCEEDS_INVOICE",invoice,paid,{...credit,taxMinor:"1501",amountMinor:"6501"});
  const full=project(invoice,{...credit,version:2,amountMinor:"11500",taxMinor:"1500",baseMinor:"10000"});
  assert.deepEqual([full.documentStatus,full.paidMinor,full.dueMinor],["credited","0","0"]);
});

test("voiding the adjusted document cancels only its residual value and keeps refund outstanding",()=>{
  const cancelled=project(invoice,paid,credit,{...voided,version:4});
  assert.deepEqual([cancelled.documentStatus,cancelled.creditedMinor,cancelled.voidedMinor,cancelled.refundDueMinor],
    ["voided","5750","5750","6000"]);
  const returned=project(invoice,paid,voided,refund);
  assert.equal(returned.refundDueMinor,"5750");
  rejected("INVOICE_VOIDED",invoice,paid,voided,{...credit,version:4});
  rejected("INVOICE_VOIDED",invoice,paid,voided,{...paid,eventId:"new",paymentId:"new",version:4});
  rejected("UNEXPECTED_FIELD",invoice,paid,{...voided,amountMinor:"1"});
  const receipt={...paid,eventId:"p2",paymentId:"other",version:3,amountMinor:"100",lines:[{method:"cash",amountMinor:"100"}]};
  rejected("REFUND_EXCEEDS_DUE",invoice,paid,receipt,{...voided,version:4},{...refund,version:5,paymentId:"other"});
});

test("bounded batches keep invoices isolated, including references across different documents",()=>{
  const events=Array.from({length:100},(_,i)=>[
    {...invoice,invoiceId:"doc"+i,eventId:"issue"+i,number:"invoice-"+i,fiscalKey:"key"+i},
    {...paid,invoiceId:"doc"+i,eventId:"pay"+i,paymentId:"payment-"+i},
  ]).flat().reverse();
  const result=projectInvoiceBatch(scope,events);
  assert.equal(result.invoices.length,100);
  assert.equal(result.invoices.every(i=>i.dueMinor==="5500"),true);
  rejected("INVALID_BATCH_SIZE",...events,invoice);
  rejected("INVALID_BATCH_SIZE");
  const other={...invoice,invoiceId:"foreign",eventId:"different",number:"other",fiscalKey:"other"};
  rejected("UNKNOWN_PAYMENT",invoice,paid,other,{...refund,invoiceId:"foreign",version:2});
});

test("every projection preserves document and settlement identities across partial payments and credits",()=>{
  const levels=[0n,1n,2750n,5750n,11499n,11500n];
  for (const collected of levels) for (const credited of levels) {
    const events:unknown[]=[{...invoice,baseMinor:"11500",taxMinor:"0"}];
    if (collected) events.push({...paid,amountMinor:String(collected),lines:[{method:"cash",amountMinor:String(collected)}]});
    if (credited) events.push({...credit,version:events.length+1,baseMinor:String(credited),taxMinor:"0",amountMinor:String(credited)});
    const verify=()=>{
      const result=project(...events);
      assert.equal(BigInt(result.issuedMinor)-BigInt(result.creditedMinor)-BigInt(result.voidedMinor),BigInt(result.netMinor));
      assert.equal(BigInt(result.paidMinor)-BigInt(result.refundedMinor),BigInt(result.netCollectedMinor));
      assert.equal(BigInt(result.dueMinor)-BigInt(result.refundDueMinor),BigInt(result.netMinor)-BigInt(result.netCollectedMinor));
      assert.equal(BigInt(result.dueMinor)*BigInt(result.refundDueMinor),0n);
      return result;
    };
    verify();
    events.push({...voided,version:events.length+1});
    assert.equal(verify().refundDueMinor,String(collected));
    if (collected) {
      events.push({...refund,version:events.length+1,amountMinor:String(collected),lines:[{method:"deposit",amountMinor:String(collected)}]});
      assert.equal(verify().netCollectedMinor,"0");
    }
  }
});
