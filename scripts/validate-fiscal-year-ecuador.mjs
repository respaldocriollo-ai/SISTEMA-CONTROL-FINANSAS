#!/usr/bin/env node
// Synthetic local annual validation. No SRI access, tax calculation, or filing.
import assert from "node:assert/strict";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {fixture,adapter} from "../tests/planning-fixture.ts";
import {fiscalWorkpaperRoute} from "../src/fiscal-workpaper.ts";
import {invoiceInboxRoute} from "../src/integrations/invoice-inbox.ts";
import {checkFiscal} from "../public/fiscal-workpaper.js";
import {fiscalMonths,fiscalPeriodFile,groupFiscalPeriod} from "../public/fiscal-period.js";
import {decimalAmount} from "../public/report-export.js";

export const validationYear=2024;
export const syntheticRucA="0000000000001";
export const syntheticRucB="0000000000002";
const origin="https://fiscal-year-validation.local";
const period="year";
const fields=["incomeMinor","expenseMinor","netMinor","issuedMinor","creditedMinor","voidedMinor",
  "documentNetMinor","collectedMinor","refundedMinor"];
const taxAmounts=["issuedBaseMinor","issuedTaxMinor","creditedBaseMinor","creditedTaxMinor","voidedBaseMinor","voidedTaxMinor"];
const settlementMethods=["cash","transfer","deposit","credit_card","debit_card","card","other","unclassified"];
const monthName=number=>String(number).padStart(2,"0");
const months=Array.from({length:12},(_,index)=>`2024-${monthName(index+1)}`);
const lastDay=month=>new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),0)).getUTCDate();
const dateIn=(month,day)=>`${month}-${String(day).padStart(2,"0")}`;
const sum=(rows,selector)=>rows.reduce((total,row)=>total+selector(row),0n);
const projects=[
  {id:"one",name:"Holder A USD project",currency:"USD",holderId:"holder-a",ruc:syntheticRucA,
    establishment:"001",pointOfSale:"001",incomeBase:10000,expenseBase:2500,issueBase:10000,issueStep:100,
    paidBase:4000,paidStep:10,creditBase:1000,creditStep:20,taxMinor:1000,creditTaxMinor:100},
  {id:"mx",name:"Holder A MXN project",currency:"MXN",holderId:"holder-a",ruc:syntheticRucA,
    establishment:"002",pointOfSale:"001",incomeBase:25000,expenseBase:5000,issueBase:30000,issueStep:100,
    paidBase:10000,paidStep:10,creditBase:5000,creditStep:20,taxMinor:3000,creditTaxMinor:500},
  {id:"two",name:"Holder B USD project",currency:"USD",holderId:"holder-b",ruc:syntheticRucB,
    establishment:"003",pointOfSale:"001",incomeBase:12000,expenseBase:4000,issueBase:20000,issueStep:200,
    paidBase:7000,paidStep:30,creditBase:2000,creditStep:10,taxMinor:2000,creditTaxMinor:200},
];
const holders=[
  {id:"holder-a",name:"Synthetic holder A",country:"EC",taxIdentifier:syntheticRucA,archived:false},
  {id:"holder-b",name:"Synthetic holder B",country:"EC",taxIdentifier:syntheticRucB,archived:false},
];

