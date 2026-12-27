// node scripts/smoke-finance-pilot.mjs --local
// Authorized operator only: node scripts/smoke-finance-pilot.mjs --pilot <deployed full SHA>
// Re-pin only after independently checking the replacement synthetic owner.
// Compute SHA-256 of UTF-8 accounts.json owner.username (no whitespace or newline)
// with createHash("sha256").update(fixture.owner.username).digest("hex").
// To recalculate just the public username pin, use the following local command:
// node -e 'const f=require("/workspace/scratch/finansas-pilot-fixture/accounts.json");console.log(require("node:crypto").createHash("sha256").update(f.owner.username).digest("hex"))'
// Never print the fixture, password, TOTP seed/code, session or response body.
// Keep finance-v1.json next to the fixture. This ID prevents adopting a namesake.
// If interrupted during creation, check the dedicated project manually before
// restoring the marker. Do not blindly remove a lock while a run may be active.
import {setTimeout as delay} from "node:timers/promises";
import {createHash,randomBytes,randomUUID} from "node:crypto";
import {existsSync,lstatSync,readFileSync,writeFileSync,unlinkSync} from "node:fs";
import {totpAt} from "../src/identity/crypto.ts";

const pilot="https://sistema-control-finansas-piloto.mundo-aventuras-saber.workers.dev";
const directory="/workspace/scratch/finansas-pilot-fixture/";
// Opt in with --local-journal or --pilot-journal SHA. Use a dedicated
// synthetic project and fixed keys, never issue entries in a regular book.
const journal=process.argv[2]==="--local-journal" || process.argv[2]==="--pilot-journal";
const source=directory+"accounts.json",marker=directory+(journal?"journal-race-v1.json":"finance-v1.json"),lock=directory+"finance-v1.lock";
const ownerFingerprint="578f8f994f7c1bcf0102e928f5af6e53a6a16929a46b35ad782db6a18e1517a5";
const family="synthetic-pilot-finansas";
const project=journal?"QA reintentos v1":"QA financiación aislada v1";
const currency="USD",timeZone="America/Guayaquil",day="2025-02-15";
const range="&from="+day+"&to="+day;
const [mode,sha]=process.argv.slice(2);
const local=mode==="--local" || mode==="--local-journal";
const version=local?"0".repeat(40):sha;
const uuid=value=>typeof value==="string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value);
let stage="opciones",status,locked=false,sql,session,recordedId,fixture,dispatch;
const check=(condition,what)=>{if(!condition){stage=what;throw Error("FINANCE_CHECK_FAILED");}};
const digest=text=>createHash("sha256").update(text).digest("hex");
const match=(object,fields)=>Object.entries(fields).every(([key,value])=>object?.[key]===value);

