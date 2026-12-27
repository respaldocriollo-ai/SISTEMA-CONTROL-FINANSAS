// Synthetic, in-memory SQLite only. Node CPU includes local SQLite, unlike Workers CPU.
import assert from "node:assert/strict";
import {writeFileSync} from "node:fs";
import {fixture,adapter} from "../tests/planning-fixture.ts";
import {cashCutReportRoute} from "../src/cash-cut-report.ts";
import {loadCashCutRange,buildCashCutFile} from "../public/cash-cut.js";

const rounds=Number(process.env.FINANSAS_BENCH_ROUNDS??3);
const density=Number(process.env.FINANSAS_BENCH_DAILY??6);
const books=Number(process.env.FINANSAS_BENCH_BOXES??2);
for(const [value,max] of [[rounds,100],[density,48],[books,8]]) assert.ok(Number.isInteger(value)&&value>=1&&value<=max);
const day=86400000,first=Date.parse("2024-01-01");
const {sql}=await fixture();
const db=adapter(sql);
const samples=[];
if(process.env.FINANSAS_BENCH_PLAN){
  const prepare=db.prepare.bind(db);
  const seen=new Set();
  db.prepare=query=>{
    if(!seen.has(query)){
      seen.add(query);
      console.error(sql.prepare("EXPLAIN QUERY PLAN "+query).all(...Array(query.split("?").length-1).fill(null))
        .map(row=>row.detail).join("\n"));
    }
    return prepare(query);
  };
}
const iso=i=>new Date(first+i*day).toISOString().slice(0,10);
const summarize=values=>{
  const sorted=values.slice().sort((a,b)=>a-b);
  return {count:values.length,p50:sorted[Math.ceil(.5*values.length)-1],p95:sorted[Math.ceil(.95*values.length)-1],max:sorted.at(-1)};
};
try{
  sql.exec(`BEGIN;
    INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES ('home','one','fees','Fees','income');
    UPDATE sessions SET expires_at=expires_at+3600000;`);
  const add=sql.prepare(`INSERT INTO journal_entries(family_id,book_id,id,actor_id,effective_date,created_at,currency,
    amount_minor,kind,cash_account_id,category_account_id,idempotency_key,request_hash,payment_lines,attendance_record)
    VALUES('home','one',?,'a',?,?,'USD',1400,'income',?,'fees',?,'hash',?,1)`);
  for(let box=0;box<books;box++){
    const accountId="box-"+box;
    sql.prepare("INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES ('home','one',?,?,'cash')").run(accountId,accountId);
    const lines=JSON.stringify([{accountId,method:"cash",amountMinor:900},{accountId,method:"transfer",amountMinor:500}]);
    for(let i=0;i<366;i++)for(let j=0;j<density;j++){
      const id=accountId+"-"+i+"-"+j;
      add.run(id,iso(i),first+i*day+j,accountId,id,lines);
    }
  }
  sql.exec("COMMIT");
  const read=async({from,to},accountId,round)=>{
    const params=new URLSearchParams({from,to,accountId,familyId:"home"});
    const request=new Request("https://app.test/api/v1/books/one/cash-cut-report?"+params,{
      headers:{cookie:"__Host-finansas_session="+"a".repeat(64)}});
    const cpu=process.cpuUsage(),start=performance.now();
    const response=await cashCutReportRoute(request,db,new Headers());
    const res=await response.json();
    const elapsed=performance.now()-start,usage=process.cpuUsage(cpu);
    assert.equal(response.status,200,res.code);
    assert.equal(res.account,accountId);
    assert.equal(res.attendances.length,((Date.parse(to)-Date.parse(from))/day+1)*density);
    samples.push({round,accountId,from,to,ms:elapsed,cpuUs:usage.user+usage.system,lines:res.attendances.length});
    return res;
  };
  for(let round=0;round<rounds;round++){
    for(let i=0;i<books;i++){
      const box="box-"+i;
      const report=await loadCashCutRange(iso(0),iso(365),range=>read(range,box,round),new AbortController().signal);
      assert.equal(report.days.length,366);
      assert.equal(report.attendances.length,366*density);
      assert.equal(report.attendances.reduce((n,row)=>n+BigInt(row.signedMinor),0n),366n*BigInt(density)*1400n);
      assert.ok(report.attendances.every(row=>row.id.startsWith(box+"-") && row.payments.length===2));
      if(i===0 && round===0 && process.env.FINANSAS_BENCH_DIR){
        for(const format of ["xlsx","pdf"]){
          const blob=buildCashCutFile(report,"es",format);
          writeFileSync(process.env.FINANSAS_BENCH_DIR+"/annual."+format,new Uint8Array(await blob.arrayBuffer()));
        }
      }
    }
  }
  const result={environment:"Node + SQLite (local)",rounds,density,books,entries:366*density*books,
    first:samples[0],subsequentWallMs:summarize(samples.slice(1).map(x=>x.ms)),
    subsequentProcessUs:summarize(samples.slice(1).map(x=>x.cpuUs))};
  if(process.env.FINANSAS_BENCH_DIR) writeFileSync(process.env.FINANSAS_BENCH_DIR+"/samples.json",JSON.stringify({result,samples}));
  console.log(JSON.stringify(result));
}finally{sql.close();}
