// Synthetic journal operations on disposable local Miniflare D1. Run with node scripts/bench-d1-journal.mjs.
import assert from "node:assert/strict";
import {Miniflare,convertV4MiniflareOptions} from "miniflare";
import {spawnSync} from "node:child_process";
import {mkdtempSync,readdirSync,readFileSync,writeFileSync,rmSync} from "node:fs";
import {join} from "node:path";
import {tokenHash} from "../src/identity/crypto.ts";
import worker from "../src/worker.ts";
const root=join(import.meta.dirname,"..");
const temp=mkdtempSync("/tmp/finansas-journal-d1-");
const binding="00000000-0000-0000-0000-000000000000";
const env={PATH:process.env.PATH,HOME:temp,XDG_CONFIG_HOME:temp,WRANGLER_SEND_METRICS:"false",CI:"true",
  WRANGLER_DISABLE_CONFIG_REDIRECT:"true",WRANGLER_DISABLE_DEV_REGISTRY:"true",WRANGLER_LOG:"error",
  HTTP_PROXY:"http://127.0.0.1:1",HTTPS_PROXY:"http://127.0.0.1:1",NO_PROXY:"127.0.0.1,localhost,::1"};
const write=(file,text)=>writeFileSync(join(temp,file),text,{mode:0o600});
let mf;
function check(ok){if(!ok)throw Error("failed");}
function setup(){
  const args=process.argv.slice(2);
  check(args.length===0||(args.length===1&&args[0]==="--dense"));
  const folder=join(root,"migrations");
  write("schema.sql",readdirSync(folder).filter(file=>file.endsWith(".sql")).sort()
    .map(file=>readFileSync(join(folder,file),"utf8")).join("\n"));
  write("wrangler.json",JSON.stringify({name:"journal-d1-local",compatibility_date:"2025-04-01",
    d1_databases:[{binding:"DB",database_name:"journal-d1",database_id:binding}]}));
  const status=spawnSync(process.execPath,[join(root,"node_modules/wrangler/bin/wrangler.js"),
    "d1","execute","DB","--local","--file=schema.sql"],{cwd:temp,env,stdio:"ignore",timeout:90000});
  check(status.status===0);
}
async function start(){
  mf=new Miniflare(convertV4MiniflareOptions({cf:false,telemetry:{enabled:false},host:"127.0.0.1",port:0,resourcePersistencePath:join(temp,".wrangler/state/v3"),modules:true,
    script:"export default {fetch(){return new Response(null,{status:404})}}",
    compatibilityDate:"2025-04-01",
    d1Databases:{DB:binding}}));
  return mf.getD1Database("DB");
}

// D1 .first() discards meta. Use the same statement via .all() and
// return the first result, preserving the application's database interface.
function meter(db,stats){
  function record(response){
    assert.equal(response.success,true);
    for(const k of ["rows_read","rows_written"]){
      const n=response.meta?.[k];
      assert.ok(Number.isSafeInteger(n)&&n>=0,"missing D1 counter "+k);
      stats[k]+=n;
    }
    stats.statements++;
    return response;
  }
  function wrap(raw){
    return {raw,
      bind(...values){return wrap(raw.bind(...values));},
      async first(column){
        const row=record(await raw.all()).results[0]??null;
        return column&&row?row[column]??null:row;
      },
      async all(){return record(await raw.all());},
      async run(){return record(await raw.run());}};
  }
  return {prepare(sql){return wrap(db.prepare(sql));},
    async batch(list){return (await db.batch(list.map(s=>s.raw))).map(record);}};
}