async function configure(){
  check((local && process.argv.length===3) || ((mode==="--pilot" || mode==="--pilot-journal") && process.argv.length===4 &&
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
    if(existsSync(marker)){
      check(lstatSync(marker).isFile(),"registro de proyecto");
      recordedId=JSON.parse(readFileSync(marker,"utf8")).bookId;
      check(uuid(recordedId),"registro de proyecto");
    }
    dispatch=(url,init)=>fetch(url,init);
  }else{
    // In-process Worker with a disposable SQLite database, no file or network access to pilot.
    const {fixture:create,adapter}=await import("../tests/planning-fixture.ts");
    const {default:worker}=await import("../src/worker.ts");
    const {encryptTotp,passwordVerifier,randomToken}=await import("../src/identity/crypto.ts");
    ({sql}=await create());
    const owner={username:"smoke-local",password:randomToken(),totpHex:randomBytes(20).toString("hex")};
    fixture={family,owner,book:randomUUID()};
    const env={DB:adapter(sql),TOTP_KEY:randomToken(),APP_VERSION:version,FINANCE_EVENTS_ENABLED:"true",FINANCE_EVENTS_FAMILY:family};
    sql.prepare("INSERT INTO users VALUES ('qa',?,?,NULL)").run(owner.username,await passwordVerifier(owner.password));
    sql.prepare("INSERT INTO totp_credentials VALUES ('qa',?,'1',1,NULL)")
      .run(await encryptTotp(Buffer.from(owner.totpHex,"hex"),env.TOTP_KEY,"qa"));
    sql.prepare("INSERT INTO families VALUES (?,'QA')").run(family);
    sql.prepare("INSERT INTO family_memberships VALUES (?,'qa','owner',NULL)").run(family);
    sql.prepare("INSERT INTO books(family_id,id,kind,name,currency,time_zone) VALUES(?,?,'project','Control','USD','UTC')")
      .run(family,fixture.book);
    dispatch=(url,init)=>worker.fetch(new Request(url,init),env);
  }
  check(fixture.family===family && uuid(fixture.book) && typeof fixture.owner.password==="string" &&
    fixture.owner.password.length>0 && /^[a-f0-9]{40}$/i.test(fixture.owner.totpHex),"identidad y familia sintéticas");
}

async function api(label,path,{body,key,expected=body?201:200,anonymous=false}={}){
  stage=label;status=undefined;
  const origin=local?"https://local.invalid":pilot;
  const url=new URL("/api/v1/"+path,origin);
  check(url.origin===origin && url.pathname.startsWith("/api/v1/"),"origen del piloto");
  const headers={accept:"application/json",origin};
  if(body) headers["content-type"]="application/json";
  if(key) headers["idempotency-key"]="qa-finance-v1-"+key;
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
  const writable=await api("habilitación del piloto",route(control.id,"finance/contracts"));
  check(writable.financeEventsEnabled===true && writable.financeEventsWritable===true,"escritura de financiación deshabilitada");
  const found=books.filter(b=>b.name===project);
  check(recordedId?found.length===1 && found[0].id===recordedId && found[0].role==="owner":!found.length,
    "proyecto duplicado, desconocido o archivado");
  const book=found[0]??(await api("crear proyecto","books",{body:{familyId:family,name:project,currency,timeZone}})).book;
  check(uuid(book.id) && book.id!==control.id && match(book,{familyId:family,kind:"project",name:project,currency,timeZone,legalEntityId:null}),
    "identidad del proyecto de prueba");
  if(!recordedId){
    recordedId=book.id;
    if(!local) writeFileSync(marker,JSON.stringify({bookId:recordedId})+"\n",{mode:0o600,flag:"wx"});
  }
  const path=(resource,params="")=>route(book.id,resource,params);
  const plans=journal?[["Caja QA","cash"],["Actividad QA","income"]]:[["Banco QA","cash"],["Interés QA","expense"],["Comisión QA","expense"]];
  const contract={name:"Préstamo QA",kind:"borrowed",currency,counterparty:"Entidad QA",startDate:day,limitMinor:"100000"};
  const accounts=await api("catálogo",path("accounts","&includeArchived=true"));
  check(!accounts.nextCursor && accounts.accounts.length<=plans.length && accounts.accounts.every(a=>!a.archivedAt &&
    uuid(a.id) && plans.some(([name,kind])=>match(a,{name,kind}))) &&
    new Set(accounts.accounts.map(a=>a.name)).size===accounts.accounts.length,"cuentas ajenas");
  if(journal){
    const {runJournalRace}=await import("./pilot-journal-race.mjs");
    return runJournalRace({api,path,plans,accounts,check,uuid,local,delay});
  }
  const contracts=await api("contratos",path("finance/contracts","&status=all"));
  check(contracts.financeEventsWritable && !contracts.nextOffset && contracts.contracts.length<=1 &&
    contracts.contracts.every(c=>!c.archivedAt && match(c,{...contract,currency:undefined})),"contratos ajenos");
  const obligations=await api("obligaciones",path("obligations"));
  check(!obligations.nextOffset && obligations.obligations.length<=1 && obligations.obligations.every(o=>o.contractId===contracts.contracts[0]?.id &&
    o.kind==="loan" && o.dueDate===day && !o.cancelledAt && o.amountMinor==="11200"),"obligaciones ajenas");
  const previous=contracts.contracts[0];
  const initial=previous?await api("comprobar historial",path("finance/contracts/"+previous.id+"/events")):{events:[]};
  const bank=accounts.accounts.find(a=>a.name===plans[0][0]);
  check(initial.events.length<=4 && !initial.nextBefore && initial.events.every(e=>e.cashId===bank?.id &&
    e.effectiveDate===day && e.reference==="qa-finance-v1-"+e.sequence),"actividad financiera ajena");
  const today=new Intl.DateTimeFormat("sv-SE",{timeZone,year:"numeric",month:"2-digit",day:"2-digit"}).format();
  const trial=await api("verificar actividad previa",path("trial-balance","&from="+today+"&to="+today));
  // All account postings from inception through today must come from our fixture.
  // The draw has two legs. Each installment/reversal has four, including fees.
  check(trial.postingCount===[0,2,6,10,14][initial.events.length],"actividad contable ajena");
  const ids=[];
  for(const [name,kind] of plans){
    const account=accounts.accounts.find(a=>a.name===name)??(await api("crear cuenta",path("accounts"),{body:{name,kind}})).account;
    check(uuid(account.id) && match(account,{name,kind}),"cuenta de prueba");
    ids.push(account.id);
  }
  const [cashId,interestId,feeId]=ids;
  const {id}=await api("préstamo",path("finance/contracts"),{body:contract,key:"contract"});
  check(uuid(id) && (!contracts.contracts.length||contracts.contracts[0].id===id),"préstamo ajeno");
  const events="finance/contracts/"+id+"/events";
  const breakdown={principalMinor:"10000",interestMinor:"1000",feeMinor:"200"};
  const due={kind:"loan",direction:"payable",currency,contractId:id,counterparty:contract.counterparty,dueDate:day,amountMinor:"11200",breakdown};
  const {id:obligationId}=await api("crear cuota",path("obligations"),{body:due,key:"installment"});
  check(uuid(obligationId),"vencimiento");
  const payment={operation:"payment",cashId,interestId,feeId,obligationId,...breakdown};
  const receipts=[];
  async function post(sequence,input){
    const body={currency,effectiveDate:day,reason:"Ensayo sintético aislado",reference:"qa-finance-v1-"+sequence,sequence,...input};
    const result=await api("movimiento "+sequence,path(events),{body,key:"event-"+sequence});
    check(uuid(result.id) && result.sequence===sequence,"recibo de movimiento");
    receipts.push(result.id);
    if(sequence===2){
      const replay=await api("reintento de cuota",path(events),{body,key:"event-2"});
      check(replay.id===result.id,"movimiento duplicado");
    }
  }
  await post(1,{operation:"disbursement",principalMinor:"100000",cashId,method:"deposit"});
  await post(2,{...payment,method:"transfer",obligationRevision:1});
  await post(3,{reversalOf:receipts[1]});
  await post(4,{...payment,method:"deposit",obligationRevision:3});
  const ledger=await api("saldo del préstamo",path(events));
  check(ledger.balanceMinor==="90000" && ledger.drawnMinor==="100000" && ledger.events.length===4 &&
    ledger.events.every(e=>e.id===receipts[e.sequence-1]) && ledger.events[1].reversalOf===receipts[1],"saldo final");
  const saved=await api("cuota aplicada",path("obligations"));
  check(saved.obligations.length===1 && match(saved.obligations[0],{id:obligationId,paidMinor:"11200",remainingMinor:"0",revision:4}) &&
    saved.obligations[0].payments.length===3,"aplicaciones duplicadas");
  const summary=await api("resultado",path("summary",range));
  check(match(summary,{currency,incomeMinor:"0",expenseMinor:"1200",netMinor:"-1200"}),"principal contabilizado como resultado");
  const statement=await api("extracto de banco",path("accounts/"+cashId+"/statement",range));
  check(statement.lines.length===4 && statement.lines.every(l=>l.sourceKind==="finance") &&
    statement.openingMinor==="0" && statement.closingMinor==="88800","extracto de banco");
  const cut=await api("corte",path("cash-cut-report",range+"&accountId="+cashId));
  check(!cut.attendances.length && cut.financeMovements.length===4 && cut.financeMovements.every(m=>receipts.includes(m.id)) &&
    cut.financeMovements.reduce((n,m)=>n+BigInt(m.signedMinor),0n)===88800n &&
    cut.financeMovements.find(m=>m.id===receipts[2])?.isReversal===true,"detalle del corte");
  await api("sin sesión",path(events),{anonymous:true,expected:401});
  await api("aislamiento de proyectos",route(control.id,events),{expected:404});
  await api("aislamiento de familia",route(book.id,events,"","synthetic-absent"),{expected:404});
  await api("aislamiento de caja",route(control.id,"cash-cut-report",range+"&accountId="+cashId),{expected:404});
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
  console.log(journal?"Journal retries, reversal and logout verified.":(local?"Local (dos pasadas)":"Piloto")+": financiación, cuota, reverso, corte, resultados, aislamiento y cierre de sesión OK.");
}catch{
  console.error("Ensayo detenido · "+stage+(status?" · HTTP "+status:"")+(session?" · verificar cierre de sesión":""));
  process.exitCode=1;
}finally{
  sql?.close();
  if(locked) unlinkSync(lock);
}
