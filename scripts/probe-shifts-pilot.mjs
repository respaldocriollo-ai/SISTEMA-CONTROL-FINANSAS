// node scripts/probe-shifts-pilot.mjs --local [labelsCSV]
// node scripts/probe-shifts-pilot.mjs --pilot <deployed SHA40> [labelsCSV]
// Only session creation and termination use POST. Output is JSONL, with no identifiers or response data.
import {createHash,randomBytes,randomUUID} from "node:crypto";
import {lstatSync,readFileSync} from "node:fs";
import {setTimeout as delay} from "node:timers/promises";
import {totpAt} from "../src/identity/crypto.ts";

const labels=["alerts","shifts","deliveries","fiscal-profile","filings","filing-history","match-daily"];
const [mode,...args]=process.argv.slice(2);
const local=mode==="--local";
const version=local?"0".repeat(40):args.shift();
const selected=args.length?args[0].split(","):labels;
const fiscal=selected.some(k=>["fiscal-profile","filings","filing-history","workpaper"].includes(k));
const daily=selected.includes("match-daily") || selected.includes("portfolio");
const origin=local?"https://local.invalid":"https://sistema-control-finansas-piloto.mundo-aventuras-saber.workers.dev";
const directory="/workspace/scratch/finansas-pilot-fixture/";
const pin="578f8f994f7c1bcf0102e928f5af6e53a6a16929a46b35ad782db6a18e1517a5";
const family="synthetic-pilot-finansas";
const shiftDay="2025-12-19",invoiceDay="2025-02-15";
const project="QA conciliación documental v1",holder="QA Declaraciones ficticias sin actividad v1";
const uuid=v=>typeof v==="string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v);
let stage="opciones",session,sql,dispatch;
const check=condition=>{if(!condition) throw Error("PROBE_FAILED");};
const at=()=>new Date().toISOString();
const digest=text=>createHash("sha256").update(text).digest("hex");

function pilotFixture(){
  stage="verificación de cuenta sintética";
  check(lstatSync(directory.slice(0,-1)).isDirectory());
  const read=name=>{
    const file=directory+name;
    const stat=lstatSync(file);
    check(stat.isFile() && (stat.mode&0o777)===0o600 && stat.size<65536);
    return JSON.parse(readFileSync(file,"utf8"));
  };
  const fixture=read("accounts.json");
  check(fixture.family===family && digest(fixture.owner.username)===pin);
  const holderId=fiscal?read("filings-holder-v1.json").holderId:null;
  const matchId=daily?read("match-v1.json").bookId:null;
  dispatch=(url,init)=>fetch(url,init);
  return {owner:fixture.owner,book:fixture.book,holderId,matchId};
}

async function api(path,body){
  const url=new URL("/api/v1/"+path,origin);
  check(url.origin===origin && url.pathname.startsWith("/api/v1/"));
  check(!body || path==="auth/login" || path==="auth/logout");
  const headers={origin,accept:"application/json","content-type":"application/json"};
  if(session) headers.cookie=session;
  const res=await dispatch(url,{headers,method:body?"POST":"GET",body:body?JSON.stringify(body):undefined,
    redirect:"error",cache:"no-store",signal:AbortSignal.timeout(30000)});
  if(path==="auth/login" && res.status===200){
    session=res.headers.getSetCookie().map(v=>v.split(";")[0]).find(v=>/^__Host-finansas_session=[a-f0-9]{64}$/.test(v));
    check(session);
  }
  // Only fixed labels and numeric status can enter diagnostics.
  if(res.redirected || res.status!==200){
    stage+=" · HTTP "+res.status;
    check(false);
  }
  if(res.headers.get("cache-control")!=="no-store"){
    stage+=" · caché inesperada";
    check(false);
  }
  if(res.headers.get("x-finansas-version")!==version){
    stage+=" · versión distinta";
    check(false);
  }
  const value=await res.json();
  check(value && !value.code);
  return value;
}

async function verifyScope(book,holderId,matchId){
  stage="comprobación de alcances";
  const books=[];
  let cursor="";
  for(let page=0;;page++){
    check(page<20);
    const rows=await api("books?familyId="+family+"&after="+encodeURIComponent(cursor));
    books.push(...rows.books.filter(b=>b.familyId===family && b.role==="owner"));
    if(!rows.nextCursor) break;
    cursor=rows.nextCursor;
  }
  stage="proyecto de caja";
  check(books.some(b=>b.id===book));
  stage="proyecto de facturación";
  if(daily) check(books.some(b=>b.id===matchId && b.kind==="project" && b.currency==="USD" && b.name===project));
  if(fiscal){
    stage="titular fiscal de prueba";
    const result=await api("families/"+family+"/legal-entities");
    check(!result.nextCursor && result.legalEntities.some(l=>l.id===holderId && !l.archivedAt &&
      l.name===holder && l.country==="EC" && l.taxIdentifier==="0000000000002"));
    check(!books.some(b=>b.legalEntityId===holderId));
  }
}