async function bench(){
  setup();
  const db=await start();
  await db.batch([
    "INSERT INTO families VALUES ('home','Home')",
    "INSERT INTO users VALUES ('a','Owner','x',NULL)",
    "INSERT INTO family_memberships VALUES ('home','a','owner',NULL)",
    "INSERT INTO books(family_id,id,kind,name,currency,time_zone) VALUES ('home','one','project','Shop','USD','UTC')",
    "INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES ('home','one','cash','Cash','cash'),('home','one','income','Service','income')",
  ].map(q=>db.prepare(q)));
  await db.prepare("INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES (?,'a',?,?)")
    .bind(await tokenHash("a".repeat(64)),Date.now()-60000,Date.now()+3600000).run();
  const results=[];
  const origin="https://local.invalid",day="2025-02-15";
  async function pair(operation,resource,body,key=operation){
    let original;
    for(const replay of [false,true]){
      const stats={operation,replay,statements:0,rows_read:0,rows_written:0};
      const request=new Request(origin+"/api/v1/books/one/"+resource,{method:"POST",body:JSON.stringify(body),
        headers:{origin,"content-type":"application/json","idempotency-key":"qa-journal-"+key,
          cookie:"__Host-finansas_session="+"a".repeat(64)}});
      const response=await worker.fetch(request,{DB:meter(db,stats)});
      assert.equal(response.status,201,operation+" "+response.status);
      const parsed=await response.json();
      assert.ok(stats.rows_read>0);
      if(replay){
        assert.equal(stats.rows_written,0);
        assert.deepEqual(parsed,original);
      }else{
        assert.ok(stats.rows_written>0);
        original=parsed;
      }
      results.push(stats);
    }
    return original;
  }
  if(process.argv[2]==="--dense"){
    let initialCash=0;
    const reversed=[];
    for(let i=0;i<96;i++){
      const {entry}=await pair("income","entries?familyId=home",{kind:"income",effectiveDate:day,currency:"USD",
        amountMinor:"1000",cashAccountId:"cash",categoryAccountId:"income",attendanceRecord:true,
        note:"Dense ingreso "+(i+1),
        lateReason:"Benchmark local sintetico",
        payments:[{accountId:"cash",method:"cash",amountMinor:"600"},{accountId:"cash",method:"transfer",amountMinor:"400"}]},
      "dense-income-"+String(i+1).padStart(3,"0"));
      assert.ok(entry.id);
      initialCash+=600;
      if(i<2)reversed.push(entry.id);
    }
    for(let i=0;i<reversed.length;i++){
      const reverse=await pair("reverse","entries/"+reversed[i]+"/reverse?familyId=home",
        {effectiveDate:day,reason:"Reverso de prueba densa"},"dense-reverse-"+String(i+1));
      assert.equal(reverse.entry.reversalOfEntryId,reversed[i]);
      initialCash-=600;
    }
    const opening=10000;
    const counted=opening+initialCash;
    const {closure}=await pair("close","cash-closure?familyId=home&accountId=cash&date="+day,
      {date:day,openingCashMinor:String(opening),countedCashMinor:String(counted),lateReason:"Cierre de prueba densa"},
      "dense-close");
    assert.equal(closure.expectedCashMinor,String(counted));
    assert.equal(closure.countedCashMinor,String(counted));
    assert.equal(closure.differenceMinor,"0");
    const rowCounts={};
    for(const [table,count] of [["journal_entries",98],["journal_payments",196],["cash_account_closures",1]]){
      rowCounts[table]=await db.prepare("SELECT count(*) AS n FROM "+table).first("n");
      assert.equal(rowCounts[table],count);
    }
    rowCounts.attendanceEntries=await db.prepare("SELECT count(*) AS n FROM journal_entries WHERE attendance_record=1").first("n");
    assert.equal(rowCounts.attendanceEntries,96);
    const maxima={};
    for(const operation of ["income","reverse","close"]){
      const samples=results.filter(result=>result.operation===operation);
      maxima[operation]={};
      for(const replay of [false,true]){
        const requests=samples.filter(row=>row.replay===replay);
        maxima[operation][replay?"replay":"initial"]={samples:requests.length,
          maxRowsRead:Math.max(...requests.map(row=>row.rows_read)),
          maxRowsWritten:Math.max(...requests.map(row=>row.rows_written)),
          maxStatements:Math.max(...requests.map(row=>row.statements))};
      }
    }
    console.log(JSON.stringify({mode:"dense",source:"Miniflare D1 local",incomeCount:96,reversalCount:2,
      closure:{openingCashMinor:String(opening),expectedCashMinor:closure.expectedCashMinor,
        countedCashMinor:closure.countedCashMinor,differenceMinor:closure.differenceMinor,
        rows:rowCounts.cash_account_closures},maxima,rowCounts},null,2));
    return;
  }
  const {entry}=await pair("income","entries?familyId=home",{kind:"income",effectiveDate:day,currency:"USD",
    amountMinor:"1000",cashAccountId:"cash",categoryAccountId:"income",attendanceRecord:true,
    note:"QA pagos mixtos",lateReason:"Prueba de registro histórico",
    payments:[{accountId:"cash",method:"cash",amountMinor:"600"},{accountId:"cash",method:"transfer",amountMinor:"400"}]});
  assert.ok(entry.id);
  const reverse=await pair("reverse","entries/"+entry.id+"/reverse?familyId=home",{effectiveDate:day,reason:"Prueba de anulación"});
  assert.equal(reverse.entry.reversalOfEntryId,entry.id);
  const {closure}=await pair("close","cash-closure?familyId=home&accountId=cash&date="+day,
    {date:day,openingCashMinor:"100",countedCashMinor:"100",lateReason:"Cierre de prueba"});
  assert.equal(closure.differenceMinor,"0");
  for(const [table,count] of [["journal_entries",2],["journal_payments",4],["cash_account_closures",1]]){
    assert.equal(await db.prepare("SELECT count(*) AS n FROM "+table).first("n"),count);
  }
  console.log(JSON.stringify({source:"Miniflare D1 local",results},null,2));
}

try{await bench();}
finally{try{await mf?.dispose();}finally{rmSync(temp,{recursive:true,force:true});}}
