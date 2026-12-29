import { createSupervisorManagement } from "./supervisor-management.js";
import { apiFetch as fetch } from "./diagnostic-log.js";
import {loadAccountPages} from "./book-pages.js";
const labels = {
  es:{
    history:"Historial de cambios",back:"Volver a accesos",by:"Modificó",before:"Antes",after:"Después",added:"Añadido",taken:"Retirado",
    historyHint:"Ediciones de permisos por proyecto, en la hora local del proyecto. Abre un cambio para comparar cajas y rubros.",
    noHistory:"Aún no hay ediciones de permisos.",historyError:"No se pudo consultar el historial.",older:"Más antiguos",newer:"Más recientes",
    edit:"Editar permisos",save:"Guardar cambios",saved:"Permisos actualizados.",same:"La selección coincide con el permiso actual.",
    changed:"Este acceso cambió. Actualiza la lista y revisa los permisos vigentes.",
    warning:"Antes de guardar, pide al colaborador que sincronice los registros pendientes y cierre el turno. Se iniciará un turno nuevo. Se conservan los movimientos anteriores y habrá que volver a autorizar los gastos por Telegram.",
    search:"Buscar caja o rubro",show:"Mostrar",all:"Todas las opciones",selected:"Solo marcadas",
    groups:{cash:"Cajas",income:"Ingresos",expense:"Egresos"}, count:"Selección", hidden:"Ocultas por el filtro",
    noMatch:"Sin coincidencias. Revisa la búsqueda y el filtro.",limit:"Límite alcanzado. Desmarca una opción para elegir otra.",
    editingTip:"Para añadir una caja, márcala sin desmarcar las anteriores. Los rubros se aplican a todas las cajas elegidas.",
    archivedHint:"Los permisos archivados se quitarán al guardar.",review:"¿Confirmas los nuevos permisos para",
    title:"Accesos de caja", add:"Autorizar usuario existente", username:"Usuario", submit:"Dar acceso",
    revoke:"Retirar acceso", confirmation:"Se retirará el acceso de caja a este proyecto para", cancel:"Cancelar",
    scope:"Elige al menos una caja y un rubro. Hasta 20 opciones en total.",
    help:"El permiso queda limitado a este proyecto. Para alguien sin usuario, usa Invitar. Retirar acceso conserva los registros previos.",
    cash:"Caja", income:"Ingreso", expense:"Egreso", archived:"Archivado", empty:"Sin accesos de caja activos.",
    error:"No se pudo actualizar el equipo. Revisa el usuario, sus permisos y las cuentas elegidas.",
    invalid:"Elige una caja y un rubro, hasta 20 opciones.", loading:"Actualizando…", more:"Ver más", retry:"Actualizar",
    granted:"Acceso otorgado.", removed:"Acceso retirado.", incomplete:"No se cargaron todos los rubros. Revisa el catálogo.",
  },
  en:{
    history:"Permission history",back:"Back to access",by:"Changed by",before:"Before",after:"After",added:"Added",taken:"Removed",
    historyHint:"Permission edits in project time. Open an entry to compare cash accounts and categories.",
    noHistory:"No permission edits yet.",historyError:"Unable to load permission history.",older:"Older",newer:"Newer",
    edit:"Edit permissions",save:"Save changes",saved:"Permissions updated.",same:"This selection matches the current grant.",
    changed:"Access has changed. Refresh the list and check current permissions.",
    warning:"Before saving, ask the cashier to sync pending entries and close the current shift. This starts a new shift. Previous entries are retained. The user will need to allow Telegram expenses again.",
    search:"Search cash accounts or categories",show:"Show",all:"All options",selected:"Selected only",
    groups:{cash:"Cash accounts",income:"Income",expense:"Expenses"},count:"Selected",hidden:"Hidden by filters",
    noMatch:"No matches. Check the search and filter.",limit:"At the limit. Uncheck an option to choose another.",
    editingTip:"To add a cash account, check it and keep the previous ones checked. Categories apply to all selected accounts.",
    archivedHint:"Archived permissions will be removed on save.",review:"Confirm permissions for",
    title:"Cashier access", add:"Authorize existing user", username:"Username", submit:"Grant access",
    revoke:"Revoke access", confirmation:"Revoke cashier access to this project for", cancel:"Cancel",
    scope:"Select at least one cash account and one category, up to 20 in total.",
    help:"Access only applies to this project. Use Invite for a new user. Revoking access preserves past records.",
    cash:"Cash account", income:"Income", expense:"Expense", archived:"Archived", empty:"No active cashier grants.",
    error:"Could not update the team. Check the username, permissions and selected accounts.",
    invalid:"Select a cash account and a category, up to 20 choices.", loading:"Updating…", more:"Load more", retry:"Refresh",
    granted:"Access granted.", removed:"Access revoked.", incomplete:"Not all categories were loaded. Check the catalog.",
  },
};

