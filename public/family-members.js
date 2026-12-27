import {apiFetch} from "./diagnostic-log.js";

const copy={
  es:{
    history:"Historial de retiradas",active:"Volver a miembros",by:"Retirado por",noHistory:"Aún no hay retiradas registradas.",
    title:"Miembros de la familia",hint:"Revisa quién puede consultar o administrar esta familia. Para gestionar asistentes, abre Accesos de caja en su proyecto.",
    administrator:"Administración",reader:"Solo lectura",remove:"Retirar acceso",cancel:"Cancelar",
    warning:"Perderá el acceso a esta familia y se cancelarán sus invitaciones pendientes. Sus demás familias y los asistentes ya incorporados conservarán el acceso.",
    code:"Tu nuevo código de autenticador de seis dígitos",confirm:"Confirmar retirada",empty:"Sin lectores ni administradores activos.",
    refresh:"Actualizar",next:"Siguientes",previous:"Anteriores",busy:"Consultando…",working:"Retirando acceso…",
    success:"Acceso retirado.",changed:"Los permisos cambiaron. Actualiza la lista.",invalid:"Usa un código nuevo de tu autenticador.",
    rate:"Demasiados intentos. Espera quince minutos.",unavailable:"El autenticador no está disponible.",error:"No se pudo verificar el acceso. Actualiza antes de repetir."
  },
  en:{
    history:"Removal history",active:"Back to members",by:"Removed by",noHistory:"No removals recorded yet.",
    title:"Family members",hint:"Check who can view or manage this family. To manage cashiers, open Cashier access in their project.",
    administrator:"Administrator",reader:"Read only",remove:"Remove access",cancel:"Cancel",
    warning:"This person will lose access to this family and their pending invitations will be cancelled. Their other families and cashiers already admitted retain access.",
    code:"Your fresh six-digit authenticator code",confirm:"Confirm removal",empty:"No active readers or administrators.",
    refresh:"Refresh",next:"Next",previous:"Previous",busy:"Loading…",working:"Removing access…",
    success:"Access removed.",changed:"Permissions changed. Refresh the list.",invalid:"Use a new code from your authenticator.",
    rate:"Too many attempts. Wait fifteen minutes.",unavailable:"Authenticator unavailable.",error:"Unable to verify access. Refresh before retrying."
  }
};
const node=(tag,text="")=>Object.assign(document.createElement(tag),{textContent:text});
export function createFamilyMembers(locale,changed){
  const panel=document.querySelector("#family-members");
  const title=node("summary"),hint=node("p"),status=node("p"),list=node("div"),form=node("form");
  const button=fn=>Object.assign(node("button"),{type:"button",onclick:fn});
  const refresh=button(()=>load(0)),previous=button(()=>load(offset-20)),next=button(()=>load(offset+20));
  const target=node("strong"),warning=node("p"),label=node("label"),codeLabel=node("span"),submit=node("button");
  const code=Object.assign(node("input"),{type:"text",name:"code",inputMode:"numeric",pattern:"[0-9]{6}",required:true,
    maxLength:6,autocomplete:"one-time-code"});
  const cancel=button(()=>{selected=null;code.value="";message=null;render();refresh.focus();});
  label.append(codeLabel,code);
  submit.type="submit";
  form.append(target,warning,label,submit,cancel);
  status.setAttribute("role","status");
  const toggle=button(()=>{
    history=!history;
    cursors=[];
    rows=[];
    void load(0);
  });
  panel.append(title,hint,toggle,refresh,list,previous,next,form,status);
  let history=false,cursors=[],after;
  let family,rows=[],offset=0,more=false,task,selected,message;
  function render(){
    const w=copy[locale()];
    title.textContent=w.title;
    hint.textContent=w.hint;
    toggle.textContent=history?w.active:w.history;
    refresh.textContent=w.refresh;
    next.textContent=w.next;
    previous.textContent=w.previous;
    previous.hidden=!offset || !!selected;
    next.hidden=!more || !!selected;
    toggle.hidden=refresh.hidden=list.hidden=!!selected;
    toggle.disabled=refresh.disabled=previous.disabled=next.disabled=!!task;
    list.replaceChildren();
    for(const row of rows){
      const item=node("p"),name=row.username+" · "+w[row.role];
      if(history){
        const date=new Intl.DateTimeFormat(locale(),{dateStyle:"medium",timeStyle:"medium"}).format(row.revokedAt);
        item.append(node("strong",name),node("br"),node("span",date+" · "+w.by+" "+row.revokedBy));
        list.append(item);
        continue;
      }
      const action=button(()=>{selected=row;message=null;code.value="";render();code.focus();});
      action.textContent=w.remove;
      action.setAttribute("aria-label",w.remove+" · "+name);
      action.disabled=!!task;
      item.append(node("strong",name),node("br"),action);
      list.append(item);
    }
    form.hidden=!selected;
    target.textContent=selected?family.name+" · "+selected.username+" · "+w[selected.role]:"";
    warning.textContent=w.warning;
    codeLabel.textContent=w.code;
    submit.textContent=w.confirm;
    cancel.textContent=w.cancel;
    code.disabled=submit.disabled=cancel.disabled=!!task;
    status.textContent=w[task?(selected?"working":"busy"):message]||(!rows.length?(history?w.noHistory:w.empty):"");
  }
  function clear(){
    task?.abort();
    task=selected=message=null;
    history=false;
    cursors=[];after=null;
    offset=0;
    rows=[];
    more=false;
    code.value="";
    render();
  }
  function open(book){
    family=book?.role==="owner"?{id:book.familyId,name:book.familyName}:null;
    panel.open=false;
    panel.hidden=!family;
    clear();
  }
  async function load(page,otp){
    if(!family || task || !panel.open) return;
    const current=task=new AbortController();
    const url="/api/v1/families/"+encodeURIComponent(family.id)+"/members";
    const options={cache:"no-store",signal:task.signal,redirect:"error"};
    message=null;
    render();
    try{
      if(otp){
        const result=await apiFetch(url,{...options,method:"POST",headers:{"content-type":"application/json"},
          body:JSON.stringify({...selected,code:otp})});
        const data=await result.json();
        if(task!==current) return;
        if(!result.ok){
          message=({INVALID_TOTP:"invalid",RATE_LIMIT:"rate",AUTH_UNAVAILABLE:"unavailable",NOT_FOUND:"changed",
            MEMBERSHIP_CHANGED:"changed"})[data.code]||"error";
          if(message==="invalid"||message==="rate"||message==="unavailable")return;
        }else{
          if(!data.revokedAt || data.username!==selected.username) throw Error();
          message="success";
        }
        selected=null;
        changed(family.id);
      }
      const query=new URLSearchParams();
      if(history){
        query.set("history","1");
        if(page) query.set("after",page>offset?after:cursors[page/20-1]);
      }else query.set("offset",String(page));
      const result=await apiFetch(url+"?"+query,options);
      if(!result.ok) throw Error();
      const data=await result.json();
      if(task!==current) return;
      rows=history?data.withdrawals:data.members;
      if(!Array.isArray(rows)) throw Error();
      if(history){
        if(page>offset)cursors.push(after);
        else cursors=cursors.slice(0,page/20);
        after=data.nextCursor;
      }
      more=history?!!after:data.more;
      offset=page;
    }catch{
      if(task===current){
        clear();
        message="error";
        render();
      }
    }finally{
      if(task===current){
        task=null;
        render();
        if(otp)(selected?code:refresh).focus();
      }
    }
  }
  form.onsubmit=event=>{
    event.preventDefault();
    if(!selected||task||!code.validity.valid)return;
    const otp=code.value;
    code.value="";
    void load(0,otp);
  };
  panel.ontoggle=()=>panel.open?load(0):clear();
  document.querySelector("#invite-panel").addEventListener("toggle",event=>{
    if(!event.target.open) panel.open=false;
  });
  return {open,render};
}
