#!/usr/bin/env node
// Synthetic, local-only fiscal workpaper validation. This does not contact or
// validate anything with the SRI and must never be treated as an official check.
import assert from "node:assert/strict";
import {fileURLToPath} from "node:url";
import path from "node:path";
import {fixture,adapter} from "../tests/planning-fixture.ts";
import {fiscalWorkpaperRoute} from "../src/fiscal-workpaper.ts";
import {invoiceInboxRoute} from "../src/integrations/invoice-inbox.ts";
import {checkFiscal} from "../public/fiscal-workpaper.js";

export const syntheticRuc="0000000000001";
export const fiscalMonth="2024-02";
const origin="https://fiscal-validation.local";
const fields=["incomeMinor","expenseMinor","netMinor","issuedMinor","creditedMinor","voidedMinor",
  "documentNetMinor","collectedMinor","refundedMinor"];
const settlementMethods=["cash","transfer","deposit","credit_card","debit_card","card","other","unclassified"];
const taxAmounts=["issuedBaseMinor","issuedTaxMinor","creditedBaseMinor","creditedTaxMinor","voidedBaseMinor","voidedTaxMinor"];
const inPeriod=date=>date>="2024-02-01" && date<="2024-02-29";
const sum=(items,select)=>items.reduce((total,item)=>total+select(item),0n);

const projects=[
  {id:"one",name:"Clinic USD",currency:"USD"},
  {id:"two",name:"Bakery USD",currency:"USD"},
  {id:"mx",name:"Workshop MXN",currency:"MXN"},
];
const journalFacts=[
  {bookId:"one",date:"2024-02-01",kind:"income",amount:"20000"},
  {bookId:"one",date:"2024-02-02",kind:"expense",amount:"3000"},
  {bookId:"two",date:"2024-02-03",kind:"income",amount:"8000"},
  {bookId:"two",date:"2024-02-04",kind:"expense",amount:"2000"},
  {bookId:"mx",date:"2024-02-05",kind:"income",amount:"40000"},
  {bookId:"mx",date:"2024-02-06",kind:"expense",amount:"10000"},
];
const event=(invoiceId,eventId,kind,version,date,amount,extra={})=>{
  const result={invoiceId,eventId,kind,version,date,amountMinor:String(amount),establishment:"001",pointOfSale:"001",
    issuerTaxId:syntheticRuc,currency:"USD",...extra};
  if(kind==="voided") delete result.amountMinor;
  return result;
};
const invoiceFacts=[
  event("invoice-old","old-issued","issued",1,"2024-01-15",11500,{number:"001-001-0001",baseMinor:"10000",taxMinor:"1500",dueDate:"2024-02-29"}),
  event("invoice-old","old-paid","paid",2,"2024-02-05",4000,{paymentId:"old-payment",lines:[{method:"transfer",amountMinor:"4000"}]}),
  event("invoice-old","old-credit","credit",3,"2024-02-07",10000,{creditId:"old-credit-id",baseMinor:"9000",taxMinor:"1000"}),
  event("invoice-old","old-refund","refunded",4,"2024-02-08",1000,{paymentId:"old-payment",refundId:"old-refund-id",lines:[{method:"cash",amountMinor:"1000"}]}),
  event("invoice-current","current-issued","issued",1,"2024-02-10",20000,{number:"001-001-0002",baseMinor:"17000",taxMinor:"3000",dueDate:"2024-03-31"}),
  event("invoice-current","current-paid","paid",2,"2024-02-12",7000,{paymentId:"current-payment",lines:[{method:"transfer",amountMinor:"5000"},{method:"cash",amountMinor:"2000"}]}),
  event("invoice-current","current-credit","credit",3,"2024-02-20",3000,{creditId:"current-credit-id",baseMinor:"2500",taxMinor:"500"}),
  event("invoice-void","void-issued","issued",1,"2024-02-21",5000,{number:"001-001-0003",baseMinor:"4000",taxMinor:"1000",dueDate:"2024-03-31"}),
  event("invoice-void","void-cancelled","voided",2,"2024-02-24",0),
];

