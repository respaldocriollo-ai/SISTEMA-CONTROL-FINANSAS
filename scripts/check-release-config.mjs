// Offline only. Accept a strict JSON envelope on stdin, never a path or credentials.
import {createHash} from "node:crypto";
import {isDeepStrictEqual} from "node:util";
import {pathToFileURL} from "node:url";

const limit=32768;
const localName="sistema-control-finansas";
const pilotName=localName+"-piloto";
const zero="00000000-0000-0000-0000-000000000000";
// Pin the published pilot D1 UUID (docs/avance.md), independently of candidate values.
const pilotDigest="2a6d96217867fc64c59481140ec7e6e5423da9aa829c714d177f9551e756230a";
const object=v=>v!==null && typeof v==="object" && !Array.isArray(v);
const only=(obj,keys)=>object(obj)&&Object.keys(obj).every(k=>keys.includes(k));
const matches=(v,re)=>typeof v==="string"&&re.test(v);
const flagNames=["EMAIL_ENABLED","TELEGRAM_ENABLED","TELEGRAM_COMMANDS_ENABLED","INVOICE_CONNECTOR_ENABLED"];
const finance=["FINANCE_EVENTS_ENABLED","FINANCE_EVENTS_READ_ONLY","FINANCE_EVENTS_FAMILY"];

function allowedVars(vars,pilot,production,approval){
  if(!only(vars,["APP_VERSION",...flagNames,...finance]))return false;
  const commands=pilot&&approval?.telegramCommands===true;
  if(approval?.telegramCommands!==undefined&&!commands)return false;
  if(commands&&(vars.TELEGRAM_COMMANDS_ENABLED!=="true"||"TELEGRAM_ENABLED" in vars))return false;
  if(!flagNames.every(k=>(commands&&k==="TELEGRAM_COMMANDS_ENABLED")||vars[k]==="false"||(!(k in vars)&&!production&&k!=="EMAIL_ENABLED")))return false;
  if(!finance.slice(0,2).every(k=>!(k in vars)||vars[k]==="false"||(pilot&&vars[k]==="true")))return false;
  if(approval?.financeScope!==undefined){
    return pilot&&approval.financeScope==="all-authorized"&&!("FINANCE_EVENTS_FAMILY" in vars)&&
      (vars.FINANCE_EVENTS_ENABLED==="true"||vars.FINANCE_EVENTS_READ_ONLY==="true");
  }
  if("FINANCE_EVENTS_FAMILY" in vars)return pilot&&vars.FINANCE_EVENTS_FAMILY==="synthetic-pilot-finansas";
  return !finance.some(k=>vars[k]==="true");
}

function validate(target,{config:c,approved:a}){
  const local=target==="local",pilot=target==="pilot",production=target==="production";
  if(!only(c,["$schema","main","name","compatibility_date","compatibility_flags","durable_objects",
    "migrations","assets","vars","d1_databases","account_id","workers_dev","preview_urls"])) return "CONFIG_SHAPE";
  if(c.main!=="src/worker.ts" || c.compatibility_date!=="2025-04-01" ||
    !isDeepStrictEqual(c.compatibility_flags,["nodejs_compat"]) ||
    !isDeepStrictEqual(c.assets,{directory:"./public",run_worker_first:["/api/*"]}))return "WORKER_RUNTIME";
  if(!isDeepStrictEqual(c.durable_objects,{bindings:[{name:"PASSWORD_EXECUTOR",class_name:"PasswordExecutor"}]}) ||
    !isDeepStrictEqual(c.migrations,[{tag:"password-executor-v1",new_sqlite_classes:["PasswordExecutor"]}]))return "IDENTITY_BINDINGS";
  const db=c.d1_databases?.[0];
  if(!Array.isArray(c.d1_databases)||c.d1_databases.length!==1||
    !only(db,["binding","database_id","database_name","migrations_dir"])||
    db.binding!=="DB"||db.migrations_dir!=="migrations")return "D1_BINDING";
  if(!allowedVars(c.vars,pilot,production,a))return "UNSAFE_VARS";
  if(local){
    if(a!==undefined||"account_id" in c||("workers_dev" in c&&c.workers_dev!==false)||
      ("preview_urls" in c&&c.preview_urls!==false)||c.name!==localName||db.database_name!=="finansas-local"||
      db.database_id!==zero||c.vars.APP_VERSION!=="local")return "LOCAL_ONLY";
    return null;
  }
  if(!only(a,["accountId","workerName","databaseName","databaseId","revision","workersDev","telegramCommands","financeScope"]))return "APPROVAL_REQUIRED";
  if(!matches(a.accountId,/^[0-9a-f]{32}$/)||/^0+$/.test(a.accountId)||a.accountId!==c.account_id||
     !matches(a.revision,/^[0-9a-f]{40}$/)||/^0+$/.test(a.revision)||a.revision!==c.vars.APP_VERSION)return "ACCOUNT_OR_REVISION";
  if(typeof a.workersDev!=="boolean"||c.workers_dev!==a.workersDev||c.preview_urls!==false||
    (pilot&&!a.workersDev))return "EXPOSURE";
  if(!matches(a.databaseId,/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)||
     a.databaseId===zero||db.database_id!==a.databaseId)return "D1_ID";
  const isPilot=createHash("sha256").update(a.databaseId).digest("hex")===pilotDigest;
  if(isPilot!==pilot)return "D1_ENVIRONMENT";
  if(c.name!==a.workerName||db.database_name!==a.databaseName)return "RESOURCE_NAMES";
  if(pilot)return c.name===pilotName&&db.database_name===pilotName?null:"PILOT_ONLY";
  for(const name of [c.name,db.database_name]){
    if(!matches(name,/^[a-z][a-z0-9-]{1,61}[a-z0-9]$/)||name===localName||
      /(?:^|-)(?:piloto?|local|dev|test|preview|staging)(?:-|$)/.test(name))return "PRODUCTION_NAMES";
  }
  return null;
}

export function checkReleaseConfig(target,raw){
  if(!["local","pilot","production"].includes(target))return "TARGET";
  try{
    if(typeof raw!=="string"||Buffer.byteLength(raw)>limit)return "INPUT";
    // JSON.parse collapses duplicate keys. Count key literals independently, including escaped spellings.
    const envelope=JSON.parse(raw);
    if(!only(envelope,["config","approved"]))return "INPUT";
    let fields=0;
    const todo=[envelope];
    while(todo.length){
      const item=todo.pop();
      if(object(item))fields+=Object.keys(item).length;
      if(object(item)||Array.isArray(item))todo.push(...Object.values(item));
    }
    if(fields!==(raw.match(/"(?:[^"\\]|\\.)*"\s*:/g)??[]).length)return "INPUT";
    return validate(target,envelope);
  }catch{return "INPUT";}
}
async function main(){
  if(process.argv.length!==3||!["local","pilot","production"].includes(process.argv[2]))return "TARGET";
  let length=0;
  const chunks=[];
  for await(const chunk of process.stdin){
    length+=chunk.length;
    if(length>limit)return "INPUT";
    chunks.push(chunk);
  }
  return checkReleaseConfig(process.argv[2],new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const issue=await main().catch(()=>"INPUT");
  if(issue){
    console.error("Configuración rechazada · "+issue);
    process.exitCode=["TARGET","INPUT"].includes(issue)?2:1;
  }else console.log("Verificación local superada. No se ha desplegado ni autorizado ningún cambio.");
}
