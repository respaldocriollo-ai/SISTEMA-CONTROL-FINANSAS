// Only the server issues and validates a deadline. The UI displays the same
// instant in local time and removes stale links without polling.
const words={
  es:{expires:"Vence",rule:"Ocho días completos (192 horas) desde la emisión.",
    expired:"El enlace venció. Si la persona aún necesita acceso, genera otro.",
    gone:"El enlace ya no está pendiente. Comprueba si la persona ya ingresó antes de generar otro."},
  en:{expires:"Expires",rule:"Eight full days (192 hours) from issue.",
    expired:"The link expired. Generate a new one if access is still needed.",
    gone:"This link is no longer pending. Check whether the recipient joined before creating another."}
};
export const invitationFormat=language=>new Intl.DateTimeFormat(language,{dateStyle:"medium",timeStyle:"long"});

export function invitationExpiryNotice(anchor,hideLink,render){
  const notice=document.createElement("p");
  notice.setAttribute("role","status");
  notice.hidden=true;
  anchor.after(notice);
  let until,message,timer,next,recovery;
  function clear(){
    until=message=null;
    notice.hidden=true;
    notice.textContent="";
  }
  function unavailable(reason="gone"){
    hideLink();
    message=reason;
  }
  function fresh(){
    if(until && until<=Date.now()){unavailable("expired");return false;}
    return true;
  }
  function wake(){
    if(next && next<=Date.now()) render();
  }
  window.addEventListener("pageshow",wake);
  document.addEventListener("visibilitychange",wake);
  function update(language,rows){
    clearTimeout(timer);
    fresh();
    const w=words[language];
    notice.hidden=!until&&!message;
    notice.textContent=until ? w.expires+" "+invitationFormat(language).format(until)+". "+(recovery?"":w.rule) : w[message]||"";
    next=until;
    const now=Date.now();
    const pending=rows.filter(row=>row.expiresAt>now);
    for(const row of pending) if(!next || row.expiresAt<next) next=row.expiresAt;
    if(next) timer=setTimeout(render,Math.min(2147483647,Math.max(1,next-now)));
    return pending;
  }
  return {clear,update,unavailable,fresh,start(t,isRecovery=false){recovery=isRecovery;until=t;message=null;}};
}
