import {invitationExpiryNotice,invitationFormat} from "./invitation-expiry.js";
import {apiFetch} from "./diagnostic-log.js";
const words={
  es:{title:"Alta de familias independientes",guide:"Esta invitación crea un hogar independiente. Para añadir una persona a tu familia o proyecto usa Invitar. El enlace dura cinco días hábiles y solo se muestra al generarlo.",
    code:"Código nuevo del autenticador",create:"Generar enlace",copy:"Copiar enlace",copied:"Enlace copiado.",manual:"Selecciona el enlace y cópialo.",revoke:"Revocar",refresh:"Actualizar lista",
    current:"Invitaciones activas",created:"Creada",expires:"Vence",none:"No hay enlaces activos.",busy:"Verificando…",revoked:"Invitación revocada.",
    error:"No se pudo verificar la acción. Consulta la lista antes de repetirla.",INVALID_TOTP:"Usa un código nuevo del autenticador.",RATE_LIMIT:"Demasiados intentos. Espera antes de repetir.",INVITATION_CAPACITY:"Se alcanzó el límite de invitaciones activas.",
    stale:"Este enlace ya se utilizó, venció o se canceló. Actualiza la lista para revisar los demás.",
    question:"¿Revocar este enlace de invitación?",share:"Enlace privado para la nueva familia",missing:"Usa el código del autenticador para continuar."},
  en:{title:"Onboard independent households",guide:"This invitation creates an independent household. To add someone to your family or project use Invite. The link lasts five business days and appears only when issued.",
    code:"Fresh authenticator code",create:"Generate link",copy:"Copy link",copied:"Link copied.",manual:"Select and copy the link.",revoke:"Revoke",refresh:"Refresh list",
    current:"Active invitations",created:"Created",expires:"Expires",none:"No active links.",busy:"Verifying…",revoked:"Invitation revoked.",
    error:"Could not verify the action. Check the list before repeating it.",INVALID_TOTP:"Use a new authenticator code.",RATE_LIMIT:"Too many attempts. Try again later.",INVITATION_CAPACITY:"Active invitation limit reached.",
    stale:"This link has already been used, expired or cancelled. Refresh to check the others.",
    question:"Revoke this invitation link?",share:"Private link for the new family",missing:"Enter your authenticator code to continue."}
};
const node=(tag,text="")=>Object.assign(document.createElement(tag),{textContent:text});
export function createPlatform(locale){
  const panel=document.getElementById("platform-panel");
  const summary=panel.querySelector("summary"),guide=node("p"),form=node("form"),label=node("label");
  const code=node("input"),create=node("button"),refresh=node("button"),share=node("label"),link=node("input");
  const copy=node("button"),status=node("p"),heading=node("h4"),list=node("ol");
  const path="/api/v1/platform/invitations";
  let language,current,entries=[],active,w;
  Object.assign(code,{name:"code",required:true,inputMode:"numeric",pattern:"[0-9]{6}",maxLength:6,autocomplete:"one-time-code"});
  Object.assign(link,{name:"invite",readOnly:true,autocomplete:"off"});
  copy.type=refresh.type="button";
  create.type="submit";
  status.setAttribute("role","status");
  form.append(label,create);
  panel.append(guide,form,status,share,copy,heading,list,refresh);
  const deadline=invitationExpiryNotice(copy,hideLink,render);
  function hideLink(){
    deadline.clear();
    active=null;
    share.hidden=copy.hidden=true;
    link.value="";
  }
  function reset(){
    current?.abort();
    current=null;
    code.value="";
    hideLink();
    status.textContent="";
    entries=deadline.update(locale(),[]);
    list.replaceChildren();
    panel.hidden=true;
    panel.open=false;
  }
  function render(){
    if(language!==locale()){
      language=locale();
      w=words[language];
      summary.textContent=w.title;
      guide.textContent=w.guide;
      label.replaceChildren(w.code,code);
      share.replaceChildren(w.share,link);
      copy.textContent=w.copy;
      create.textContent=w.create;
      refresh.textContent=w.refresh;
      heading.textContent=w.current;
      status.textContent="";
    }
    entries=deadline.update(language,entries);
    const format=invitationFormat(language).format;
    list.replaceChildren();
    if(!entries.length) list.append(node("li",w.none));
    for(const row of entries){
      const item=node("li",w.created+" "+format(row.createdAt)+" · "+w.expires+" "+format(row.expiresAt)+" ");
      const revoke=node("button",w.revoke);
      revoke.type="button";
      revoke.disabled=!!current;
      revoke.onclick=()=>{
        if(current || !code.reportValidity() || !window.confirm(w.question)) return;
        void call("revoke",row.id);
      };
      item.append(revoke);
      list.append(item);
    }
    create.disabled=refresh.disabled=code.disabled=!!current;
  }
  async function call(action,id){
    if(current) return;
    const task=current=new AbortController();
    const body=action?JSON.stringify({code:code.value,...(id?{id}:{})}):null;
    if(action==="create") hideLink();
    code.value="";
    render();
    status.textContent=w.busy;
    try{
      const response=await apiFetch(path+(id?"/revoke":""),{cache:"no-store",signal:task.signal,redirect:"error",
        ...(action?{method:"POST",headers:{"content-type":"application/json"},body}:{})});
      const data=await response.json();
      if(task!==current) return;
      if(!response.ok){
        if(id && response.status===404 && data.code==="INVITATION_UNAVAILABLE"){
          if(id===active)hideLink();
          entries=entries.filter(row=>row.id!==id);
          status.textContent=w.stale;
          return;
        }
        if([401,404].includes(response.status) && data.code!=="INVALID_TOTP"){reset();return;}
        throw Error(data.code);
      }
      status.textContent="";
      if(!action){
        if(!data.enabled || !Array.isArray(data.invitations)){reset();return;}
        entries=data.invitations;
        if(active && !entries.some(row=>row.id===active)) deadline.unavailable();
        panel.hidden=false;
      }else if(id){
        if(!data.revoked || data.id!==id) throw Error();
        if(id===active) hideLink();
        entries=entries.filter(row=>row.id!==id);
        status.textContent=w.revoked;
      }else{
        if(!/^\/#family-invitation=[a-f0-9]{64}$/.test(data.path) || !data.id || !Number.isSafeInteger(data.expiresAt)) throw Error();
        active=data.id;
        deadline.start(data.expiresAt);
        link.value=location.origin+data.path;
        share.hidden=copy.hidden=false;
        link.focus();
        link.select();
        current=null;
        await call();
      }
    }catch(error){
      if(task===current && id===active && error.message!=="INVALID_TOTP" && error.message!=="RATE_LIMIT")hideLink();
      if(task===current) status.textContent=["INVALID_TOTP","RATE_LIMIT","INVITATION_CAPACITY"].includes(error.message)?w[error.message]:w.error;
    }finally{if(current===task){current=null;render();}}
  }
  form.onsubmit=e=>{e.preventDefault();void call("create");};
  refresh.onclick=()=>call();
  copy.onclick=async()=>{
    if(!deadline.fresh()){render();return;}
    const value=link.value;
    if(!value) return;
    try{await navigator.clipboard.writeText(value);if(value===link.value) status.textContent=w.copied;}
    catch{if(value===link.value){link.select();status.textContent=w.manual;}}
  };
  panel.ontoggle=()=>{if(!panel.open){code.value="";hideLink();}};
  reset();
  return {render,reset,open(){reset();void call();}};
}
