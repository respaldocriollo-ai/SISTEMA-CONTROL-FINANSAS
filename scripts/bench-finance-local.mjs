// In-memory synthetic load only. No remote calls, app accounts or real secrets.
import assert from "node:assert/strict";
import {fixture,adapter} from "../tests/planning-fixture.ts";
import {financeEventRoute} from "../src/finance-events.ts";
import {accountStatementRoute} from "../src/account-statement.ts";
import {trialBalanceRoute} from "../src/trial-balance.ts";
import {obligationsRoute} from "../src/obligations.ts";
import {journalSummary} from "../src/journal-routes.ts";

const runs=Number(process.env.FINANSAS_BENCH_ROUNDS??20);
assert.ok(Number.isInteger(runs)&&runs>=1&&runs<=100);
const {sql}=await fixture();
const db=adapter(sql);
const metrics={};
const output={node:process.version,sqlite:sql.prepare("SELECT sqlite_version() version").get().version,runs,metrics};
const iso=timestamp=>new Date(timestamp).toISOString().slice(0,10);
function summary(samples){
  const sorted=samples.sort((a,b)=>a-b);
  const percentile=p=>Number(sorted[Math.ceil(p*sorted.length)-1].toFixed(3));
  return {n:sorted.length,p50ms:percentile(.50),p95ms:percentile(.95),maxms:percentile(1)};
}
async function benchmark(name,run,check){
  const samples=[];
  check(await run());
  for(let i=0;i<runs;i++){
    const start=performance.now();
    const result=await run();
    samples.push(performance.now()-start);
    check(result);
  }
  metrics[name]=summary(samples);
}
const get=async(route,path,params="")=>{
  const req=new Request("https://local.test/api/v1/books/one/"+path+"?familyId=home"+params,
    {headers:{cookie:"__Host-finansas_session="+"a".repeat(64)}});
  const response=await route(req,db,new Headers());
  assert.equal(response.status,200,path);
  return response.json();
};
try {
  const started=performance.now();
  const contract=sql.prepare(`INSERT INTO finance_contracts VALUES
    ('home','one',?,?,?,'Bank','USD','2017-01-01',1000000,?,?,NULL,'a',1,?,'digest')`);
  const schedule=sql.prepare(`INSERT INTO obligations VALUES
    ('home','one',?,'payable','loan','Bank',10600,?,'','a',1,?)`);
  const details=sql.prepare("INSERT INTO finance_schedule_details VALUES('home','one',?,10000,500,100,NULL,NULL)");
  const link=sql.prepare("INSERT INTO finance_schedule_links VALUES('home','one',?,?)");
  const insert=sql.prepare(`INSERT INTO finance_events
    (family_id,book_id,id,contract_id,sequence,currency,operation,effective_date,recorded_at,actor_id,reason,
    idempotency_key,fingerprint,principal_minor,interest_minor,fee_minor,cash_account_id,method,interest_category_id,
    fee_category_id,purchase_account_id,local_today,obligation_id,obligation_revision)
    VALUES ('home','one',?,?,?,'USD',?,?,?,'a','Synthetic',?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const eventDurations={loan:[],card:[]};
  let count=0;
  function post(id,sequence,operation,date,principal,obligation=null){
    const purchase=operation==="purchase";
    const event="event-"+(++count);
    const start=performance.now();
    insert.run(event,id,sequence,operation,date,Date.parse(date+"T12:00:00Z"),event,"a".repeat(64),
      principal,obligation?500:0,obligation?100:0,purchase?null:"cash",purchase?null:"transfer",
      obligation?"expense":null,obligation?"expense":null,purchase?"expense":null,date,obligation,obligation?1:null);
    eventDurations[id.startsWith("card")?"card":"loan"].push(performance.now()-start);
  }
  sql.exec("BEGIN; UPDATE sessions SET expires_at=expires_at+3600000");
  for(let k=0;k<10;k++){
    const id="loan"+k;
    contract.run(id,"borrowed",id,null,null,id);
    post(id,1,"disbursement","2017-01-01",1000000);
    for(let i=1;i<=100;i++){
      const due=iso(Date.UTC(2017,i,1));
      const key=id+"-"+i;
      schedule.run(key,due,key);
      details.run(key);
      link.run(key,id);
      if(i<=90) post(id,i+1,"payment",due,i<=80?10000:5000,key);
    }
  }
  // Five cards with revolving purchases, every eleventh operation clears the previous ten.
  let purchases=0,repayments=0;
  for(let k=0;k<5;k++){
    const id="card"+k;
    contract.run(id,"card",id,15,28,id);
    let outstanding=0;
    for(let n=1;n<=818;n++){
      const date=iso(Date.UTC(2018,0,n*3));
      if(n%11){
        const amount=1000+(n*127+k)%5000;
        outstanding+=amount;
        purchases+=amount;
        post(id,n,"purchase",date,amount);
      }else{
        post(id,n,"payment",date,outstanding);
        repayments+=outstanding;
        outstanding=0;
      }
    }
  }
  sql.exec("COMMIT");
  output.loadMs=Number((performance.now()-started).toFixed(2));
  output.bytes=sql.prepare("SELECT page_count*page_size n FROM pragma_page_count,pragma_page_size").get().n;
  metrics.loanInsert=summary(eventDurations.loan);
  metrics.cardInsert=summary(eventDurations.card);
  const scalar=query=>sql.prepare(query).get().n;
  assert.equal(count,5000);
  assert.equal(scalar("SELECT COUNT(*) n FROM finance_events"),5000);
  assert.equal(scalar("SELECT COUNT(*) n FROM finance_event_balances"),5000);
  assert.equal(scalar("SELECT COUNT(*) n FROM finance_postings"),11800);
  assert.equal(scalar("SELECT COUNT(*) n FROM obligation_status"),1000);
  assert.equal(scalar("SELECT COUNT(*) n FROM finance_open_installments"),200);
  assert.equal(scalar("SELECT COUNT(*) n FROM finance_allocations"),900);
  assert.equal(scalar("SELECT SUM(signed_minor) n FROM cash_lines_v2"),10000000-8500000-540000-repayments);
  assert.equal(scalar("SELECT SUM(result_minor) n FROM result_lines_v2"),-purchases-540000);
  assert.equal(scalar("SELECT SUM(CASE side WHEN 'debit' THEN amount_minor ELSE -amount_minor END) n FROM finance_postings"),0);
  assert.deepEqual(sql.prepare("PRAGMA foreign_key_check").all(),[]);
  assert.equal(scalar("SELECT COUNT(*) n FROM journal_entries"),0);
  const view=()=>get(financeEventRoute,"finance/contracts/card0/events");
  await benchmark("cardPage",view,data=>{assert.equal(data.events.length,50);assert.equal(data.events[0].sequence,818);});
  await benchmark("history",async()=>{
    let page=await view(),rows=page.events.length;
    while(page.nextBefore){
      page=await get(financeEventRoute,"finance/contracts/card0/events","&before="+page.nextBefore);
      rows+=page.events.length;
    }
    return rows;
  },rows=>assert.equal(rows,818));
  await benchmark("open",()=>get(obligationsRoute,"obligations","&state=open"),data=>{
    assert.equal(data.obligations.length,50);
    assert.equal(data.payableMinor,"1560000");
  });
  await benchmark("oneLoan",()=>get(obligationsRoute,"obligations","&state=open&contractId=loan0"),
    data=>assert.equal(data.obligations.length,20));
  await benchmark("closedOffset",()=>get(obligationsRoute,"obligations","&state=closed&offset=750"),
    data=>assert.equal(data.obligations.length,50));
  const range="&from=2024-01-01&to=2024-12-31";
  await benchmark("cashStatement",()=>get(accountStatementRoute,"accounts/cash/statement",range),
    data=>assert.equal(data.lines.length,110));
  await benchmark("trial",()=>get(trialBalanceRoute,"trial-balance",range),
    data=>assert.equal(data.totals.debitMinor,data.totals.creditMinor));
  await benchmark("summary",()=>journalSummary(db,"home","one","USD","2024-01-01","2024-12-31"),
    data=>assert.ok(BigInt(data.expenseMinor)>0n));
  // Capture the actual query chosen by the route, never a copy of its SQL.
  const prepare=db.prepare.bind(db);
  db.prepare=query=>{
    if(query.includes("book_postings_v2")){
      output.trialPlan=sql.prepare("EXPLAIN QUERY PLAN "+query).all().map(row=>row.detail)
        .filter(detail=>/MATERIALIZE|SCAN |SEARCH p /.test(detail));
    }
    return prepare(query);
  };
  await get(trialBalanceRoute,"trial-balance",range);
  console.log(JSON.stringify(output,null,2));
}finally{sql.close();}
