// Allow only fixed operation labels. Never read a body, query, session cookie or error message.
const resources = new Set(["telegram","health","auth","platform","invitations","device-management","device-delegations","books","families","reports"]);
const operations = new Set(["invoice-deliveries","invoice-matches","invoice-portfolio","invoice-inbox","trial-balance","telegram","inventory","finance","outlook","obligations","plans","fees","budgets","calendar","notes","suppliers",
  "cash-notebook","reception","cash-closure","cash-cut-report","entries","imports","report","summary","transfers","cashiers","accounts",
  "notifications","category-templates","cash-activity","legal-entity-history","legal-entity-events"]);
const labels={
  es:{runtime:"Error de pantalla",rejection:"Operación interrumpida",resource:"Recurso no disponible",title:"Diagnóstico",help:"Últimos 12 fallos de la pantalla, conexión o servicio en esta pestaña. El registro se borra al recargar o salir. No se envía automáticamente.",
    empty:"No hay fallos registrados.",clear:"Borrar registro",download:"Descargar diagnóstico",offline:"Sin respuesta",version:"Versión",reference:"Solicitud"},
  en:{runtime:"Interface error",rejection:"Interrupted operation",resource:"Resource unavailable",title:"Diagnostics",help:"Last 12 interface, connection or service failures in this tab. Reloading or signing out clears the log. It is not sent automatically.",
    empty:"No recorded failures.",clear:"Clear log",download:"Download diagnostics",offline:"No response",version:"Version",reference:"Request"},
};
const events=[];
let generation=0;
let language="es";
let mounted=false;
let version;

export function safeEvent(url,status,requestId,build,method,ms) {
  const segments=new URL(url,"https://local.invalid").pathname.split("/");
  if (segments[1]!=="api" || segments[2]!=="v1") return null;
  const module=resources.has(segments[3])?segments[3]:"unknown";
  const fiscal=module==="families" && segments[5]==="legal-entities" && ["fiscal-workpaper","fiscal-profile","fiscal-filings"].includes(segments[7]);
  const statement=module==="books" && segments[5]==="accounts" && segments[7]==="statement";
  const finance=module==="books" && segments[5]==="finance" && segments[6]==="contracts" && segments[8]==="events";
  const operation=statement?"account-statement":finance?"finance-events":fiscal?segments[7]:module==="books" && operations.has(segments[5])?segments[5]:module;
  return {
    time:new Date().toISOString(),operation,
    status:Number.isInteger(status)&&status>=400&&status<=599?status:0,
    method:["GET","PATCH","POST","DELETE","PUT"].includes(method)?method:"OTHER",
    durationMs:Number.isFinite(ms)?Math.max(0,Math.round(ms)):0,
    requestId:typeof requestId==="string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requestId)?requestId:null,
    version:typeof build==="string" && /^[a-f0-9]{40}$/i.test(build)?build:null,
  };
}

function appendEvent(event){
  events.unshift(event);
  if(events.length>12) events.pop();
  if(mounted) render();
}

// Never persist stacks, error messages, arbitrary paths, form values or promise payloads.
const modules=new Set(["account-statement","activation","agenda","app","book-pages","fees","budgets","cash-activity","cash-cut","cashier-access","cash-notebook","daily-home","screens","closure-export","shift-history",
  "contract-statement","device-delegation","companion","consolidation-finance","consolidation-export","consolidation","currency-catalog","diagnostic-log","expense-analysis","family",
  "finance-contracts","finance-events","finance-model","finance-preview","fiscal-profile","fiscal-workpaper","fiscal-filings","fiscal-period","help","help-center","help-journeys","help-tour","imports","inventory",
  "invoice-inbox","invoice-deliveries","invoice-matches","invoice-portfolio","invoice-csv","match-export","journal","loan-schedule","loan-schedule-model","management","monitor","navigation","obligations","outlook","portraits",
  "report-export","savings","telegram-profile","trial-balance"]);