function node(tag,text) {
  const el=document.createElement(tag);
  if(text) el.textContent=text;
  return el;
}

// Selection is the full grant, independent of which matches are on screen.
const scopeLimit=20;
const normalize=value=>value.normalize("NFD").replace(/\p{M}/gu,"").trim().toLowerCase();

function appendScopePicker(form,accounts,selected,w) {
  const filters=node("div");
  filters.className="scope-filters";
  const searchLabel=node("label",w.search),search=node("input");
  search.type="search";
  search.autocomplete="off";
  search.onkeydown=event=>{if(event.key==="Enter"&&!event.isComposing)event.preventDefault();};
  searchLabel.append(search);
  const filterLabel=node("label",w.show),filter=node("select");
  filter.dataset.scopeFilter="";
  search.dataset.helpKey=filter.dataset.helpKey="deskScope";
  for (const [key,label] of Object.entries({all:w.all,...w.groups,selected:w.selected})) {
    filter.append(new Option(label,key));
  }
  filterLabel.append(filter);
  filters.append(searchLabel,filterLabel);
  const summary=node("div"),count=node("strong"),feedback=node("span");
  summary.setAttribute("role","status");
  summary.className="scope-summary";
  count.dataset.scopeCount="";
  summary.append(count,feedback);
  form.append(filters,summary);
  const groups=Object.entries(w.groups).map(([kind,title])=>{
    const section=node("fieldset"),heading=node("legend");
    section.className="scope-group";
    section.append(heading);
    const items=accounts.filter(account=>account.kind===kind).map(({id,name})=>{
      const option=node("label"),check=node("input");
      option.className="checkbox";
      check.type="checkbox";
      check.value=id;
      check.checked=selected.has(id);
      check.onchange=()=>{
        if(check.checked) selected.add(id);
        else selected.delete(id);
        const hadFocus=document.activeElement===check;
        refresh();
        if(hadFocus && option.hidden)filter.focus();
      };
      option.append(check,node("span",name));
      section.append(option);
      return {option,check,key:normalize(name)};
    });
    form.append(section);
    return {kind,title,section,heading,items};
  });
  function refresh(){
    const query=normalize(search.value);
    let visible=0,hidden=0;
    for(const {kind,title,section,heading,items} of groups){
      let matches=0,marked=0;
      for(const {option,check,key} of items){
        const show=filter.value==="all"||filter.value===kind||(filter.value==="selected"&&check.checked);
        option.hidden=!show||!key.includes(query);
        check.disabled=!check.checked && selected.size>=scopeLimit;
        if(!option.hidden)matches++;
        if(check.checked){
          marked++;
          if(option.hidden)hidden++;
        }
      }
      visible+=matches;
      section.hidden=!matches;
      heading.textContent=title+" · "+marked+"/"+items.length;
    }
    count.textContent=w.count+" · "+selected.size+"/"+scopeLimit;
    feedback.textContent=[hidden && w.hidden+" · "+hidden,!visible && w.noMatch,
      selected.size>=scopeLimit && w.limit].filter(Boolean).join(" · ");
  }
  search.oninput=filter.onchange=refresh;
  refresh();
}

