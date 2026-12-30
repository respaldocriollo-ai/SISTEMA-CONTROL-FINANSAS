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
const paths=["/offline","/offline.js","/offline-store.js","/offline-package.js","/offline.css","/quantity.js","/visit-supplies.js","/service-supplies.css","/field-help.css","/field-help.js","/icon.png","/book-pages.js",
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
// These records are stored only inside the user's encrypted register. Never cache API responses.
export async function serviceSnapshot(user,book,date=new Intl.DateTimeFormat("sv-SE",{timeZone:book.timeZone}).format()){
  const cash=book.items.find(i=>i.kind==="cash"),category=book.items.find(i=>i.kind==="income");
  if(book.kind!=="project"||!cash||!category)return;
  const rows=new Map();
  let offset=0;
  do{
    const params=new URLSearchParams({mode:"service",snapshot:"1",cashId:cash.id,categoryId:category.id,date,offset});
    const res=await request(user.binding,route(book,"inventory")+"&"+params);
    if([401,403,404].includes(res.status))throw Error("AUTH");
    if(!res.ok)throw Error("CATALOG");
    const {items,nextOffset}=await res.json();
    if(!Array.isArray(items)||items.length>250)throw Error("CATALOG");
    for(const {id,name,sku,unit,stockMilli,version,since} of items){
      if(!id||rows.has(id)||!Number.isSafeInteger(version)||!since||!/^\d+$/.test(stockMilli))throw Error("CATALOG");
      rows.set(id,{id,name,sku,unit,stockMilli,version,since});
    }
    if(nextOffset==null)return [...rows.values()];
    if(nextOffset!==rows.size||nextOffset<=offset||nextOffset>=1000)throw Error("CATALOG");
    offset=nextOffset;
  }while(true);
}

export function localSupplies(book,entries,{date,itemId,search="",offset=0}){
  if(!book?.supplies)return null;
  const reserved=new Map();
  for(const entry of entries){
    if(entry.receipt||entry.book!==bookKey(book))continue;
    for(const line of entry.body.supplies??[])
      reserved.set(line.itemId,(reserved.get(line.itemId)??0)+Number(line.quantityMilli));
  }
  const normalize=s=>s.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
  const key=normalize(search);
  const matches=book.supplies.filter(i=>i.since<=date&&(itemId?i.id===itemId:normalize(i.name+" "+i.sku).includes(key)));
  return {items:matches.slice(offset,offset+25).map(i=>({...i,
    stockMilli:String(Math.max(0,Number(i.stockMilli)-(reserved.get(i.id)??0)))})),
    nextOffset:offset+25<matches.length?offset+25:null};
}

// Scope changes still require a new unlock. Fluctuating stock is not an access change.
// Old encrypted profiles predate the explicit project kind.
export function sameScope(books,previous){
  const scope=rows=>JSON.stringify(rows.map(({supplies,kind,...rest})=>rest));
  return scope(books)===scope(previous)&&previous.every((b,i)=>!b.kind||books[i].kind===b.kind);
}

export function offlinePost(book,item){
  const {body:b}=item;
  if(item.type!=="free")return {path:route(book,"entries"),body:b};
  const params=new URLSearchParams({mode:"visits",accountId:b.cashAccountId,date:b.effectiveDate});
  return {path:route(book,"cash-activity")+"&"+params,body:{categoryId:b.categoryAccountId,reason:b.reason,
    reference:b.reference,authorizedBy:b.authorizedBy,note:b.note,lateReason:b.lateReason,supplies:b.supplies}};
}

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
      const row={id,familyId,name,currency,timeZone,role,familyName,items,kind:book.kind};
      try{row.supplies=await serviceSnapshot(user,row);}
      catch(e){
        if(e.message==="AUTH")throw e;
        row.supplies=null; // Keep unrelated work available, explicitly flag the missing copy.
      }
      result.push(row);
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