async function run(){
  check((mode==="--pilot" || local) && /^[a-f0-9]{40}$/.test(version??"") && args.length<=1 &&
    selected.length>0 && selected.length<=8 && new Set(selected).size===selected.length && selected.every(k=>[...labels,"workpaper","portfolio"].includes(k)));
  const {owner,book,holderId,matchId}=local?await localFixture():pilotFixture();
  check(uuid(book) && (!daily || (uuid(matchId) && matchId!==book)) && (!fiscal || uuid(holderId)) &&
    typeof owner.password==="string" && owner.password.length>0 && /^[a-f0-9]{40}$/i.test(owner.totpHex));
  stage="versión y D1";
  const health=await api("health");
  check(health.version===version && health.status==="ok" && health.dependencies?.d1==="ok");
  stage="sesión sintética";
  const login=await api("auth/login",{username:owner.username,password:owner.password,trust:false,
    code:await totpAt(Buffer.from(owner.totpHex,"hex"),Math.floor(Date.now()/30000))});
  const me=await api("auth/me");
  check(me.user?.username===owner.username && login.user?.username===owner.username && login.user.id===me.user.id);
  await verifyScope(book,holderId,matchId);
  const root="books/"+book+"/",scope="?familyId="+family;
  const entity="families/"+family+"/legal-entities/"+holderId+"/";
  const annual=entity+"fiscal-filings?year=2025";
  const paths={
    workpaper:entity+"fiscal-workpaper?month=2025-02",
    portfolio:"books/"+matchId+"/invoice-portfolio"+scope+"&asOf="+invoiceDay+"&state=all&offset=0&export=1",
    alerts:root+"notifications"+scope,
    shifts:root+"cash-closure"+scope+"&date="+shiftDay+"&shifts=1&offset=0",
    deliveries:root+"invoice-deliveries"+scope+"&offset=0",
    "fiscal-profile":entity+"fiscal-profile",
    filings:annual,
    "filing-history":annual+"&obligation=vat&period=2025-02",
    "match-daily":"books/"+matchId+"/invoice-matches"+scope+"&date="+invoiceDay+"&export=daily"
  };
  const verify={
    workpaper:v=>v.month==="2025-02" && v.holder?.id===holderId && v.reviewRequired===true &&
      v.projects?.length===0 && v.totals?.length===0 && v.warnings.includes("NO_PROJECTS"),
    portfolio:v=>v.bookId===matchId && v.issuerTaxId==="SYNTH-QA-MATCH-001" && v.asOf===invoiceDay &&
      v.currency==="USD" && v.reviewRequired===true && v.nextOffset===null && v.invoices?.length===1 &&
      v.invoices[0].invoiceId==="qa-match-v1" && v.invoices[0].netCollectedMinor==="1500" && v.totals?.dueMinor==="0",
    alerts:v=>Array.isArray(v.notifications) && v.notifications.length<=10 && v.notifications.every(n=>n.kind && n.effectiveDate),
    shifts:v=>v.date===shiftDay && Array.isArray(v.shifts) && v.shifts.length<=20 &&
      v.shifts.every(s=>s.date===shiftDay && typeof s.late==="boolean" && Number.isSafeInteger(s.closedAt)),
    deliveries:v=>v.enabled===false && Array.isArray(v.pending) && !v.pending.length && v.nextOffset===null,
    "fiscal-profile":v=>v.enabled===true && v.revision===1 && v.holderId===holderId && v.taxIdentifier==="0000000000002" &&
      v.profile?.obligations?.length===1 && v.profile.obligations[0]==="vat",
    filings:v=>v.holderId===holderId && v.currency==="USD" && v.year==="2025" && v.profileRevision===1 &&
      v.nextBefore===null && v.filings.length===1 && v.filings[0].period==="2025-02" && v.filings[0].obligation==="vat" &&
      v.filings[0].revision===6 && v.filings[0].state==="paid" && v.filings[0].amountMinor==="1550",
    "filing-history":v=>v.holderId===holderId && v.profileRevision===1 && v.year==="2025" && v.nextBefore===null &&
      v.filings.length===6 && v.filings.every((r,i)=>r.obligation==="vat" && r.period==="2025-02" && r.revision===6-i &&
        r.state===["paid","correction","paid","submitted","prepared","pending"][i]),
    "match-daily":v=>v.currency==="USD" && v.date===invoiceDay && v.issuerTaxId==="SYNTH-QA-MATCH-001" &&
      v.events.length===1 && v.events[0].eventId==="qa-matched-payment" && v.events[0].kind==="paid" &&
      v.events[0].amountMinor==="1500" && v.events[0].lines.length===2 && v.nextOffset===null
  };
  for(const name of selected){
    stage=name;
    if(!local) await delay(11000);
    const start=at(),latency=[];
    for(let n=0;n<10;n++){
      if(!local && n) await delay(500);
      const t=performance.now();
      const result=await api(paths[name]);
      latency.push(Math.round(performance.now()-t));
      check(verify[name](result));
    }
    console.log(JSON.stringify({name,start,end:at(),count:latency.length,latency}));
  }
}