function independentlyExpected(project){
  const ledger=journalFacts.filter(row=>row.bookId===project.id && inPeriod(row.date));
  const incomeMinor=sum(ledger.filter(row=>row.kind==="income"),row=>BigInt(row.amount));
  const expenseMinor=sum(ledger.filter(row=>row.kind==="expense"),row=>BigInt(row.amount));
  const invoiceRows=(project.id==="one"?invoiceFacts:[]).slice().sort((a,b)=>
    a.invoiceId.localeCompare(b.invoiceId)||a.version-b.version);
  const residual=new Map();
  const docs={invoiceCount:0n,issuedMinor:0n,creditedMinor:0n,voidedMinor:0n,collectedMinor:0n,refundedMinor:0n,
    issuedBaseMinor:0n,issuedTaxMinor:0n,creditedBaseMinor:0n,creditedTaxMinor:0n,voidedBaseMinor:0n,voidedTaxMinor:0n};
  const methods={collectionsByMethod:new Map(settlementMethods.map(method=>[method,0n])),
    refundsByMethod:new Map(settlementMethods.map(method=>[method,0n]))};
  for(const row of invoiceRows){
    const current=residual.get(row.invoiceId)??{amount:0n,base:0n,tax:0n};
    const amount=BigInt(row.amountMinor??"0");
    if(row.kind==="issued"){
      const base=BigInt(row.baseMinor),tax=BigInt(row.taxMinor);
      residual.set(row.invoiceId,{amount:current.amount+amount,base:current.base+base,tax:current.tax+tax});
      if(inPeriod(row.date)){docs.invoiceCount++;docs.issuedMinor+=amount;docs.issuedBaseMinor+=base;docs.issuedTaxMinor+=tax;}
    }else if(row.kind==="credit"){
      const base=BigInt(row.baseMinor),tax=BigInt(row.taxMinor);
      residual.set(row.invoiceId,{amount:current.amount-amount,base:current.base-base,tax:current.tax-tax});
      if(inPeriod(row.date)){docs.creditedMinor+=amount;docs.creditedBaseMinor+=base;docs.creditedTaxMinor+=tax;}
    }else if(row.kind==="voided"){
      if(inPeriod(row.date)){docs.voidedMinor+=current.amount;docs.voidedBaseMinor+=current.base;docs.voidedTaxMinor+=current.tax;}
    }else if(row.kind==="paid" && inPeriod(row.date)){
      docs.collectedMinor+=amount;
      for(const line of row.lines??[]) methods.collectionsByMethod.set(line.method,methods.collectionsByMethod.get(line.method)+BigInt(line.amountMinor));
      if(!row.lines) methods.collectionsByMethod.set("unclassified",methods.collectionsByMethod.get("unclassified")+amount);
    }else if(row.kind==="refunded" && inPeriod(row.date)){
      docs.refundedMinor+=amount;
      for(const line of row.lines??[]) methods.refundsByMethod.set(line.method,methods.refundsByMethod.get(line.method)+BigInt(line.amountMinor));
      if(!row.lines) methods.refundsByMethod.set("unclassified",methods.refundsByMethod.get("unclassified")+amount);
    }
  }
  return {
    bookId:project.id,bookName:project.name,currency:project.currency,archived:false,
    invoiceCount:Number(docs.invoiceCount),
    incomeMinor:String(incomeMinor),expenseMinor:String(expenseMinor),netMinor:String(incomeMinor-expenseMinor),
    issuedMinor:String(docs.issuedMinor),creditedMinor:String(docs.creditedMinor),voidedMinor:String(docs.voidedMinor),
    documentNetMinor:String(docs.issuedMinor-docs.creditedMinor-docs.voidedMinor),
    collectedMinor:String(docs.collectedMinor),refundedMinor:String(docs.refundedMinor),
    collectionsByMethod:settlementMethods.map(method=>({method,amountMinor:String(methods.collectionsByMethod.get(method))})),
    refundsByMethod:settlementMethods.map(method=>({method,amountMinor:String(methods.refundsByMethod.get(method))})),
    taxBreakdown:Object.fromEntries([...taxAmounts.map(key=>[key,String(docs[key])]),
      ["documentBaseNetMinor",String(docs.issuedBaseMinor-docs.creditedBaseMinor-docs.voidedBaseMinor)],
      ["documentTaxNetMinor",String(docs.issuedTaxMinor-docs.creditedTaxMinor-docs.voidedTaxMinor)]]),
  };
}