export function createCashierAccess(locale) {
  const supervisors=createSupervisorManagement(locale);
  const panel=document.querySelector("#cashier-access");
  const title=panel.querySelector("summary");
  const status=node("p");
  status.setAttribute("role","status");
  const content=node("div");
  panel.append(status,content);
  let book, version=0, language, busy=false, loaded=false, next, message, confirmId, editing;
  let rows=[], accounts=[], selected=new Set(), name="";
  const visible=()=>["owner","administrator"].includes(book?.role) && book.kind==="project";
  function path(suffix,after) {
    const query=new URLSearchParams({familyId:book.familyId});
    if (after) query.set("after",after);
    return "/api/v1/books/"+encodeURIComponent(book.id)+"/"+suffix+"?"+query;
  }
  async function get(suffix,after) {
    const response=await fetch(path(suffix,after));
    if (!response.ok) throw Error("ACCESS_FETCH");
    return response.json();
  }
  let history=false,pages=[],changes=[],cursor;
  async function loadHistory(stack=[]){
    if(!visible() || busy)return;
    const id=++version;
    const moveFocus=content.contains(document.activeElement);
    history=busy=true;
    message="loading";
    confirmId=null;
    render();
    try{
      const response=await fetch(path("cashiers",stack.at(-1))+"&history=1",{cache:"no-store"});
      if(!response.ok)throw Error();
      const data=await response.json();
      if(id!==version)return;
      if(!Array.isArray(data.changes))throw Error();
      pages=stack;
      changes=data.changes;
      cursor=data.nextCursor;
      message=null;
    }catch{
      if(id!==version)return;
      pages=changes=[];
      cursor=null;
      message="historyError";
    }
    busy=false;
    render();
    if(moveFocus && panel.open && document.activeElement===document.body) content.querySelector("h3")?.focus();
  }
  function showHistory(w,button){
    content.append(button(w.back,()=>{
      history=false;changes=pages=[];cursor=null;
      void reload().then(()=>{
        if(!history && panel.open && document.activeElement===document.body) content.querySelector("[data-history]")?.focus();
      });
    }),button(w.retry,()=>loadHistory()));
    content.append(node("h3",w.history+" · "+book.name),node("p",w.historyHint+" · "+book.timeZone));
    content.querySelector("h3").tabIndex=-1;
    if(!message && !changes.length) content.append(node("p",w.noHistory));
    const format=new Intl.DateTimeFormat(language,{timeZone:book.timeZone,dateStyle:"medium",timeStyle:"medium"});
    for(const change of changes){
      const record=node("details");
      const summary=node("summary",change.username+" · "+format.format(change.changedAt)+" · "+w.by+" "+change.changedBy);
      record.append(summary);
      for(const side of ["before","after"]){
        const list=node("ul");
        for(const a of change[side]){
          const item=node("li",w[a.kind]+" · "+a.name+(a.archived?" · "+w.archived:""));
          if(a.added || a.removed) item.append(node("strong"," · "+(a.added?w.added:w.taken)));
          list.append(item);
        }
        record.append(node("h4",w[side]),list);
      }
      content.append(record);
    }
    if(pages.length)content.append(button(w.newer,()=>loadHistory(pages.slice(0,-1))));
    if(cursor)content.append(button(w.older,()=>loadHistory([...pages,cursor])));
  }
  async function reload(after,success) {
    if (!visible()) return;
    const id=++version;
    busy=true;
    message="loading";
    confirmId=editing=null;
    render();
    try {
      const [grants,catalog]=await Promise.all([get("cashiers",after),after?null:loadAccountPages(path("accounts"))]);
      if(id!==version) return;
      if(catalog) accounts=catalog.accounts.filter(a=>["cash","income","expense"].includes(a.kind));
      rows=after?[...rows,...grants.grants]:grants.grants;
      next=grants.nextCursor;
      loaded=true;
      message=success;
    } catch {
      if (id!==version) return;
      rows=[]; accounts=[]; loaded=false; next=null; message="error";
    }
    busy=false;
    render();
  }
  async function change(grant) {
    if(busy || !visible()) return;
    const id=++version;
    busy=true;
    message="loading";
    render();
    try {
      const target=grant||editing?.id;
      const response=await fetch(path("cashiers"+(target?"/"+encodeURIComponent(target):"")),grant?
        {method:"DELETE"}:{method:editing?"PUT":"POST",headers:{"content-type":"application/json"},
          body:JSON.stringify({...(editing?{}:{username:name}),accountIds:[...selected]})});
      if(id!==version) return;
      if(editing && response.status===409){
        selected.clear(); name="";
        return reload(null,"changed");
      }
      if(!response.ok) throw Error("GRANT_FAILED");
      selected.clear();
      name="";
      await reload(null,grant?"removed":editing?"saved":"granted");
    } catch {
      if(id!==version) return;
      busy=false;
      confirmId=null;
      message="error";
      render();
    }
  }
  function render(focusGrant,focusEdit=false) {
    language=locale();
    const w=labels[language];
    title.textContent=w.title;
    content.replaceChildren();
    status.textContent=w[message]??"";
    if(!visible() || busy) return;
    function button(text,action) {
      const el=node("button",text);
      el.type="button";
      el.onclick=action;
      return el;
    }
    if(history)return showHistory(w,button);
    const description=node("p",w.help);
    content.append(description);
    if(!editing){
      const historyButton=button(w.history,()=>loadHistory());
      historyButton.dataset.history="";
      content.append(button(w.retry,()=>reload()),historyButton);
    }
    if(!loaded) return;
    const list=node("ul");
    let restore;
    for(const row of rows) {
      const item=node("li");
      item.append(node("strong",row.username));
      for(const account of row.accounts) item.append(node("div",w[account.kind]+" · "+account.name+(account.archivedAt?" · "+w.archived:"")));
      if(confirmId===row.id) {
        const question=node("p",w.confirmation+" "+row.username+" · "+book.name+"?");
        question.id="cashier-revoke-question";
        const cancel=()=>{confirmId=null;render(row.id);};
        const back=button(w.cancel,cancel),confirm=button(w.revoke,()=>change(row.id));
        for(const control of [back,confirm]) control.setAttribute("aria-describedby",question.id);
        item.addEventListener("keydown",event=>{
          if(event.key==="Escape"){ event.preventDefault();cancel(); }
        });
        item.append(question,back,confirm);
        if(row.id===focusGrant) restore=back;
      } else {
        const edit=button(w.edit,()=>{
          editing=row;
          confirmId=message=null;
          name=row.username;
          selected=new Set(accounts.filter(a=>row.accounts.some(previous=>previous.id===a.id)).map(a=>a.id));
          render();
          (content.querySelector("input[type=checkbox]")??content.querySelector("form button[type=button]"))?.focus();
        });
        const revoke=button(w.revoke,()=>{confirmId=row.id;render(row.id);});
        for(const control of [edit,revoke]) control.setAttribute("aria-label",control.textContent+" · "+row.username);
        item.append(edit,revoke);
        if(row.id===focusGrant) restore=focusEdit?edit:revoke;
      }
      list.append(item);
    }
    if(!editing) content.append(rows.length?list:node("p",w.empty));
    if(!editing && next) content.append(button(w.more,()=>reload(next)));
    const form=node("form");
    const label=node("label",w.username);
    const input=node("input");
    input.name="username";
    input.required=true;
    input.autocomplete="off";
    input.maxLength=48;
    input.value=name;
    input.oninput=()=>{name=input.value;};
    label.append(input);
    if(editing){
      form.append(node("h3",w.edit+" · "+name+" · "+book.name),node("p",w.warning));
      if(editing.accounts.some(a=>a.archivedAt)) form.append(node("p",w.archivedHint));
    } else form.append(node("h3",w.add),label);
    form.append(node("p",editing ? w.editingTip : w.scope));
    appendScopePicker(form,accounts,selected,w);
    form.append(node("button",editing?w.save:w.submit));
    if(editing) form.append(button(w.cancel,()=>{
      const id=editing.id;
      selected.clear(); name=""; editing=message=null;
      render(id,true);
    }));
    form.onsubmit=event=>{
      event.preventDefault();
      const kinds=accounts.filter(a=>selected.has(a.id)).map(a=>a.kind);
      if(selected.size>scopeLimit || !kinds.includes("cash") || !kinds.some(k=>k!=="cash")) {
        status.textContent=w.invalid;
        status.scrollIntoView({block:"center"});
        return;
      }
      if(editing){
        if(editing.accounts.length===selected.size && editing.accounts.every(a=>selected.has(a.id))){
          status.textContent=w.same;
          status.scrollIntoView({block:"center"});
          return;
        }
        const detail=accounts.filter(a=>selected.has(a.id)).map(a=>w[a.kind]+" · "+a.name).join("\n");
        if(!window.confirm(w.warning+"\n\n"+w.review+" "+name+" · "+book.name+"?\n"+detail))return;
      }
      void change();
    };
    content.append(form);
    restore?.focus();
  }
  panel.addEventListener("toggle",()=>{if(panel.open && !busy){if(history)void loadHistory();else if(!loaded)void reload();}});
  return {
    open(value) {
      supervisors.open(value);
      ++version;
      book=value;
      panel.open=false;
      panel.hidden=!visible();
      name="";
      selected.clear();
      rows=[]; accounts=[];
      next=message=confirmId=editing=null;
      history=false;changes=pages=[];cursor=null;
      busy=loaded=false;
      render();
    },
    render(){supervisors.render();if(language!==locale()) render();},
  };
}
