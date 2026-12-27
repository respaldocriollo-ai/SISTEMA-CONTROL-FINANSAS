import {apiFetch} from "./diagnostic-log.js";

const copy={
  es:{
    confirm:"Ya tienes una sesión abierta. Al confirmar, este navegador cambiará al usuario nuevo en todas las pestañas. Tus familias actuales seguirán en tu cuenta anterior. ¿Quieres cambiar de usuario?",
    failure:"No pudimos comprobar si ya tienes una sesión. Revisa la conexión y vuelve a confirmar.",
    keep:"Tu sesión continúa abierta. Puedes volver a tus espacios o confirmar el cambio de usuario.",
  },
  en:{
    confirm:"You are already signed in. Confirming switches this browser to the new account in all tabs. Your existing families stay in your previous account. Switch accounts?",
    failure:"We could not check your current session. Check your connection and confirm again.",
    keep:"You remain signed in. You can return to your spaces or confirm the account switch.",
  },
};

// Check when the invitation is redeemed. Another tab may have signed in
// since the QR was opened. Never send a one-time code during this check.
export function protectInvitation(locale){
  const pane=document.querySelector("#activation");
  const form=document.querySelector("#activation-verify");
  const button=document.querySelector("#activation-confirm");
  const status=document.querySelector("#activation-status");
  let ready=false,checking=false;
  form.addEventListener("submit",async event=>{
    if(ready || pane.hidden || form.hidden)return;
    event.stopImmediatePropagation();
    event.preventDefault();
    if(checking || button.disabled)return;
    checking=button.disabled=true;
    let submit=false;
    const active=()=>!pane.hidden && !form.hidden;
    try{
      const response=await apiFetch("/api/v1/auth/me",{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)});
      if(!active())return;
      if(response.ok){
        if(!window.confirm(copy[locale()].confirm)){
          status.textContent=copy[locale()].keep;
          form.elements.code.value="";
          return;
        }
      }else if(response.status!==401)throw Error();
      submit=true;
    }catch{
      if(active())status.textContent=copy[locale()].failure;
    }finally{checking=button.disabled=false;}
    if(!submit||!active())return;
    ready=true;
    try{form.requestSubmit(button);}finally{ready=false;}
  },true);
}