export function runtimeEvent(kind,filename,line,origin) {
  if(!["runtime","rejection","resource"].includes(kind)) return null;
  let operation="interface";
  try {
    const url=new URL(filename,origin);
    const match=/^\/([a-z-]+)\.js$/.exec(url.pathname);
    if(url.origin===origin && match && modules.has(match[1])) operation=match[1];
  }catch{ /* A blocked or anonymous resource has no usable module. */ }
  return {time:new Date().toISOString(),kind,operation,
    line:operation!=="interface" && Number.isSafeInteger(line) && line>0 && line<=100000?line:null,
    version:version??null};
}
if(typeof window!=="undefined"){
  window.addEventListener("error",event=>{
    try{
      if(event instanceof ErrorEvent) appendEvent(runtimeEvent("runtime",event.filename,event.lineno,location.origin));
      else if(event.target?.tagName==="SCRIPT" || event.target?.rel==="stylesheet"){
        appendEvent(runtimeEvent("resource",event.target.src||event.target.href,null,location.origin));
      }
    }catch{ /* Never replace the original exception. */ }
  },true);
  window.addEventListener("unhandledrejection",event=>{
    try{
      if(event.reason instanceof DOMException && event.reason.name==="AbortError") return;
      appendEvent(runtimeEvent("rejection",null,null,location.origin));
    }catch{ /* The rejected value may be inaccessible. */ }
  });
}

function record(input,options,response,start,id) {
  if (id!==generation) return;
  try {
    const status=response?.status??0;
    const build=response?.headers.get("x-finansas-version");
    if (build && /^[a-f0-9]{40}$/i.test(build)) {
      if(version&&version!==build&&typeof window!=="undefined")window.dispatchEvent(new Event("finansas-release"));
      version=build;
    }
    if (status && status!==429 && status<500) return;
    const event=safeEvent(typeof input==="string"?input:input.url??input.href,status,
      response?.headers.get("x-request-id"),build,options?.method??input.method??"GET",performance.now()-start);
    if (!event) return;
    appendEvent(event);
  } catch { /* Diagnostics cannot change the outcome of a financial operation. */ }
}

export async function apiFetch(input,options) {
  const start=performance.now(), id=generation;
  try {
    const response=await globalThis.fetch(input,options);
    record(input,options,response,start,id);
    return response;
  } catch(error) {
    if(error?.name!=="AbortError"){
      record(input,options,null,start,id);
      if(typeof window!=="undefined")window.dispatchEvent(new Event("finansas-network-error"));
    }
    throw error;
  }
}
export function clearDiagnostics() {
  generation++;
  events.length=0;
  if(mounted) render();
}
export function diagnosticSnapshot() {return {version:version??null,events:events.map(row=>({...row}))};}

function render() {
  const panel=document.querySelector("#diagnostic-log");
  const words=labels[language];
  panel.querySelector("summary").textContent=words.title+(events.length?" ("+events.length+")":"");
  panel.querySelector("p").textContent=words.help;
  panel.querySelector("output").textContent=version?words.version+" "+version.slice(0,12):"";
  panel.querySelector("ol").replaceChildren(...events.map(event=>{
    const item=document.createElement("li");
    const timestamp=new Date(event.time).toLocaleString(language);
    if(event.kind){
      item.textContent=[timestamp,words[event.kind],event.operation+(event.line?"#"+event.line:"")].join(" · ");
      return item;
    }
    item.textContent=[timestamp,event.method+" "+event.operation,event.status||words.offline,event.durationMs+" ms",
      event.requestId?words.reference+" "+event.requestId:null].filter(Boolean).join(" · ");
    return item;
  }));
  const clear=panel.querySelector("[data-clear]");
  clear.textContent=words.clear;
  clear.disabled=!events.length;
  panel.querySelector("[data-empty]").textContent=events.length?"":words.empty;
  panel.querySelector("[data-download]").textContent=words.download;
}
export function showDiagnostics(locale) {
  if(mounted && language===locale) return;
  language=locale;
  if(!mounted) {
    const panel=document.querySelector("#diagnostic-log");
    panel.querySelector("[data-clear]").onclick=clearDiagnostics;
    panel.addEventListener("toggle",()=>{if(panel.open)render();});
    panel.querySelector("[data-download]").onclick=()=>{
      const link=document.createElement("a");
      link.href=URL.createObjectURL(new Blob([JSON.stringify(diagnosticSnapshot(),null,2)],{type:"application/json"}));
      link.download="finansas-diagnostico.json";
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    };
    mounted=true;
  }
  render();
}
