import { apiFetch as fetch } from "./diagnostic-log.js";

import { createFinanceEvents } from "./finance-events.js";

// Contracts describe agreed terms. Recording or archiving one never creates a posting.
const copy = {
  es: {
    title:"Contratos de financiación",
    help:"Aquí guardas las condiciones pactadas. El capital o cupo no es el saldo pendiente. Guardar o archivar un contrato no cambia la caja, el resultado ni los vencimientos.",
    status:"Mostrar contratos", active:"Activos", archived:"Archivados", all:"Todos", reload:"Actualizar",
    create:"Nuevo contrato", kind:"Tipo", borrowed:"Préstamo recibido", lent:"Préstamo otorgado", card:"Tarjeta propia",
    name:"Nombre del contrato", counterparty:"Contraparte o entidad", startDate:"Fecha de inicio", principal:"Capital pactado",
    limit:"Cupo de crédito", cutDay:"Día de corte", dueDay:"Día límite de pago", last4:"Últimos cuatro dígitos (opcional)",
    privacy:"Usa un alias para tu tarjeta. Nunca escribas el número completo, el PIN ni el código de seguridad.",
    existing:"¿Ya pagaste cuotas? Guarda el contrato con el capital o cupo original. Luego abre Movimientos para ingresar el saldo y las cuotas que quedan. Evita registrar otro desembolso o compra.",
    save:"Guardar contrato", archive:"Archivar contrato", reason:"Motivo del archivo", confirm:"Confirmar archivo",
    archivedReason:"Archivado", empty:"No hay contratos con este filtro.", next:"Siguiente", prev:"Anterior",
    loading:"Consultando contratos…", saving:"Guardando…", saved:"Contrato guardado.", savedOpening:"Contrato guardado. Para incorporar una deuda anterior, pulsa Movimientos en el contrato y elige la apertura correspondiente.", removed:"Contrato archivado.",
    invalid:"Revisa el importe y los decimales de la moneda.", required:"Escribe un texto.", private:"Omite los números de tarjeta.",
    conflict:"El contrato ya existe o cambió. Actualiza la lista y revisa las condiciones antes de continuar.",
    loadError:"No se pudieron consultar los contratos. Pulsa Actualizar.",
    refreshError:"El cambio se guardó. Pulsa Actualizar para ver la lista.",
    saveError:"No se pudo confirmar el cambio. Revisa los datos y vuelve a intentar sin duplicar el contrato.",
  },
  en: {
    title:"Financing contracts",
    help:"Keep the agreed terms here. The principal or credit limit is not the outstanding balance. Saving or archiving a contract does not affect cash, results or due dates.",
    status:"Show contracts", active:"Active", archived:"Archived", all:"All", reload:"Refresh",
    create:"New contract", kind:"Type", borrowed:"Loan received", lent:"Loan granted", card:"Own credit card",
    name:"Contract name", counterparty:"Counterparty or institution", startDate:"Start date", principal:"Agreed principal",
    limit:"Credit limit", cutDay:"Statement day", dueDay:"Payment due day", last4:"Last four digits (optional)",
    privacy:"Use an alias for your card. Never enter the full number, PIN or security code.",
    existing:"Already paid installments? Save the original principal or limit. Then open Transactions to add the outstanding balance and remaining installments. Avoid posting another disbursement or purchase.",
    save:"Save contract", archive:"Archive contract", reason:"Reason for archiving", confirm:"Confirm archive",
    archivedReason:"Archived", empty:"No contracts match this filter.", next:"Next", prev:"Previous",
    loading:"Loading contracts…", saving:"Saving…", saved:"Contract saved.", savedOpening:"Contract saved. For an existing balance, open Transactions on the contract and choose the opening option.", removed:"Contract archived.",
    invalid:"Check the amount and currency decimals.", required:"Enter text.", private:"Omit card numbers.",
    conflict:"The contract already exists or has changed. Refresh and review the terms before continuing.",
    loadError:"Unable to load contracts. Select Refresh.",
    refreshError:"Your changes were saved. Select Refresh to view the list.",
    saveError:"Unable to confirm changes. Check the details and retry without duplicating the contract.",
  },
};

const path = "finance/contracts";
function node(tag, text="") {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}

