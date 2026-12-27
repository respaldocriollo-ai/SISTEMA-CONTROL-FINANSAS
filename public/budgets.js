import {summarizeBudget,validateBudget,budgetFile} from "./budget-export.js";
import {save as download} from "./report-export.js";
export {summarizeBudget};
import { apiFetch as fetch } from "./diagnostic-log.js";
const copy = {
  es: {
    draft:"Hay límites sin guardar. Las descargas solo incluyen los datos guardados. Guarda los cambios antes de cambiar de mes o espacio.",
    pdf:"Descargar PDF",xlsx:"Descargar Excel",exportError:"No se pudo generar el archivo. Actualiza el presupuesto.",
    title:"Presupuesto mensual", month:"Mes del presupuesto", actual:"Gasto neto", limit:"Límite", unassigned:"Sin límite",
    available:"Disponible", over:"Exceso", equal:"Límite alcanzado", adjust:"Saldo por reversos", save:"Guardar",
    remove:"Quitar límite", confirm:"¿Quitar el límite de este rubro para el mes seleccionado?",
    empty:"No hay rubros de gasto. Crea uno en Administrar espacio.", error:"No se pudo consultar o guardar. Vuelve a intentarlo.",
    conflict:"El presupuesto cambió. Actualizamos los importes. Revísalos antes de guardar otra vez.",
    invalid:"Revisa el importe positivo y los decimales de la moneda.", loading:"Consultando…", saved:"Presupuesto actualizado.",
    allocated:"Total asignado", uncovered:"Gastos sin límite", tracking:"Gastos con límite", archived:"Archivado",
    help:"Cada límite se aplica solo al mes elegido. El gasto incluye los reversos de ese mes. El presupuesto no cambia el saldo de caja.",
    reload:"Actualizar", alert:"Rubros por encima del límite", capacity:"El informe admite hasta 500 rubros.",
  },
  en: {
    draft:"Some limits are unsaved. Downloads include saved data only. Save your changes before switching months or workspaces.",
    pdf:"Download PDF",xlsx:"Download Excel",exportError:"Could not create the file. Refresh the budget.",
    title:"Monthly budget", month:"Budget month", actual:"Net spending", limit:"Limit", unassigned:"No limit",
    available:"Remaining", over:"Over by", equal:"Limit reached", adjust:"Net reversal credit", save:"Save",
    remove:"Remove limit", confirm:"Remove this category limit for the selected month?",
    empty:"No expense categories. Add one in Manage space.", error:"Could not load or save. Please retry.",
    conflict:"The budget changed. Check the updated amounts before saving again.",
    invalid:"Check the positive amount and currency decimals.", loading:"Loading…", saved:"Budget updated.",
    allocated:"Total allocated", uncovered:"Spending without limits", tracking:"Spending with limits", archived:"Archived",
    help:"Limits apply only to the selected month. Spending includes reversals in this month. Budgets do not change the cash balance.",
    reload:"Refresh", alert:"Categories over budget", capacity:"Reports support up to 500 categories.",
  },
};

function node(tag,value) {
  const el = document.createElement(tag);
  el.textContent = value;
  return el;
}

