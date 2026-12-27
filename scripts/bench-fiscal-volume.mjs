#!/usr/bin/env node
// Synthetic Node + in-memory SQLite workload. This is not a Cloudflare CPU benchmark.
import assert from "node:assert/strict";
import {performance} from "node:perf_hooks";
import {fixture,adapter} from "../tests/planning-fixture.ts";
import {fiscalWorkpaperRoute,fiscalWorkpaperSql} from "../src/fiscal-workpaper.ts";
import {projectInvoiceBatch} from "../src/integrations/invoice.ts";
import {checkFiscal} from "../public/fiscal-workpaper.js";

const rounds=Number(process.env.FINANSAS_FISCAL_BENCH_ROUNDS??3);
const invoicesA=Number(process.env.FINANSAS_FISCAL_BENCH_INVOICES??60);
const invoicesB=Number(process.env.FINANSAS_FISCAL_BENCH_RUC_B??30);
for(const [value,max] of [[rounds,20],[invoicesA,60],[invoicesB,60]])
  assert.ok(Number.isInteger(value)&&value>=1&&value<=max);

const methodNames=["cash","transfer","deposit","credit_card","debit_card","card","other","unclassified"];
const holders=[
  {id:"entity-a",name:"Synthetic holder A",country:"EC",taxIdentifier:"0000000000001",archived:false,
    projects:[{id:"one",name:"Synthetic USD project",currency:"USD",invoiceCount:invoicesA,terminal:"001"},
      {id:"mxn",name:"Synthetic MXN project",currency:"MXN",invoiceCount:invoicesA,terminal:"002"}]},
  {id:"entity-b",name:"Synthetic holder B",country:"EC",taxIdentifier:"0000000000002",archived:false,
    projects:[{id:"three",name:"Synthetic second RUC project",currency:"USD",invoiceCount:invoicesB,terminal:"003"}]},
];
const monthText=n=>String(n).padStart(2,"0");
const dayText=n=>String(n).padStart(2,"0");
const monthDate=(month,day)=>`2024-${monthText(month)}-${dayText(day)}`;
const records=[];
const journals=[];
const queryMetrics=[];
const statement=(action)=>({});

function addEvent(project,invoiceId,seq,kind,day,amount,extra={}){
  const event={eventId:`${invoiceId}-${seq}`,invoiceId,version:seq,kind,date:monthDate(currentMonth,day),
    establishment:project.terminal,pointOfSale:"001",issuerTaxId:currentHolder.taxIdentifier,currency:project.currency,
    ...(amount===null?{}:{amountMinor:String(amount)}),...extra};
  records.push({bookId:project.id,invoiceId,kind,version:seq,date:event.date,amountMinor:amount===null?null:String(amount),
    event,baseMinor:extra.baseMinor??null,taxMinor:extra.taxMinor??null,
    residualBaseMinor:extra.residualBaseMinor??null,residualTaxMinor:extra.residualTaxMinor??null,
    lines:extra.lines??[]});
  return event;
}

