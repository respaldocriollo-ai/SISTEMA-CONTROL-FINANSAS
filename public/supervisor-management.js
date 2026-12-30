import {openScreen} from "./screens.js";
import {apiFetch} from "./diagnostic-log.js";
import {loadAccountPages} from "./book-pages.js";
import {invitationExpiryNotice} from "./invitation-expiry.js";

const words={
  es:{
    title:"Supervisión de cajas",shortcut:"Invitar a supervisar cajas",
    about:"Solo lectura. Puede consultar cobros, cuadres, cierres e informes de las cajas elegidas. No puede registrar, cerrar, corregir ni gestionar permisos.",
    invite:"Invitar a una persona",assign:"Asignar a supervisor existente",edit:"Editar cajas",save:"Guardar cajas",
    existing:"Indica el usuario de supervisión de esta familia. Esta asignación solo afecta al proyecto seleccionado.",
    username:"Usuario de supervisión",scope:"Elige de 1 a 20 cajas",noCash:"Crea primero una caja en Cuentas y rubros.",
    link:"Generar enlace individual de 8 días",issued:"Copia este enlace privado y compártelo con una sola persona. Podrá crear su usuario y configurar el autenticador. El enlace solo se muestra ahora.",
    copy:"Copiar enlace",copied:"Enlace copiado.",manual:"Selecciona y copia el enlace manualmente.",hide:"Ocultar enlace",pending:"Ver enlaces pendientes",
    refresh:"Actualizar",more:"Ver más",loading:"Consultando…",saving:"Guardando…",cancel:"Cancelar",active:"Supervisores del proyecto",
    empty:"Todavía no hay supervisores en este proyecto.",same:"Elige una selección distinta para cambiar el acceso.",
    archived:"Archivada",archivedHint:"Las cajas archivadas se retirarán de este permiso al guardar.",
    revoke:"Retirar acceso",confirm:"¿Retirar el acceso a todas las cajas de este proyecto?",review:"¿Confirmas estas cajas?",
    removed:"Acceso retirado de este proyecto.",saved:"Cajas asignadas.",changed:"Los permisos cambiaron. Revisa la lista actualizada.",
    invalid:"Selecciona entre 1 y 20 cajas activas.",error:"No se pudo completar la solicitud. Actualiza la lista y revisa los permisos o los enlaces pendientes antes de repetir.",
  },
  en:{
    title:"Cash supervision",shortcut:"Invite a cash supervisor",
    about:"Read only. Supervisors can review collections, reconciliations, closes and reports for selected accounts. They cannot post, close, edit or manage access.",
    invite:"Invite a person",assign:"Assign an existing supervisor",edit:"Edit accounts",save:"Save accounts",
    existing:"Enter a supervisor username for this family. This assignment applies only to the selected project.",
    username:"Supervisor username",scope:"Choose 1 to 20 cash accounts",noCash:"Create a cash account in Accounts and categories first.",
    link:"Create individual 8-day link",issued:"Copy this private link for one person to create an account and set up their authenticator. The link is only shown now.",
    copy:"Copy link",copied:"Link copied.",manual:"Select and copy the link manually.",hide:"Hide link",pending:"View pending links",
    refresh:"Refresh",more:"Load more",loading:"Loading…",saving:"Saving…",cancel:"Cancel",active:"Project supervisors",
    empty:"This project has no supervisors yet.",same:"Choose different accounts to change access.",
    archived:"Archived",archivedHint:"Saving will remove archived accounts from this permission.",
    revoke:"Revoke access",confirm:"Revoke access to all accounts in this project?",review:"Confirm these accounts?",
    removed:"Project access revoked.",saved:"Accounts assigned.",changed:"Permissions changed. Check the updated list.",
    invalid:"Select between 1 and 20 active cash accounts.",error:"Unable to complete the request. Refresh and check permissions or pending links before retrying.",
  },
};
function element(tag,text=""){
  return Object.assign(document.createElement(tag),{textContent:text});
}
function button(task,text,handler){
  const el=element("button",text);
  el.type="button";
  el.dataset.task=task;
  el.onclick=handler;
  return el;
}
function actions(...buttons){
  const group=element("div");
  group.className="supervisor-actions";
  group.append(...buttons);
  return group;
}