function buildFacts(){
  const journal=[],documents=[];
  for(const project of projects){
    for(let index=0;index<12;index++){
      const month=months[index],monthNo=index+1;
      const journalDate=monthNo===2?"2024-02-29":dateIn(month,15);
      journal.push({bookId:project.id,month,currency:project.currency,kind:"income",
        amountMinor:String(project.incomeBase+monthNo*100),date:journalDate});
      journal.push({bookId:project.id,month,currency:project.currency,kind:"expense",
        amountMinor:String(project.expenseBase+monthNo*25),date:journalDate});

      const amount=project.issueBase+monthNo*project.issueStep;
      const payment=project.paidBase+monthNo*project.paidStep;
      const credit=project.creditBase+monthNo*project.creditStep;
      const cash=Math.floor(payment/4),transfer=payment-cash;
      const invoiceId=`${project.id}-invoice-${month}`;
      const issueDate=dateIn(month,10),paidDate=dateIn(month,18);
      const creditDate=monthNo===2?"2024-02-29":dateIn(month,25);
      const common={invoiceId,establishment:project.establishment,pointOfSale:project.pointOfSale,
        issuerTaxId:project.ruc,currency:project.currency};
      const issue={...common,eventId:`${invoiceId}-issued`,kind:"issued",version:1,date:issueDate,
        number:`${project.establishment}-${project.pointOfSale}-${String(monthNo).padStart(9,"0")}`,
        baseMinor:String(amount-project.taxMinor),taxMinor:String(project.taxMinor),amountMinor:String(amount),
        dueDate:dateIn(month,lastDay(month))};
      const paid={...common,eventId:`${invoiceId}-paid`,kind:"paid",version:2,date:paidDate,
        paymentId:`${invoiceId}-payment`,amountMinor:String(payment),
        lines:[{method:"cash",amountMinor:String(cash)},{method:"transfer",amountMinor:String(transfer)}]};
      const creditEvent={...common,eventId:`${invoiceId}-credit`,kind:"credit",version:3,date:creditDate,
        creditId:`${invoiceId}-credit-note`,baseMinor:String(credit-project.creditTaxMinor),
        taxMinor:String(project.creditTaxMinor),amountMinor:String(credit)};
      const rows=[{bookId:project.id,month,kind:"issued",amountMinor:String(amount),date:issueDate,event:issue},
        {bookId:project.id,month,kind:"paid",amountMinor:String(payment),date:paidDate,event:paid},
        {bookId:project.id,month,kind:"credit",amountMinor:String(credit),date:creditDate,event:creditEvent}];
      if(monthNo===12){
        const refund=Math.floor(payment/10),refundCash=Math.floor(refund/4),refundTransfer=refund-refundCash;
        const voided={...common,eventId:`${invoiceId}-voided`,kind:"voided",version:4,date:dateIn(month,26)};
        const refunded={...common,eventId:`${invoiceId}-refunded`,kind:"refunded",version:5,date:dateIn(month,27),
          paymentId:`${invoiceId}-payment`,refundId:`${invoiceId}-refund-note`,amountMinor:String(refund),
          lines:[{method:"cash",amountMinor:String(refundCash)},{method:"transfer",amountMinor:String(refundTransfer)}]};
        rows.push({bookId:project.id,month,kind:"voided",amountMinor:String(amount-credit),baseMinor:String(amount-project.taxMinor-(credit-project.creditTaxMinor)),
            taxMinor:String(project.taxMinor-project.creditTaxMinor),date:dateIn(month,26),event:voided},
          {bookId:project.id,month,kind:"refunded",amountMinor:String(refund),date:dateIn(month,27),event:refunded});
      }
      rows.push({bookId:project.id,month,kind:"tender-check",amountMinor:String(cash+transfer),date:paidDate,
        cashMinor:String(cash),transferMinor:String(transfer)});
      documents.push(...rows);
    }
  }
  return {journal,documents};
}

const facts=buildFacts();

