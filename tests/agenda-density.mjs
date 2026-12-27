// Optional local A/B rehearsal. Run with node tests/agenda-density.mjs.
import assert from "node:assert/strict";
import {Miniflare,convertV4MiniflareOptions} from "miniflare";
import {spawnSync} from "node:child_process";
import {mkdtempSync,readdirSync,readFileSync,writeFileSync,rmSync} from "node:fs";
import {join} from "node:path";
import {fixture} from "./planning-fixture.ts";
import {tokenHash} from "../src/identity/crypto.ts";
import {monthlyFlows,calendarSnapshot} from "../src/agenda.ts";

// From e4fc0d8, replacing only the results leg of the same calendar snapshot.
const baseline = `WITH bounds AS (SELECT ? AS family,? AS book,? AS start,? AS end),
results AS (
  SELECT e.effective_date AS date,'entry' AS source,e.id,a.kind,
    CASE WHEN e.kind=a.kind THEN e.amount_minor ELSE -e.amount_minor END AS amount
  FROM bounds b CROSS JOIN journal_entries e ON e.family_id=b.family AND e.book_id=b.book
    AND e.effective_date BETWEEN b.start AND b.end
  CROSS JOIN ledger_accounts a ON a.family_id=e.family_id AND a.book_id=e.book_id AND a.id=e.category_account_id
  WHERE a.kind IN ('income','expense')
  UNION ALL
  SELECT e.effective_date,'finance',e.id,a.kind,
    CASE WHEN (a.kind='expense')=(p.side='debit') THEN p.amount_minor ELSE -p.amount_minor END
  FROM bounds b CROSS JOIN finance_events e ON e.family_id=b.family AND e.book_id=b.book
    AND e.effective_date BETWEEN b.start AND b.end
  CROSS JOIN finance_postings p ON p.family_id=e.family_id AND p.book_id=e.book_id AND p.event_id=e.id
  CROSS JOIN ledger_accounts a ON a.family_id=p.family_id AND a.book_id=p.book_id AND a.id=p.account_id
  WHERE a.kind IN ('income','expense')
)
SELECT date,COUNT(DISTINCT source||':'||id) AS movements,
  CAST(SUM(CASE WHEN kind='income' THEN amount ELSE 0 END) AS TEXT) AS incomeMinor,
  CAST(SUM(CASE WHEN kind='expense' THEN amount ELSE 0 END) AS TEXT) AS expenseMinor
FROM results GROUP BY date ORDER BY date`;

const root=join(import.meta.dirname,"..");
const temp=mkdtempSync("/tmp/finansas-agenda-density-");
const binding="00000000-0000-0000-0000-000000000000";
const env={PATH:process.env.PATH,HOME:temp,XDG_CONFIG_HOME:temp,WRANGLER_SEND_METRICS:"false",CI:"true",
  WRANGLER_DISABLE_CONFIG_REDIRECT:"true",WRANGLER_DISABLE_DEV_REGISTRY:"true",WRANGLER_LOG:"error",
  HTTP_PROXY:"http://127.0.0.1:1",HTTPS_PROXY:"http://127.0.0.1:1",NO_PROXY:"127.0.0.1,localhost,::1"};