export function createSupervisorManagement(locale){
  const panel=document.getElementById("supervisor-management");
  const pending=document.getElementById("pending-invitations");
  const shortcut=button("supervise","",()=>{
    if(!openScreen(panel))return;
    panel.open=true;
    panel.querySelector("summary").focus();
    panel.scrollIntoView({block:"start"});
  });
  shortcut.id="supervisor-invite-shortcut";
  shortcut.hidden=true;
  document.getElementById("invite-form").before(shortcut);
  const content=element("div"),status=element("p"),linkBox=element("div");
  status.setAttribute("role","status");
  status.tabIndex=-1;
  linkBox.dataset.section="link";
  linkBox.hidden=true;
  const label=element("label"),caption=element("span"),input=element("input");
  input.readOnly=true;
  input.autocomplete="off";
  label.append(caption,input);
  const copy=button("copy","",async()=>{
    if(!linkId||!expiry.fresh())return;
    const shown=linkId;
    input.select();
    try{
      await navigator.clipboard.writeText(input.value);
      if(shown===linkId)notice("copied");
    }catch{if(shown===linkId)notice("manual");}
  });
  const hide=button("hide","",()=>{clearLink();render();panel.querySelector("summary").focus();});
  linkBox.append(label,actions(copy,hide));
  panel.append(status,linkBox,content);
  const expiry=invitationExpiryNotice(label,clearLink,render);
  let book,language,request,linkId,message,mode,editing,username="",accounts=[],rows=[],cursor,loaded=false;
  let selection=new Set();
  const visible=()=>book?.role==="owner" && book.kind==="project";
  function clearLink(){
    linkId=null;
    input.value="";
    linkBox.hidden=true;
    expiry.clear();
    if(message==="copied"||message==="manual")notice(null);
  }
  function notice(key){
    message=key;
    status.textContent=words[locale()][key]??"";
  }
  function clearForm(){
    mode=editing=null;
    selection.clear();
    username="";
  }
  function reset(){
    request?.abort();
    request=null;
    loaded=false;
    rows=[];accounts=[];cursor=null;
    clearLink();clearForm();notice(null);
    content.replaceChildren();
  }
  const path=(resource,after)=>{
    const query=new URLSearchParams({familyId:book.familyId});
    if(after)query.set("after",after);
    return "/api/v1/books/"+encodeURIComponent(book.id)+"/"+resource+"?"+query;
  };
  async function run(action="refresh",grant){
    if(request||!visible()||!panel.open)return;
    const task=request=new AbortController();
    const options={signal:task.signal,cache:"no-store",redirect:"error"};
    clearLink();
    notice(["refresh","more"].includes(action)?"loading":"saving");
    render();
    try{
      let result=null;
      if(action!=="refresh" && action!=="more"){
        const target=grant||editing;
        const method=grant?"DELETE":editing?"PUT":"POST";
        const url=action==="invite"?"/api/v1/invitations":path("supervisors"+(target?"/"+encodeURIComponent(target.id):""));
        const accountIds=[...selection];
        const payload=action==="invite"?{role:"supervisor",familyId:book.familyId,bookId:book.id,accountIds}:
          editing?{accountIds}:{username:username.trim(),accountIds};
        const response=await apiFetch(url,grant?{...options,method}:{...options,method,
          headers:{"content-type":"application/json"},body:JSON.stringify(payload)});
        if(request!==task)return;
        if(response.status===409 && target) result="changed";
        else if(!response.ok)throw Error();
        else if(action==="invite"){
          const data=await response.json();
          if(request!==task)return;
          if(!/^\/#invitation=[a-f0-9]{64}$/.test(data.path)||!data.id||!Number.isSafeInteger(data.expiresAt)||data.expiresAt<=Date.now())throw Error();
          clearForm();
          linkId=data.id;
          input.value=new URL(data.path,location.origin).href;
          linkBox.hidden=false;
          expiry.start(data.expiresAt);
          notice(null);
          pending.dispatchEvent(new Event("invitation-created"));
          return;
        }else result=grant?"removed":"saved";
      }
      clearForm();
      const [response,catalog]=await Promise.all([
        apiFetch(path("supervisors",action==="more"?cursor:null),options),
        action==="more"?null:loadAccountPages(path("accounts"),url=>apiFetch(url,options)),
      ]);
      if(!response.ok)throw Error();
      const data=await response.json();
      if(task!==request)return;
      if(!Array.isArray(data.grants))throw Error();
      if(catalog)accounts=catalog.accounts.filter(a=>a.kind==="cash" && !a.archivedAt);
      rows=action==="more"?[...rows,...data.grants]:data.grants;
      cursor=data.nextCursor;
      loaded=true;
      notice(result);
    }catch{
      if(request!==task)return;
      loaded=false;
      clearForm();
      notice("error");
    }finally{
      if(request===task){
        request=null;
        render();
        if(linkId){input.focus();input.select();}
        else if(message)status.focus();
      }
    }
  }
  function start(action,row){
    clearLink();clearForm();notice(null);
    mode=action;editing=row;
    if(row)selection=new Set(row.accounts.filter(a=>accounts.some(active=>active.id===a.id)).map(a=>a.id));
    render();
    content.querySelector("h3")?.focus();
  }
  function renderForm(w){
    const form=element("form"),fieldset=element("fieldset");
    const title=element("h3",w[mode]+" · "+(editing?editing.username+" · ":"")+book.name);
    title.tabIndex=-1;
    form.append(title);
    if(mode==="assign"){
      const user=element("input"),name=element("label",w.username);
      user.name="username";user.required=true;user.maxLength=48;user.autocomplete="off";user.value=username;
      user.oninput=()=>{username=user.value;};
      name.append(user);
      form.append(element("p",w.existing),name);
    }
    if(editing?.accounts.some(a=>a.archivedAt))form.append(element("p",w.archivedHint));
    fieldset.append(element("legend",w.scope));
    for(const account of accounts){
      const label=element("label"),box=element("input");
      label.className="checkbox";
      box.type="checkbox";box.name="accountIds";box.value=account.id;
      box.checked=selection.has(account.id);
      box.onchange=()=>{if(box.checked)selection.add(account.id);else selection.delete(account.id);};
      label.append(box,element("span",account.name));
      fieldset.append(label);
    }
    const submit=element("button",mode==="invite"?w.link:mode==="edit"?w.save:w.assign);
    submit.type="submit";
    form.append(fieldset,actions(submit,button("cancel",w.cancel,()=>start(null))));
    form.onsubmit=event=>{
      event.preventDefault();
      if(!selection.size || selection.size>20){notice("invalid");status.focus();return;}
      if(editing && selection.size===editing.accounts.length && editing.accounts.every(a=>selection.has(a.id))){
        notice("same");status.focus();return;
      }
      const accountNames=accounts.filter(a=>selection.has(a.id)).map(a=>a.name);
      if(mode!=="invite" && !window.confirm([w.review,editing?.username??username.trim(),book.name,...accountNames].join("\n")))return;
      void run(mode);
    };
    content.append(form);
  }
  function render(){
    language=locale();
    const w=words[language];
    shortcut.textContent=w.shortcut;
    panel.querySelector("summary").textContent=w.title;
    expiry.update(language,[]);
    content.replaceChildren();
    notice(message);
    if(!visible()||request||!panel.open)return;
    caption.textContent=w.issued;
    copy.textContent=w.copy;
    hide.textContent=w.hide;
    if(mode)return renderForm(w);
    content.append(element("h3",book.name),element("p",w.about));
    if(loaded && !accounts.length)content.append(element("p",w.noCash));
    if(loaded && accounts.length && !linkId)content.append(actions(
      button("invite",w.invite,()=>start("invite")),button("assign",w.assign,()=>start("assign"))));
    content.append(actions(button("refresh",w.refresh,()=>run()),button("pending",w.pending,()=>{
      clearLink();render();
      if(!openScreen(pending))return;
      document.getElementById("invite-panel").open=true;
      pending.open=true;
      pending.querySelector("summary").focus();
      pending.scrollIntoView({block:"start"});
    })));
    if(!loaded)return;
    content.append(element("h3",w.active));
    if(!rows.length)content.append(element("p",w.empty));
    const list=element("ul");
    for(const row of rows){
      const item=element("li");
      item.append(element("strong",row.username),
        element("p",row.accounts.map(a=>a.name+(a.archivedAt?" · "+w.archived:"")).join(" · ")));
      const buttons=actions();
      if(accounts.length)buttons.append(button("edit",w.edit,()=>start("edit",row)));
      buttons.append(button("revoke",w.revoke,()=>{
        if(window.confirm([w.confirm,row.username,book.name].join("\n")))void run("revoke",row);
      }));
      item.append(buttons);list.append(item);
    }
    content.append(list);
    if(cursor)content.append(button("more",w.more,()=>run("more")));
  }
  pending.addEventListener("invitation-retired",event=>{if(linkId && event.detail===linkId){clearLink();render();}});
  panel.addEventListener("toggle",()=>{if(!panel.open)reset();else if(visible()&&!request&&!loaded)void run();});
  window.addEventListener("pagehide",()=>{panel.open=false;reset();});
  return {
    open(next){
      reset();
      book=next;
      panel.open=false;
      shortcut.hidden=panel.hidden=!visible();
      render();
    },
    render(){if(language!==locale())render();},
  };
}
