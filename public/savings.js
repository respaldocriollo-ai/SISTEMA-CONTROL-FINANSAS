import { apiFetch as fetch } from "./diagnostic-log.js";
import { currencyDigits } from "./currency-catalog.js";

const copy = {
  es: {
    title:"Metas e inversiones", reload:"Actualizar", loading:"Consultando saldos…",
    help:"Dedica una cuenta a cada meta. El progreso usa todo su saldo, incluso movimientos anteriores. Registra aportes y retiros en Transferencias.",
    empty:"Todavía no hay metas.", full:"Para añadir otra meta, crea una cuenta en Cuentas y rubros.",
    add:"Crear meta", edit:"Editar meta", account:"Cuenta dedicada", name:"Nombre de la meta", kind:"Tipo",
    saving:"Ahorro", investment:"Inversión", target:"Objetivo", due:"Fecha objetivo (opcional)",
    value:"Valor de mercado (opcional)", valuedOn:"Fecha de valoración",
    valuationHelp:"La valoración manual es informativa. No modifica el saldo, los ingresos ni el progreso.",
    balance:"Saldo contable", achieved:"Objetivo alcanzado", remaining:"Falta", overdue:"Fecha superada",
    valuation:"Valoración manual", archived:"Cuenta archivada", save:"Guardar meta", remove:"Quitar meta",
    confirm:"¿Quitar esta meta? Se conservarán la cuenta y sus movimientos.",
    saved:"Meta guardada.", removed:"Meta retirada.", conflict:"Hubo cambios. Revisa los datos actualizados antes de continuar.",
    capacity:"Hay demasiadas cuentas para mostrar los saldos.", error:"No se pudo completar la operación. Actualiza para revisar los datos.",
    invalid:"Revisa el importe y los decimales de la moneda.", invalidName:"Escribe el nombre de la meta.",
  },
  en: {
    title:"Goals and investments", reload:"Refresh", loading:"Loading balances…",
    help:"Use a dedicated account for each goal. Progress uses the entire balance, including past transactions. Record contributions and withdrawals in Transfers.",
    empty:"No goals yet.", full:"To add another goal, create an account in Accounts and categories.",
    add:"Create goal", edit:"Edit goal", account:"Dedicated account", name:"Goal name", kind:"Type",
    saving:"Savings", investment:"Investment", target:"Target", due:"Target date (optional)",
    value:"Market value (optional)", valuedOn:"Valuation date",
    valuationHelp:"Manual valuations are for reference only. They do not change the balance, income or progress.",
    balance:"Book balance", achieved:"Target reached", remaining:"Remaining", overdue:"Past target date",
    valuation:"Manual valuation", archived:"Archived account", save:"Save goal", remove:"Remove goal",
    confirm:"Remove this goal? The account and its transactions will be kept.",
    saved:"Goal saved.", removed:"Goal removed.", conflict:"Changes detected. Review the updated data before continuing.",
    capacity:"Too many accounts to display balances.", error:"Could not complete the operation. Refresh to check your data.",
    invalid:"Check the amount and currency decimals.", invalidName:"Enter a goal name.",
  },
};