export function createFinanceContracts(locale,parseAmount,formatAmount,route,onChange=()=>{}) {
  const panel = document.getElementById("finance-contracts");
  const title = panel.querySelector("summary"), help = node("p"), tools = node("div"), message = node("p");
  const create = node("details"), list = node("div"), pages = node("div");
  tools.className = pages.className = "contract-tools";
  list.className = "contract-list";
  message.setAttribute("role","status");
  message.tabIndex = -1;
  const events = createFinanceEvents(locale,parseAmount,formatAmount,route,lock,onChange);
  panel.append(help,tools,message,create,list,pages,events.element);

  let book, today, language, rows, pending, offset, request = 0, busy = false;
  const allowed = () => ["owner","administrator","reader"].includes(book?.role);
  const manager = () => ["owner","administrator"].includes(book?.role);
  const words = () => copy[locale()];

  function label(el,key) {
    el.dataset.contractLabel = key;
    el.textContent = words()[key]+(el.dataset.currency ? " · "+el.dataset.currency : "");
    return el;
  }
  function field(parent,key,attrs={}) {
    const wrapper = node("label");
    const input = node(attrs.options ? "select" : "input");
    input.name = key;
    if (attrs.options) {
      for (const value of attrs.options) input.add(label(new Option("",value),value));
    } else {
      Object.assign(input,{required:true,autocomplete:"off"},attrs);
      input.addEventListener("input",()=>input.setCustomValidity(""));
    }
    wrapper.append(label(node("span"),key),input);
    parent.append(wrapper);
    return input;
  }
  function button(parent,key,click) {
    const el = label(node("button"),key);
    el.type = click ? "button" : "submit";
    if (click) el.addEventListener("click",click);
    parent.append(el);
  }
  function invalid(input,key) {
    input.setCustomValidity(words()[key]);
    input.reportValidity();
    return false;
  }
  function validText(input) {
    if (!input.value.trim()) return invalid(input,"required");
    if (/(?:\p{Nd}[\s./-]*){12}/u.test(input.value.normalize("NFKC"))) return invalid(input,"private");
    return true;
  }
  label(title,"title");
  label(help,"help");
  const status = field(tools,"status",{options:["active","archived","all"]});
  status.addEventListener("change",()=>load(0));
  button(tools,"reload",()=>load(0));

  function newContract() {
    const form = node("form");
    form.className = "contract-create";
    create.replaceChildren(label(node("summary"),"create"),form);
    create.open = false;
    const kind = field(form,"kind",{options:["borrowed","lent","card"]});
    const name = field(form,"name",{maxLength:80});
    const counterparty = field(form,"counterparty",{maxLength:100});
    const startDate = field(form,"startDate",{type:"date",min:"1000-01-01",max:today,value:today});
    const amount = field(form,"principal",{inputMode:"decimal",maxLength:20});
    const amountLabel = amount.previousElementSibling;
    amountLabel.dataset.currency = book.currency;
    const card = node("fieldset");
    card.append(label(node("legend"),"card"),label(node("p"),"privacy"));
    form.append(card);
    const day = {type:"number",min:"1",max:"31",step:"1"};
    const cut = field(card,"cutDay",day), due = field(card,"dueDay",day);
    const digits = field(card,"last4",{inputMode:"numeric",pattern:"[0-9]{4}",required:false});
    const hint=label(node("p"),"existing");
    form.append(hint);
    const toggle = () => {
      hint.hidden=kind.value==="lent" || !rows?.financeEventsWritable;
      card.hidden = card.disabled = kind.value!=="card";
      label(amountLabel,card.hidden?"principal":"limit");
    };
    toggle();
    kind.addEventListener("change",toggle);
    button(form,"save");
    form.addEventListener("submit",event=>{
      event.preventDefault();
      if (!form.isConnected || !validText(name) || !validText(counterparty)) return;
      const limitMinor = parseAmount(amount.value,book.currency);
      if (!limitMinor) return invalid(amount,"invalid");
      const payload = {kind:kind.value,name:name.value.trim(),counterparty:counterparty.value.trim(),
        startDate:startDate.value,limitMinor};
      if (kind.value==="card") {
        payload.cutDay = cut.valueAsNumber;
        payload.dueDay = due.valueAsNumber;
        if (digits.value) payload.last4 = digits.value;
      }
      void save(payload);
    });
  }

  function archiveForm(row) {
    const details = node("details"), form = node("form");
    details.append(label(node("summary"),"archive"),form);
    const reason = field(form,"reason",{maxLength:180});
    button(form,"confirm");
    form.addEventListener("submit",event=>{
      event.preventDefault();
      if (!form.isConnected || !validText(reason)) return;
      void save({revision:row.revision,archived:true,reason:reason.value.trim()},row.id);
    });
    return details;
  }

  function renderRows() {
    list.replaceChildren();
    pages.replaceChildren();
    if (!rows) return;
    const w = words(), dates = new Intl.DateTimeFormat(locale(),{dateStyle:"medium",timeZone:"UTC"});
    if (!rows.contracts.length) list.append(node("p",w.empty));
    for (const row of rows.contracts) {
      const card = row.kind==="card", article = node("article");
      article.append(node("span",w[row.kind]+(card && row.last4 ? " · •••• "+row.last4 : "")),
        node("h4",row.name),node("p",row.counterparty),
        node("p",w.startDate+" · "+dates.format(new Date(row.startDate))),
        node("strong",(card?w.limit:w.principal)+" · "+formatAmount(row.limitMinor,locale(),book.currency)));
      if (card) article.append(node("p",w.cutDay+" "+row.cutDay+" · "+w.dueDay+" "+row.dueDay));
      if (row.archivedAt) article.append(node("p",w.archivedReason+" · "+row.archivedReason));
      else if (manager()) article.append(archiveForm(row));
      if (rows.financeEventsEnabled===true) {
        const show = node("button",locale()==="es"?"Movimientos":"Transactions");
        show.type="button";
        show.setAttribute("aria-controls",events.element.id);
        show.setAttribute("aria-label",show.textContent+" · "+row.name);
        show.addEventListener("click",()=>events.open(book,today,{...row,readOnly:!rows.financeEventsWritable},show));
        article.append(show);
      }
      list.append(article);
    }
    if (offset>0) button(pages,"prev",()=>load(Math.max(0,offset-50)));
    if (rows.nextOffset!=null) button(pages,"next",()=>load(rows.nextOffset));
  }

  function lock(value) {
    busy = value;
    for (const el of panel.querySelectorAll("button,input,select")) if(!events.element.contains(el)) el.disabled = value;
  }
  async function load(start,success) {
    if (!allowed() || busy) return;
    const id = ++request;
    events.reset();
    rows = undefined;
    renderRows();
    create.hidden = true;
    lock(true);
    label(message,"loading");
    try {
      const response = await fetch(route(path,{status:status.value,offset:start}));
      if (!response.ok) throw Error();
      const result = await response.json();
      if (id!==request) return;
      if (result.currency!==book.currency || !Array.isArray(result.contracts)) throw Error();
      offset = start;
      rows = result;
      const hint=create.querySelector('[data-contract-label="existing"]');
      if(hint)hint.hidden=!rows.financeEventsWritable || create.querySelector('[name=kind]').value==="lent";
      renderRows();
      create.hidden = !manager();
      if (success) label(message,success);
      else {
        delete message.dataset.contractLabel;
        message.textContent = "";
      }
    } catch {
      if (id!==request) return;
      rows = undefined;
      renderRows();
      label(message,success?"refreshError":"loadError");
    } finally {
      if (id===request) {
        lock(false);
        if (success && panel.open) message.focus();
      }
    }
  }

  async function save(payload,contractId) {
    if (!manager() || busy || !rows) return;
    const id = ++request;
    const resource = contractId ? path+"/"+encodeURIComponent(contractId) : path;
    const body = JSON.stringify({...payload,currency:book.currency});
    if (pending?.resource!==resource || pending.body!==body) pending = {resource,body,key:crypto.randomUUID()};
    lock(true);
    label(message,"saving");
    try {
      const response = await fetch(route(resource),{method:contractId?"PATCH":"POST",body,
        headers:{"Content-Type":"application/json","Idempotency-Key":pending.key}});
      if (id!==request) return;
      if (!response.ok) {
        const reason=response.status===409?(await response.json()).code:null;
        if (id!==request) return;
        if(reason==="FINANCE_OPEN_BALANCE") {
          message.removeAttribute("data-contract-label");
          message.textContent=locale()==="es"?"Queda capital pendiente. Revisa los movimientos antes de archivar.":"Principal is outstanding. Review transactions before archiving.";
        } else if(reason==="FINANCE_OPEN_SCHEDULE") {
          message.removeAttribute("data-contract-label");
          message.textContent=locale()==="es"?"Hay vencimientos pendientes vinculados. Revísalos en Por cobrar y pagar antes de archivar.":"There are linked amounts due. Review receivables and payables before archiving.";
        } else label(message,response.status===409?"conflict":"saveError");
        return;
      }
      pending = undefined;
      if (!contractId) newContract();
      status.value = contractId ? "archived" : "active";
      lock(false);
      await load(0,contractId?"removed":rows.financeEventsWritable && payload.kind!=="lent"?"savedOpening":"saved");
    } catch {
      if (id===request) label(message,"saveError");
    } finally {
      if (id===request) {
        lock(false);
        if (panel.open) message.focus();
      }
    }
  }

  panel.addEventListener("toggle",()=>{
    if (panel.open && !rows && !busy) void load(0);
  });
  return {
    open(next,localDate) {
      ++request;
      events.reset();
      book = next;
      today = localDate;
      rows = pending = undefined;
      panel.open = false;
      panel.hidden = !allowed();
      status.value = "active";
      create.replaceChildren();
      create.hidden = true;
      if (manager()) newContract();
      renderRows();
      delete message.dataset.contractLabel;
      message.textContent = "";
      lock(false);
    },
    render() {
      if (language===locale()) return;
      language = locale();
      events.translate();
      for (const el of panel.querySelectorAll("[data-contract-label]")) label(el,el.dataset.contractLabel);
      renderRows();
      lock(busy);
    },
  };
}
