// Synthetic journal operations on disposable local Miniflare D1. Run with node scripts/check-fees-d1.mjs.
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
  check(args.length===0);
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

try{
 setup();
 const db=await start(); const cookie="__Host-finansas_session="+"a".repeat(64);
 for(const s of ["INSERT INTO users VALUES ('a','Synthetic','x',NULL)","INSERT INTO families VALUES ('home','Home')","INSERT INTO family_memberships VALUES ('home','a','owner',NULL)","INSERT INTO books(family_id,id,kind,name,currency,time_zone) VALUES ('home','one','project','Shop','USD','UTC')","INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES('home','one','general','Reception','cash')"]){
   await db.prepare(s).run();
 }
 await db.prepare("INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES (?,?,?,?)").bind(await tokenHash('a'.repeat(64)),'a',Date.now(),Date.now()+120000).run();
 const today=new Date().toISOString().slice(0,10);
 await db.prepare("INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES('home','one','income','Service','income'),('home','one','paid','Fees','expense'),('home','one','cash','Private','cash')").run();
 async function send(path,body){
   const stats={statements:0,rows_read:0,rows_written:0};
   const response=await worker.fetch(new Request("https://app.test/api/v1/books/one/"+path,{method:body?"POST":"GET",body:JSON.stringify(body),headers:{origin:"https://app.test",cookie,"content-type":"application/json","idempotency-key":crypto.randomUUID()}}),{DB:meter(db,stats)});
   const data=await response.json();
   console.log(body?.action??path,response.status,data.code??"OK",stats);
   assert.ok(response.ok);return data;
 }
 const reception="reception?familyId=home&date="+today;
 await send(reception,{action:"configure",accounts:["general","cash"],version:0});
 await send(reception,{action:"open",amount:"2500",note:"Synthetic",version:1});
 const path="fees?familyId=home&cashId=cash&month="+today.slice(0,7);
 await send(path,{payment:"paid",currency:"USD",revision:0,rules:[{income:"income",bps:5000,costs:[],template:[{amount:"1400",label:"Materials"}]}]});
 const {entry}=await send("entries?familyId=home",{kind:"income",categoryAccountId:"income",amountMinor:"6000",cashAccountId:"cash",currency:"USD",effectiveDate:today,attendanceRecord:true,payments:[{method:"cash",accountId:"cash",amountMinor:"6000"}]});
 const range="&from="+today+"&to="+today;
 const url=path+"&mode=settlements"+range;
 async function post(body){const {seq,revision}=await send(url);return send(url,{seq,revision,currency:"USD",...body});}
 await post({action:"advance",day:today,method:"cash",amount:"500",note:"Prepaid"});
 const {id}=await post({action:"approve",expected:"2300",items:[{id:entry.id,bps:5000,costs:[{amount:"1400",label:"Materials"}],reason:"Service"}],note:"Settlement"});
 await post({action:"pay",day:today,method:"transfer",amount:"1000",note:"Paid"});
 const {payments}=await send(url+"&event="+id);
 assert.deepEqual(payments.map(p=>p.amount),["500","1000"]);
 const {fees}=await send("summary?familyId=home"+range);
 assert.equal(fees.due,"800");assert.equal(fees.adjusted,"3700");
 const drawer=await send(reception);
 assert.equal(drawer.expected,"8000");
 await send(reception,{action:"close",amount:"8000",expected:"8000",reserve:"4000",note:"Synthetic",version:2});
 console.log("Owner solo, fee D1 OK");
}finally{await mf?.dispose();rmSync(temp,{recursive:true,force:true});}