const write=(file,text)=>writeFileSync(join(temp,file),text,{mode:0o600});
let mf;
function check(ok){if(!ok)throw Error("failed");}
function setup(){
  check(process.argv.length===2);
  const folder=join(root,"migrations");
  write("schema.sql",readdirSync(folder).filter(file=>file.endsWith(".sql")).sort()
    .map(file=>readFileSync(join(folder,file),"utf8")).join("\n"));
  write("wrangler.json",JSON.stringify({name:"agenda-density-local",compatibility_date:"2025-04-01",
    d1_databases:[{binding:"DB",database_name:"agenda-density",database_id:binding}]}));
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

const params=["home","one","2024-02-01","2024-02-29"];
const pair=params.slice(0,2);
const cookie=await tokenHash("a".repeat(64));
const ranges=[cookie,Date.now(),...pair,...params,...pair,1,"2024-02","2024-02",...params,...params,...params];
const args=[ranges,[...ranges,...params]];
const before=calendarSnapshot.replace(monthlyFlows,baseline);
assert.notEqual(before,calendarSnapshot);
const after=calendarSnapshot;
function seed(count,start,prefix) {
  return `WITH RECURSIVE data(n) AS (SELECT 0 UNION ALL SELECT n+1 FROM data WHERE n+1<${count})
  INSERT INTO journal_entries(family_id,book_id,id,actor_id,effective_date,created_at,currency,amount_minor,kind,
    cash_account_id,category_account_id,idempotency_key,request_hash)
  SELECT 'home','one',printf('${prefix}-%032d',n),'a',date('${start}','+'||(n%29)||' days'),n+1,'USD',n+101,
    'expense','cash','expense','${prefix}'||n,'h' FROM data`;
}
const all=[seed(10000,"2024-01-01","history"),seed(10000,"2024-02-01","test")];
const checkRows=(payload,count)=>{
  const {days}=JSON.parse(payload);
  assert.equal(days.length,29);
  assert.equal(days.reduce((n,d)=>n+d.movements,0),count);
  assert.equal(days.reduce((n,d)=>n+Number(d.expenseMinor),0),count*(count-1)/2+101*count);
};
async function compare(read,n,count){
  const samples=[[],[]],reads=[new Set(),new Set()];
  let reference;
  for(let i=0;i<n+4;i++)for(const j of i%2?[0,1]:[1,0]){
    const start=performance.now();
    const {payload,rows}=await read(j);
    const ms=performance.now()-start;
    if(!reference){reference=payload;checkRows(payload,count);}
    assert.equal(payload,reference);
    if(i>=4)samples[j].push(ms);
    if(rows!==undefined)reads[j].add(rows);
  }
  return samples.map((times,i)=>{
    times.sort((a,b)=>a-b);
    const at=p=>Number(times[Math.ceil(p*n)-1].toFixed(3));
    return {n,p50:at(.5),p95:at(.95),rows:[...reads[i]]};
  });
}
async function bench(){
  const {sql}=await fixture();
  try{
    for(const seed of all)sql.exec(seed);
    const plan=query=>sql.prepare("EXPLAIN QUERY PLAN "+query).all(...(query===baseline?params:[...params,...params]))
      .map(row=>row.detail).filter(d=>/TEMP B-TREE|journal_by_date|finance_by_date/.test(d));
    console.log(JSON.stringify({sqlite:sql.prepare("SELECT sqlite_version() version").get().version,
      oldPlan:plan(baseline),newPlan:plan(monthlyFlows)}));
    const prepared=[before,after].map(query=>sql.prepare(query));
    console.log(JSON.stringify({sqliteMs:await compare(i=>prepared[i].get(...args[i]),32,10000)}));
  }finally{sql.close();}
  setup();
  const db=await start();
  await db.batch([
    "INSERT INTO families VALUES ('home','Home')",
    "INSERT INTO users VALUES ('a','Owner','x',NULL)",
    "INSERT INTO family_memberships VALUES ('home','a','owner',NULL)",
    "INSERT INTO books(family_id,id,kind,name,currency,time_zone) VALUES ('home','one','project','Shop','USD','UTC')",
    "INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES ('home','one','cash','Cash','cash'),('home','one','expense','Goods','expense')",
  ].map(q=>db.prepare(q)));
  // Small compatibility check only. Keep dense fixtures in memory.
  for(const q of [seed(29,"2024-01-01","past"),seed(29,"2024-02-01","today")])await db.prepare(q).run();
  await db.prepare("INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES (?,'a',?,?)")
    .bind(cookie,Date.now()-60000,Date.now()+120000).run();
  const bound=[before,after].map((q,i)=>db.prepare(q).bind(...args[i]));
  console.log(JSON.stringify({d1LocalMs:await compare(async i=>{
    const answer=await bound[i].all();
    assert.equal(answer.meta.rows_written,0);
    return {payload:answer.results[0].payload,rows:answer.meta.rows_read};
  },10,29)}));
}
try{await bench();}finally{if(mf)await mf.dispose();rmSync(temp,{recursive:true,force:true});}
