// Only a disposable rehearsal. No externally selectable bindings, credentials,
// file paths or human input. No function exported to the Worker or other CLI.
import {Miniflare,convertV4MiniflareOptions} from "miniflare";
import {spawnSync} from "node:child_process";
import {randomBytes,randomUUID} from "node:crypto";
import {mkdtempSync,readdirSync,readFileSync,writeFileSync,rmSync} from "node:fs";
import {join} from "node:path";
import {createBackupCodes,encryptTotp,matchingStep,passwordVerifier,randomToken,totpAt} from "../src/identity/crypto.ts";

const root=join(import.meta.dirname,"..");
const temp=mkdtempSync("/tmp/finansas-bootstrap-plan-");
const binding="00000000-0000-0000-0000-000000000000";
const env={PATH:process.env.PATH,HOME:temp,XDG_CONFIG_HOME:temp,WRANGLER_SEND_METRICS:"false",CI:"true",
  WRANGLER_DISABLE_CONFIG_REDIRECT:"true",WRANGLER_DISABLE_DEV_REGISTRY:"true",WRANGLER_LOG:"error",
  HTTP_PROXY:"http://127.0.0.1:1",HTTPS_PROXY:"http://127.0.0.1:1",NO_PROXY:"127.0.0.1,localhost,::1"};