function independentTotals(projectRows){
  const groups=new Map();
  for(const row of projectRows){
    const current=groups.get(row.currency)??{currency:row.currency,bookCount:0,invoiceCount:0,
      ...Object.fromEntries(fields.map(key=>[key,0n])),
      collectionsByMethod:settlementMethods.map(method=>({method,amountMinor:"0"})),
      refundsByMethod:settlementMethods.map(method=>({method,amountMinor:"0"}))};
    current.bookCount++;
    current.invoiceCount+=row.invoiceCount;
    for(const key of fields) current[key]+=BigInt(row[key]);
    for(const key of ["collectionsByMethod","refundsByMethod"]){
      const amounts=new Map(current[key].map(entry=>[entry.method,BigInt(entry.amountMinor)]));
      for(const entry of row[key]) amounts.set(entry.method,amounts.get(entry.method)+BigInt(entry.amountMinor));
      current[key]=settlementMethods.map(method=>({method,amountMinor:String(amounts.get(method))}));
    }
    if(!current.taxBreakdown) current.taxBreakdown=Object.fromEntries(taxAmounts.map(key=>[key,"0"]));
    for(const key of taxAmounts) current.taxBreakdown[key]=String(BigInt(current.taxBreakdown[key])+BigInt(row.taxBreakdown[key]));
    current.taxBreakdown.documentBaseNetMinor=String(BigInt(current.taxBreakdown.issuedBaseMinor)-BigInt(current.taxBreakdown.creditedBaseMinor)-BigInt(current.taxBreakdown.voidedBaseMinor));
    current.taxBreakdown.documentTaxNetMinor=String(BigInt(current.taxBreakdown.issuedTaxMinor)-BigInt(current.taxBreakdown.creditedTaxMinor)-BigInt(current.taxBreakdown.voidedTaxMinor));
    groups.set(row.currency,current);
  }
  return [...groups.values()].map(row=>Object.fromEntries(Object.entries(row).map(([key,value])=>
    [key,typeof value==="bigint"?String(value):value]))).sort((a,b)=>a.currency.localeCompare(b.currency));
}

async function fixtureState(){
  const {sql}=await fixture();
  const db=adapter(sql);
  sql.exec(`
    INSERT INTO legal_entities(family_id,id,name,country,tax_identifier) VALUES
      ('home','synthetic-ec','Synthetic Ecuador holder','EC','${syntheticRuc}'),
      ('home','malformed-ruc','Malformed placeholder','EC','ABC'),
      ('home','other-ec','Second synthetic holder','EC','0000000000002');
    UPDATE books SET legal_entity_id='synthetic-ec',name=CASE id WHEN 'one' THEN 'Clinic USD' ELSE 'Bakery USD' END
      WHERE family_id='home' AND id IN ('one','two');
    INSERT INTO books(family_id,id,kind,name,currency,time_zone,legal_entity_id) VALUES
      ('home','mx','project','Workshop MXN','MXN','UTC','synthetic-ec');
    INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
      ('home','one','sales-one','Sales','income'),('home','two','cash','Cash','cash'),
      ('home','two','sales-two','Sales','income'),('home','two','costs-two','Costs','expense'),
      ('home','mx','cash','Cash','cash'),('home','mx','sales-mx','Sales','income'),
      ('home','mx','costs-mx','Costs','expense');
  `);
  const add=sql.prepare(`INSERT INTO journal_entries(family_id,book_id,id,actor_id,effective_date,created_at,currency,
    amount_minor,kind,cash_account_id,category_account_id,idempotency_key,request_hash)
    VALUES('home',? ,?,'a',?,1,?,?,?,'cash',?,?, 'synthetic-fiscal-validation')`);
  const accountByBook={one:{income:"sales-one",expense:"expense"},two:{income:"sales-two",expense:"costs-two"},
    mx:{income:"sales-mx",expense:"costs-mx"}};
  for(const [index,row] of journalFacts.entries()) add.run(row.bookId,"validation-"+index,row.date,
    projects.find(project=>project.id===row.bookId).currency,row.amount,row.kind,accountByBook[row.bookId][row.kind],"validation-key-"+index);
  return {sql,db};
}