function element(tag, text = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function decimal(minor, currency) {
  if (minor == null) return "";
  const digits = currencyDigits(currency);
  const amount = String(minor).padStart(digits+1,"0");
  return digits ? amount.slice(0,-digits)+"."+amount.slice(-digits) : amount;
}

export function createSavings(locale, parseAmount, formatAmount, route, onChange = () => {}) {
  const panel = document.getElementById("savings");
  const help = element("p");
  const reload = element("button");
  reload.type = "button";
  const status = element("p");
  status.setAttribute("role","status");
  const content = element("div");
  panel.append(help,reload,status,content);
  let book, today, accounts, message, language;
  let request = 0, writing = false;
  const allowed = () => book && book.role!=="cashier";
  const manager = () => ["owner","administrator"].includes(book.role);
  const money = amount => formatAmount(String(amount),language,book.currency);

  function editor(choices, current) {
    const w = copy[language];
    const currency = book.currency;
    const plan = current?.plan;
    const details = element("details");
    const form = element("form");
    details.append(element("summary",plan ? w.edit : w.add),form);

    function field(name, value = "", type = "text") {
      const label = element("label",w[name]+(type==="decimal" ? " · "+currency : ""));
      const input = element(type==="select" ? "select" : "input");
      input.name = name;
      if (type==="date") {
        input.type = "date";
        input.min = "1000-01-01";
        input.max = name==="valuedOn" ? today : "9999-12-31";
      }
      if (type==="decimal") {
        input.inputMode = "decimal";
        input.maxLength = 20;
      }
      input.value = value;
      input.addEventListener("input",()=>input.setCustomValidity(""));
      label.append(input);
      form.append(label);
      return input;
    }

    const account = field("account","","select");
    if (!current) account.add(new Option("",""));
    for (const row of choices) account.add(new Option(row.name+" · "+money(row.balanceMinor),row.accountId));
    account.required = true;
    account.disabled = !!current;
    const name = field("name",plan?.name);
    name.required = true;
    name.maxLength = 100;
    const kind = field("kind","","select");
    for (const key of ["saving","investment"]) kind.add(new Option(w[key],key));
    kind.value = plan?.kind ?? "saving";
    const target = field("target",decimal(plan?.targetMinor,currency),"decimal");
    target.required = true;
    const due = field("due",plan?.dueDate ?? "","date");
    const value = field("value",decimal(plan?.valueMinor,currency),"decimal");
    const valuedOn = field("valuedOn",plan?.valuedOn ?? "","date");
    const note = element("p",w.valuationHelp);
    form.append(note,element("button",w.save));
    function sync() {
      const enabled = kind.value==="investment";
      note.hidden = !enabled;
      for (const input of [value,valuedOn]) input.disabled = input.parentElement.hidden = !enabled;
      value.required = enabled && !!valuedOn.value;
      valuedOn.required = enabled && !!value.value;
    }
    form.addEventListener("input",sync);
    sync();

    function invalid(input, text) {
      input.setCustomValidity(text);
      input.reportValidity();
    }
    form.addEventListener("submit",event=>{
      event.preventDefault();
      const row = choices.find(item=>item.accountId===account.value);
      if (!row || !form.isConnected) return;
      if (!name.value.trim()) return invalid(name,w.invalidName);
      const targetMinor = parseAmount(target.value,currency);
      if (!targetMinor) return invalid(target,w.invalid);
      const valued = kind.value==="investment" && !!value.value;
      const valueMinor = valued ? parseAmount(value.value,currency,true) : null;
      if (valued && valueMinor===null) return invalid(value,w.invalid);
      void save(row,{name:name.value.trim(),kind:kind.value,targetMinor,dueDate:due.value || null,
        valueMinor,valuedOn:valued ? valuedOn.value : null});
    });
    return details;
  }

  function card(row) {
    const w = copy[language];
    const plan = row.plan;
    const remaining = BigInt(plan.targetMinor)-BigInt(row.balanceMinor);
    const item = element("article");
    item.append(element("h4",plan.name),element("p",[w[plan.kind],row.name,row.archivedAt && w.archived].filter(Boolean).join(" · ")));
    item.append(element("strong",w.balance+" · "+money(row.balanceMinor)),element("p",w.target+" · "+money(plan.targetMinor)));
    const progress = element("progress");
    progress.max = Number(plan.targetMinor);
    progress.value = remaining<=0n ? progress.max : Math.max(0,Number(row.balanceMinor));
    progress.setAttribute("aria-label",plan.name);
    item.append(progress,element("strong",remaining<=0n ? w.achieved : w.remaining+" · "+money(remaining)));
    if (plan.dueDate) {
      const date = element("p",plan.dueDate);
      if (plan.dueDate<today && remaining>0n) {
        date.className = "past-due";
        date.append(" · "+w.overdue);
      }
      item.append(date);
    }
    if (plan.valueMinor!==null) {
      const mark = element("aside");
      mark.append(element("strong",w.valuation+" · "+plan.valuedOn),element("p",money(plan.valueMinor)),w.valuationHelp);
      item.append(mark);
    }
    if (manager()) {
      if (!row.archivedAt) item.append(editor([row],row));
      const remove = element("button",w.remove);
      remove.type = "button";
      remove.addEventListener("click",()=>{ if (confirm(w.confirm)) void save(row,null); });
      item.append(remove);
    }
    return item;
  }

  function render() {
    language = locale();
    const w = copy[language];
    panel.querySelector("summary").textContent = w.title;
    help.textContent = w.help;
    reload.textContent = w.reload;
    reload.disabled = writing || message==="loading";
    status.textContent = w[message] ?? "";
    content.replaceChildren();
    if (!accounts) return;
    const active = accounts.filter(row=>row.plan);
    if (!active.length) content.append(element("p",w.empty));
    if (manager()) {
      const free = accounts.filter(row=>!row.archivedAt && !row.plan);
      content.append(free.length ? editor(free) : element("p",w.full));
    }
    const cards = element("div");
    cards.className = "goal-cards";
    for (const row of active) cards.append(card(row));
    content.append(cards);
    if (writing) disableControls();
  }

  function disableControls() {
    for (const control of panel.querySelectorAll("button,select,input")) control.disabled = true;
  }

  async function load(after) {
    if (!allowed() || writing) return;
    const id = ++request;
    accounts = undefined;
    message = "loading";
    render();
    try {
      const response = await fetch(route("plans"));
      const result = await response.json();
      if (id!==request) return;
      if (response.ok && result.currency===book.currency && Array.isArray(result.accounts)) {
        accounts = result.accounts;
        message = after;
      } else message = result.code==="PLAN_ACCOUNT_LIMIT" ? "capacity" : "error";
    } catch {
      if (id!==request) return;
      message = "error";
    }
    render();
  }

  async function save(row,plan) {
    if (!allowed() || !manager() || !accounts?.includes(row) || writing) return;
    const id = ++request;
    writing = true;
    disableControls();
    try {
      const response = await fetch(route("plans"),{method:"POST",headers:{"content-type":"application/json"},
        body:JSON.stringify({currency:book.currency,accountId:row.accountId,revision:row.revision,plan})});
      if (id!==request) return;
      if (response.ok) onChange();
      writing = false;
      await load(response.ok ? (plan ? "saved" : "removed") : response.status===409 ? "conflict" : "error");
    } catch {
      if (id!==request) return;
      writing = false;
      accounts = undefined;
      message = "error";
      render();
    }
  }

  reload.addEventListener("click",()=>load());
  panel.addEventListener("toggle",()=>{
    if (panel.open && !accounts && message!=="loading") void load();
  });
  return {
    open(next,localDate) {
      ++request;
      book = next;
      today = localDate;
      accounts = message = undefined;
      writing = false;
      panel.open = false;
      panel.hidden = !allowed();
      render();
    },
    refresh() {
      if (!allowed() || writing) return;
      if (panel.open) void load();
      else {
        ++request;
        accounts = message = undefined;
        render();
      }
    },
    render() { if (language!==locale()) render(); },
  };
}
