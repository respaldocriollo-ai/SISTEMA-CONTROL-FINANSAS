// Offline worker rehearsal. No deploy, remote binding, saved session or real account.
import {randomBytes,createHash} from "node:crypto";
import {spawn,spawnSync} from "node:child_process";
import {cpSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {createServer} from "node:net";
import {once} from "node:events";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {setTimeout as wait} from "node:timers/promises";
import {encryptTotp,passwordVerifier,totpAt} from "../src/identity/crypto.ts";
import {trustExpiresAt} from "../src/identity/device-trust.ts";

const root=fileURLToPath(new URL("../",import.meta.url));
const bases=new Map([
  ["1a737a5","1a737a505cdf31f4bf7084daac2cfa6a6adf315c"],
  ["00d7758","00d77589a9c6a58a471bb72f20f6e3caacda09ea"],
]);
const args=process.argv.slice(2);
const base=args.length===0?"1a737a5":args.length===2 && args[0]==="--base"?args[1]:null;
const previous=bases.get(base);
const renewal=base==="00d7758";
const temp=mkdtempSync("/tmp/finansas-session-");
const host="127.0.0.1", port=19941, origin="http://"+host+":"+port;
const wrangler=join(root,"node_modules/wrangler/bin/wrangler.js");
const env={PATH:process.env.PATH,HOME:temp,XDG_CONFIG_HOME:temp,GIT_CONFIG_GLOBAL:"/dev/null",GIT_CONFIG_NOSYSTEM:"1",
  CI:"true",WRANGLER_SEND_METRICS:"false",WRANGLER_LOG:"error",WRANGLER_DISABLE_CONFIG_REDIRECT:"true",
  WRANGLER_DISABLE_DEV_REGISTRY:"true",HTTP_PROXY:"http://127.0.0.1:1",HTTPS_PROXY:"http://127.0.0.1:1",NO_PROXY:host+",localhost"};
const random=()=>randomBytes(32).toString("hex");
const key=random();
const actor=(id,username)=>({id,username,password:random(),secret:randomBytes(20)});
const owner=actor("a","synthetic.owner"),manager=actor("b","synthetic.manager");
const reader=actor("c","synthetic.reader");
const expired={id:crypto.randomUUID(),session:random(),device:random()};
const expiredCookie="__Host-finansas_device="+expired.device;
const expiredSession="__Host-finansas_session="+expired.session;
const digest=value=>createHash("sha256").update(value).digest("hex");
const dir=stage=>join(temp,stage);
const write=(name,value)=>writeFileSync(dir(name),value,{mode:0o600});
let stage="inicio",worker,version;
class RehearsalFailure extends Error {}
function check(condition,reason){
  if(!condition)throw new RehearsalFailure(reason);
}

async function freePort(){
  const probe=createServer();
  probe.listen(port,host);
  await once(probe,"listening");
  const closed=once(probe,"close");
  probe.close();
  await closed;
}

function collect(){
  mkdirSync(dir("old"));
  const source=spawnSync("git",["archive","--format=tar",previous,"src","shared","migrations"],
    {cwd:root,env,maxBuffer:12*1024*1024,timeout:15000});
  check(source.status===0,"git archive "+base);
  check(spawnSync("tar",["-xf","-"],{cwd:dir("old"),env,input:source.stdout,timeout:15000}).status===0,"archivo anterior");
  const fingerprint=createHash("sha256");
  for(const folder of ["src","shared","migrations"]){
    const base=join(root,folder);
    const files=readdirSync(base,{recursive:true,withFileTypes:true})
      .filter(item=>item.isFile() && /\.(ts|json|sql)$/.test(item.name))
      .map(item=>join(item.parentPath,item.name).slice(root.length)).sort();
    for(const local of files){
      const bytes=readFileSync(join(root,local));
      const dest=join("new",local);
      mkdirSync(join(dir(dest),".."),{recursive:true});
      write(dest,bytes);
      fingerprint.update(local).update("\0").update(bytes);
    }
  }
  // Deliberately refuse a schema mismatch rather than imply rollback safety
  // across migrations that this test did not apply or restore.
  const schema=where=>readdirSync(dir(where+"/migrations")).filter(name=>name.endsWith(".sql")).sort()
    .map(name=>"-- "+name+"\n"+readFileSync(dir(where+"/migrations/"+name),"utf8")).join("\n");
  const sql=schema("old");
  check(sql===schema("new"),"los esquemas difieren, se necesita un ensayo de migración");
  cpSync(join(root,"node_modules/@noble/hashes"),dir("node_modules/@noble/hashes"),{recursive:true});
  write(".dev.vars","TOTP_KEY="+key+"\n");
  for(const name of ["old","new"]){
    write(name+".ts",`globalThis.fetch=async()=>{throw Error("Outbound disabled")};
      export {default,PasswordExecutor} from "./${name}/src/worker.ts";`);
  }
  return {sql,current:fingerprint.digest("hex").slice(0,40)};
}

function configure(name,tag){
  version=tag;
  write("wrangler.json",JSON.stringify({name:"session-upgrade-local",main:name+".ts",vars:{APP_VERSION:version},
    compatibility_date:"2025-04-01",compatibility_flags:["nodejs_compat"],
    durable_objects:{bindings:[{name:"PASSWORD_EXECUTOR",class_name:"PasswordExecutor"}]},
    migrations:[{tag:"v1",new_sqlite_classes:["PasswordExecutor"]}],
    d1_databases:[{binding:"DB",database_name:"session-upgrade-local",database_id:"00000000-0000-0000-0000-000000000000"}]}));
}

async function seed(sql){
  const now=Date.now();
  const rows=await Promise.all((renewal?[owner,manager,reader]:[owner,manager]).map(async user=>`
    INSERT INTO users VALUES ('${user.id}','${user.username}','${await passwordVerifier(user.password)}',NULL);
    INSERT INTO totp_credentials VALUES ('${user.id}','${await encryptTotp(user.secret,key,user.id)}','1',${now},NULL);`));
  const retiredAt=now-60000;
  const registered=new Date(retiredAt);
  registered.setUTCMonth(registered.getUTCMonth()-6);
  const extra=renewal?`
    INSERT INTO family_memberships VALUES ('home','c','reader',NULL);
    INSERT INTO trusted_devices(token_hash,user_id,created_at,expires_at,public_id,label) VALUES
      ('${digest(expired.device)}','c',${registered.getTime()},${retiredAt},'${expired.id}','Expired tablet');
    INSERT INTO sessions(token_hash,user_id,created_at,expires_at,device_hash) VALUES
      ('${digest(expired.session)}','c',${retiredAt-60000},${retiredAt-60000+43200000},'${digest(expired.device)}');`:"";
  write("schema.sql",sql+"\n"+rows.join("\n")+`
    INSERT INTO families VALUES ('home','Demo'),('away','Other');
    INSERT INTO family_memberships VALUES ('home','a','owner',NULL),('home','b','administrator',NULL);
    INSERT INTO books(family_id,id,kind,name,currency,time_zone) VALUES
      ('home','one','project','Local shop','USD','UTC'),('away','one','project','Hidden shop','USD','UTC');
    INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
      ('home','one','cash','Till','cash'),('home','one','income','Sales','income'),('home','one','expense','Bills','expense');`+extra);
  const result=spawnSync(process.execPath,[wrangler,"d1","execute","DB","--local","--file=schema.sql"],
    {cwd:temp,env,timeout:90000,stdio:"ignore"});
  check(result.status===0,"inicialización D1");
}

async function start(name,tag){
  await freePort();
  configure(name,tag);
  worker=spawn(process.execPath,[wrangler,"dev","--local","--ip",host,"--port",String(port),"--inspector-port","0"],
    {cwd:temp,env,stdio:"ignore"});
  for(let i=0;i<120;i++){
    check(worker.exitCode===null && !worker.signalCode,"arranque del Worker");
    const res=await fetch(origin+"/api/v1/health",{redirect:"error",signal:AbortSignal.timeout(750)}).catch(()=>null);
    if(res?.ok){
      const data=await res.json();
      check(data.version===tag && data.status==="ok" && data.dependencies?.d1==="ok","versión o D1 incorrecta");
      return;
    }
    await wait(250);
  }
  throw new RehearsalFailure("arranque agotado");
}

async function stop(){
  if(worker && worker.exitCode===null && !worker.signalCode){
    const closed=once(worker,"exit");
    worker.kill();
    const timer=setTimeout(()=>worker.kill("SIGKILL"),10000);
    try{await closed;}finally{clearTimeout(timer);}
  }
  worker=null;
}

async function api(path,cookie="",{method="GET",body,status=200,idempotency}={}){
  const res=await fetch(origin+"/api/v1/"+path,{method,redirect:"error",signal:AbortSignal.timeout(30000),
    headers:{origin,"content-type":"application/json",cookie,...(idempotency?{"idempotency-key":idempotency}:{})},
    body:body?JSON.stringify(body):undefined});
  const action=path.split("?")[0].split("/").slice(0,2).join("/");
  check(res.status===status,action+" HTTP "+res.status);
  check(res.headers.get("cache-control")==="no-store" && res.headers.get("x-finansas-version")===version,"cabeceras");
  const data=await res.json();
  if(path==="auth/login" && status===200){
    const headers=res.headers.getSetCookie();
    check(headers.every(v=>/; Secure/i.test(v) && /; HttpOnly/i.test(v) && /; SameSite=Strict/i.test(v)),"atributos de cookies");
    const pick=name=>headers.find(v=>v.startsWith("__Host-finansas_"+name+"="))?.split(";")[0];
    const session=pick("session"),device=pick("device");
    check(session && session.length>64 && data.user?.username===body.username,"usuario o sesión");
    return {session,device};
  }
  check(!res.headers.has("set-cookie"),"rotación inesperada de cookies");
  return data;
}

async function login(user,cookie=""){
  const code=await totpAt(user.secret,Math.floor(Date.now()/30000));
  const result=await api("auth/login",cookie,{method:"POST",body:{username:user.username,password:user.password,code,trust:true,deviceName:"Tablet demo"}});
  check(result.device && result.device.length>64,"confianza no emitida");
  return result;
}
async function trustedLogin(user,original){
  const fresh=await api("auth/login",original.device,{method:"POST",body:{username:user.username,password:user.password}});
  check(!fresh.device && fresh.session!==original.session,"acceso de confianza");
  return fresh.session;
}
const day=new Date().toISOString().slice(0,10);
const range="&from="+day+"&to="+day;
const summary="books/one/summary?familyId=home"+range;
const entries="books/one/entries?familyId=home";
async function access(user,cookie,role){
  check((await api("auth/me",cookie)).user?.id===user.id,"identidad");
  const {books}=await api("books",cookie);
  check(books.length===1 && books[0].familyId==="home" && books[0].id==="one" && books[0].role===role,"alcance de acceso");
  await api("books/one/summary?familyId=away"+range,cookie,{status:404});
}
async function post(cookie,kind,amountMinor){
  const body={kind,effectiveDate:day,currency:"USD",amountMinor,cashAccountId:"cash",categoryAccountId:kind,
    payments:[{method:"cash",amountMinor,accountId:"cash"}],lateReason:"Ensayo local de continuidad"};
  const {entry}=await api(entries,cookie,{method:"POST",idempotency:"demo-"+kind,status:201,body});
  check(entry?.id && entry.amountMinor===amountMinor,"asiento");
  return entry.id;
}
async function balance(cookie,spent){
  const data=await api(summary,cookie);
  const net=spent?"9966":"12345";
  check(data.currency==="USD" && data.incomeMinor==="12345" && data.expenseMinor===(spent?"2379":"0") && data.netMinor===net,
    "resumen contable");
  const statement=await api("books/one/accounts/cash/statement?familyId=home"+range,cookie);
  check(statement.openingMinor==="0" && statement.closingMinor===net,"saldo de caja");
}
async function device(cookie,original){
  const {devices}=await api("auth/devices",cookie);
  const row=devices[0];
  check(devices.length===1 && row.current && row.label==="Tablet demo" &&
    row.expiresAt===trustExpiresAt(new Date(row.createdAt)).getTime(),"confianza o vencimiento");
  if(original)check(row.id===original.id && row.expiresAt===original.expiresAt,"confianza renovada por reinicio");
  return row;
}
async function blocked(sessions,deviceCookie,user=manager){
  for(const cookie of sessions){
    for(const path of ["auth/me","books",summary])await api(path,cookie,{status:401});
  }
  const rejected=await api("auth/login",deviceCookie,{method:"POST",status:403,
    body:{username:user.username,password:user.password}});
  check(rejected.code==="DEVICE_REVOKED","bloqueo persistente");
}

async function expiredAccess(){
  await access(reader,expiredSession,"reader");
  const {devices}=await api("auth/devices",expiredSession);
  check(devices.length===1 && devices[0].id===expired.id && devices[0].current && devices[0].trustExpired,
    "equipo vencido con sesión vigente");
  const response=await api("auth/login",expiredCookie,{method:"POST",status:401,
    body:{username:reader.username,password:reader.password}});
  check(response.code==="TOTP_REQUIRED","acceso sin autenticador con confianza vencida");
}

async function renew(supervisor){
  await expiredAccess();
  // Retain a second browser tab's session on the old credential for the block.
  const fresh=await login(reader,expiredCookie);
  check(fresh.device!==expiredCookie,"credencial sin rotar");
  await access(reader,fresh.session,"reader");
  const {devices}=await api("auth/devices",fresh.session);
  check(devices.length===2 && devices.some(d=>d.current && d.id!==expired.id && !d.trustExpired)
    && devices.some(d=>d.id===expired.id && d.trustExpired && !d.current),"equipos tras renovar");
  await api("device-management/"+expired.id+"?familyId=home",supervisor,{method:"DELETE"});
  await blocked([expiredSession],expiredCookie,reader);
  const row=await device(fresh.session);
  await balance(fresh.session,true);
  return {fresh,row};
}

async function run(){
  stage="preparación";
  check(previous,"uso: --base 1a737a5 o --base 00d7758");
  await freePort();
  const {sql,current}=collect();
  configure("old",previous);
  await seed(sql);
  stage="A inicial";
  await start("old",previous);
  const a=await login(owner),b=await login(manager);
  await access(owner,a.session,"owner");
  await access(manager,b.session,"administrator");
  if(renewal)await expiredAccess();
  const owned=await device(a.session),lost=await device(b.session);
  const income=await post(a.session,"income","12345");
  await balance(b.session,false);
  console.log("A · inicio con autenticador, roles, confianza e ingreso comprobados");
  await stop();
  stage="B actualización";
  await start("new",current);
  await access(owner,a.session,"owner");
  await access(manager,b.session,"administrator");
  await device(a.session,owned);
  await device(b.session,lost);
  await balance(a.session,false);
  check(await post(a.session,"income","12345")===income,"reintento de ingreso");
  const expense=await post(a.session,"expense","2379");
  const newOwner=await trustedLogin(owner,a),newManager=await trustedLogin(manager,b);
  await access(owner,newOwner,"owner");
  await access(manager,newManager,"administrator");
  await device(newOwner,owned);
  await device(newManager,lost);
  await balance(b.session,true);
  await api("device-management/"+lost.id+"?familyId=home",a.session,{method:"DELETE"});
  await blocked([b.session,newManager],b.device);
  const renewed=renewal?await renew(a.session):null;
  if(renewed)console.log("B · renovación con autenticador, bloqueo de la sesión del equipo vencido y aislamiento del nuevo");
  let additional;
  console.log("B · sesión y confianza conservadas, egreso y bloqueo de ambas sesiones comprobados");
  await stop();
  for(const [name,tag,title] of [["old",previous,"A retorno"],["new",current,"B segundo arranque"]]){
    stage=title;
    await start(name,tag);
    await access(owner,a.session,"owner");
    await device(a.session,owned);
    await access(owner,newOwner,"owner");
    await device(newOwner,owned);
    check(await post(a.session,"expense","2379")===expense,"reintento de egreso");
    await balance(newOwner,true);
    await blocked([b.session,newManager],b.device);
    if(renewed){
      await blocked([expiredSession],expiredCookie,reader);
      await access(reader,renewed.fresh.session,"reader");
      await device(renewed.fresh.session,renewed.row);
      if(name==="old")additional=await trustedLogin(reader,renewed.fresh);
      await access(reader,additional,"reader");
      await device(additional,renewed.row);
      await balance(additional,true);
      if(name==="new"){
        await api("device-management/"+renewed.row.id+"?familyId=home",a.session,{method:"DELETE"});
        await blocked([renewed.fresh.session,additional],renewed.fresh.device,reader);
        await balance(a.session,true);
        console.log("B · revocación de la confianza renovada y de las dos sesiones abiertas entre versiones");
      }
    }
    console.log(title+" · acceso válido, saldo íntegro, sin duplicados ni reactivación del equipo perdido");
    await stop();
  }
  console.log("OK D1 local única · "+base+" → copia actual → "+base+" → copia actual");
}

try{await run();}
catch(error){
  const reason=error?.code==="EADDRINUSE"?"puerto 19941 ocupado":error instanceof RehearsalFailure?error.message:"fallo del entorno local";
  console.error("Ensayo interrumpido en "+stage+" · "+reason);
  process.exitCode=1;
}finally{
  await stop();
  rmSync(temp,{recursive:true,force:true});
}