let currentMonth=1;
let currentHolder;
function buildFacts(){
  for(currentHolder of holders){
    for(const project of currentHolder.projects){
      for(let month=1;month<=12;month++){
        currentMonth=month;
        const income=12500+month*19+(project.currency==="MXN"?2300:0);
        const expense=2800+month*7+(project.currency==="MXN"?900:0);
        journals.push({bookId:project.id,date:monthDate(month,2),currency:project.currency,kind:"income",amountMinor:String(income)});
        journals.push({bookId:project.id,date:monthDate(month,26),currency:project.currency,kind:"expense",amountMinor:String(expense)});
        for(let invoice=1;invoice<=project.invoiceCount;invoice++){
          const invoiceId=`${project.id}-2024-${monthText(month)}-${String(invoice).padStart(3,"0")}`;
          const issueDay=3+invoice%20;
          const amount=6000+month*17+invoice*3+(project.currency==="MXN"?500:0);
          const tax=Math.floor(amount/10),base=amount-tax;
          addEvent(project,invoiceId,1,"issued",issueDay,amount,
            {number:`${project.terminal}-001-${String(month*1000+invoice).padStart(9,"0")}`,
              baseMinor:String(base),taxMinor:String(tax),dueDate:monthDate(month,28)});
          if(invoice%12===0){
            addEvent(project,invoiceId,2,"voided",28,null,{});
            continue;
          }
          const refundScenario=invoice%10===0;
          const first=Math.floor(amount*(refundScenario?0.60:0.30));
          const second=refundScenario?amount-first:Math.floor(amount*0.20);
          const firstCash=Math.floor(first*0.4),firstTransfer=first-firstCash;
          const secondTransfer=Math.floor(second*0.7),secondDeposit=second-secondTransfer;
          addEvent(project,invoiceId,2,"paid",issueDay+1,first,
            {paymentId:`${invoiceId}-pay1`,lines:[{method:"cash",amountMinor:String(firstCash)},
              {method:"transfer",amountMinor:String(firstTransfer)}]});
          addEvent(project,invoiceId,3,"paid",issueDay+2,second,
            {paymentId:`${invoiceId}-pay2`,lines:[{method:"transfer",amountMinor:String(secondTransfer)},
              {method:"deposit",amountMinor:String(secondDeposit)}]});
          let version=4;
          if(invoice%5===0){
            const credit=Math.floor(amount*0.05),creditTax=Math.floor(credit/10);
            addEvent(project,invoiceId,version++,"credit",issueDay+3,credit,
              {creditId:`${invoiceId}-credit`,baseMinor:String(credit-creditTax),taxMinor:String(creditTax)});
          }
          if(invoice%10===0){
            const refund=Math.max(2,Math.floor(first*0.08)),refundCash=Math.floor(refund/2),refundTransfer=refund-refundCash;
            addEvent(project,invoiceId,version,"refunded",issueDay+4,refund,
              {paymentId:`${invoiceId}-pay1`,refundId:`${invoiceId}-refund`,
                lines:[{method:"cash",amountMinor:String(refundCash)},{method:"transfer",amountMinor:String(refundTransfer)}]});
          }
        }
      }
    }
  }
}
buildFacts();
let validatedInvoiceHistories=0;
for(const holder of holders){
  for(const project of holder.projects){
    const scope={enabled:true,connectionId:"manual",familyId:"home",legalEntityId:holder.id,bookId:project.id,
      issuerTaxId:holder.taxIdentifier,establishment:project.terminal,pointOfSale:"001",currency:project.currency,
      today:"2024-12-31"};
    const histories=new Map();
    for(const row of records.filter(item=>item.bookId===project.id)){
      const history=histories.get(row.invoiceId)??[];
      history.push(row.event);
      histories.set(row.invoiceId,history);
    }
    for(const events of histories.values()){
      const projection=projectInvoiceBatch(scope,events);
      assert.equal(projection.invoices.length,1);
      validatedInvoiceHistories++;
    }
  }
}

const fields=["incomeMinor","expenseMinor","netMinor","issuedMinor","creditedMinor","voidedMinor","documentNetMinor","collectedMinor","refundedMinor"];
const taxAmounts=["issuedBaseMinor","issuedTaxMinor","creditedBaseMinor","creditedTaxMinor","voidedBaseMinor","voidedTaxMinor"];
const taxFields=[...taxAmounts,"documentBaseNetMinor","documentTaxNetMinor"];
const sum=(rows,pick)=>rows.reduce((total,row)=>total+pick(row),0n);
const zeros=()=>new Map(methodNames.map(name=>[name,0n]));

