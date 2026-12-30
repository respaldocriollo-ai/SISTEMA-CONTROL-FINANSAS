// Disposable D1 + workerd. No developer .dev.vars, seed, pilot config, cookies or external requests.
import assert from "node:assert/strict";
import {randomBytes,createHash} from "node:crypto";
import {readdirSync,readFileSync,cpSync,mkdtempSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {spawn,spawnSync} from "node:child_process";
import {createServer} from "node:net";
import {once} from "node:events";
import {setTimeout as wait} from "node:timers/promises";

const root=fileURLToPath(new URL("../",import.meta.url));
const dir=mkdtempSync(join(tmpdir(),"finansas-after-close-"));
const session=randomBytes(32).toString("hex");

const wrangler=join(root,"node_modules/wrangler/bin/wrangler.js");
const env={PATH:process.env.PATH,HOME:dir,XDG_CONFIG_HOME:dir,WRANGLER_SEND_METRICS:"false",CI:"true",
  WRANGLER_DISABLE_CONFIG_REDIRECT:"true",WRANGLER_DISABLE_DEV_REGISTRY:"true",WRANGLER_LOG:"error",
  HTTP_PROXY:"http://127.0.0.1:1",HTTPS_PROXY:"http://127.0.0.1:1",NO_PROXY:"127.0.0.1,localhost,::1"};
let server;
try {
  for(const name of ["src","shared","public","migrations","node_modules/@noble/hashes"]) cpSync(join(root,name),join(dir,name),{recursive:true});
  const write=(name,data)=>writeFileSync(join(dir,name),data,{mode:0o600});
  write("entry.ts",`globalThis.fetch=async()=>{throw new Error("Outbound fetch disabled in local test")};
    export {default,PasswordExecutor} from "./src/worker.ts";`);
  write("wrangler.json",JSON.stringify({name:"finansas-after-close-local",main:"entry.ts",
    compatibility_date:"2025-04-01",compatibility_flags:["nodejs_compat"],
    durable_objects:{bindings:[{name:"PASSWORD_EXECUTOR",class_name:"PasswordExecutor"}]},
    migrations:[{tag:"v1",new_sqlite_classes:["PasswordExecutor"]}],
    d1_databases:[{binding:"DB",database_name:"after-close-local",database_id:"00000000-0000-0000-0000-000000000000"}]}));
  write(".dev.vars","FINANCE_EVENTS_ENABLED=true\nFINANCE_EVENTS_FAMILY=home\n");
  const now=Date.now();
  write("migrations/9999_synthetic.sql",`
    INSERT INTO families VALUES ('home','Synthetic');
    INSERT INTO users VALUES ('a','TestOwner','unused',NULL);
    INSERT INTO family_memberships VALUES ('home','a','owner',NULL);
    INSERT INTO books(family_id,id,kind,name,currency,time_zone) VALUES
      ('home','one','project','Local shop','USD','UTC'),('home','two','project','Hidden shop','USD','UTC');
    INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
      ('home','one','cash','Money','cash'),('home','one','bank','Bank','cash');
    INSERT INTO sessions(token_hash,user_id,created_at,expires_at)
      VALUES ('${createHash("sha256").update(session).digest("hex")}','a',${now},${now+300000});
  `);
  write("schema.sql",readdirSync(join(dir,"migrations")).filter(f=>f.endsWith(".sql")).sort()
    .map(f=>readFileSync(join(dir,"migrations",f),"utf8")).join("\n"));
  const migration=spawnSync(process.execPath,[wrangler,"d1","execute","DB","--local","--file=schema.sql"],{
    cwd:dir,env,timeout:90000,encoding:"utf8"});
  assert.equal(migration.status,0,"Error al migrar D1 temporal");
  const probe=createServer();
  probe.listen(0,"127.0.0.1");
  await once(probe,"listening");
  const port=probe.address().port;
  probe.close();
  await once(probe,"close");
  const origin="http://127.0.0.1:"+port;
  server=spawn(process.execPath,[wrangler,"dev","--local","--ip","127.0.0.1","--port",String(port),"--inspector-port","0"],
    {env,cwd:dir,stdio:"ignore"});
  const send=(path,options={})=>fetch(origin+"/api/v1/"+path,{...options,redirect:"error",signal:AbortSignal.timeout(8000)});
  for(let n=0;n<=100;n++){
    if(server.exitCode!==null || n===100) throw new Error("No se inició Wrangler local");
    if((await send("health",{signal:AbortSignal.timeout(500)}).catch(()=>null))?.ok) break;
    await wait(250);
  }
  async function request(path,method,body,headers,status=200){
    const response=await send(path,{method,body:JSON.stringify(body),headers:{"content-type":"application/json",...headers}});
    assert.equal(response.status,status,method+" "+path+" HTTP "+response.status);
    assert.equal(response.headers.get("cache-control"),"no-store");
    return response.json();
  }
  const api=(resource,body,key="k",query="")=>request("books/one/"+resource+"?familyId=home"+query,
    body?"POST":"GET",body,{origin,cookie:"__Host-finansas_session="+session,"idempotency-key":key},body?201:200);
  const date=new Date().toISOString().slice(0,10);
  const {id}=await api("finance/contracts",{currency:"USD",kind:"borrowed",name:"Private loan",
    counterparty:"Private bank",startDate:"2020-01-01",limitMinor:"100000"});
  const closure={date,openingCashMinor:"0",countedCashMinor:"0"};
  await api("cash-closure",closure,"k","&accountId=cash");
  await api("cash-closure",closure,"k","&accountId=bank");
  await api("cash-closure",closure);
  const transfer={effectiveDate:date,currency:"USD",amountMinor:"33",fromAccountId:"cash",toAccountId:"bank",note:"Private"};
  const finance={effectiveDate:date,currency:"USD",sequence:1,operation:"disbursement",cashId:"cash",method:"transfer",
    reason:"Private",principalMinor:"999"};
  const events="finance/contracts/"+id+"/events";
  for(let i=0;i<2;i++){
    await api("transfers",transfer,"transfer");
    await api(events,finance,"finance");
  }
  const {notifications}=await api("notifications");
  assert.deepEqual(notifications.map(n=>n.kind).sort(),["finance_after_close","transfer_after_close"]);
  assert.doesNotMatch(JSON.stringify(notifications),/Private|amountMinor|cashId/);
  const {closure:saved}=await api("cash-closure",undefined,"k","&accountId=cash&date="+date);
  assert.equal(saved.expectedCashMinor,"0");
  assert.equal(saved.laterEntries,2);
  console.log("D1 local OK · dos avisos, reintentos sin duplicados y cierre intacto.");
} finally {
  if(server && server.exitCode===null && !server.signalCode){
    const closed=once(server,"exit");
    server.kill("SIGINT");
    const timer=setTimeout(()=>server.kill("SIGKILL"),10000);
    try{await closed;}finally{clearTimeout(timer);}
  }
  rmSync(dir,{recursive:true,force:true});
}