function independentMonthly(project,month){
  const journal=facts.journal.filter(row=>row.bookId===project.id && row.month===month);
  const documents=facts.documents.filter(row=>row.bookId===project.id && row.month===month && row.kind!=="tender-check");
  const incomeMinor=sum(journal.filter(row=>row.kind==="income"),row=>BigInt(row.amountMinor));
  const expenseMinor=sum(journal.filter(row=>row.kind==="expense"),row=>BigInt(row.amountMinor));
  const invoiceCount=documents.filter(row=>row.kind==="issued").length;
  const issuedMinor=sum(documents.filter(row=>row.kind==="issued"),row=>BigInt(row.amountMinor));
  const creditedMinor=sum(documents.filter(row=>row.kind==="credit"),row=>BigInt(row.amountMinor));
  const voidedMinor=sum(documents.filter(row=>row.kind==="voided"),row=>BigInt(row.amountMinor));
  const collectedMinor=sum(documents.filter(row=>row.kind==="paid"),row=>BigInt(row.amountMinor));
  const refundedMinor=sum(documents.filter(row=>row.kind==="refunded"),row=>BigInt(row.amountMinor));
  const issuedBaseMinor=sum(documents.filter(row=>row.kind==="issued"),row=>BigInt(row.event.baseMinor));
  const issuedTaxMinor=sum(documents.filter(row=>row.kind==="issued"),row=>BigInt(row.event.taxMinor));
  const creditedBaseMinor=sum(documents.filter(row=>row.kind==="credit"),row=>BigInt(row.event.baseMinor));
  const creditedTaxMinor=sum(documents.filter(row=>row.kind==="credit"),row=>BigInt(row.event.taxMinor));
  const voidedBaseMinor=sum(documents.filter(row=>row.kind==="voided"),row=>BigInt(row.baseMinor));
  const voidedTaxMinor=sum(documents.filter(row=>row.kind==="voided"),row=>BigInt(row.taxMinor));
  const methodTotal=(kind,method)=>sum(documents.filter(row=>row.kind===kind && row.event?.lines),row=>
    row.event.lines.filter(line=>line.method===method).reduce((total,line)=>total+BigInt(line.amountMinor),0n));
  const collectionsByMethod=settlementMethods.map(method=>({method,amountMinor:String(methodTotal("paid",method))}));
  const refundsByMethod=settlementMethods.map(method=>({method,amountMinor:String(methodTotal("refunded",method))}));
  return {bookId:project.id,bookName:project.name,currency:project.currency,archived:false,invoiceCount,
    incomeMinor:String(incomeMinor),expenseMinor:String(expenseMinor),netMinor:String(incomeMinor-expenseMinor),
    issuedMinor:String(issuedMinor),creditedMinor:String(creditedMinor),voidedMinor:String(voidedMinor),
    documentNetMinor:String(issuedMinor-creditedMinor-voidedMinor),collectedMinor:String(collectedMinor),refundedMinor:String(refundedMinor),
    collectionsByMethod,refundsByMethod,taxBreakdown:Object.fromEntries([
      ...[["issuedBaseMinor",issuedBaseMinor],["issuedTaxMinor",issuedTaxMinor],["creditedBaseMinor",creditedBaseMinor],
        ["creditedTaxMinor",creditedTaxMinor],["voidedBaseMinor",voidedBaseMinor],["voidedTaxMinor",voidedTaxMinor]].map(([key,value])=>[key,String(value)]),
      ["documentBaseNetMinor",String(issuedBaseMinor-creditedBaseMinor-voidedBaseMinor)],
      ["documentTaxNetMinor",String(issuedTaxMinor-creditedTaxMinor-voidedTaxMinor)]] )};
}

function independentAnnual(projectRows){
  const totals=new Map();
  for(const project of projectRows){
    const row=totals.get(project.currency)??{currency:project.currency,bookCount:0,invoiceCount:0,
      ...Object.fromEntries(fields.map(key=>[key,0n])),
      collectionsByMethod:settlementMethods.map(method=>({method,amountMinor:"0"})),
      refundsByMethod:settlementMethods.map(method=>({method,amountMinor:"0"}))};
    row.bookCount++;
    row.invoiceCount+=project.invoiceCount;
    for(const key of fields) row[key]+=BigInt(project[key]);
    for(const key of ["collectionsByMethod","refundsByMethod"]){
      const amounts=new Map(row[key].map(entry=>[entry.method,BigInt(entry.amountMinor)]));
      for(const entry of project[key]) amounts.set(entry.method,(amounts.get(entry.method)??0n)+BigInt(entry.amountMinor));
      row[key]=settlementMethods.map(method=>({method,amountMinor:amounts.get(method).toString()}));
    }
    if(!row.taxBreakdown) row.taxBreakdown=Object.fromEntries(taxAmounts.map(key=>[key,"0"]));
    for(const key of taxAmounts) row.taxBreakdown[key]=String(BigInt(row.taxBreakdown[key])+BigInt(project.taxBreakdown[key]));
    row.taxBreakdown.documentBaseNetMinor=String(BigInt(row.taxBreakdown.issuedBaseMinor)-BigInt(row.taxBreakdown.creditedBaseMinor)-BigInt(row.taxBreakdown.voidedBaseMinor));
    row.taxBreakdown.documentTaxNetMinor=String(BigInt(row.taxBreakdown.issuedTaxMinor)-BigInt(row.taxBreakdown.creditedTaxMinor)-BigInt(row.taxBreakdown.voidedTaxMinor));
    totals.set(project.currency,row);
  }
  return [...totals.values()].map(row=>Object.fromEntries(Object.entries(row).map(([key,value])=>
    [key,typeof value==="bigint"?String(value):value]))).sort((a,b)=>a.currency.localeCompare(b.currency));
}