export function createBudgets(locale,parseAmount,formatAmount,route) {
  const panel = document.querySelector("#budgets");
  const month = panel.querySelector('input[type="month"]');
  const button = panel.querySelector("button");
  const status = panel.querySelector('[role="status"]');
  const summary = panel.querySelector(".totals");
  const list = panel.querySelector(".budget-items");
  const exports=document.createElement("div");
  exports.className="report-actions";
  exports.setAttribute("role","group");
  const draft=node("p","");
  draft.id="budget-drafts";
  draft.setAttribute("aria-live","polite");
  status.tabIndex=-1;
  list.before(draft,exports);
  // Temporary input only, scoped to the current month, workspace and row revision.
  const edits=new Map();
  function showDraft(){
    const text=edits.size?words().draft:"";
    if(draft.textContent!==text) draft.textContent=text;
    for(const button of exports.children){
      if(edits.size) button.setAttribute("aria-describedby",draft.id);
      else button.removeAttribute("aria-describedby");
    }
  }
  let book, data, message, language, writing = false, revision = 0;
  const enabled = () => ["owner","administrator","reader"].includes(book?.role);
  const scope = () => JSON.stringify([book?.familyId,book?.id,book?.role,book?.currency,book?.name]);
  let loadedScope;
  const words = () => copy[locale()];

  function render(focusId) {
    language = locale();
    const w = words();
    panel.querySelector("summary").textContent = w.title;
    panel.querySelector("label span").textContent = w.month;
    panel.querySelector("p").textContent = w.help;
    button.textContent = w.reload;
    button.disabled = month.disabled = writing;
    status.textContent = w[message] ?? "";
    list.replaceChildren();
    summary.replaceChildren();
    exports.replaceChildren();
    exports.hidden=true;
    draft.textContent="";
    if (writing || !data || !enabled() || loadedScope!==scope() || data.month!==month.value) return;
    const money = value => formatAmount(String(value),language,book.currency);
    const totals = summarizeBudget(data.categories);
    for (const key of ["allocated","tracking","uncovered","alert"]) {
      const item = node("p",w[key]);
      item.append(node("strong",key==="alert" ? totals.exceeded : money(totals[key])));
      summary.append(item);
    }
    if (!totals.rows.length) list.append(node("p",w.empty));
    else {
      exports.hidden=false;
      exports.setAttribute("aria-label",w.title+" · "+data.month+" · "+book.currency);
      const version=revision;
      for(const format of ["pdf","xlsx"]){
        const control=node("button",w[format]);
        control.type="button";
        control.dataset.budgetExport=format;
        control.addEventListener("click",()=>{
          if(!panel.open || panel.closest("[hidden]") || !exports.contains(control) || version!==revision ||
            !enabled() || writing || !data || data.month!==month.value || loadedScope!==scope()) return;
          try{
            const file=budgetFile(data,book,month.value,locale(),format);
            download(file,"finansas-budget-"+data.month+"-"+book.currency+"."+format);
          }catch{status.textContent=words().exportError;}
        });
        exports.append(control);
      }
    }
    let restore;
    for (const row of totals.rows) {
      const card = document.createElement("article");
      card.dataset.status = row.status;
      const title = row.name+(row.archivedAt!==null ? " · "+w.archived : "");
      const heading=node("h4",title);
      heading.tabIndex=-1;
      if(focusId===row.id) restore=heading;
      card.append(heading,node("p",w.actual+" · "+money(row.spentMinor)));
      if (row.limitMinor!==null) card.append(node("p",w.limit+" · "+money(row.limitMinor)));
      else if(row.status==="adjust") card.append(node("p",w.unassigned));
      const delta = row.status==="over" ? -row.difference : row.difference;
      card.append(node("strong",w[row.status]+(["over","available"].includes(row.status) ? " · "+money(delta) : "")));
      if (["owner","administrator"].includes(book.role)) {
        const form = document.createElement("form");
        if (row.archivedAt===null) {
          const label = node("label",w.limit+" · "+book.currency);
          const input = document.createElement("input");
          input.inputMode = "decimal";
          input.maxLength = 20;
          input.required = true;
          input.autocomplete="off";
          input.value=edits.get(row.id)?.value??"";
          input.setAttribute("aria-label",w.limit+" · "+title+" · "+book.currency);
          label.append(input);
          const submit=node("button",w.save);
          submit.setAttribute("aria-label",w.save+" · "+title);
          form.append(label,submit);
          form.addEventListener("submit",event=>{
            event.preventDefault();
            if(!list.contains(form)) return;
            const amount = parseAmount(input.value,book.currency);
            if (!amount) {
              status.textContent = w.invalid;
              input.setCustomValidity(w.invalid);
              input.reportValidity();
              return;
            }
            void save(row,amount);
          });
          input.addEventListener("input",()=>{
            if(!list.contains(input)) return;
            input.setCustomValidity("");
            if(input.value) edits.set(row.id,{revision:row.revision,value:input.value});
            else edits.delete(row.id);
            showDraft();
          });
        }
        if (row.limitMinor!==null) {
          const remove = node("button",w.remove);
          remove.type = "button";
          remove.setAttribute("aria-label",w.remove+" · "+title);
          remove.addEventListener("click",()=>{ if (list.contains(remove) && data && confirm(title+" · "+data.month+"\n"+w.confirm)) void save(row,null); });
          form.append(remove);
        }
        card.append(form);
      }
      list.append(card);
    }
    showDraft();
    if(focusId && panel.open && document.activeElement===document.body) (restore??status).focus();
  }

  async function load(after,focusId) {
    if (!enabled()) return;
    const request = ++revision;
    const period = month.value;
    const requestScope=scope();
    if(loadedScope!==requestScope || data?.month!==period) edits.clear();
    data = undefined;
    if(!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(period)){ message="error";render();return; }
    message = "loading";
    render();
    try {
      const response = await fetch(route("budgets",{month:period}));
      const result = await response.json();
      if (request!==revision || requestScope!==scope() || month.value!==period) return;
      if (!response.ok || result.currency!==book.currency || result.month!==period || !Array.isArray(result.categories)) {
        message = result.code==="BUDGET_CATEGORY_LIMIT" ? "capacity" : "error";
      } else {
        validateBudget(result,book,period);
        const active=new Map(result.categories.filter(row=>row.archivedAt===null).map(row=>[row.id,row.revision]));
        for(const [id,edit] of edits) if(edit.revision!==active.get(id)) edits.delete(id);
        loadedScope=requestScope;
        data = result;
        message = after;
      }
    } catch {
      if (request!==revision) return;
      message = "error";
    }
    if(!data) edits.clear();
    render(focusId);
  }

  async function save(row,limitMinor) {
    if (!["owner","administrator"].includes(book?.role) || loadedScope!==scope() || !data || writing || month.value!==data.month) return;
    const current = ++revision;
    const focusId=list.contains(document.activeElement)?row.id:undefined;
    writing = true;
    for (const el of panel.querySelectorAll("input,button")) el.disabled = true;
    try {
      const response = await fetch(route("budgets",{month:data.month}),{
        method:"POST",headers:{"content-type":"application/json"},
        body:JSON.stringify({categoryId:row.id,revision:row.revision,currency:book.currency,limitMinor}),
      });
      if (current!==revision) return;
      writing = false;
      if(response.ok || response.status===409) edits.delete(row.id);
      await load(response.ok ? "saved" : response.status===409 ? "conflict" : "error",focusId);
    } catch {
      if (current!==revision) return;
      writing = false;
      data = undefined;
      edits.clear();
      message = "error";
      render();
    }
  }
  panel.addEventListener("toggle",()=>{ if (panel.open && !data && enabled()) void load(); });
  month.addEventListener("input",()=>{
    if(writing || month.value===data?.month) return;
    ++revision;
    edits.clear();
    data=message=undefined;
    render();
  });
  month.addEventListener("change",()=>{ if (!writing) void load(); });
  button.addEventListener("click",()=>load());
  return {
    open(next,today) {
      ++revision;
      edits.clear();
      book = next;
      data = message = undefined;
      writing = false;
      panel.hidden = !enabled();
      panel.open = false;
      month.value = today?.slice(0,7) ?? "";
      render();
    },
    render() { if (language!==locale()) render(); },
    refresh() {
      if (writing) return;
      if (panel.open) void load();
      else { ++revision; data = message = undefined; render(); }
    },
  };
}
