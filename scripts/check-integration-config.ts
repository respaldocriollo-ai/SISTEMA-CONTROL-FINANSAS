// Synthetic preflight only. Never read environment variables, Wrangler files or
// network services. Return fixed labels only, even for malformed input.
import {currencyInfo} from "../src/currency.ts";
import type {Database} from "../src/database.ts";
import {createHmac,randomBytes} from "node:crypto";
import {pathToFileURL} from "node:url";

const fields=["TELEGRAM_ENABLED","TELEGRAM_COMMANDS_ENABLED","TELEGRAM_BOT_USERNAME","TELEGRAM_WEBHOOK_SECRET",
  "INVOICE_CONNECTOR_ENABLED","INVOICE_CONNECTOR_SECRET","INVOICE_CONNECTOR_SCOPE"];
const scopeFields=["connectionId","familyId","bookId","legalEntityId","assignmentId","issuerTaxId","establishment","pointOfSale","currency"];
const targets=["telegram","commands","invoices","all"];
const cap=16384;

// Each supported object is flat and contains only JSON string values. Check
// duplicate keys, including escaped equivalents, before JSON.parse can merge them.
function parseFlat(raw:string):Record<string,string>|null {
  try{
    const value=JSON.parse(raw);
    if(!value || Array.isArray(value) || typeof value!=="object" || !Object.values(value).every(v=>typeof v==="string"))return null;
    const strings=raw.match(/"(?:[^"\\]|\\.)*"/g)??[];
    if(strings.length!==Object.keys(value).length*2)return null;
    return Object.assign(Object.create(null),value);
  }catch{return null;}
}

function validateScope(raw:string|undefined,issues:string[]){
  const field="INVOICE_CONNECTOR_SCOPE";
  const scope=raw && raw.length<=4096 ? parseFlat(raw):null;
  if(!scope){issues.push(field+" · se requiere JSON de texto válido de hasta 4096 caracteres");return;}
  if(Object.keys(scope).some(k=>!scopeFields.includes(k)))issues.push(field+" · campos no admitidos");
  for(const key of scopeFields){
    const value=scope[key];
    const valid=value && (key==="currency"?!!currencyInfo(value):
      key==="issuerTaxId"?/^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}$/.test(value):
      key==="establishment"||key==="pointOfSale"?/^[a-zA-Z0-9][\w-]{0,31}$/.test(value):
      /^[\w-]{1,128}$/.test(value));
    if(!valid)issues.push(field+"."+key+" · ausente o inválido");
  }
}

export function diagnose(raw:string,target=""){
  if(target && !targets.includes(target))return {exit:2,lines:["Objetivo no admitido."]};
  const env=Buffer.byteLength(raw)<=cap?parseFlat(raw):null;
  if(!env || Object.keys(env).some(k=>!fields.includes(k))){
    return {exit:2,lines:["Entrada rechazada. Usa solo campos admitidos de texto, sin duplicados, en un JSON de hasta 16 KiB."]};
  }
  const issues:string[]=[];
  for(const key of ["TELEGRAM_ENABLED","TELEGRAM_COMMANDS_ENABLED","INVOICE_CONNECTOR_ENABLED"]){
    if(key in env && !["true","false"].includes(env[key]))issues.push(key+" · usa el texto true o false");
  }
  const telegram=env.TELEGRAM_ENABLED==="true",commands=env.TELEGRAM_COMMANDS_ENABLED==="true";
  const invoices=env.INVOICE_CONNECTOR_ENABLED==="true";
  const needTelegram=target==="telegram"||target==="commands"||target==="all";
  const needCommands=target==="commands"||target==="all",needInvoices=target==="invoices"||target==="all";
  const stagedTelegram=telegram||commands||needTelegram||"TELEGRAM_BOT_USERNAME" in env||"TELEGRAM_WEBHOOK_SECRET" in env;
  const stagedInvoices=invoices||needInvoices||"INVOICE_CONNECTOR_SECRET" in env||"INVOICE_CONNECTOR_SCOPE" in env;
  if(!telegram && (commands||needTelegram))issues.push("TELEGRAM_ENABLED · requerido para vinculación y comandos");
  if(!commands && needCommands)issues.push("TELEGRAM_COMMANDS_ENABLED · requerido para comandos");
  if(!invoices && needInvoices)issues.push("INVOICE_CONNECTOR_ENABLED · requerido para recepción");
  if(stagedTelegram){
    if(!/^[a-z][a-z0-9_]{1,28}bot$/i.test(env.TELEGRAM_BOT_USERNAME??""))issues.push("TELEGRAM_BOT_USERNAME · falta un nombre válido terminado en bot");
    if(!/^[a-zA-Z0-9_-]{32,256}$/.test(env.TELEGRAM_WEBHOOK_SECRET??""))issues.push("TELEGRAM_WEBHOOK_SECRET · usa 32–256 caracteres permitidos");
  }
  if(stagedInvoices){
    if(!/^[a-fA-F0-9]{64}$/.test(env.INVOICE_CONNECTOR_SECRET??""))issues.push("INVOICE_CONNECTOR_SECRET · se requieren 64 caracteres hexadecimales");
    validateScope(env.INVOICE_CONNECTOR_SCOPE,issues);
  }
  if(env.INVOICE_CONNECTOR_SECRET && env.INVOICE_CONNECTOR_SECRET.toLowerCase()===env.TELEGRAM_WEBHOOK_SECRET?.toLowerCase()){
    issues.push("Usa secretos independientes para los dos canales.");
  }
  const state=(enabled:boolean,staged:boolean)=>enabled?"activación solicitada":staged?"en preparación, apagado":"apagado";
  return {exit:issues.length?1:0,lines:[
    "Telegram · "+state(telegram,stagedTelegram),"Comandos · "+state(commands,false),
    "Facturación · "+state(invoices,stagedInvoices),...issues,
    issues.length?"Revisar antes de activar.":"Formato válido. No certifica el servicio ni los permisos.",
  ]};
}

