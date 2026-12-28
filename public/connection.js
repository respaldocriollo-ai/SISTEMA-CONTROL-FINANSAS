import {adaptivePoll} from "./offline-package.js";
import {read,profile} from "./offline-store.js";

// Only ask once per outage. Never redirect automatically or silently retry
// an online form whose response may have been lost.
export function observeConnection({locale,book,user,check,sessionChanged}){
  const dialog=document.createElement("dialog");
  dialog.id="connection-choice";
  const title=document.createElement("h2"),info=document.createElement("p");
  const open=document.createElement("a"),stay=document.createElement("button");
  title.id="connection-title";
  dialog.setAttribute("aria-labelledby",title.id);
  dialog.append(title,info,open,stay);
  document.body.append(dialog);
  const t=(es,en)=>locale()==="es"?es:en;
  const bar=document.createElement("div"),status=document.createElement("span"),manual=document.createElement("button");
  bar.id="sync-tools";
  status.setAttribute("role","status");
  manual.type="button";
  bar.hidden=true;
  bar.append(status,manual);
  document.querySelector("#offline-banner").after(bar);
  let text;
  function render(){
    bar.hidden=!book();
    manual.textContent=t("Sincronizar ahora","Sync now");
    status.textContent=!navigator.onLine||outage?t("Sin conexión","Offline"):
      checking?t("Comprobando…","Checking…"):text||"";
  }
  function done(){
    text=t("Diario revisado · ","Journal checked · ")+new Date().toLocaleTimeString(locale(),{hour:"2-digit",minute:"2-digit"});
    mark();
    render();
  }
  const mark=adaptivePoll(()=>update(),()=>book()?.role==="cashier"||
    ["entry","closure-form"].some(id=>{const r=document.getElementById(id).getBoundingClientRect();return r.height>0&&r.top<innerHeight&&r.bottom>0;}));
  manual.onclick=()=>update(true);
  window.addEventListener("finansas-posted",()=>book()?.role==="cashier"?void update(true):done());
  let outage=false,probing=false,checking=false,cycle=0;
  function reset(){
    cycle++;
    text="";mark();
    outage=false;
    if(dialog.open)dialog.close();
    render();
  }
  async function lost(){
    if(!book()||outage||document.hidden||document.querySelector("#resume-access[open]"))return;
    const token=cycle;
    outage=true;render();
    let prepared=false;
    try{
      prepared=!!user()&&!!await read(await profile(user()))&&await caches.has("finansas-register-v1");
    }catch{ /* No local storage available. */ }
    if(token!==cycle||!outage||!book()||document.hidden)return;
    title.textContent=t("Se perdió la conexión","Connection lost");
    const canWork=prepared&&book().role!=="reader";
    info.textContent=canWork?
      t("Puedes seguir en la caja local. Desbloquéala y deja la pantalla abierta para sincronizar al volver la red.",
        "Unlock your offline register and keep it open to sync when the connection returns."):
      t("Comprueba tu conexión. Para usar una caja local, prepárala con internet desde Instalar aplicación.",
        "Check your connection. Prepare your offline register from Install app while connected.");
    if(document.querySelector('#entry [name=amount]')?.value||document.querySelector('#entry [name=note]')?.value){
      info.textContent+=t(" Hay un borrador que no se trasladará. Si ya pulsaste Guardar, verifica el diario antes de repetir el cobro.",
        " Your draft will not transfer. If you already pressed Save, check your journal before repeating the payment.");
    }
    open.hidden=!canWork;
    open.textContent=t("Sí, trabajar sin conexión","Yes, work offline");
    open.href="/offline?lang="+locale();
    stay.textContent=t("Quedarme aquí","Stay here");
    dialog.showModal();
    stay.focus();
  }
  stay.onclick=()=>dialog.close();
  async function verifyNetwork(){
    if(probing||!book()||document.hidden)return;
    if(!navigator.onLine)return lost();
    probing=true;
    const token=cycle;
    try{
      const res=await fetch("/api/v1/health",{cache:"no-store",signal:AbortSignal.timeout(6000)});
      if(!res.ok||(await res.json()).status!=="ok")throw Error();
      if(token===cycle&&outage){reset();void update(true);}
    }catch{if(token===cycle)void lost();}
    finally{probing=false;}
  }
  async function update(force=false){
    if(checking||!book()||document.hidden||document.querySelector("#resume-access[open]"))return;
    if(!navigator.onLine)return lost();
    const token=cycle;
    checking=true;manual.disabled=true;render();
    try{
      if(outage){void verifyNetwork();return;}
      const result=await check(force);
      if(token!==cycle)return;
      if(result===false)text=t("Finaliza la edición y vuelve a intentar.","Finish editing and retry.");
      else done();
      if(token===cycle&&outage)reset();
    }catch(e){
      if(token!==cycle)return;
      text=t("No se pudo sincronizar. Reintenta.","Sync failed. Retry.");
      if(e.message==="SESSION_CHANGED")sessionChanged();
      else void verifyNetwork();
    }finally{checking=false;manual.disabled=false;render();}
  }
  window.addEventListener("offline",lost);
  window.addEventListener("online",()=>{reset();void update(true);});
  window.addEventListener("finansas-network-error",verifyNetwork);
  window.addEventListener("finansas-resumed",()=>void update());
  window.addEventListener("storage",e=>{if(e.key==="finansas.synced")void update(true);});
  return {reset,update,render};
}