function independentlyExpected(project,month){
  const start=monthDate(month,1),end=monthDate(month,31);
  const local=journals.filter(row=>row.bookId===project.id&&row.date>=start&&row.date<=end);
  const docs=records.filter(row=>row.bookId===project.id&&row.date>=start&&row.date<=end);
  const income=sum(local.filter(row=>row.kind==="income"),row=>BigInt(row.amountMinor));
  const expense=sum(local.filter(row=>row.kind==="expense"),row=>BigInt(row.amountMinor));
  const issueRows=docs.filter(row=>row.kind==="issued"),creditRows=docs.filter(row=>row.kind==="credit");
  const voidRows=docs.filter(row=>row.kind==="voided");
  const issued=sum(issueRows,row=>BigInt(row.amountMinor));
  const credited=sum(creditRows,row=>BigInt(row.amountMinor));
  const voided=sum(voidRows,row=>BigInt(records.find(issue=>issue.invoiceId===row.invoiceId&&issue.kind==="issued").amountMinor)-
    sum(records.filter(item=>item.invoiceId===row.invoiceId&&item.kind==="credit"),item=>BigInt(item.amountMinor)));
  const collected=sum(docs.filter(row=>row.kind==="paid"),row=>BigInt(row.amountMinor));
  const refunded=sum(docs.filter(row=>row.kind==="refunded"),row=>BigInt(row.amountMinor));
  const methods= {collectionsByMethod:zeros(),refundsByMethod:zeros()};
  for(const row of docs){
    if(row.kind==="paid") for(const line of row.lines) methods.collectionsByMethod.set(line.method,methods.collectionsByMethod.get(line.method)+BigInt(line.amountMinor));
    if(row.kind==="refunded") for(const line of row.lines) methods.refundsByMethod.set(line.method,methods.refundsByMethod.get(line.method)+BigInt(line.amountMinor));
  }
  const issuedBase=sum(issueRows,row=>BigInt(row.baseMinor)),issuedTax=sum(issueRows,row=>BigInt(row.taxMinor));
  const creditedBase=sum(creditRows,row=>BigInt(row.baseMinor)),creditedTax=sum(creditRows,row=>BigInt(row.taxMinor));
  const voidedBase=sum(voidRows,row=>{
    const issue=issueRows.find(candidate=>candidate.invoiceId===row.invoiceId);
    const credits=creditRows.filter(candidate=>candidate.invoiceId===row.invoiceId);
    return BigInt(issue.baseMinor)-sum(credits,item=>BigInt(item.baseMinor));
  });
  const voidedTax=sum(voidRows,row=>{
    const issue=issueRows.find(candidate=>candidate.invoiceId===row.invoiceId);
    const credits=creditRows.filter(candidate=>candidate.invoiceId===row.invoiceId);
    return BigInt(issue.taxMinor)-sum(credits,item=>BigInt(item.taxMinor));
  });
  const taxBreakdown={issuedBaseMinor:String(issuedBase),issuedTaxMinor:String(issuedTax),creditedBaseMinor:String(creditedBase),
    creditedTaxMinor:String(creditedTax),voidedBaseMinor:String(voidedBase),voidedTaxMinor:String(voidedTax),
    documentBaseNetMinor:String(issuedBase-creditedBase-voidedBase),documentTaxNetMinor:String(issuedTax-creditedTax-voidedTax)};
  const result={bookId:project.id,bookName:project.name,archived:false,currency:project.currency,invoiceCount:issueRows.length,
    incomeMinor:String(income),expenseMinor:String(expense),netMinor:String(income-expense),issuedMinor:String(issued),
    creditedMinor:String(credited),voidedMinor:String(voided),documentNetMinor:String(issued-credited-voided),
    collectedMinor:String(collected),refundedMinor:String(refunded),taxBreakdown,
    collectionsByMethod:methodNames.map(method=>({method,amountMinor:String(methods.collectionsByMethod.get(method))})),
    refundsByMethod:methodNames.map(method=>({method,amountMinor:String(methods.refundsByMethod.get(method))}))};
  assert.equal(BigInt(taxBreakdown.documentBaseNetMinor)+BigInt(taxBreakdown.documentTaxNetMinor),BigInt(result.documentNetMinor));
  return result;
}

function independentTotals(projectRows){
  const totals=new Map();
  for(const project of projectRows){
    let total=totals.get(project.currency);
    if(!total){
      total={currency:project.currency,bookCount:0,invoiceCount:0,...Object.fromEntries(fields.map(key=>[key,0n])),
        taxBreakdown:Object.fromEntries(taxFields.map(key=>[key,0n])),collectionsByMethod:zeros(),refundsByMethod:zeros()};
      totals.set(project.currency,total);
    }
    total.bookCount++;
    total.invoiceCount+=project.invoiceCount;
    for(const key of fields) total[key]+=BigInt(project[key]);
    for(const key of taxFields) total.taxBreakdown[key]+=BigInt(project.taxBreakdown[key]);
    for(const key of ["collectionsByMethod","refundsByMethod"])
      for(const entry of project[key]) total[key].set(entry.method,total[key].get(entry.method)+BigInt(entry.amountMinor));
  }
  return [...totals.values()].map(total=>({currency:total.currency,bookCount:total.bookCount,invoiceCount:total.invoiceCount,
    ...Object.fromEntries(fields.map(key=>[key,String(total[key])])),
    taxBreakdown:{...Object.fromEntries(taxAmounts.map(key=>[key,String(total.taxBreakdown[key])])),
      documentBaseNetMinor:String(total.taxBreakdown.issuedBaseMinor-total.taxBreakdown.creditedBaseMinor-total.taxBreakdown.voidedBaseMinor),
      documentTaxNetMinor:String(total.taxBreakdown.issuedTaxMinor-total.taxBreakdown.creditedTaxMinor-total.taxBreakdown.voidedTaxMinor)},
    collectionsByMethod:methodNames.map(method=>({method,amountMinor:String(total.collectionsByMethod.get(method))})),
    refundsByMethod:methodNames.map(method=>({method,amountMinor:String(total.refundsByMethod.get(method))}))
  })).sort((a,b)=>a.currency.localeCompare(b.currency));
}