async function postInvoiceBatch(db,events){
  const body={establishment:"001",pointOfSale:"001",events};
  const call=async(preview,input,key)=>{
    const request=new Request(origin+"/api/v1/books/one/invoice-inbox"+(preview?"/preview":"")+"?familyId=home",{
      method:"POST",headers:{origin,"content-type":"application/json","idempotency-key":key,
        cookie:"__Host-finansas_session="+"a".repeat(64)},body:JSON.stringify(input)});
    const response=await invoiceInboxRoute(request,db,new Headers({"cache-control":"no-store"}));
    assert.ok(response);
    return {status:response.status,body:await response.json()};
  };
  const preview=await call(true,body,"fiscal-validation-preview");
  assert.equal(preview.status,200,JSON.stringify(preview.body));
  const saved=await call(false,{...body,previewHash:preview.body.previewHash},"fiscal-validation-save");
  assert.equal(saved.status,201,JSON.stringify(saved.body));
  return {body,preview,saved,call};
}

async function readFiscal(db,entity="synthetic-ec",month=fiscalMonth){
  const request=new Request(origin+"/api/v1/families/home/legal-entities/"+entity+"/fiscal-workpaper?month="+month,{
    headers:{cookie:"__Host-finansas_session="+"a".repeat(64)}});
  const response=await fiscalWorkpaperRoute(request,db,new Headers({"cache-control":"no-store"}));
  assert.ok(response);
  return {status:response.status,body:await response.json()};
}

function assertExpectedReport(actual,expected){
  assert.equal(actual.month,fiscalMonth);
  assert.equal(actual.holder.id,"synthetic-ec");
  assert.deepEqual(actual.projects.map(row=>row.bookId).sort(),expected.map(row=>row.bookId).sort());
  for(const want of expected){
    const got=actual.projects.find(row=>row.bookId===want.bookId);
    assert.ok(got,"missing project "+want.bookId);
    for(const key of ["currency","bookName","archived","invoiceCount",...fields])
      assert.equal(got[key],want[key],`${want.bookId}.${key}`);
    assert.deepEqual(got.taxBreakdown,want.taxBreakdown,`${want.bookId}.taxBreakdown`);
    assert.deepEqual(got.collectionsByMethod,want.collectionsByMethod,`${want.bookId}.collectionsByMethod`);
    assert.deepEqual(got.refundsByMethod,want.refundsByMethod,`${want.bookId}.refundsByMethod`);
  }
  assert.deepEqual(actual.totals,independentTotals(expected));
}