function synthetic(){
  return JSON.stringify({
    TELEGRAM_ENABLED:"true",TELEGRAM_COMMANDS_ENABLED:"true",TELEGRAM_BOT_USERNAME:"SampleLocalBot",
    TELEGRAM_WEBHOOK_SECRET:randomBytes(32).toString("hex"),INVOICE_CONNECTOR_ENABLED:"true",
    INVOICE_CONNECTOR_SECRET:randomBytes(32).toString("hex"),
    INVOICE_CONNECTOR_SCOPE:JSON.stringify({connectionId:"demo",familyId:"demo",bookId:"demo",legalEntityId:"demo",
      assignmentId:"demo",issuerTaxId:"DEMO",establishment:"001",pointOfSale:"001",currency:"USD"})
  });
}

// Demo only. No externally supplied secrets, requests, DB operations or responses.
export async function rehearseWebhooks(){
  const {telegramLinkRoute}=await import("../src/integrations/telegram-link.ts");
  const {invoiceConnectorRoute}=await import("../src/integrations/invoice-connector.ts");
  const env=JSON.parse(synthetic());
  const db=new Proxy({} as Database,{get(){throw Error("Unexpected database access");}});
  const telegram=async(secret:string)=>{
    const request=new Request("https://local.invalid/api/v1/telegram/webhook",{method:"POST",
      headers:{"content-type":"application/json","x-telegram-bot-api-secret-token":secret},body:"{}"});
    const res=await telegramLinkRoute(request,db,new Headers(),env);
    return res?.status===200 && (await res.json()).ok===true ? "accepted" : res?.status;
  };
  const now=Math.floor(Date.now()/1000);
  const body='{"events":[]}';
  const invoice=async(timestamp:number,actual=body,delivery="demo")=>{
    const signature=createHmac("sha256",Buffer.from(env.INVOICE_CONNECTOR_SECRET,"hex"))
      .update(timestamp+".demo."+body,"utf8").digest("hex");
    const request=new Request("https://local.invalid/api/v1/integrations/invoices/v1",{method:"POST",body:actual,
      headers:{"content-type":"application/json","x-invoice-timestamp":String(timestamp),
        "x-invoice-delivery":delivery,"x-invoice-signature":"v1="+signature}});
    const res=await invoiceConnectorRoute(request,db,new Headers(),env);
    return [res?.status,(await res?.json())?.code].join("/");
  };
  const secret=env.TELEGRAM_WEBHOOK_SECRET;
  const altered=(secret[0]==="a"?"b":"a")+secret.slice(1);
  const rejected="401/INVALID_SIGNATURE";
  // A valid signature reaches the empty-event rejection, before any D1 operation.
  return await telegram(secret)==="accepted" && await telegram(altered)===403 &&
    await invoice(now)==="400/INVALID_INPUT" && await invoice(now,body+" ")===rejected &&
    await invoice(now,body,"other")===rejected && await invoice(now-360)===rejected &&
    await invoice(now+360)===rejected;
}

async function stdin(){
  if(process.stdin.isTTY)throw Error();
  const chunks:Buffer[]=[];
  let length=0;
  for await(const chunk of process.stdin){
    length+=chunk.length;
    if(length>cap)throw Error();
    chunks.push(chunk);
  }
  return new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks));
}

async function main(){
  const [mode,expect,target,...extra]=process.argv.slice(2);
  if(!["--demo","--stdin"].includes(mode)||extra.length||(expect!==undefined&&(expect!=="--expect"||!targets.includes(target)))){
    console.error("Uso con datos sintéticos: node scripts/check-integration-config.ts (--demo | --stdin) [--expect telegram|commands|invoices|all]");
    process.exitCode=2;
    return;
  }
  const result=diagnose(mode==="--demo"?synthetic():await stdin(),target);
  if(mode==="--demo"){
    const verified=await rehearseWebhooks().catch(()=>false);
    result.lines.push(verified?"Webhooks simulados · verificación correcta":"Webhooks simulados · revisar autenticación antes de activar.");
    if(!verified)result.exit=1;
  }
  console.log(["Simulación local · sin cambios ni conexiones",...result.lines].join("\n"));
  process.exitCode=result.exit;
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  main().catch(()=>{console.error("Entrada no válida. Usa una tubería con JSON sintético UTF-8 de hasta 16 KiB.");process.exitCode=2;});
}