async function localDb(){
  const {sql}=await fixture();
  const db=adapter(sql);
  sql.exec(`
    INSERT INTO legal_entities(family_id,id,name,country,tax_identifier) VALUES
      ('home','holder-a','Synthetic holder A','EC','${syntheticRucA}'),
      ('home','holder-b','Synthetic holder B','EC','${syntheticRucB}');
    UPDATE books SET legal_entity_id='holder-a',name='Holder A USD project' WHERE family_id='home' AND id='one';
    UPDATE books SET legal_entity_id='holder-b',name='Holder B USD project' WHERE family_id='home' AND id='two';
    INSERT INTO books(family_id,id,kind,name,currency,time_zone,legal_entity_id) VALUES
      ('home','mx','project','Holder A MXN project','MXN','UTC','holder-a');
    INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
      ('home','one','sales-year','Sales','income'),
      ('home','two','cash','Cash','cash'),('home','two','sales-year','Sales','income'),('home','two','costs-year','Costs','expense'),
      ('home','mx','cash','Cash','cash'),('home','mx','sales-year','Sales','income'),('home','mx','costs-year','Costs','expense');
  `);
  const add=sql.prepare(`INSERT INTO journal_entries(family_id,book_id,id,actor_id,effective_date,created_at,currency,
    amount_minor,kind,cash_account_id,category_account_id,idempotency_key,request_hash)
    VALUES('home',?,?,'a',?,1,?,?,?,'cash',?,?, 'fiscal-year-validation')`);
  for(const [index,row] of facts.journal.entries()){
    const project=projects.find(item=>item.id===row.bookId);
    const category=row.kind==="income"?"sales-year":project.id==="one"?"expense":"costs-year";
    add.run(row.bookId,`year-${index}`,row.date,row.currency,row.amountMinor,row.kind,category,`year-key-${index}`);
  }
  return {sql,db};
}

async function importDocuments(db){
  const receipts=[];
  for(const project of projects){
    const rows=facts.documents.filter(row=>row.bookId===project.id && row.event);
    for(let batch=0;batch<rows.length;batch+=12){
      const events=rows.slice(batch,batch+12).map(row=>row.event);
      const body={establishment:project.establishment,pointOfSale:project.pointOfSale,events};
      const send=async(preview,input,key)=>{
        const request=new Request(origin+"/api/v1/books/"+project.id+"/invoice-inbox"+
          (preview?"/preview":"")+"?familyId=home",{method:"POST",
          headers:{origin,"content-type":"application/json","idempotency-key":key,
            cookie:"__Host-finansas_session="+"a".repeat(64)},body:JSON.stringify(input)});
        const response=await invoiceInboxRoute(request,db,new Headers({"cache-control":"no-store"}));
        assert.ok(response);
        return {status:response.status,body:await response.json()};
      };
      const key=`fiscal-year-${project.id}-${batch/12+1}`;
      const checked=await send(true,body,key+"-preview");
      assert.equal(checked.status,200,JSON.stringify(checked.body));
      const saved=await send(false,{...body,previewHash:checked.body.previewHash},key+"-save");
      assert.equal(saved.status,201,JSON.stringify(saved.body));
      receipts.push(saved.body);
    }
  }
  return receipts;
}

async function readMonth(db,entity,month){
  const request=new Request(origin+"/api/v1/families/home/legal-entities/"+entity.id+"/fiscal-workpaper?month="+month,
    {headers:{cookie:"__Host-finansas_session="+"a".repeat(64)}});
  const response=await fiscalWorkpaperRoute(request,db,new Headers({"cache-control":"no-store"}));
  assert.ok(response);
  return {status:response.status,body:await response.json()};
}

