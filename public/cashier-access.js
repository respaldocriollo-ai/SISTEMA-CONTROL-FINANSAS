import { apiFetch as fetch } from "./diagnostic-log.js";
import {loadAccountPages} from "./book-pages.js";
const labels = {
  es:{
    title:"Accesos de caja", add:"Autorizar usuario existente", username:"Usuario", submit:"Dar acceso",
    revoke:"Retirar acceso", confirmation:"Se retirará el acceso de caja a este proyecto para", cancel:"Cancelar",
    scope:"Elige al menos una caja y un rubro. Hasta 20 opciones en total. Para cambiar permisos, retira el acceso anterior y otorga el nuevo.",
    help:"El permiso queda limitado a este proyecto. Para alguien sin usuario, usa Invitar. Retirar acceso conserva los registros previos.",
    cash:"Caja", income:"Ingreso", expense:"Egreso", archived:"Archivado", empty:"Sin accesos de caja activos.",
    error:"No se pudo actualizar el equipo. Revisa el usuario, sus permisos y las cuentas elegidas.",
    invalid:"Elige una caja y un rubro, hasta 20 opciones.", loading:"Actualizando…", more:"Ver más", retry:"Actualizar",
    granted:"Acceso otorgado.", removed:"Acceso retirado.", incomplete:"No se cargaron todos los rubros. Revisa el catálogo.",
  },
  en:{
    title:"Cashier access", add:"Authorize existing user", username:"Username", submit:"Grant access",
    revoke:"Revoke access", confirmation:"Revoke cashier access to this project for", cancel:"Cancel",
    scope:"Select at least one cash account and one category, up to 20 in total. To change permissions, revoke the previous grant and issue a new one.",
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

export function createCashierAccess(locale) {
  const panel=document.querySelector("#cashier-access");
  const title=panel.querySelector("summary");
  const status=node("p");
  status.setAttribute("role","status");
  const content=node("div");
  panel.append(status,content);
  let book, version=0, language, busy=false, loaded=false, next, message, confirmId;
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
  async function reload(after,success) {
    if (!visible()) return;
    const id=++version;
    busy=true;
    message="loading";
    confirmId=null;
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
      const response=await fetch(path("cashiers"+(grant?"/"+encodeURIComponent(grant):"")),grant?
        {method:"DELETE"}:{method:"POST",headers:{"content-type":"application/json"},
          body:JSON.stringify({username:name,accountIds:[...selected]})});
      if(id!==version) return;
      if(!response.ok) throw Error("GRANT_FAILED");
      selected.clear();
      name="";
      await reload(null,grant?"removed":"granted");
    } catch {
      if(id!==version) return;
      busy=false;
      confirmId=null;
      message="error";
      render();
    }
  }
  function render() {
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
    const description=node("p",w.help);
    content.append(description,button(w.retry,()=>reload()));
    if(!loaded) return;
    const list=node("ul");
    for(const row of rows) {
      const item=node("li");
      item.append(node("strong",row.username));
      for(const account of row.accounts) item.append(node("div",w[account.kind]+" · "+account.name+(account.archivedAt?" · "+w.archived:"")));
      if(confirmId===row.id) {
        item.append(node("p",w.confirmation+" "+row.username+" · "+book.name+"?"),
          button(w.cancel,()=>{confirmId=null;render();}),button(w.revoke,()=>change(row.id)));
      } else item.append(button(w.revoke,()=>{confirmId=row.id;render();}));
      list.append(item);
    }
    content.append(rows.length?list:node("p",w.empty));
    if(next) content.append(button(w.more,()=>reload(next)));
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
    form.append(node("h3",w.add),label,node("p",w.scope));
    for(const account of accounts) {
      const option=node("label");
      option.className="checkbox";
      const check=node("input");
      check.type="checkbox";
      check.value=account.id;
      check.checked=selected.has(account.id);
      check.onchange=()=>check.checked?selected.add(account.id):selected.delete(account.id);
      option.append(check,w[account.kind]+" · "+account.name);
      form.append(option);
    }
    form.append(node("button",w.submit));
    form.onsubmit=event=>{
      event.preventDefault();
      const kinds=accounts.filter(a=>selected.has(a.id)).map(a=>a.kind);
      if(selected.size>20 || !kinds.includes("cash") || !kinds.some(k=>k!=="cash")) {
        status.textContent=w.invalid;
        status.scrollIntoView({block:"center"});
        return;
      }
      void change();
    };
    content.append(form);
  }
  panel.addEventListener("toggle",()=>{if(panel.open && !loaded && !busy) void reload();});
  return {
    open(value) {
      ++version;
      book=value;
      panel.open=false;
      panel.hidden=!visible();
      name="";
      selected.clear();
      rows=[]; accounts=[];
      next=message=confirmId=null;
      busy=loaded=false;
      render();
    },
    render(){if(language!==locale()) render();},
  };
}
