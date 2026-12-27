// Only the server issues and validates a deadline. The UI displays the same
// instant in local time and removes stale links without polling.
const words={
  es:{expires:"Vence",rule:"Cinco días hábiles desde el día siguiente, de lunes a viernes según UTC.",
    expired:"El enlace venció. Si la persona aún necesita acceso, genera otro.",
    gone:"El enlace ya no está pendiente. Comprueba si la persona ya ingresó antes de generar otro."},
  en:{expires:"Expires",rule:"Five business days starting the next day, Monday through Friday in UTC.",
    expired:"The link expired. Generate a new one if access is still needed.",
    gone:"This link is no longer pending. Check whether the recipient joined before creating another."}
};
export const invitationFormat=language=>new Intl.DateTimeFormat(language,{dateStyle:"medium",timeStyle:"long"});

export function invitationExpiryNotice(anchor,hideLink,render){
  const notice=document.createElement("p");
  notice.setAttribute("role","status");
  notice.hidden=true;
  anchor.after(notice);
  let until,message,timer,next;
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
    notice.textContent=until ? w.expires+" "+invitationFormat(language).format(until)+". "+w.rule : w[message]||"";
    next=until;
    const now=Date.now();
    const pending=rows.filter(row=>row.expiresAt>now);
    for(const row of pending) if(!next || row.expiresAt<next) next=row.expiresAt;
    if(next) timer=setTimeout(render,Math.min(2147483647,Math.max(1,next-now)));
    return pending;
  }
  return {clear,update,unavailable,fresh,start(t){until=t;message=null;}};
}
