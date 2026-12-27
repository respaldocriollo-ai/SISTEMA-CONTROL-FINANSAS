// node scripts/smoke-match-pilot.mjs --local
// Authorized operator only: node scripts/smoke-match-pilot.mjs --pilot <deployed full SHA>
// Re-pin only after independently checking the replacement synthetic owner.
// Compute SHA-256 of UTF-8 accounts.json owner.username (no whitespace or newline)
// with createHash("sha256").update(fixture.owner.username).digest("hex").
// To recalculate just the public username pin, use the following local command:
// node -e 'const f=require("/workspace/scratch/finansas-pilot-fixture/accounts.json");console.log(require("node:crypto").createHash("sha256").update(f.owner.username).digest("hex"))'
// Never print the fixture, password, TOTP seed/code, session or response body.
// Keep match-holder-v1.json and match-v1.json next to the fixture. This ID prevents adopting a namesake.
// If interrupted during creation, check the dedicated project manually before
// restoring the marker. Do not blindly remove a lock while a run may be active.
import {createHash,randomBytes,randomUUID} from "node:crypto";
import {existsSync,lstatSync,readFileSync,writeFileSync,unlinkSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {spawn,spawnSync} from "node:child_process";
import {createServer} from "node:net";
import {once} from "node:events";
import {setTimeout as wait} from "node:timers/promises";

import {readdirSync,cpSync,mkdtempSync,rmSync} from "node:fs";
import {totpAt} from "../src/identity/crypto.ts";

const pilot="https://sistema-control-finansas-piloto.mundo-aventuras-saber.workers.dev";
const directory="/workspace/scratch/finansas-pilot-fixture/";
const source=directory+"accounts.json",marker=directory+"match-v1.json",lock=directory+"match-v1.lock";
const holderMarker=directory+"match-holder-v1.json";
const ownerFingerprint="578f8f994f7c1bcf0102e928f5af6e53a6a16929a46b35ad782db6a18e1517a5";
const family="synthetic-pilot-finansas";
const project="QA conciliación documental v1";
const currency="USD",timeZone="America/Guayaquil",day="2025-02-15";
const range="&from="+day+"&to="+day;
const [mode,sha]=process.argv.slice(2);
const local=mode==="--local";
const version=local?"0".repeat(40):sha;
const uuid=value=>typeof value==="string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value);
let stage="opciones",status,locked=false,localOrigin,server,dir,holderId,session,recordedId,fixture,dispatch;
const check=(condition,what)=>{if(!condition){stage=what;throw Error("MATCH_CHECK_FAILED");}};
const digest=text=>createHash("sha256").update(text).digest("hex");
const match=(object,fields)=>Object.entries(fields).every(([key,value])=>object?.[key]===value);

async function configure(){
  check((local && process.argv.length===3) || (mode==="--pilot" && process.argv.length===4 &&
    /^[a-f0-9]{40}$/.test(version)),"uso: --local o --pilot <SHA completo>");
  if(!local){
    stage="fixture protegido";
    check(lstatSync(directory.slice(0,-1)).isDirectory(),"directorio de pruebas");
    const stat=lstatSync(source);
    check(stat.isFile() && (stat.mode&0o777)===0o600,"permisos privados del fixture");
    const data=JSON.parse(readFileSync(source,"utf8"));
    check(digest(data.owner.username)===ownerFingerprint,"huella del titular sintético");
    fixture={family:data.family,book:data.book,owner:data.owner};
    writeFileSync(lock,"exclusive\n",{flag:"wx",mode:0o600});
    locked=true;
    if(existsSync(holderMarker)){
      check(lstatSync(holderMarker).isFile(),"registro de titular");
      holderId=JSON.parse(readFileSync(holderMarker,"utf8")).holderId;
      check(uuid(holderId),"registro de titular");
    }
    if(existsSync(marker)){
      check(!!holderId,"falta marcador de titular");
      check(lstatSync(marker).isFile(),"registro de proyecto");
      recordedId=JSON.parse(readFileSync(marker,"utf8")).bookId;
      check(uuid(recordedId),"registro de proyecto");
    }
    dispatch=(url,init)=>fetch(url,init);
  }else{
    await configureLocal();
    dispatch=(url,init)=>fetch(url,init);
  }
  check(fixture.family===family && uuid(fixture.book) && typeof fixture.owner.password==="string" &&
    fixture.owner.password.length>0 && /^[a-f0-9]{40}$/i.test(fixture.owner.totpHex),"identidad y familia sintéticas");
}

async function api(label,path,{body,key,expected=body?201:200,anonymous=false}={}){
  stage=label;status=undefined;
  const origin=local?localOrigin:pilot;
  const url=new URL("/api/v1/"+path,origin);
  check(url.origin===origin && url.pathname.startsWith("/api/v1/"),"origen del piloto");
  const headers={accept:"application/json",origin};
  if(body) headers["content-type"]="application/json";
  if(key) headers["idempotency-key"]="qa-match-v1-"+key;
  if(session && !anonymous) headers.cookie=session;
  const res=await dispatch(url,{method:body?"POST":"GET",headers,body:body?JSON.stringify(body):undefined,
    cache:"no-store",redirect:"error",signal:AbortSignal.timeout(20000)});
  status=res.status;
  if(path==="auth/login" && status===200){
    session=res.headers.getSetCookie().map(v=>v.split(";")[0]).find(v=>/^__Host-finansas_session=[a-f0-9]{64}$/.test(v));
    check(session,"sesión temporal");
  }
  check(!res.redirected && res.status===expected && res.headers.get("cache-control")==="no-store" &&
    res.headers.get("x-finansas-version")===version,label);
  return res.json();
}

async function run(){
  const books=[];
  for(const archived of [false,true]){
    let cursor="";
    for(let pages=0;;pages++){
      check(pages<20,"paginación de proyectos");
      const page=await api("proyectos","books?familyId="+family+"&archived="+archived+"&after="+encodeURIComponent(cursor));
      books.push(...page.books.filter(b=>b.familyId===family));
      if(!page.nextCursor) break;
      cursor=page.nextCursor;
    }
  }
  const control=books.find(b=>b.id===fixture.book && b.role==="owner");
  check(control,"titular del espacio de control");
  const route=(id,resource,query="",scope=family)=>"books/"+id+"/"+resource+"?familyId="+scope+query;
  const entityPath="families/"+family+"/legal-entities";
  // Deliberately not a real RUC. No fiscal filing or tax service is involved.
  const issuer={name:"QA Titular documental v1",country:"EC",taxIdentifier:"SYNTH-QA-MATCH-001"};
  const entities=await api("titulares",entityPath);
  const matches=entities.legalEntities.filter(e=>e.name===issuer.name || e.taxIdentifier===issuer.taxIdentifier);
  check(!entities.nextCursor && (holderId?matches.length===1 && matches[0].id===holderId &&
    match(matches[0],issuer) && !matches[0].archivedAt:!matches.length),"titular previo ajeno");
  if(!holderId){
    check(!books.some(b=>b.name===project),"proyecto previo sin titular de pruebas");
    const {legalEntity}=await api("crear titular",entityPath,{body:issuer});
    check(uuid(legalEntity.id) && match(legalEntity,issuer),"titular creado");
    holderId=legalEntity.id;
    if(!local) writeFileSync(holderMarker,JSON.stringify({holderId})+"\n",{mode:0o600,flag:"wx"});
  }
  check(books.every(b=>b.legalEntityId!==holderId || b.id===recordedId),"titular compartido");
  const found=books.filter(b=>b.name===project);
  check(recordedId?found.length===1 && found[0].id===recordedId && found[0].role==="owner":!found.length,
    "proyecto duplicado, desconocido o archivado");
  const book=found[0]??(await api("crear proyecto","books",{body:{familyId:family,name:project,currency,timeZone,legalEntityId:holderId}})).book;
  check(uuid(book.id) && book.id!==control.id && match(book,{familyId:family,kind:"project",name:project,currency,timeZone,legalEntityId:holderId}),
    "identidad del proyecto de prueba");
  if(!recordedId){
    recordedId=book.id;
    if(!local) writeFileSync(marker,JSON.stringify({bookId:recordedId})+"\n",{mode:0o600,flag:"wx"});
  }
  const path=(resource,params="")=>route(book.id,resource,params);
  const plans=[["Caja documental QA","cash"],["Servicio documental QA","income"]];
  const accounts=await api("catálogo",path("accounts","&includeArchived=true"));
  check(!accounts.nextCursor && accounts.accounts.length<=plans.length && accounts.accounts.every(a=>!a.archivedAt &&
    uuid(a.id) && plans.some(([name,kind])=>match(a,{name,kind}))) &&
    new Set(accounts.accounts.map(a=>a.name)).size===accounts.accounts.length,"cuentas ajenas");
  const today=new Intl.DateTimeFormat("sv-SE",{timeZone,year:"numeric",month:"2-digit",day:"2-digit"}).format();
  const trial=await api("actividad previa",path("trial-balance","&from="+today+"&to="+today));
  check(trial.postingCount===0 || trial.postingCount===3 && accounts.accounts.length===2,"actividad contable ajena");
  const inbox=await api("bandeja",path("invoice-inbox"));
  check(inbox.ready && inbox.issuerTaxId===issuer.taxIdentifier && !inbox.nextOffset && inbox.invoices.length<=1 &&
    inbox.invoices.every(i=>i.invoiceId==="qa-match-v1"),"bandeja ajena");
  const ids=[];
  for(const [name,kind] of plans){
    const account=accounts.accounts.find(a=>a.name===name)??(await api("crear cuenta",path("accounts"),{body:{name,kind}})).account;
    check(uuid(account.id) && match(account,{name,kind}),"cuenta de prueba");
    ids.push(account.id);
  }
  const [cashAccountId,categoryAccountId]=ids;
  const lines=[{method:"cash",amountMinor:"1000"},{method:"transfer",amountMinor:"500"}];
  const amountMinor="1500",note="QA conciliación documental v1";
  const payload={currency,kind:"income",effectiveDate:day,amountMinor,note,
    categoryAccountId,cashAccountId,lateReason:"Ensayo histórico sintético",
    payments:lines.map(l=>({...l,accountId:cashAccountId}))};
  const old=await api("verificar diario",path("entries",range));
  check(!old.nextCursor && old.entries.length===trial.postingCount/3 && old.entries.every(e=>
    match(e,{currency,kind:"income",effectiveDate:day,amountMinor,note,cashAccountId,categoryAccountId})),
    "movimientos ajenos al ensayo");
  const {entry}=await api("registrar ingreso",path("entries"),{body:payload,key:"journal"});
  check(uuid(entry.id) && (!old.entries.length || old.entries[0].id===entry.id),"ingreso duplicado");
  const balance=async()=>{
    const statement=await api("extracto",path("accounts/"+cashAccountId+"/statement",range));
    check(statement.openingMinor==="0" && statement.closingMinor===amountMinor,"saldo alterado");
    const summary=await api("resultado",path("summary",range));
    check(match(summary,{currency,incomeMinor:amountMinor,expenseMinor:"0",netMinor:amountMinor}),"resultado alterado");
  };
  await balance();
  const source={establishment:"001",pointOfSale:"002"};
  const common={...source,invoiceId:"qa-match-v1",issuerTaxId:issuer.taxIdentifier,date:day,currency,amountMinor};
  const eventId="qa-matched-payment";
  const data={...source,events:[
    {...common,eventId:"qa-matched-issue",kind:"issued",dueDate:day,version:1,number:"QA-001-002-V1",baseMinor:amountMinor,taxMinor:"0"},
    {...common,eventId,kind:"paid",version:2,paymentId:"qa-pay-v1",lines}
  ]};
  const preview=await api("vista previa",path("invoice-inbox/preview"),{body:data,expected:200});
  check(preview.reviewRequired && preview.accepted===(inbox.invoices.length?0:2),"documento incompleto o distinto");
  const receipt=await api("importar factura",path("invoice-inbox"),{body:{...data,previewHash:preview.previewHash},key:"import"});
  check(receipt.accepted===2,"factura duplicada");
  const matchesPath=path("invoice-matches");
  const get=async()=>{
    const page=await api("conciliación de factura",matchesPath+"&date="+day);
    check(page.holderId===holderId && page.currency===currency && page.events.length===1 && !page.nextOffset,"alcance documental");
    const event=page.events[0];
    check(match(event,{...source,eventId,invoiceId:common.invoiceId,amountMinor,kind:"paid",date:day}) &&
      event.lines.length===2 && event.lines.every(l=>lines.some(expected=>match(l,expected))),"desglose documental");
    return event;
  };
  const before=await get();
  check(["unmatched","matched","unlinked"].includes(before.state) && Number.isSafeInteger(before.revision) &&
    (before.state==="matched"?before.entryId===entry.id:before.candidates.length===1 &&
      match(before.candidates[0],{entryId:entry.id,note})),"candidato no identificado");
  const revision=before.state==="matched"?before.revision-1:before.revision;
  const link={action:"link",eventId,entryId:entry.id,revision};
  const act=async body=>{
    const result=await api(body.action,matchesPath,{body,key:body.action+"-"+body.revision});
    check(match(result,{eventId,entryId:entry.id,action:body.action,revision:body.revision+1}),"revisión incorrecta");
  };
  await act(link);
  await act(link);
  const linked=await get();
  check(match(linked,{state:"matched",entryId:entry.id,revision:revision+1}) && !linked.candidates.length,"vínculo ausente");
  await balance();
  const unlink={...link,action:"unlink",reason:"Retiro de prueba sintética",revision:revision+1};
  await act(unlink);
  await act(unlink);
  const last=await get();
  check(match(last,{state:"unlinked",entryId:null,revision:revision+2}) &&
    last.candidates.length===1 && last.candidates[0].entryId===entry.id,"retiro sin liberar movimiento");
  await balance();
  await api("sin sesión",matchesPath+"&date="+day,{anonymous:true,expected:401});
  await api("aislamiento familiar",route(book.id,"invoice-matches","&date="+day,"synthetic-absent"),{expected:404});

}
async function main(){
  await configure();
  const health=await api("salud","health");
  check(health.version===version && health.status==="ok" && health.dependencies?.d1==="ok","versión y D1");
  const {username,password,totpHex}=fixture.owner;
  const code=await totpAt(Buffer.from(totpHex,"hex"),Math.floor(Date.now()/30000));
  const login=await api("autenticación","auth/login",{body:{username,password,code,trust:false},expected:200});
  const me=await api("identidad","auth/me");
  check(login.user?.username===username && me.user?.username===username && me.user.id===login.user.id,"titular sintético");
  await run();
  if(local) await run();
}
try{
  try{await main();}
  finally{
    if(session){
      const prior={stage,status};
      await api("cerrar sesión","auth/logout",{body:{},expected:200});
      await api("verificar revocación","auth/me",{expected:401});
      session=undefined;
      ({stage,status}=prior);
    }
  }
  console.log((local?"Local (dos pasadas)":"Piloto")+": conciliación, retiro, saldo, aislamiento y cierre de sesión OK.");
}catch{
  console.error("Ensayo detenido · "+stage+(status?" · HTTP "+status:"")+(session?" · verificar cierre de sesión":""));
  process.exitCode=1;
}finally{
  if(server && server.exitCode===null && !server.signalCode){
    const closed=once(server,"exit");
    server.kill();
    await closed;
  }
  if(dir) rmSync(dir,{recursive:true,force:true});
  if(locked) unlinkSync(lock);
}

async function configureLocal(){
  stage="iniciar Wrangler aislado";
  const root=fileURLToPath(new URL("../",import.meta.url));
  dir=mkdtempSync(join(tmpdir(),"finansas-match-"));
  const {encryptTotp,passwordVerifier,randomToken}=await import("../src/identity/crypto.ts");
  const owner={username:"smoke-local",password:randomToken(),totpHex:randomBytes(20).toString("hex")};
  fixture={family,owner,book:randomUUID()};
  const encryptionKey=randomToken();
  const password=await passwordVerifier(owner.password);
  const credential=await encryptTotp(Buffer.from(owner.totpHex,"hex"),encryptionKey,"qa");
  const wrangler=join(root,"node_modules/wrangler/bin/wrangler.js");
  const env={PATH:process.env.PATH,HOME:dir,XDG_CONFIG_HOME:dir,WRANGLER_SEND_METRICS:"false",CI:"true",
  WRANGLER_DISABLE_CONFIG_REDIRECT:"true",WRANGLER_DISABLE_DEV_REGISTRY:"true",WRANGLER_LOG:"error",
  HTTP_PROXY:"http://127.0.0.1:1",HTTPS_PROXY:"http://127.0.0.1:1",NO_PROXY:"127.0.0.1,localhost,::1"};
  for(const name of ["src","shared","migrations","node_modules/@noble/hashes"]) cpSync(join(root,name),join(dir,name),{recursive:true});
  const write=(name,data)=>writeFileSync(join(dir,name),data,{mode:0o600});
  write("entry.ts",`globalThis.fetch=async()=>{throw new Error("Outbound fetch disabled in local test")};
    export {default,PasswordExecutor} from "./src/worker.ts";`);
  write("wrangler.json",JSON.stringify({name:"finansas-match-local",main:"entry.ts",
    compatibility_date:"2025-04-01",compatibility_flags:["nodejs_compat"],
    durable_objects:{bindings:[{name:"PASSWORD_EXECUTOR",class_name:"PasswordExecutor"}]},
    migrations:[{tag:"v1",new_sqlite_classes:["PasswordExecutor"]}],
    d1_databases:[{binding:"DB",database_name:"match-local",database_id:"00000000-0000-0000-0000-000000000000"}]}));
  write(".dev.vars","TOTP_KEY="+encryptionKey+"\nAPP_VERSION="+version+"\n");
  write("migrations/9999_synthetic.sql",`
    INSERT INTO families VALUES ('${family}','Synthetic');
    INSERT INTO users VALUES ('qa','${owner.username}','${password}',NULL);
    INSERT INTO totp_credentials VALUES ('qa','${credential}','1',1,NULL);
    INSERT INTO family_memberships VALUES ('${family}','qa','owner',NULL);
    INSERT INTO books(family_id,id,kind,name,currency,time_zone) VALUES
      ('${family}','${fixture.book}','project','Control','USD','UTC');
  `);
  // Apply the complete ordered schema in a single disposable D1 process.
  write("schema.sql",readdirSync(join(dir,"migrations")).filter(f=>f.endsWith(".sql")).sort()
    .map(f=>readFileSync(join(dir,"migrations",f),"utf8")).join("\n"));
  const migration=spawnSync(process.execPath,[wrangler,"d1","execute","DB","--local","--file=schema.sql"],{
    cwd:dir,env,timeout:180000,encoding:"utf8"});
  check(migration.status===0,"Error al migrar D1 temporal");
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
  localOrigin=origin;
}
