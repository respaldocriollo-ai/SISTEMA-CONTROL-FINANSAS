import { apiFetch as fetch } from "./diagnostic-log.js";
const copy = {
  es: {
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

export function summarizeBudget(categories) {
  let allocated = 0n, tracking = 0n, uncovered = 0n, exceeded = 0;
  const rows = categories.map(row=>{
    const spent = BigInt(row.spentMinor);
    const limit = row.limitMinor===null ? null : BigInt(row.limitMinor);
    if (limit===null) uncovered += spent;
    else {
      allocated += limit;
      tracking += spent;
      if (spent>limit) exceeded++;
    }
    const status = spent<0n ? "adjust" : limit===null ? "unassigned" :
      spent>limit ? "over" : spent===limit ? "equal" : "available";
    return {...row,status,difference:limit===null ? null : limit-spent};
  });
  return {allocated,tracking,uncovered,exceeded,rows};
}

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
  let book, data, message, language, writing = false, revision = 0;
  const enabled = () => book && book.role!=="cashier";
  const words = () => copy[locale()];

  function render() {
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
    if (!data) return;
    const money = value => formatAmount(String(value),language,book.currency);
    const totals = summarizeBudget(data.categories);
    for (const key of ["allocated","tracking","uncovered","alert"]) {
      const item = node("p",w[key]);
      item.append(node("strong",key==="alert" ? totals.exceeded : money(totals[key])));
      summary.append(item);
    }
    if (!totals.rows.length) list.append(node("p",w.empty));
    for (const row of totals.rows) {
      const card = document.createElement("article");
      card.dataset.status = row.status;
      const title = row.name+(row.archivedAt ? " · "+w.archived : "");
      card.append(node("h4",title),node("p",w.actual+" · "+money(row.spentMinor)));
      if (row.limitMinor!==null) card.append(node("p",w.limit+" · "+money(row.limitMinor)));
      const delta = row.status==="over" ? -row.difference : row.difference;
      card.append(node("strong",w[row.status]+(["over","available"].includes(row.status) ? " · "+money(delta) : "")));
      if (["owner","administrator"].includes(book.role)) {
        const form = document.createElement("form");
        if (!row.archivedAt) {
          const label = node("label",w.limit+" · "+book.currency);
          const input = document.createElement("input");
          input.inputMode = "decimal";
          input.maxLength = 20;
          input.required = true;
          input.setAttribute("aria-label",w.limit+" · "+title+" · "+book.currency);
          label.append(input);
          form.append(label,node("button",w.save));
          form.addEventListener("submit",event=>{
            event.preventDefault();
            const amount = parseAmount(input.value,book.currency);
            if (!amount) {
              status.textContent = w.invalid;
              input.setCustomValidity(w.invalid);
              input.reportValidity();
              return;
            }
            void save(row,amount);
          });
          input.addEventListener("input",()=>input.setCustomValidity(""));
        }
        if (row.limitMinor!==null) {
          const remove = node("button",w.remove);
          remove.type = "button";
          remove.addEventListener("click",()=>{ if (confirm(w.confirm)) void save(row,null); });
          form.append(remove);
        }
        card.append(form);
      }
      list.append(card);
    }
  }

  async function load(after) {
    if (!enabled()) return;
    const request = ++revision;
    const period = month.value;
    data = undefined;
    message = "loading";
    render();
    try {
      const response = await fetch(route("budgets",{month:period}));
      const result = await response.json();
      if (request!==revision) return;
      if (!response.ok || result.currency!==book.currency || result.month!==period || !Array.isArray(result.categories)) {
        message = result.code==="BUDGET_CATEGORY_LIMIT" ? "capacity" : "error";
      } else {
        data = result;
        message = after;
      }
    } catch {
      if (request!==revision) return;
      message = "error";
    }
    render();
  }

  async function save(row,limitMinor) {
    if (!enabled() || !data || writing || month.value!==data.month) return;
    const current = ++revision;
    writing = true;
    for (const el of panel.querySelectorAll("input,button")) el.disabled = true;
    try {
      const response = await fetch(route("budgets",{month:data.month}),{
        method:"POST",headers:{"content-type":"application/json"},
        body:JSON.stringify({categoryId:row.id,revision:row.revision,currency:book.currency,limitMinor}),
      });
      if (current!==revision) return;
      writing = false;
      await load(response.ok ? "saved" : response.status===409 ? "conflict" : "error");
    } catch {
      if (current!==revision) return;
      writing = false;
      message = "error";
      render();
    }
  }
  panel.addEventListener("toggle",()=>{ if (panel.open && !data && enabled()) void load(); });
  month.addEventListener("change",()=>{ if (!writing) void load(); });
  button.addEventListener("click",()=>load());
  return {
    open(next,today) {
      ++revision;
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
