// Test harness only. No CLI values, deployment credentials or external bindings.
import {spawn,spawnSync} from "node:child_process";
import {randomBytes,randomUUID} from "node:crypto";
import {once} from "node:events";
import {cpSync,mkdtempSync,readdirSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {createServer} from "node:net";
import {join} from "node:path";
import {DatabaseSync} from "node:sqlite";
import {setTimeout as wait} from "node:timers/promises";
import {Worker} from "node:worker_threads";
import {enrollmentCode} from "./check-enrollment.ts";
import {createBackupCodes,encryptTotp,matchingStep,passwordVerifier,randomToken,totpAt} from "../src/identity/crypto.ts";

const root=join(import.meta.dirname,"..");
const temp=mkdtempSync("/tmp/finansas-bootstrap-");
const wrangler=join(root,"node_modules/wrangler/bin/wrangler.js");
const env={PATH:process.env.PATH,HOME:temp,XDG_CONFIG_HOME:temp,WRANGLER_SEND_METRICS:"false",CI:"true",
  WRANGLER_DISABLE_CONFIG_REDIRECT:"true",WRANGLER_DISABLE_DEV_REGISTRY:"true",WRANGLER_LOG:"error",
  HTTP_PROXY:"http://127.0.0.1:1",HTTPS_PROXY:"http://127.0.0.1:1",NO_PROXY:"127.0.0.1,localhost,::1"};
const key=randomToken();
const write=(name,text)=>writeFileSync(join(temp,name),text,{mode:0o600});
let stage="preflight",server,dbFile;
function check(ok){if(!ok)throw Error("check");}
const current=()=>Math.floor(Date.now()/30000);
const name=()=>"demo-"+randomBytes(8).toString("hex");
const privateUser=()=>({id:randomUUID(),username:name(),password:randomToken(),secret:randomBytes(20)});

// Called with a file chosen only from the disposable D1 folder, with Wrangler
// stopped. Two independent SQLite connections contend for the first write.
async function candidate(person){
  const verifier=await passwordVerifier(person.password);
  const encrypted=await encryptTotp(person.secret,key,person.id);
  const backups=await createBackupCodes();
  const verifiedAt=Date.now();
  const proof=await totpAt(person.secret,Math.floor(verifiedAt/30000)-1);
  const step=await matchingStep(person.secret,proof,verifiedAt);
  check(step!==null);
  return {id:person.id,username:person.username,verifier,encrypted,step,hashes:backups.map(item=>item.hash)};
}
async function attempt(rows){
  const barrier=new SharedArrayBuffer(4);
  const gate=new Int32Array(barrier);
  const processes=rows.map(row=>new Worker(`
    const {workerData:{dbFile,row,barrier},parentPort}=require("node:worker_threads");
    const db=new (require("node:sqlite").DatabaseSync)(dbFile);
    try{
      db.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000");
      parentPort.postMessage("ready");
      if(Atomics.wait(new Int32Array(barrier),0,0,15000)==="timed-out")throw Error("timeout");
      db.exec("BEGIN IMMEDIATE");
      const inserted=db.prepare("INSERT INTO users(id,username,password_verifier) SELECT ?,?,? WHERE NOT EXISTS(SELECT 1 FROM users) AND NOT EXISTS(SELECT 1 FROM families) AND NOT EXISTS(SELECT 1 FROM books)")
        .run(row.id,row.username,row.verifier).changes;
      if(inserted){
        db.prepare("INSERT INTO totp_credentials VALUES (?,?,'1',?,?)").run(row.id,row.encrypted,Date.now(),row.step);
        const save=db.prepare("INSERT INTO recovery_codes(code_hash,user_id) VALUES (?,?)");
        for(const hash of row.hashes)save.run(hash,row.id);
      }
      db.exec("COMMIT");
      parentPort.postMessage(inserted);
    }catch(error){
      if(db.isTransaction)db.exec("ROLLBACK");
      if(!row.expectDuplicate || !error.message.includes("UNIQUE constraint failed: recovery_codes.code_hash"))throw error;
      parentPort.postMessage("rolled-back");
    }finally{db.close();}
  `,{eval:true,workerData:{row,dbFile,barrier},env,stdout:true,stderr:true}));
  try{
    await Promise.all(processes.map(p=>once(p,"message")));
    const counts=processes.map(p=>once(p,"message").then(([n])=>n));
    const exits=processes.map(p=>once(p,"exit"));
    Atomics.store(gate,0,1);
    Atomics.notify(gate,0);
    const results=await Promise.all(counts);
    check((await Promise.all(exits)).every(([code])=>code===0));
    return results;
  }finally{await Promise.all(processes.map(p=>p.terminate()));}
}
function counts(users,families,books,owners,cashiers){
  const db=new DatabaseSync(dbFile,{readOnly:true});
  try{
    for(const [table,expected] of Object.entries({users,families,books,totp_credentials:users,
      family_memberships:owners,cashier_grants:cashiers,recovery_codes:users*8})){
      check(db.prepare("SELECT COUNT(*) n FROM "+table).get().n===expected);
    }
    check(db.prepare("PRAGMA foreign_key_check").all().length===0);
  }finally{db.close();}
}
async function stop(){
  if(server && server.exitCode===null && !server.signalCode){
    const closed=once(server,"exit");
    server.kill();
    const timer=setTimeout(()=>server.kill("SIGKILL"),10000);
    try{await closed;}finally{clearTimeout(timer);}
  }
  server=null;
}
async function run(){
  check(process.argv.length===2);
  for(const part of ["src","shared","public","migrations","node_modules/@noble/hashes"])
    cpSync(join(root,part),join(temp,part),{recursive:true});
  write("entry.ts",`globalThis.fetch=async()=>{throw Error("blocked")};
    export {default,PasswordExecutor} from "./src/worker.ts";`);
  write("wrangler.json",JSON.stringify({name:"bootstrap-test-local",main:"entry.ts",
    compatibility_date:"2025-04-01",compatibility_flags:["nodejs_compat"],
    durable_objects:{bindings:[{name:"PASSWORD_EXECUTOR",class_name:"PasswordExecutor"}]},
    migrations:[{tag:"v1",new_sqlite_classes:["PasswordExecutor"]}],
    d1_databases:[{binding:"DB",database_name:"bootstrap-local",database_id:"00000000-0000-0000-0000-000000000000"}]}));
  stage="esquema local vacío";
  write("schema.sql",readdirSync(join(temp,"migrations")).filter(n=>n.endsWith(".sql")).sort()
    .map(n=>readFileSync(join(temp,"migrations",n),"utf8")).join("\n"));
  const migrated=spawnSync(process.execPath,[wrangler,"d1","execute","DB","--local","--file=schema.sql"],
    {cwd:temp,env,timeout:90000,stdio:"ignore"});
  check(migrated.status===0);
  const store=join(temp,".wrangler/state/v3/d1");
  const files=readdirSync(store,{recursive:true}).filter(f=>/^[^/]+\/[0-9a-f]{64}\.sqlite$/.test(f));
  check(files.length===1);
  dbFile=join(store,files[0]);
  counts(0,0,0,0,0);
  stage="aprovisionamiento exclusivo sin servidor";
  const people=[privateUser(),privateUser()];
  const rows=await Promise.all(people.map(candidate));
  // A deliberately repeated recovery hash must roll back the identity, the
  // verified authenticator and the first code. No partial administrator.
  const invalid={...rows[0],expectDuplicate:true,hashes:[rows[0].hashes[0],rows[0].hashes[0]]};
  check((await attempt([invalid]))[0]==="rolled-back");
  counts(0,0,0,0,0);
  const won=await attempt(rows);
  check(won.filter(n=>n===1).length===1 && won.includes(0));
  const admin=people[won.indexOf(1)];
  check((await attempt(rows)).every(n=>n===0));
  counts(1,0,0,0,0);
  console.log("Base vacía · un único administrador sin familia ni libros, reintentos rechazados");
  stage="inicio Wrangler";
  write(".dev.vars","TOTP_KEY="+key+"\nPLATFORM_ADMIN_ID="+admin.id+"\nPLATFORM_INVITATION_EPOCH="+randomToken()+"\n");
  const probe=createServer();
  probe.listen(0,"127.0.0.1");
  await once(probe,"listening");
  const port=probe.address().port;
  const close=once(probe,"close");
  probe.close();
  await close;
  const origin="http://127.0.0.1:"+port;
  server=spawn(process.execPath,[wrangler,"dev","--local","--ip","127.0.0.1","--port",String(port),"--inspector-port","0"],
    {env,cwd:temp,stdio:"ignore"});
  for(let i=0;i<=120;i++){
    check(i<120 && server.exitCode===null);
    if((await fetch(origin+"/api/v1/health",{redirect:"error",signal:AbortSignal.timeout(600)}).catch(()=>null))?.ok)break;
    await wait(250);
  }
  const api=async(path,cookie="",body,status=200)=>{
    const res=await fetch(origin+"/api/v1/"+path,{method:body?"POST":"GET",redirect:"error",signal:AbortSignal.timeout(30000),
      headers:{cookie,origin,"content-type":"application/json"},body:JSON.stringify(body)});
    if(![status].flat().includes(res.status)){
      stage+=" · "+path.split(/[/?]/)[0]+" HTTP "+res.status;
      throw Error("unexpected");
    }
    const session=res.headers.getSetCookie().find(v=>v.startsWith("__Host-finansas_session="))?.split(";")[0];
    const data=await res.json();
    check(res.headers.get("cache-control")==="no-store" && (res.ok || (!session && !data.backupCodes)));
    return {data,status:res.status,session};
  };
  const platform="platform/invitations";
  const books=async cookie=>(await api("books",cookie)).data.books;
  stage="autenticación del administrador";
  await api(platform,"",undefined,401);
  const loginStep=current();
  const {session:issuer}=await api("auth/login","",{username:admin.username,password:admin.password,code:await totpAt(admin.secret,loginStep)});
  check(issuer && (await books(issuer)).length===0 && (await api(platform,issuer)).data.enabled);
  stage="invitación de familia";
  const code=await totpAt(admin.secret,Math.max(loginStep+1,current()));
  const issued=await api(platform,issuer,{code},201);
  await api(platform,issuer,{code},401);
  async function redeem(route,invitation,extra={}){
    const token=invitation.data.path.split("=")[1];
    check(/^[a-f0-9]{64}$/.test(token));
    const enrollments=await Promise.all([name(),name()].map(async username=>{
      const {data}=await api(route+"/enroll","",{username,password:randomToken(),token,...extra},201);
      return {enrollment:data.enrollment,code:await enrollmentCode(data.setupKey)};
    }));
    const confirm=payload=>api(route+"/confirm","",payload,[201,404,409]);
    const replies=await Promise.all([...enrollments,...enrollments].map(confirm));
    const winners=replies.filter(r=>r.status===201);
    check(winners.length===1 && winners[0].session && winners[0].data.backupCodes.length===8);
    check((await confirm(enrollments[0])).status!==201);
    return winners[0].session;
  }
  stage="alta única del propietario";
  const settings={currency:"USD",timeZone:"America/Guayaquil"};
  const owner=await redeem(platform,issued,{familyName:"Hogar local",homeName:"Familia",...settings});
  const homes=await books(owner);
  check(homes.length===1 && homes[0].role==="owner" && homes[0].kind==="household");
  const familyId=homes[0].familyId;
  check(!(await api(platform,owner)).data.enabled && (await books(issuer)).length===0);
  await api(platform,owner,{code},404);
  check((await api(platform,issuer)).data.invitations.length===0);
  console.log("Canje concurrente · una familia, titular separado del administrador y enlace consumido");
  stage="proyecto y alcance de caja";
  const {data:{book}}=await api("books",owner,{familyId,name:"Proyecto local",...settings},201);
  const catalog="books/"+book.id+"/accounts?familyId="+familyId;
  const allowed=[];
  for(const [label,kind] of [["Caja","cash"],["Venta","income"],["Reserva","cash"]]){
    const {data}=await api(catalog,owner,{name:label,kind},201);
    if(label!=="Reserva")allowed.push(data.account.id);
  }
  const scope={familyId,bookId:book.id,role:"cashier",accountIds:allowed};
  await api("invitations",issuer,scope,422);
  await api(catalog,issuer,undefined,404);
  stage="canje de personal y límites";
  const staff=await redeem("invitations",await api("invitations",owner,scope,201));
  const visible=await books(staff);
  check(visible.length===1 && visible[0].id===book.id && visible[0].role==="cashier" && visible[0].familyName===null);
  const accounts=(await api(catalog,staff)).data.accounts;
  check(accounts.length===2 && accounts.every(item=>allowed.includes(item.id)));
  check(!(await api(platform,staff)).data.enabled && (await books(issuer)).length===0);
  await api("books/"+homes[0].id+"/accounts?familyId="+familyId,staff,undefined,404);
  await stop();
  stage="comprobación final y cierre";
  counts(3,1,2,1,1);
  check((await attempt(rows)).every(n=>n===0));
  counts(3,1,2,1,1);
  console.log("OK · personal limitado a su caja y rubro, alta inicial cerrada, integridad comprobada");
}
try{await run();}
catch{console.error("Ensayo interrumpido en "+stage);process.exitCode=1;}
finally{await stop();rmSync(temp,{recursive:true,force:true});}