export async function runFiscalValidation(){
  const {sql,db}=await fixtureState();
  try{
    const anomalies=[];
    const imports=await postInvoiceBatch(db,invoiceFacts);
    const result=await readFiscal(db);
    assert.equal(result.status,200);
    const expected=projects.map(independentlyExpected);
    assertExpectedReport(result.body,expected);
    assert.ok(result.body.warnings.includes("UNVERIFIED_RUC"));
    assert.ok(result.body.warnings.includes("INTERNAL_REVIEW_ONLY"));
    assert.ok(result.body.warnings.includes("INBOX_SEPARATE"));
    assert.ok(result.body.warnings.includes("NON_USD"));
    assert.equal(result.body.totals.find(row=>row.currency==="USD").incomeMinor,"28000");
    assert.equal(result.body.totals.find(row=>row.currency==="USD").expenseMinor,"5000");
    assert.equal(result.body.totals.find(row=>row.currency==="USD").netMinor,"23000");
    assert.equal(result.body.totals.find(row=>row.currency==="USD").issuedMinor,"25000");
    assert.equal(result.body.totals.find(row=>row.currency==="USD").creditedMinor,"13000");
    assert.equal(result.body.totals.find(row=>row.currency==="USD").voidedMinor,"5000");
    assert.equal(result.body.totals.find(row=>row.currency==="USD").documentNetMinor,"7000");
    assert.equal(result.body.totals.find(row=>row.currency==="USD").collectedMinor,"11000");
    assert.equal(result.body.totals.find(row=>row.currency==="USD").refundedMinor,"1000");
    assert.equal(result.body.totals.find(row=>row.currency==="MXN").netMinor,"30000");
    checkFiscal(result.body,{id:"synthetic-ec",country:"EC",taxIdentifier:syntheticRuc},fiscalMonth);

    const damaged=structuredClone(result.body);
    damaged.totals.find(row=>row.currency==="USD").netMinor="23001";
    assert.throws(()=>checkFiscal(damaged,{id:"synthetic-ec",country:"EC",taxIdentifier:syntheticRuc},fiscalMonth),
      /INVALID_WORKPAPER/);
    const beforeJournal=Number(sql.prepare("SELECT COUNT(*) AS n FROM journal_entries").get().n);
    const beforeBatch=Number(sql.prepare("SELECT COUNT(*) AS n FROM invoice_inbox_batches").get().n);
    assert.equal(beforeJournal,6,"document intake must not create journal entries");
    assert.equal(beforeBatch,1,"the whole source history must remain in one receipt batch");

    const invalidIssuer={...imports.body,events:[{...invoiceFacts[0],invoiceId:"bad-issuer",eventId:"bad-issuer-event",
      number:"001-001-0099",fiscalKey:"bad-ruc-key",issuerTaxId:"0000000000002",version:1}]};
    const rejected=await imports.call(true,invalidIssuer,"fiscal-validation-bad-issuer");
    assert.equal(rejected.status,422,"a second synthetic RUC cannot be mixed into this holder's invoice batch");
    assert.ok(!JSON.stringify(rejected.body).includes(syntheticRuc));
    assert.ok(!JSON.stringify(rejected.body).includes("0000000000002"));
    anomalies.push({case:"invoice issuer belongs to a different synthetic RUC",status:rejected.status,code:rejected.body.code});
    const badRuc=await readFiscal(db,"malformed-ruc");
    assert.equal(badRuc.status,422);
    assert.equal(badRuc.body.code,"RUC_REQUIRED");
    assert.equal(badRuc.body.totals,undefined,"invalid RUC format must not produce fiscal totals");
    anomalies.push({case:"registered RUC does not match 13-digit shape",status:badRuc.status,code:badRuc.body.code,
      totalsProduced:badRuc.body.totals!==undefined});

    sql.prepare("UPDATE books SET legal_entity_id='other-ec',legal_entity_changed_by='a',legal_entity_change_reason='Synthetic assignment anomaly' WHERE family_id='home' AND id='one'").run();
    const changedScope=await readFiscal(db);
    assert.equal(changedScope.status,409);
    assert.equal(changedScope.body.code,"FISCAL_SCOPE_CHANGED");
    anomalies.push({case:"project assignment changed after manual invoice intake",status:changedScope.status,code:changedScope.body.code});
    const afterJournal=Number(sql.prepare("SELECT COUNT(*) AS n FROM journal_entries").get().n);
    assert.equal(afterJournal,beforeJournal,"anomaly checks must not mutate accounting records");

    return {
      status:"PASS",scenario:"synthetic internal Ecuador workpaper",month:fiscalMonth,
      taxIdentifier:"synthetic-format-only-not-verified",projects:expected.length,
      currencies:result.body.totals.map(row=>row.currency),
      totals:result.body.totals.map(row=>Object.fromEntries(["currency","bookCount","invoiceCount",...fields,
        "collectionsByMethod","refundsByMethod","taxBreakdown"].map(key=>[key,row[key]]))),
      checks:["independent integer reducer per project and currency","journal/document separation","credit and residual void handling",
        "collection/refund method sums reconciled by currency",
        "document bases and stated taxes reconcile by event date and currency",
        "payment/refund flows by event date","client validator detects tampered totals","wrong issuer RUC rejected without echo",
        "malformed RUC has no totals","reassigned project blocks report","invoice intake does not post journal entries"],
      anomalies,
      officialValidity:"NOT_CHECKED — no SRI call, legal determination, tax calculation, or filing",
    };
  }finally{sql.close();}
}

if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{console.log(JSON.stringify(await runFiscalValidation(),null,2));}
  catch(error){console.error(JSON.stringify({status:"FAIL",message:error instanceof Error?error.message:"unknown error"}));process.exitCode=1;}
}