try{
  try{await run();}
  finally{
    if(session){
      const previous=stage;
      stage="cierre de sesión";
      if(!local) await delay(11000);
      await api("auth/logout",{});
      session=undefined;
      console.log(JSON.stringify({closed:true}));
      stage=previous;
    }
  }
}catch{
  console.error("Sonda detenida en "+stage+(session?" · verificar sesión":""));
  process.exitCode=1;
}finally{sql?.close();}

async function localFixture(){
  // Synthetic in-memory state only. All HTTP requests use the actual Worker in process.
  stage="SQLite local";
  const {fixture,adapter}=await import("../tests/planning-fixture.ts");
  const {default:worker}=await import("../src/worker.ts");
  const {encryptTotp,passwordVerifier,randomToken}=await import("../src/identity/crypto.ts");
  ({sql}=await fixture());
  const owner={username:"smoke-local",password:randomToken(),totpHex:randomBytes(20).toString("hex")};
  const env={DB:adapter(sql),TOTP_KEY:randomToken(),APP_VERSION:version};
  const book=randomUUID(),holderId=randomUUID(),matchId=randomUUID(),issuer=randomUUID();
  sql.prepare("INSERT INTO users VALUES ('qa',?,?,NULL)").run(owner.username,await passwordVerifier(owner.password));
  sql.prepare("INSERT INTO totp_credentials VALUES ('qa',?,'1',1,NULL)")
    .run(await encryptTotp(Buffer.from(owner.totpHex,"hex"),env.TOTP_KEY,"qa"));
  sql.prepare("INSERT INTO families VALUES (?,'QA')").run(family);
  sql.prepare("INSERT INTO family_memberships VALUES (?,'qa','owner',NULL)").run(family);
  sql.prepare("INSERT INTO books(family_id,id,kind,name,currency,time_zone) VALUES(?,?,'project','Control','USD','UTC')")
    .run(family,book);
  sql.prepare("INSERT INTO cashier_grants VALUES('qa-grant',?,?,'c','qa',1,NULL)").run(family,book);
  sql.prepare(`INSERT INTO cashier_shift_closures(grant_id,family_id,book_id,effective_date,id,closed_by,
    closed_at,currency,opening_cash_minor,counted_cash_minor,cash_net_minor,transfer_net_minor,card_net_minor,
    other_net_minor,unspecified_count,late_reason) VALUES('qa-grant',?,?,?,'shift','c',1,'USD',0,0,0,0,0,0,0,'QA')`)
    .run(family,book,shiftDay);
  sql.prepare(`INSERT INTO legal_entities(family_id,id,name,country,tax_identifier) VALUES
    (?,?,?,'EC','0000000000002'),(?,?,'QA','EC','SYNTH-QA-MATCH-001')`).run(family,holderId,holder,family,issuer);
  const {id}=sql.prepare("SELECT id FROM legal_entity_events WHERE family_id=? AND legal_entity_id=?").get(family,holderId);
  sql.prepare(`INSERT INTO fiscal_profile_events VALUES(?,?,1,?,'qa',1,1,1,'2025-02-15','Test',
    'QA','QA','["vat"]','https://www.sri.gob.ec/','key',?)`).run(family,holderId,id,"0".repeat(64));
  const file=sql.prepare(`INSERT INTO fiscal_filing_events VALUES(?,?,?,1,'vat','2025-02',?,?,
    '2025-03-05',?,?,'qa',1,1,?,?)`);
  ["pending","prepared","submitted","paid","correction","paid"].forEach((state,i)=>
    file.run(family,holderId,id,i+1,state,"QA-"+i,i<4?1450:1550,"step"+i,"0".repeat(64)));
  sql.prepare(`INSERT INTO books(family_id,id,kind,name,currency,time_zone,legal_entity_id)
    VALUES(?,?,'project',?,'USD','UTC',?)`).run(family,matchId,project,issuer);
  sql.prepare(`INSERT INTO invoice_inbox_batches SELECT ?,?,?,'batch','qa',1,id,'SYNTH-QA-MATCH-001',
    '001','002','USD','key','hash','[]','{"reviewRequired":true}' FROM book_legal_entity_events WHERE book_id=?`)
    .run(family,matchId,issuer,matchId);
  const invoice=sql.prepare(`INSERT INTO invoice_inbox_events VALUES(?,?,?,'batch',1,?,'qa-match-v1',?,'001','002',?,NULL)`);
  const common={date:invoiceDay,currency:"USD",invoiceId:"qa-match-v1",establishment:"001",pointOfSale:"002",
    issuerTaxId:"SYNTH-QA-MATCH-001",amountMinor:"1500"};
  for(const e of [{kind:"issued",eventId:"qa-issue",version:1,number:"QA",baseMinor:"1500",taxMinor:"0",dueDate:invoiceDay},
    {kind:"paid",eventId:"qa-matched-payment",version:2,paymentId:"pay",lines:[
      {method:"cash",amountMinor:"1000"},{method:"transfer",amountMinor:"500"}]}]){
    invoice.run(family,matchId,issuer,e.eventId,e.version,JSON.stringify({...common,...e}));
  }
  dispatch=(url,init)=>worker.fetch(new Request(url,init),env);
  return {owner,book,holderId,matchId};
}