const {sql}=await fixture();
const baseDb=adapter(sql);
try{
  sql.exec(`
    INSERT INTO legal_entities(family_id,id,name,country,tax_identifier) VALUES
      ('home','entity-a','Synthetic holder A','EC','0000000000001'),
      ('home','entity-b','Synthetic holder B','EC','0000000000002');
    UPDATE books SET legal_entity_id='entity-a',name='Synthetic USD project' WHERE family_id='home' AND id='one';
    INSERT INTO books(family_id,id,kind,name,currency,time_zone,legal_entity_id)
      VALUES('home','mxn','project','Synthetic MXN project','MXN','UTC','entity-a');
    INSERT INTO books(family_id,id,kind,name,currency,time_zone,legal_entity_id)
      VALUES('home','three','project','Synthetic second RUC project','USD','UTC','entity-b');
    INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
      ('home','one','sales','Sales','income'),
      ('home','mxn','cash','Cash','cash'),('home','mxn','sales','Sales','income'),('home','mxn','expense','Costs','expense'),
      ('home','three','cash','Cash','cash'),('home','three','sales','Sales','income'),('home','three','expense','Costs','expense');
    UPDATE sessions SET expires_at=${Date.now()+86400000} WHERE user_id='a';
  `);
  const eventBatch=sql.prepare(`INSERT INTO invoice_inbox_batches
    (family_id,book_id,legal_entity_id,id,actor_id,received_at,assignment_id,issuer_tax_id,establishment,point_of_sale,currency,
      idempotency_key,fingerprint,prior_versions,receipt)
    VALUES('home',? ,?,?,'a',?,?,?,?,?,?,?,'${"a".repeat(64)}',?,?)`);
  const insertEvent=sql.prepare(`INSERT INTO invoice_inbox_events
    (family_id,book_id,legal_entity_id,batch_id,received_at,event_id,invoice_id,version,establishment,point_of_sale,event,projection)
    VALUES('home',?,?,?,?,?,?,?,?,?,?,NULL)`);
  const insertJournal=sql.prepare(`INSERT INTO journal_entries
    (family_id,book_id,id,actor_id,effective_date,created_at,currency,amount_minor,kind,cash_account_id,category_account_id,idempotency_key,request_hash)
    VALUES('home',?,?,'a',?,1,?,?,?,?,?,?,'synthetic-fiscal-volume')`);
  let eventCount=0;
  for(const holder of holders){
    for(const project of holder.projects){
      const assignment=sql.prepare(`SELECT id FROM book_legal_entity_events WHERE family_id='home' AND book_id=? ORDER BY rowid DESC LIMIT 1`).get(project.id).id;
      const projectEvents=records.filter(row=>row.bookId===project.id);
      const versionHeads=new Map();
      for(let offset=0,chunk=0;offset<projectEvents.length;offset+=20,chunk++){
        const batchEvents=projectEvents.slice(offset,offset+20);
        const batchId=`bench-${project.id}-${String(chunk).padStart(4,"0")}`;
        const currentHeads=new Map(batchEvents.map(row=>[row.invoiceId,versionHeads.get(row.invoiceId)??0]));
        const prior=JSON.stringify([...currentHeads]);
        eventBatch.run(project.id,holder.id,batchId,Date.now(),assignment,holder.taxIdentifier,project.terminal,"001",project.currency,
          `bench-${project.id}-${chunk}`,prior,JSON.stringify({reviewRequired:true,accepted:batchEvents.length,duplicates:0,invoices:[]}));
        for(const row of batchEvents){
          insertEvent.run(project.id,holder.id,batchId,Date.now(),row.event.eventId,row.invoiceId,row.event.version,
            project.terminal,"001",JSON.stringify(row.event));
          versionHeads.set(row.invoiceId,row.event.version);
          eventCount++;
        }
      }
      const accounts=project.id==="one"?{cash:"cash",income:"sales",expense:"expense"}:
        {cash:"cash",income:"sales",expense:"expense"};
      for(let month=1;month<=12;month++){
        const income=12500+month*19+(project.currency==="MXN"?2300:0);
        const expense=2800+month*7+(project.currency==="MXN"?900:0);
        insertJournal.run(project.id,`${project.id}-journal-income-${month}`,monthDate(month,2),project.currency,income,"income",
          accounts.cash,accounts.income,`${project.id}-journal-income-key-${month}`);
        insertJournal.run(project.id,`${project.id}-journal-expense-${month}`,monthDate(month,26),project.currency,expense,"expense",
          accounts.cash,accounts.expense,`${project.id}-journal-expense-key-${month}`);
      }
    }
  }

  const statementOps=(query,delegate)=>({
    bind(...values){
      const bound=delegate.bind(...values);
      return {
        async all(){
          const started=performance.now();
          const result=await bound.all();
          queryMetrics.push({sqlMs:performance.now()-started,rows:result.results.length});
          return result;
        },
        async first(){return bound.first();},
        async run(){return bound.run();},
      };
    },
  });
  const db={prepare(query){return statementOps(query,baseDb.prepare(query));},batch(...args){return baseDb.batch(...args);}};
  const placeholderCount=(fiscalWorkpaperSql.match(/\?/g)??[]).length;
  const plan=sql.prepare("EXPLAIN QUERY PLAN "+fiscalWorkpaperSql).all(...Array(placeholderCount).fill(null)).map(row=>row.detail);
  const opcodes=sql.prepare("EXPLAIN "+fiscalWorkpaperSql).all(...Array(placeholderCount).fill(null)).length;
  const samples=[];
  const periodHistoryRows=(holder,month)=>{
    const bookIds=new Set(holder.projects.map(project=>project.id));
    const prefix=`2024-${monthText(month)}-`;
    const invoiceIds=new Set(records.filter(row=>bookIds.has(row.bookId)&&row.date.startsWith(prefix)).map(row=>row.invoiceId));
    return records.filter(row=>bookIds.has(row.bookId)&&invoiceIds.has(row.invoiceId)).length;
  };
  // Keep one full annual pass outside the measured sample to warm SQLite and V8.
  for(let round=-1;round<rounds;round++){
    for(const holder of holders){
      for(let month=1;month<=12;month++){
        const requestedMonth=`2024-${monthText(month)}`;
        const before=queryMetrics.length;
        const request=new Request(`https://app.test/api/v1/families/home/legal-entities/${holder.id}/fiscal-workpaper?month=${requestedMonth}`,
          {headers:{cookie:"__Host-finansas_session="+"a".repeat(64)}});
        const cpu=process.cpuUsage(),started=performance.now();
        const response=await fiscalWorkpaperRoute(request,db,new Headers());
        const body=await response.json();
        const wallMs=performance.now()-started;
        const cpuDelta=process.cpuUsage(cpu);
        const cpuUs=cpuDelta.user+cpuDelta.system;
        assert.equal(response.status,200,JSON.stringify(body));
        const expectedProjects=holder.projects.map(project=>independentlyExpected(project,month));
        assert.deepEqual(body.projects.map(row=>row.bookId).sort(),expectedProjects.map(row=>row.bookId).sort());
        for(const expected of expectedProjects){
          const actual=body.projects.find(row=>row.bookId===expected.bookId);
          assert.deepEqual(actual,expected,`${holder.id} ${requestedMonth} ${expected.bookId}`);
        }
        assert.deepEqual(body.totals,independentTotals(expectedProjects),`${holder.id} ${requestedMonth} currency totals`);
        checkFiscal(body,{id:holder.id,country:"EC",taxIdentifier:holder.taxIdentifier},requestedMonth);
        assert.deepEqual(body.projects.map(row=>row.bookId).sort(),holder.projects.map(project=>project.id).sort(),
          "a holder report must not include a different RUC's project");
        const measured=queryMetrics.slice(before);
        assert.equal(measured.length,1,"the report should issue one materialized SQL query per month");
        if(round>=0) samples.push({round,holder:holder.id,month:requestedMonth,wallMs,cpuUs,
          sqlMs:measured[0].sqlMs,returnedScopeRows:measured[0].rows,projectCount:body.projects.length,
          invoiceCount:body.projects.reduce((n,row)=>n+row.invoiceCount,0),eventsInScope:records.filter(row=>holder.projects.some(project=>project.id===row.bookId)).length,
          windowHistoryRows:periodHistoryRows(holder,month),
          responseBytes:Buffer.byteLength(JSON.stringify(body))});
      }
    }
  }
  const summarize=values=>{
    const sorted=values.slice().sort((a,b)=>a-b);
    return {count:values.length,min:Number(sorted[0].toFixed(3)),median:Number(sorted[Math.floor(sorted.length/2)].toFixed(3)),
      p95:Number(sorted[Math.ceil(sorted.length*.95)-1].toFixed(3)),max:Number(sorted.at(-1).toFixed(3))};
  };
  const statsFor=rows=>({wallMs:summarize(rows.map(row=>row.wallMs)),sqlMs:summarize(rows.map(row=>row.sqlMs)),
    cpuUs:summarize(rows.map(row=>row.cpuUs)),responseBytes:summarize(rows.map(row=>row.responseBytes)),
    windowHistoryRows:summarize(rows.map(row=>row.windowHistoryRows))});
  const stats=statsFor(samples);
  const byHolder=Object.fromEntries(holders.map(holder=>{
    const rows=samples.filter(sample=>sample.holder===holder.id);
    return [holder.id,{reports:rows.length,projects:holder.projects.length,
      importedEvents:records.filter(row=>holder.projects.some(project=>project.id===row.bookId)).length,
      annualInvoices:holder.projects.reduce((count,project)=>count+12*project.invoiceCount,0),stats:statsFor(rows)}];
  }));
  const selectedPlan=plan.filter(line=>/invoice_assignment|journal_by_date|finance_by_date|sqlite_autoindex_invoice_inbox_events_2/.test(line));
  const optimizationPlan=plan.filter(line=>/history_scope|report_invoices|AUTOMATIC/i.test(line));
  assert.ok(selectedPlan.some(line=>line.includes("journal_by_date")));
  assert.ok(selectedPlan.some(line=>line.includes("finance_by_date")));
  assert.ok(selectedPlan.some(line=>line.includes("invoice_assignment")));
  assert.ok(selectedPlan.some(line=>line.includes("sqlite_autoindex_invoice_inbox_events_2")));
  const summary={environment:"Node.js + local in-memory SQLite; not Cloudflare Worker CPU",warmupRounds:1,measuredRounds:rounds,
    invoicesPerMonth:{holderA:invoicesA,holderB:invoicesB},
    workload:{projects:holders.flatMap(holder=>holder.projects).length,holders:holders.length,months:12,
      issuedInvoices:holders.flatMap(holder=>holder.projects).reduce((n,project)=>n+12*project.invoiceCount,0),
      importedEvents:eventCount,journalEntries:journals.length,reportCalls:samples.length,
      perHolderEvents:Object.fromEntries(holders.map(holder=>[holder.id,
        records.filter(row=>holder.projects.some(project=>project.id===row.bookId)).length])),
      largestHolderEventLimit:5000,
      largestHolderRemainingEvents:5000-Math.max(...holders.map(holder=>
        records.filter(row=>holder.projects.some(project=>project.id===row.bookId)).length))},
    independentChecks:"monthly project values, journal net, document net, methods, base/tax net, per-currency totals, and RUC isolation",
    invoiceBatchValidation:{checkedHistories:validatedInvoiceHistories,validator:"projectInvoiceBatch"},
    query:{callsPerReport:1,placeholders:placeholderCount,sqliteOpcodeCount:opcodes,selectedPlan,optimizationPlan},stats,byHolder};
  const capacityHolder=holders[0],capacityProject=capacityHolder.projects[0];
  const existingEvents=records.filter(row=>capacityHolder.projects.some(project=>project.id===row.bookId)).length;
  const acceptedProbeCount=5000-existingEvents;
  assert.ok(acceptedProbeCount>0,"the valid workload must remain below the 5,000-event cap");
  const probeAssignment=sql.prepare(`SELECT id FROM book_legal_entity_events WHERE family_id='home' AND book_id=?
    ORDER BY rowid DESC LIMIT 1`).get(capacityProject.id).id;
  function insertCapacityProbeEvents(firstNumber,count){
    for(let offset=0,chunk=0;offset<count;offset+=20,chunk++){
      const batchEvents=Array.from({length:Math.min(20,count-offset)},(_,index)=>{
      const number=firstNumber+offset+index;
      const invoiceId=`capacity-probe-${String(number).padStart(4,"0")}`;
      const amount=1000,base=900,tax=100;
      return {eventId:`${invoiceId}-issued`,invoiceId,version:1,kind:"issued",date:"2024-12-31",
        establishment:capacityProject.terminal,pointOfSale:"001",issuerTaxId:capacityHolder.taxIdentifier,
        currency:capacityProject.currency,amountMinor:String(amount),baseMinor:String(base),taxMinor:String(tax),
        number:`001-001-${String(900000000+number).padStart(9,"0")}`,dueDate:"2025-01-31"};
      });
      projectInvoiceBatch({enabled:true,connectionId:"manual",familyId:"home",legalEntityId:capacityHolder.id,
        bookId:capacityProject.id,issuerTaxId:capacityHolder.taxIdentifier,establishment:capacityProject.terminal,
        pointOfSale:"001",currency:capacityProject.currency,today:"2024-12-31"},batchEvents);
      const batchId=`bench-capacity-${firstNumber}-${String(chunk).padStart(4,"0")}`;
      eventBatch.run(capacityProject.id,capacityHolder.id,batchId,Date.now(),probeAssignment,capacityHolder.taxIdentifier,
        capacityProject.terminal,"001",capacityProject.currency,`bench-capacity-${firstNumber}-${chunk}`,
        JSON.stringify(batchEvents.map(event=>[event.invoiceId,0])),
        JSON.stringify({reviewRequired:true,accepted:batchEvents.length,duplicates:0,invoices:[]}));
      for(const event of batchEvents){
        insertEvent.run(capacityProject.id,capacityHolder.id,batchId,Date.now(),event.eventId,event.invoiceId,event.version,
          capacityProject.terminal,"001",JSON.stringify(event));
      }
    }
  }
  insertCapacityProbeEvents(1,acceptedProbeCount);
  const capRequest=new Request(`https://app.test/api/v1/families/home/legal-entities/${capacityHolder.id}/fiscal-workpaper?month=2024-12`,
    {headers:{cookie:"__Host-finansas_session="+"a".repeat(64)}});
  const atLimitResponse=await fiscalWorkpaperRoute(capRequest,db,new Headers());
  const atLimitBody=await atLimitResponse.json();
  assert.equal(atLimitResponse.status,200,"exactly 5,000 holder events should remain reportable");
  assert.equal(atLimitBody.projects.find(row=>row.bookId===capacityProject.id)?.invoiceCount,
    capacityProject.invoiceCount+acceptedProbeCount);
  insertCapacityProbeEvents(acceptedProbeCount+1,1);
  const overLimitResponse=await fiscalWorkpaperRoute(capRequest,db,new Headers());
  const overLimitBody=await overLimitResponse.json();
  assert.equal(overLimitResponse.status,422);
  assert.equal(overLimitBody.code,"FISCAL_CAPACITY");
  assert.equal(overLimitBody.totals,undefined,"capacity rejection must not return partial financial totals");
  summary.capacityProbe={existingHolderEvents:existingEvents,addedToExactLimit:acceptedProbeCount,eventsAtLimit:5000,
    acceptedStatus:atLimitResponse.status,acceptedProjectInvoices:atLimitBody.projects.find(row=>row.bookId===capacityProject.id)?.invoiceCount,
    addedBeyondLimit:1,eventsAfterInsert:5001,expectedStatus:422,actualStatus:overLimitResponse.status,
    code:overLimitBody.code,partialTotalsReturned:false,
    measuredSeparately:true};
  console.log(JSON.stringify(summary,null,2));
}finally{sql.close();}
