// node scripts/smoke-filings-pilot.mjs --local
// Authorized operator only: node scripts/smoke-filings-pilot.mjs --pilot <deployed full SHA>
// Re-pin only after independently checking the replacement synthetic owner.
// Compute SHA-256 of UTF-8 accounts.json owner.username (no whitespace or newline)
// with createHash("sha256").update(fixture.owner.username).digest("hex").
// To recalculate just the public username pin, use the following local command:
// node -e 'const f=require("/workspace/scratch/finansas-pilot-fixture/accounts.json");console.log(require("node:crypto").createHash("sha256").update(f.owner.username).digest("hex"))'
// Never print the fixture, password, TOTP seed/code, session or response body.
// Keep filings-holder-v1.json next to the fixture. This ID prevents adopting a namesake.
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
const source=directory+"accounts.json",lock=directory+"filings-v1.lock";
const holderMarker=directory+"filings-holder-v1.json";
const ownerFingerprint="578f8f994f7c1bcf0102e928f5af6e53a6a16929a46b35ad782db6a18e1517a5";
const family="synthetic-pilot-finansas";
const [mode,sha]=process.argv.slice(2);
const local=mode==="--local";
const version=local?"0".repeat(40):sha;
const uuid=value=>typeof value==="string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value);
let stage="opciones",status,locked=false,localOrigin,server,dir,holderId,session,fixture,dispatch;
const check=(condition,what)=>{if(!condition){stage=what;throw Error("FILINGS_CHECK_FAILED");}};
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
  if(key) headers["idempotency-key"]="qa-filings-v1-"+key;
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
  const issuer={name:"QA Declaraciones ficticias sin actividad v1",country:"EC",taxIdentifier:"0000000000002"};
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
  const obligations=["vat"];
  const checkState=(row,revision)=>{
    const enabled=revision===1;
    check(match(row,{...identity,revision,enabled,effectiveDate:revision?effectiveDate:null}),"estado fiscal inesperado");
    if(!enabled) check(row.profile===null,"perfil activo imprevisto");
    else check(match(row.profile,{regime,activity,sourceUrl,effectiveDate}) &&
      Number.isSafeInteger(row.profile.reviewedAt) && JSON.stringify(row.profile.obligations)===JSON.stringify(obligations),
      "perfil de prueba distinto del esperado");
  };
  check(/^[a-f0-9]{32}$/.test(holderVersion) && [0,1].includes(initial.revision),"revisión ajena al ensayo");
  checkState(initial,initial.revision);
  const common={reviewed:true,holderVersion,effectiveDate};
  const activation={...common,enabled:true,revision:0,reason:"Revisión sintética de activación",regime,activity,sourceUrl,obligations};
  const save=async body=>{
    const key=body.enabled?"enable":"disable";
    const receipt=await api(key,path,{body,key});
    check(match(receipt,{holderId,enabled:body.enabled,revision:body.revision+1,effectiveDate}),"recibo incorrecto");
  };
  // The isolated, synthetic holder remains enabled so a retry can check every
  // original receipt without reactivating the profile or adding any revisions.
  const filingPath=base+"/fiscal-filings";
  if(initial.revision===0){
    const absent=await api("requiere perfil activo",filingPath+"?year=2025",{expected:422});
    check(absent.code==="FISCAL_PROFILE_REQUIRED","perfil inactivo no protegido");
  }
  await save(activation);
  checkState(await api("verificar activación",path),1);
  const filing={reviewed:true,holderVersion,profileRevision:1,obligation:"vat",period:"2025-02"};
  const query="?year=2025&obligation=vat&period=2025-02";
  const steps=[
    {state:"pending",date:"2025-02-15",reference:null,amountMinor:null},
    {state:"prepared",date:"2025-03-01",reference:"DRAFT-A",amountMinor:"1450"},
    {state:"submitted",date:"2025-03-02",reference:"FORM-A",amountMinor:"1450"},
    {state:"paid",date:"2025-03-03",reference:"PAY-A",amountMinor:"1450"},
    {state:"correction",date:"2025-03-04",reference:"FORM-B",amountMinor:"1550"},
    {state:"paid",date:"2025-03-05",reference:"PAY-B",amountMinor:"1550"}
  ];
  const read=async params=>{
    const page=await api("consulta de declaraciones",filingPath+params);
    check(match(page,{holderId,holderVersion,profileRevision:1,currency:"USD",year:"2025"}) &&
      JSON.stringify(page.obligations)===JSON.stringify(obligations) && page.nextBefore===null,
      "alcance de declaraciones inesperado");
    return page.filings;
  };
  const verify=(record,revision)=>check(match(record,{...steps[revision-1],obligation:filing.obligation,
    period:filing.period,revision}) && Number.isSafeInteger(record.recordedAt),"registro de declaración ajeno");
  const history=async()=>{
    const rows=await read(query);
    check(rows.length<=steps.length,"historial de declaraciones ajeno");
    rows.forEach((row,index)=>verify(row,rows.length-index));
    const year=await read("?year=2025");
    check(year.length===(rows.length?1:0),"declaraciones ajenas");
    if(rows.length) verify(year[0],rows.length);
    return rows.length;
  };
  const existing=await history();
  for(const [revision,step] of steps.entries()){
    const body={...filing,...step,revision};
    const key="step-"+revision;
    if(step.state==="paid"){
      const rejected=await api("conflicto en importe del pago",filingPath,
        {body:{...body,amountMinor:"1400"},key:key+"-wrong",expected:409});
      check(rejected.code==="FISCAL_FILING_CONFLICT","pago discordante");
    }
    for(let attempt=0;attempt<2;attempt++){
      const receipt=await api("estado "+step.state,filingPath,{body,key});
      check(match(receipt,{obligation:filing.obligation,period:filing.period,revision:revision+1,state:step.state}),
        "recibo de estado incorrecto");
    }
    if(revision>=existing){
      const current=await read("?year=2025");
      check(current.length===1,"estado no registrado");
      verify(current[0],revision+1);
    }
  }
  const reused=await api("reutilización de clave",filingPath,
    {body:{...filing,...steps[2],revision:2,reference:"FORM-C"},key:"step-2",expected:409});
  check(reused.code==="IDEMPOTENCY_CONFLICT","clave reutilizada");
  check(await history()===steps.length,"revisiones duplicadas o incompletas");
  const earlier=await read(query+"&before=4");
  check(earlier.length===3,"cursor de revisiones incorrecto");
  earlier.forEach((row,index)=>verify(row,3-index));
  await verifyPaper();
  await api("sin sesión",filingPath+"?year=2025",{anonymous:true,expected:401});
  await api("aislamiento familiar","families/synthetic-absent/legal-entities/"+holderId+"/fiscal-filings?year=2025",{expected:404});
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
  console.log((local?"Local (dos pasadas)":"Piloto")+": declaración, pagos, sustitutiva, seis revisiones, papel vacío, aislamiento y cierre de sesión OK.");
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
  dir=mkdtempSync(join(tmpdir(),"finansas-filings-"));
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
  write("wrangler.json",JSON.stringify({name:"finansas-filings-local",main:"entry.ts",
    compatibility_date:"2025-04-01",compatibility_flags:["nodejs_compat"],
    durable_objects:{bindings:[{name:"PASSWORD_EXECUTOR",class_name:"PasswordExecutor"}]},
    migrations:[{tag:"v1",new_sqlite_classes:["PasswordExecutor"]}],
    d1_databases:[{binding:"DB",database_name:"filings-local",database_id:"00000000-0000-0000-0000-000000000000"}]}));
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