function assertMonthly(actual,expected,entity,month){
  assert.equal(actual.status,200,`${entity.id} ${month}`);
  assert.equal(actual.body.month,month);
  assert.equal(actual.body.holder.id,entity.id);
  assert.equal(actual.body.holder.taxIdentifier,entity.taxIdentifier);
  assert.deepEqual(actual.body.projects.map(row=>row.bookId).sort(),expected.map(row=>row.bookId).sort());
  for(const want of expected){
    const got=actual.body.projects.find(row=>row.bookId===want.bookId);
    assert.ok(got,`${entity.id} missing ${want.bookId} in ${month}`);
    for(const key of ["bookName","currency","archived","invoiceCount",...fields])
      assert.equal(got[key],want[key],`${entity.id} ${month} ${want.bookId}.${key}`);
    assert.deepEqual(got.taxBreakdown,want.taxBreakdown,`${entity.id} ${month} ${want.bookId}.taxBreakdown`);
    assert.deepEqual(got.collectionsByMethod,want.collectionsByMethod,`${entity.id} ${month} ${want.bookId} collections by method`);
    assert.deepEqual(got.refundsByMethod,want.refundsByMethod,`${entity.id} ${month} ${want.bookId} refunds by method`);
  }
  assert.deepEqual(actual.body.totals,independentAnnual(expected));
  checkFiscal(actual.body,entity,month);
}

function assertAnnual(grouped,expectedProjects,expectedTotals,entity){
  assert.equal(grouped.holder.id,entity.id);
  assert.equal(grouped.monthly.length,expectedProjects.length? (entity.id==="holder-a"?24:12):0);
  assert.deepEqual(grouped.totals,expectedTotals);
  assert.deepEqual(grouped.projects.map(row=>row.bookId).sort(),expectedProjects.map(row=>row.bookId).sort());
  for(const want of expectedProjects){
    const got=grouped.projects.find(row=>row.bookId===want.bookId);
    assert.ok(got,`${entity.id} annual project ${want.bookId}`);
    for(const key of ["bookName","currency","archived","invoiceCount",...fields])
      assert.equal(got[key],want[key],`${entity.id} annual ${want.bookId}.${key}`);
    assert.deepEqual(got.taxBreakdown,want.taxBreakdown,`${entity.id} annual ${want.bookId}.taxBreakdown`);
    assert.deepEqual(got.collectionsByMethod,want.collectionsByMethod,`${entity.id} annual ${want.bookId} collections by method`);
    assert.deepEqual(got.refundsByMethod,want.refundsByMethod,`${entity.id} annual ${want.bookId} refunds by method`);
  }
}

const pdfHas=(blob,needle)=>Buffer.from(blob).includes(Buffer.from(needle).toString("hex"));

