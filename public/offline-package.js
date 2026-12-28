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
async function prepare(){
  const registration=await navigator.serviceWorker.register("/pwa-service-worker.js",{scope:"/",updateViaCache:"none"});
  await navigator.serviceWorker.ready;
  if(!registration.active)throw Error("PACKAGE");
  const cache=await caches.open("finansas-register-v1");
  await cache.addAll(["/offline","/offline.js","/offline-store.js","/offline-package.js","/offline.css","/icon.png","/book-pages.js",
    "/diagnostic-log.js","/report-export.js","/expense-analysis.js","/portraits.js","/currency-catalog.js"]
    .map(path=>new Request(path,{cache:"reload",redirect:"error"})));
  void navigator.storage?.persist?.().catch(()=>{});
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
