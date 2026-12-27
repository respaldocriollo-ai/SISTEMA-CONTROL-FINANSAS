// node scripts/smoke-fiscal-pilot.mjs --local
// Authorized operator only: node scripts/smoke-fiscal-pilot.mjs --pilot <deployed full SHA>
// Re-pin only after independently checking the replacement synthetic owner.
// Compute SHA-256 of UTF-8 accounts.json owner.username (no whitespace or newline)
// with createHash("sha256").update(fixture.owner.username).digest("hex").
// To recalculate just the public username pin, use the following local command:
// node -e 'const f=require("/workspace/scratch/finansas-pilot-fixture/accounts.json");console.log(require("node:crypto").createHash("sha256").update(f.owner.username).digest("hex"))'
// Never print the fixture, password, TOTP seed/code, session or response body.
// Keep fiscal-holder-v1.json next to the fixture. This ID prevents adopting a namesake.
// If interrupted during creation, check the dedicated holder manually before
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
const source=directory+"accounts.json",lock=directory+"fiscal-v1.lock";
const holderMarker=directory+"fiscal-holder-v1.json";
const ownerFingerprint="578f8f994f7c1bcf0102e928f5af6e53a6a16929a46b35ad782db6a18e1517a5";
const family="synthetic-pilot-finansas";
const [mode,sha]=process.argv.slice(2);
const local=mode==="--local";
const version=local?"0".repeat(40):sha;
const uuid=value=>typeof value==="string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value);
let stage="opciones",status,locked=false,localOrigin,server,dir,holderId,session,fixture,dispatch;
const check=(condition,what)=>{if(!condition){stage=what;throw Error("FISCAL_CHECK_FAILED");}};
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
  if(key) headers["idempotency-key"]="qa-fiscal-v1-"+key;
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
  const entityPath="families/"+family+"/legal-entities";
  // Deliberately not a real RUC. No fiscal filing or tax service is involved.
  const issuer={name:"QA Fiscal ficticio sin actividad v1",country:"EC",taxIdentifier:"0000000000001"};
  const entities=await api("titulares",entityPath);
  const matches=entities.legalEntities.filter(e=>e.name===issuer.name || e.taxIdentifier===issuer.taxIdentifier);
  check(!entities.nextCursor && (holderId?matches.length===1 && matches[0].id===holderId &&
    match(matches[0],issuer) && !matches[0].archivedAt:!matches.length),"titular previo ajeno");
  if(!holderId){
    const {legalEntity}=await api("crear titular",entityPath,{body:issuer});
    check(uuid(legalEntity.id) && match(legalEntity,issuer),"titular creado");
    holderId=legalEntity.id;
    if(!local) writeFileSync(holderMarker,JSON.stringify({holderId})+"\n",{mode:0o600,flag:"wx"});
  }
  check(books.every(b=>b.legalEntityId!==holderId),"titular compartido");
  const base=entityPath+"/"+holderId;
  const path=base+"/fiscal-profile";
  const effectiveDate="2025-02-15";
  const verifyPaper=async()=>{
    const month=effectiveDate.slice(0,7);
    const paper=await api("papel de trabajo vacío",base+"/fiscal-workpaper?month="+month);
    check(match(paper.holder,{...issuer,id:holderId,archived:false}) && paper.reviewRequired===true &&
      paper.month===month && paper.warnings.includes("NO_PROJECTS") && paper.warnings.includes("UNVERIFIED_RUC") &&
      paper.projects.length===0 && paper.totals.length===0,"actividad o proyectos ajenos");
  };
  await verifyPaper();
  const initial=await api("perfil actual",path);
  const {holderVersion}=initial;
  const identity={holderId,holderName:issuer.name,taxIdentifier:issuer.taxIdentifier,holderVersion};
  const sourceUrl="https://www.sri.gob.ec/impuesto-al-valor-agregado-iva";
  const regime="Régimen sintético QA";
  const activity="Prueba aislada sin actividad";
  const obligations=["vat","income","withholding","ats"];
  const checkState=(row,revision)=>{
    const enabled=revision===1;
    check(match(row,{...identity,revision,enabled,effectiveDate:revision?effectiveDate:null}),"estado fiscal inesperado");
    if(!enabled) check(row.profile===null,"perfil activo imprevisto");
    else check(match(row.profile,{regime,activity,sourceUrl,effectiveDate}) &&
      Number.isSafeInteger(row.profile.reviewedAt) && JSON.stringify(row.profile.obligations)===JSON.stringify(obligations),
      "perfil de prueba distinto del esperado");
  };
  check(/^[a-f0-9]{32}$/.test(holderVersion) && [0,1,2].includes(initial.revision),"revisión ajena al ensayo");
  checkState(initial,initial.revision);
  const common={reviewed:true,holderVersion,effectiveDate};
  const activation={...common,enabled:true,revision:0,reason:"Revisión sintética de activación",regime,activity,sourceUrl,obligations};
  const deactivation={...common,enabled:false,revision:1,reason:"Cierre de la prueba sintética"};
  const save=async body=>{
    const key=body.enabled?"enable":"disable";
    const receipt=await api(key,path,{body,key});
    check(match(receipt,{holderId,enabled:body.enabled,revision:body.revision+1,effectiveDate}),"recibo incorrecto");
  };
  // Each run must observe at most two immutable revisions. Retrying a completed
  // run checks both original receipts without reactivating the profile.
  await save(activation);
  await save(activation);
  checkState(await api("estado tras activar o reintentar",path),initial.revision===2?2:1);
  await verifyPaper();
  await save(deactivation);
  await save(deactivation);
  checkState(await api("estado final",path),2);
  await verifyPaper();
  await api("sin sesión",path,{anonymous:true,expected:401});
  await api("aislamiento familiar","families/synthetic-absent/legal-entities/"+holderId+"/fiscal-profile",{expected:404});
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
  console.log((local?"Local (dos pasadas)":"Piloto")+": perfil fiscal, dos revisiones, papel vacío, aislamiento y cierre de sesión OK.");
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
  dir=mkdtempSync(join(tmpdir(),"finansas-fiscal-"));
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
  write("wrangler.json",JSON.stringify({name:"finansas-fiscal-local",main:"entry.ts",
    compatibility_date:"2025-04-01",compatibility_flags:["nodejs_compat"],
    durable_objects:{bindings:[{name:"PASSWORD_EXECUTOR",class_name:"PasswordExecutor"}]},
    migrations:[{tag:"v1",new_sqlite_classes:["PasswordExecutor"]}],
    d1_databases:[{binding:"DB",database_name:"fiscal-local",database_id:"00000000-0000-0000-0000-000000000000"}]}));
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