export async function runFiscalYearValidation(){
  const {sql,db}=await localDb();
  try{
    const receipts=await importDocuments(db);
    assert.equal(receipts.length,12,"three projects use four-month batches plus a December void and refund");
    assert.equal(months.length,12);
    assert.equal(lastDay("2024-02"),29,"2024 is a leap year in the synthetic calendar");
    assert.ok(fiscalMonths("2024-12","year").includes("2024-02"));

    const monthlyMaps=new Map(holders.map(holder=>[holder.id,new Map()]));
    const monthlyExpected=new Map(holders.map(holder=>[holder.id,new Map()]));
    for(const holder of holders){
      const holderProjects=projects.filter(project=>project.holderId===holder.id);
      for(const month of months){
        const expected=holderProjects.map(project=>independentMonthly(project,month));
        const report=await readMonth(db,holder,month);
        assertMonthly(report,expected,holder,month);
        monthlyMaps.get(holder.id).set(month,report.body);
        monthlyExpected.get(holder.id).set(month,expected);
      }
    }
    assert.ok(facts.journal.some(row=>row.date==="2024-02-29"));
    assert.ok(facts.documents.some(row=>row.date==="2024-02-29" && row.kind==="credit"));
    for(const row of facts.documents.filter(item=>item.kind==="tender-check"))
      assert.equal(Number(row.cashMinor)+Number(row.transferMinor),Number(row.amountMinor));

    const annualResults=[];
    for(const holder of holders){
      const map=monthlyMaps.get(holder.id);
      const expectedMonthly=monthlyExpected.get(holder.id);
      const yearlyProjects=projects.filter(project=>project.holderId===holder.id).map(project=>{
        const rows=months.flatMap(month=>expectedMonthly.get(month)).filter(row=>row.bookId===project.id);
        const total={...rows[0],invoiceCount:rows.reduce((n,row)=>n+row.invoiceCount,0)};
        for(const key of fields) total[key]=String(sum(rows,row=>BigInt(row[key])));
        total.taxBreakdown=Object.fromEntries([...taxAmounts.map(key=>[key,String(sum(rows,row=>BigInt(row.taxBreakdown[key])))]),
          ["documentBaseNetMinor",String(sum(rows,row=>BigInt(row.taxBreakdown.documentBaseNetMinor)))],
          ["documentTaxNetMinor",String(sum(rows,row=>BigInt(row.taxBreakdown.documentTaxNetMinor)))]]);
        for(const key of ["collectionsByMethod","refundsByMethod"]){
          const amounts=new Map(settlementMethods.map(method=>[method,0n]));
          for(const row of rows) for(const entry of row[key]) amounts.set(entry.method,amounts.get(entry.method)+BigInt(entry.amountMinor));
          total[key]=settlementMethods.map(method=>({method,amountMinor:String(amounts.get(method))}));
        }
        return total;
      });
      const expectedTotals=independentAnnual(yearlyProjects);
      const grouped=groupFiscalPeriod(map,holder,"2024-12",period,checkFiscal);
      assertAnnual(grouped,yearlyProjects,expectedTotals,holder);
      for(const format of ["xlsx","pdf"]){
        const blob=fiscalPeriodFile(map,holder,"2024-12",period,"es",checkFiscal,format,true);
        assert.equal(blob.type,format==="pdf"?"application/pdf":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        const bytes=Buffer.from(await blob.arrayBuffer());
        assert.ok(bytes.length>500);
        for(const marker of [holder.taxIdentifier,"2024-01","2024-12"]){
          if(format==="pdf") assert.ok(pdfHas(bytes,marker),`${holder.id} annual PDF missing ${marker}`);
          else assert.ok(bytes.includes(marker),`${holder.id} annual XLSX missing ${marker}`);
        }
        for(const total of expectedTotals) for(const key of fields){
          const marker=decimalAmount(total[key],total.currency);
          if(format==="pdf") assert.ok(pdfHas(bytes,marker),`${holder.id} annual PDF missing ${total.currency} ${key}=${marker}`);
          else assert.ok(bytes.includes(`<v>${marker}</v>`),`${holder.id} annual XLSX missing ${total.currency} ${key}=${marker}`);
        }
        for(const total of expectedTotals) for(const key of [...taxAmounts,"documentBaseNetMinor","documentTaxNetMinor"]){
          const marker=decimalAmount(total.taxBreakdown[key],total.currency);
          if(format==="pdf") assert.ok(pdfHas(bytes,marker),`${holder.id} annual PDF missing ${total.currency} ${key}=${marker}`);
          else assert.ok(bytes.includes(`<v>${marker}</v>`),`${holder.id} annual XLSX missing ${total.currency} ${key}=${marker}`);
        }
        for(const total of expectedTotals) for(const key of ["collectionsByMethod","refundsByMethod"]) for(const entry of total[key]){
          if(BigInt(entry.amountMinor)===0n) continue;
          const marker=decimalAmount(entry.amountMinor,total.currency);
          if(format==="pdf") assert.ok(pdfHas(bytes,marker),`${holder.id} annual PDF missing ${key}.${entry.method}=${marker}`);
          else assert.ok(bytes.includes(`<v>${marker}</v>`),`${holder.id} annual XLSX missing ${key}.${entry.method}=${marker}`);
        }
        const methodMarkers=format==="pdf"?["Efectivo","Transferencia"]:["Efectivo","Transferencia","Devolución"];
        for(const marker of methodMarkers){
          if(format==="pdf") assert.ok(pdfHas(bytes,marker),`${holder.id} annual PDF missing settlement method label ${marker}`);
          else assert.ok(bytes.includes(marker),`${holder.id} annual XLSX missing settlement method label ${marker}`);
        }
        const other=holders.find(item=>item.id!==holder.id);
        const otherProjects=projects.filter(project=>project.holderId===other.id);
        if(format==="pdf") assert.ok(!pdfHas(bytes,other.taxIdentifier),"annual PDF mixed a second RUC");
        else assert.ok(!bytes.includes(other.taxIdentifier),"annual XLSX mixed a second RUC");
        for(const project of otherProjects){
          if(format==="pdf") assert.ok(!pdfHas(bytes,project.name),`annual PDF leaked ${project.name}`);
          else assert.ok(!bytes.includes(project.name),`annual XLSX leaked ${project.name}`);
        }
        annualResults.push({holder:holder.id,format,bytes:bytes.length});
      }
      const reportRows=expectedTotals;
      if(holder.id==="holder-a"){
        assert.equal(reportRows.find(row=>row.currency==="USD").invoiceCount,12);
        assert.equal(reportRows.find(row=>row.currency==="MXN").invoiceCount,12);
        assert.equal(grouped.monthly.length,24,"two currencies across all twelve months");
      }else{
        assert.equal(reportRows.length,1);
        assert.equal(reportRows[0].currency,"USD");
        assert.equal(reportRows[0].invoiceCount,12);
      }
    }

    const mixed={...facts.documents[0].event,invoiceId:"wrong-holder",eventId:"wrong-holder-issued",version:1,
      issuerTaxId:syntheticRucA,number:"003-001-999999999"};
    const request=new Request(origin+"/api/v1/books/two/invoice-inbox/preview?familyId=home",{
      method:"POST",headers:{origin,"content-type":"application/json","idempotency-key":"year-mixed-ruc",
        cookie:"__Host-finansas_session="+"a".repeat(64)},body:JSON.stringify({establishment:"003",pointOfSale:"001",events:[mixed]})});
    const response=await invoiceInboxRoute(request,db,new Headers());
    assert.ok(response);
    const rejected=await response.json();
    assert.equal(response.status,422);
    assert.equal(rejected.code,"ISSUER_SCOPE_MISMATCH");
    assert.ok(!JSON.stringify(rejected).includes(syntheticRucA));

    return {
      status:"PASS",year:validationYear,months:months.length,leapDay:"2024-02-29",
      syntheticRucs:["synthetic-format-only-not-verified-A","synthetic-format-only-not-verified-B"],
      annualReports:annualResults,
      reconciliation:holders.map(holder=>({holder:holder.id,totals:independentAnnual(
        projects.filter(project=>project.holderId===holder.id).map(project=>{
          const rows=months.flatMap(month=>monthlyExpected.get(holder.id).get(month)).filter(row=>row.bookId===project.id);
          const total={...rows[0],invoiceCount:rows.reduce((n,row)=>n+row.invoiceCount,0)};
          for(const key of fields) total[key]=String(sum(rows,row=>BigInt(row[key])));
          total.taxBreakdown=Object.fromEntries([...taxAmounts.map(key=>[key,String(sum(rows,row=>BigInt(row.taxBreakdown[key])))]),
            ["documentBaseNetMinor",String(sum(rows,row=>BigInt(row.taxBreakdown.documentBaseNetMinor)))],
            ["documentTaxNetMinor",String(sum(rows,row=>BigInt(row.taxBreakdown.documentTaxNetMinor)))]]);
          for(const key of ["collectionsByMethod","refundsByMethod"]){
            const amounts=new Map(settlementMethods.map(method=>[method,0n]));
            for(const row of rows) for(const entry of row[key]) amounts.set(entry.method,amounts.get(entry.method)+BigInt(entry.amountMinor));
            total[key]=settlementMethods.map(method=>({method,amountMinor:String(amounts.get(method))}));
          }
          return total;
        }))})),
      checks:["twelve monthly endpoints per holder","independent BigInt monthly and annual reduction","leap-day journal and credit event",
        "source-stated bases and taxes reconcile across monthly and annual exports",
        "mixed cash/transfer payment and refund lines reconcile to their totals","credit notes and refunds remain separate from journal net",
        "currencies never convert or combine","each generated annual PDF/XLSX contains only one RUC","cross-RUC import anomaly rejected"],
      officialValidity:"NOT_CHECKED — synthetic 13-digit values only; no SRI call, legal determination, tax calculation, or filing",
    };
  }finally{sql.close();}
}

if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{console.log(JSON.stringify(await runFiscalYearValidation(),null,2));}
  catch(error){console.error(JSON.stringify({status:"FAIL",message:error instanceof Error?error.message:"unknown error"}));process.exitCode=1;}
}
