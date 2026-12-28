import {invitationExpiryNotice,invitationFormat} from "./invitation-expiry.js";
import {apiFetch} from "./diagnostic-log.js";

const copy={
  es:{title:"Enlaces pendientes",hint:"Puedes cancelar un enlace antes de que se use. Si la persona ya ingresó, revisa sus permisos en Equipo.",
    refresh:"Actualizar",next:"Siguientes",previous:"Anteriores",empty:"No hay invitaciones pendientes.",recent:"Enlace recién generado",
    supervisor:"Supervisión de cajas",cashier:"Caja",reader:"Lectura familiar",administrator:"Administración familiar",created:"Creado",expires:"Vence",
    cancel:"Cancelar enlace",confirm:"¿Cancelar este enlace? Quien lo recibió ya no podrá usarlo.",success:"Enlace cancelado.",
    missing:"El enlace ya no está pendiente. Revisa si la persona ya tiene acceso.",busy:"Consultando…",error:"No se pudo comprobar el estado. Actualiza la lista antes de repetir."},
  en:{title:"Pending links",hint:"You can cancel an unused link. If the person already joined, review their permissions in Team.",
    refresh:"Refresh",next:"Next",previous:"Previous",empty:"No pending invitations.",recent:"New link",
    supervisor:"Cash supervision",cashier:"Cash desk",reader:"Family reader",administrator:"Family administrator",created:"Created",expires:"Expires",
    cancel:"Cancel link",confirm:"Cancel this link? The recipient will no longer be able to use it.",success:"Link cancelled.",
    missing:"This link is no longer pending. Check if the recipient has already joined.",busy:"Checking…",error:"Unable to confirm the status. Refresh the list before retrying."}
};
const node=(tag,text="")=>Object.assign(document.createElement(tag),{textContent:text});
export function pendingInvitations(locale,clear){
  const panel=document.querySelector("#pending-invitations");
  const summary=node("summary"),hint=node("p"),status=node("p"),list=node("ul");
  const refresh=node("button"),prev=node("button"),next=node("button");
  status.setAttribute("role","status");
  for(const button of [refresh,prev,next]) button.type="button";
  panel.append(summary,hint,refresh,status,list,prev,next);
  const deadline=invitationExpiryNotice(document.querySelector("#invite-link-row"),clear,render);
  let family,request,shown,rows=[],cursors=[],after,message;
  function render(){
    rows=deadline.update(locale(),rows);
    const w=copy[locale()];
    summary.textContent=w.title;
    hint.textContent=w.hint;
    refresh.textContent=w.refresh;
    prev.textContent=w.previous;
    next.textContent=w.next;
    prev.hidden=!cursors.length;
    next.hidden=!after;
    refresh.disabled=prev.disabled=next.disabled=!!request;
    status.textContent=w[request?"busy":message]||"";
    list.replaceChildren();
    if(!rows.length && !request && !message) status.textContent=w.empty;
    const format=invitationFormat(locale());
    for(const row of rows){
      const item=node("li"),label=[w[row.role],row.bookName,"#"+row.id.slice(-8)].filter(Boolean).join(" · ");
      item.append(node("strong",label));
      if(shown===row.id) item.append(node("b",w.recent));
      item.append(node("span",w.created+" "+format.format(row.createdAt)+" · "+w.expires+" "+format.format(row.expiresAt)));
      const cancel=node("button",w.cancel);
      cancel.type="button";
      cancel.setAttribute("aria-label",w.cancel+" · "+label);
      cancel.disabled=!!request;
      cancel.onclick=()=>{
        if(!request && window.confirm(label+"\n"+w.confirm)) void load([],row.id);
      };
      item.append(cancel);
      list.append(item);
    }
  }
  function reset(id){
    request?.abort();
    request=message=after=shown=null;
    clear();
    family=id;
    rows=[];
    cursors=[];
    panel.open=false;
    render();
  }
  async function load(stack=[],revoke){
    if(!family || !panel.open) return;
    request?.abort();
    const task=request=new AbortController();
    const options={signal:task.signal,cache:"no-store",redirect:"error"};
    message=null;
    render();
    try{
      if(revoke){
        const result=await apiFetch("/api/v1/invitations/revoke",{...options,method:"POST",
          headers:{"content-type":"application/json"},body:JSON.stringify({familyId:family,id:revoke})});
        const data=await result.json();
        if(task!==request) return;
        if(result.status===404) message="missing";
        else if(result.ok && data.revoked && data.id===revoke) message="success";
        else throw Error();
        if(revoke===shown) clear();
        panel.dispatchEvent(new CustomEvent("invitation-retired",{detail:revoke}));
      }
      const query=new URLSearchParams({familyId:family});
      if(stack.length) query.set("after",stack.at(-1));
      const res=await apiFetch("/api/v1/invitations?"+query,options);
      if(!res.ok) throw Error();
      const data=await res.json();
      if(task!==request) return;
      if(!Array.isArray(data.invitations)) throw Error();
      rows=data.invitations;
      cursors=stack;
      after=data.nextCursor;
      if(shown && !stack.length && !after && !rows.some(row=>row.id===shown)) deadline.unavailable();
    }catch{
      if(task===request){
        rows=[];cursors=[];after=null;
        message="error";
      }
    }finally{if(task===request){request=null;render();}}
  }
  panel.addEventListener("invitation-created",()=>{if(!request && panel.open)void load();});
  panel.ontoggle=()=>{if(panel.open) void load();};
  refresh.onclick=()=>load();
  next.onclick=()=>load([...cursors,after]);
  prev.onclick=()=>load(cursors.slice(0,-1));
  return {reset,render,forget(){shown=null;deadline.clear();},created(id,expiresAt){shown=id;deadline.start(expiresAt);render();void load();}};
}