const write=(file,text)=>writeFileSync(join(temp,file),text,{mode:0o600});
let stage="inicio",mf;
function check(ok){if(!ok)throw Error("failed");}
function setup(){
  check(process.argv.length===2);
  const folder=join(root,"migrations");
  write("schema.sql",readdirSync(folder).filter(file=>file.endsWith(".sql")).sort()
    .map(file=>readFileSync(join(folder,file),"utf8")).join("\n"));
  write("wrangler.json",JSON.stringify({name:"bootstrap-plan-local",compatibility_date:"2025-04-01",
    d1_databases:[{binding:"DB",database_name:"bootstrap-plan",database_id:binding}]}));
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

// Offline generation only. A new opaque operation ID is bound at each step.
// The final constraint rejects a partial transition even if SQL silently skipped a row.
const gate="EXISTS(SELECT 1 FROM qa_offline_seal WHERE singleton=1 AND operation=? AND closed=0)";
async function plan(key,empty){
  const id=randomUUID(),op=randomUUID(),verifiedAt=Date.now();
  const secret=randomBytes(20);
  const proof=await totpAt(secret,Math.floor(verifiedAt/30000));
  const step=await matchingStep(secret,proof,verifiedAt);
  check(step!==null);
  const login="demo-"+randomBytes(12).toString("hex");
  const verifier=await passwordVerifier(randomToken());
  const encrypted=await encryptTotp(secret,key,id);
  const backups=await createBackupCodes();
  return [
    [`INSERT INTO qa_offline_seal(singleton,operation,closed) SELECT 1,?,0
       WHERE NOT EXISTS(SELECT 1 FROM qa_offline_seal) AND ${empty}`,op],
    [`INSERT INTO users(id,username,password_verifier) SELECT ?,?,? WHERE ${gate}`,id,login,verifier,op],
    [`INSERT INTO totp_credentials(user_id,encrypted_secret,key_version,verified_at,last_accepted_step)
       SELECT ?,?,'1',?,? WHERE ${gate}`,id,encrypted,verifiedAt,step,op],
    ...backups.map(({hash})=>[`INSERT INTO recovery_codes(code_hash,user_id) SELECT ?,? WHERE ${gate}`,hash,id,op]),
    [`UPDATE qa_offline_seal SET closed=CASE WHEN
        (SELECT count(*) FROM users WHERE id=? AND disabled_at IS NULL)=1 AND
        (SELECT count(*) FROM totp_credentials WHERE user_id=? AND verified_at IS NOT NULL)=1 AND
        (SELECT count(*) FROM recovery_codes WHERE user_id=? AND consumed_at IS NULL)=8
       THEN 1 ELSE -1 END WHERE singleton=1 AND operation=? AND closed=0 RETURNING closed`,id,id,id,op],
  ];
}

async function run(){
  stage="esquema local";
  setup();
  stage="D1 local";
  let db=await start();
  const list=(await db.prepare("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name").all()).results
    .map(row=>row.name).filter(name=>!name.startsWith("sqlite_") && !name.startsWith("_cf_"));
  check(list.includes("users") && list.includes("families") && list.includes("books"));
  check(list.every(name=>/^[A-Za-z0-9_]+$/.test(name)));
  const empty=list.map(name=>'NOT EXISTS(SELECT 1 FROM "'+name+'")').join(" AND ");
  const key=randomToken();
  const [a,b]=await Promise.all([plan(key,empty),plan(key,empty)]);
  const execute=async commands=>{
    const results=await db.batch(commands.map(([query,...params])=>db.prepare(query).bind(...params)));
    return results.at(-1).results.length===1;
  };
  const validate=async (users,sealed)=>{
    const row=await db.prepare(`SELECT (SELECT count(*) FROM users) n,
      (SELECT count(*) FROM totp_credentials) m,(SELECT count(*) FROM recovery_codes) backups,
      (SELECT count(*) FROM qa_offline_seal) seals,(SELECT coalesce(sum(closed),0) FROM qa_offline_seal) closed,
      (SELECT count(*) FROM family_memberships) members,(SELECT count(*) FROM books) books`).first();
    check(row.n===users && row.m===users && row.backups===users*8 && row.seals===sealed &&
      row.closed===sealed && row.members===0 && row.books===0);
  };
  stage="marca exclusiva de laboratorio";
  await db.prepare(`CREATE TABLE qa_offline_seal(singleton INTEGER PRIMARY KEY CHECK(singleton=1),
    operation TEXT NOT NULL UNIQUE,closed INTEGER NOT NULL CHECK(closed IN (0,1))) STRICT`).run();
  await db.prepare("CREATE TRIGGER qa_seal_no_delete BEFORE DELETE ON qa_offline_seal BEGIN SELECT RAISE(ABORT,'sealed'); END").run();
  await db.prepare("CREATE TRIGGER qa_seal_no_edit BEFORE UPDATE ON qa_offline_seal WHEN OLD.closed=1 BEGIN SELECT RAISE(ABORT,'sealed'); END").run();
  await validate(0,0);
  stage="rechazo por ocupación";
  await db.prepare("INSERT INTO families VALUES('qa','Local')").run();
  check(!(await execute(a)));
  await validate(0,0);
  await db.prepare("DELETE FROM families WHERE id='qa'").run();
  await db.prepare("INSERT INTO users VALUES ('former','inactive','unused',1)").run();
  check(!(await execute(b)));
  check((await db.prepare("SELECT count(*) n FROM users").first()).n===1);
  await db.prepare("DELETE FROM users WHERE id='former'").run();
  await validate(0,0);
  stage="reversión por error y por respaldo faltante";
  for(const commands of [[...a.slice(0,-2),a.at(-3),a.at(-1)],[...a.slice(0,-2),a.at(-1)]]){
    let rejected=false;
    try{await execute(commands);}catch(error){rejected=/constraint/i.test(error.message);}
    check(rejected);
    await validate(0,0);
  }
  console.log("D1 local · base ocupada rechazada, lote revertido con respaldo duplicado o ausente");
  stage="carrera y reintentos";
  const winners=await Promise.all([execute(a),execute(b),execute(a),execute(b)]);
  check(winners.filter(Boolean).length===1);
  await validate(1,1);
  const user=await db.prepare("SELECT id FROM users").first();
  check(user.id===[a,b,a,b][winners.indexOf(true)][1][1]);
  check(!await execute(a) && !await execute(b));
  stage="reinicio y protección de marca";
  await mf.dispose();mf=null;
  db=await start();
  await validate(1,1);
  for(const query of ["DELETE FROM qa_offline_seal","UPDATE qa_offline_seal SET closed=0"]){
    let blocked=false;
    try{await db.prepare(query).run();}catch(error){blocked=error.message.includes("sealed");}
    check(blocked);
  }
  // Only inside the disposable local DB: even removal of all identity rows
  // does not authorize a fresh provisioning attempt while the seal persists.
  stage="marca independiente del administrador";
  await db.batch(["recovery_codes","totp_credentials","users"].map(name=>db.prepare("DELETE FROM "+name)));
  await validate(0,1);
  check(!await execute(await plan(key,empty)));
  await validate(0,1);
  console.log("OK · 4 lotes simultáneos, 1 alta, reintentos sin efecto, cierre persistente después de reinicio y baja");
  console.log("Plan sintético en memoria · "+a.length+" sentencias, "+list.length+" tablas comprobadas");
}
try{await run();}
catch{console.error("Ensayo interrumpido en "+stage);process.exitCode=1;}
finally{if(mf)await mf.dispose();rmSync(temp,{recursive:true,force:true});}
