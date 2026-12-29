import {loadBookPages,loadAccountPages} from "./book-pages.js";
function epoch(){return localStorage.getItem("finansas.lock")||"";}
async function who(){
  const response=await fetch("/api/v1/offline",{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)});
  if(response.status>=500)throw Error("RETRY");
  if(!response.ok)throw Error("AUTH");
  const user=await response.json();
  if(!/^[a-f0-9]{64}$/.test(user.binding)||!Number.isSafeInteger(user.until))throw Error("AUTH");
  return user;
}
function request(binding,path,options={}){
  return fetch(path,{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000),...options,
    headers:{...options.headers,"x-finansas-offline":binding}});
}
const packageName="finansas-register-v1";
const paths=["/offline","/offline.js","/offline-store.js","/offline-package.js","/offline.css","/field-help.css","/field-help.js","/icon.png","/book-pages.js",
  "/diagnostic-log.js","/report-export.js","/expense-analysis.js","/portraits.js","/currency-catalog.js"];
async function manifest(){
  const res=await fetch("/release.json",{cache:"no-cache",redirect:"error",signal:AbortSignal.timeout(12000)});
  if(!res.ok)throw Error("PACKAGE");
  const data=await res.json();
  if(!/^[a-f0-9]{64}$/.test(data.version)||!paths.every(path=>/^sha256-[A-Za-z0-9+/]{43}=$/.test(data.files?.[path])))throw Error("PACKAGE");
  return data;
}
async function installFiles(data){
  const cache=await caches.open(packageName);
  const previous=await cache.match("/release.json");
  const known=previous?(await previous.json()).files:{};
  const changed=[];
  for(const path of paths){
    if(known[path]!==data.files[path]||!await cache.match(path))
      changed.push(new Request(path,{cache:"reload",redirect:"error",integrity:data.files[path],credentials:"omit"}));
  }
  // Cache.addAll commits the entire batch or none. Keep the usable old batch
  // through timeouts, insufficient storage and digest failures.
  if(changed.length)await cache.addAll(changed);
  if(changed.length||!previous)await cache.put("/release.json",Response.json(data));
}
async function upgrade(data){
  const apply=()=>installFiles(data);
  return navigator.locks?navigator.locks.request("finansas-register-upgrade",apply):apply();
}
async function prepare(){
  const registration=await navigator.serviceWorker.register("/pwa-service-worker.js",{scope:"/",updateViaCache:"none"});
  await navigator.serviceWorker.ready;
  if(!registration.active)throw Error("PACKAGE");
  await upgrade(await manifest());
  void navigator.storage?.persist?.().catch(()=>{});
}

export function watchRelease(locale){
  let first,busy=false,last=0,notice;
  const t=(es,en)=>locale()==="es"?es:en;
  function offer(){
    if(notice)return;
    notice=document.createElement("aside");
    notice.className="release-notice";
    notice.setAttribute("role","status");
    const label=document.createElement("strong"),apply=document.createElement("button"),later=document.createElement("button");
    label.textContent=t("Nueva versión disponible. Guarda tu trabajo antes de actualizar.","Update available. Save your work before updating.");
    apply.textContent=t("Actualizar ahora","Update now");
    later.textContent=t("Al terminar","Later");
    apply.type=later.type="button";
    apply.onclick=()=>{
      if(localStorage.getItem("finansas.pending")==="1"||document.querySelector("form button[type=submit]:disabled:focus")){
        label.textContent=t("Sincroniza los pendientes antes de actualizar.","Sync pending entries before updating.");
        return;
      }
      if(confirm(t("Se recargará la página. ¿Ya guardaste tus cambios?","The page will reload. Have you saved your changes?")))location.reload();
    };
    later.onclick=()=>notice.remove();
    notice.append(label,apply,later);
    (document.querySelector("main")||document.body).prepend(notice);
  }
  async function inspect(){
    if(busy||document.hidden||!navigator.onLine)return;
    busy=true;
    try{
      const data=await manifest();
      if(window.caches&&await caches.has(packageName))await upgrade(data);
      if(first&&first!==data.version)offer();
      first??=data.version;
      last=Date.now();
    }catch{
      // A failed upgrade must never disable a previously unlocked register.
      last=Date.now()-5.75*3600000;
    }finally{busy=false;}
  }
  const due=()=>{if(Date.now()-last>=6*3600000)void inspect();};
  document.addEventListener("visibilitychange",due);
  window.addEventListener("online",()=>void inspect());
  window.addEventListener("finansas-release",()=>void inspect());
  setInterval(due,15*60000);
  void inspect();
}
const route=(book,resource)=>"/api/v1/books/"+encodeURIComponent(book.id)+"/"+resource+"?familyId="+encodeURIComponent(book.familyId);
const bookKey=b=>b.familyId+":"+b.id;
async function catalog(user){
  const get=path=>request(user.binding,path);
  const books=await loadBookPages(get);
  const result=[];
  for(const book of books){
    if(!["owner","administrator","cashier"].includes(book.role))continue;
    const {accounts}=await loadAccountPages(route(book,"accounts"),get);
    const items=accounts.filter(a=>["cash","expense","income"].includes(a.kind));
    if(items.some(a=>a.kind==="cash")&&items.some(a=>a.kind!=="cash")){
      const {id,familyId,name,currency,timeZone,role,familyName}=book;
      result.push({id,familyId,name,currency,timeZone,role,familyName,items});
    }
  }
  return result;
}

export {epoch,who,request,prepare,route,bookKey,catalog};

// Poll only visible clients. Keep user actions and sending pending receipts independent.
export function pollMinutes(activeCash,idle,pressure=0){
  return Math.max(idle?15:activeCash?2:5,[0,5,10,15,60][pressure]??0);
}
export function adaptivePoll(run,cash){
  let last=Date.now(),activity=last,pressure=0,expiry=0;
  const touch=()=>{activity=Date.now();};
  for(const name of ["pointerdown","keydown","scroll"])window.addEventListener(name,touch,{passive:true});
  const mark=()=>{last=Date.now();};
  window.addEventListener("finansas-pressure",e=>{
    if(!Number.isInteger(e.detail)||e.detail<0||e.detail>4)return;
    pressure=e.detail;
    expiry=Date.now()+30*60000;
  });
  document.addEventListener("visibilitychange",()=>{if(!document.hidden){touch();mark();}});
  window.addEventListener("online",mark);
  setInterval(()=>{
    if(document.hidden||!navigator.onLine)return;
    const now=Date.now();
    if(now-last<pollMinutes(cash(),now-activity>=180000,now<expiry?pressure:0)*60000)return;
    mark();
    void run();
  },15000);
  return mark;
}
