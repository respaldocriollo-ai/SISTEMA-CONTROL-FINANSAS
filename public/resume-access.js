import {apiFetch} from "./diagnostic-log.js";
import {loadBookPages} from "./book-pages.js";

const words={
  es:{pending:"Comprobando tus permisos…",retry:"Reintentar",unavailable:"No pudimos verificar tu acceso. Revisa tu conexión para continuar sin perder lo que estabas escribiendo."},
  en:{pending:"Checking your permissions…",retry:"Retry",unavailable:"We could not verify access. Check your connection to continue without losing your draft."},
};

// Every page belongs to one session. Do not accept a partial result or mix
// accounts if a second tab changes the shared cookie between requests.
export async function readWorkspace(request=apiFetch,signal){
  let session,invitationOnly=false;
  const pages=[];
  const books=await loadBookPages(async path=>{
    const result=await request(path,{signal,redirect:"error",cache:"no-store",headers:{"x-finansas-access":"1"}});
    if(result.status===401)throw Error("SESSION_CHANGED");
    if(!result.ok)return result;
    if(result.headers.get("x-finansas-family-invitation")==="required")invitationOnly=true;
    const actor=result.headers.get("x-finansas-session-view");
    const scope=result.headers.get("x-finansas-scope-view");
    if(!/^[a-f0-9]{64}$/.test(actor)||!/^[a-f0-9]{64}$/.test(scope))throw Error("VIEW_UNAVAILABLE");
    if(session && session!==actor)throw Error("SESSION_CHANGED");
    session=actor;
    pages.push(scope);
    return result;
  });
  return {books,...(invitationOnly?{invitationOnly}:{}),view:[session,...pages].join(".")};
}

export function observeAccess({locale,signedIn,current}){
  const screen=document.createElement("dialog");
  screen.id="resume-access";
  screen.setAttribute("aria-labelledby","resume-message");
  const message=document.createElement("p");
  message.id="resume-message";
  message.setAttribute("role","status");
  const retry=document.createElement("button");
  retry.type="button";
  const local=document.createElement("a");
  local.href="/offline";
  local.hidden=true;
  screen.append(message,retry,local);
  document.body.append(screen);
  screen.addEventListener("cancel",event=>event.preventDefault());
  let task;
  function cover(){
    task?.abort();
    task=null;
    if(!signedIn()&&!screen.open)return;
    const copy=words[locale()];
    message.textContent=copy.pending;
    retry.hidden=local.hidden=true;
    retry.textContent=copy.retry;
    if(!screen.open){
      document.body.classList.add("access-covered");
      screen.showModal();
    }
  }
  async function verify(){
    if(!screen.open || task || document.hidden)return;
    const controller=task=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),12000);
    message.textContent=words[locale()].pending;
    retry.hidden=local.hidden=true;
    try{
      const {view}=await readWorkspace(apiFetch,controller.signal);
      if(task!==controller)return;
      // Destroy all open reports, cached selectors and pending callbacks before
      // displaying another account or a different set of granted permissions.
      if(view!==current() || !signedIn())return location.reload();
      document.body.classList.remove("access-covered");
      screen.close();
      window.dispatchEvent(new Event("finansas-resumed"));
    }catch(error){
      if(task!==controller)return;
      if(error.message==="SESSION_CHANGED")return location.reload();
      message.textContent=words[locale()].unavailable;
      local.textContent=locale()==="es"?"Abrir caja sin conexión":"Open offline register";
      local.hidden=retry.hidden=false;
      retry.focus();
    }finally{
      clearTimeout(timeout);
      if(task===controller)task=null;
    }
  }
  retry.onclick=verify;
  window.addEventListener("online",verify);
  window.addEventListener("pagehide",cover);
  window.addEventListener("pageshow",event=>{
    if(event.persisted&&!screen.open)cover();
    void verify();
  });
  document.addEventListener("visibilitychange",()=>document.hidden?cover():verify());
  // A different tab can replace the session without a visibility transition.
  // Multiple simultaneous signals need only the newest authorization check.
  let timer;
  return ()=>{
    if(!signedIn())return;
    cover();
    clearTimeout(timer);
    timer=setTimeout(verify,80);
  };
}
