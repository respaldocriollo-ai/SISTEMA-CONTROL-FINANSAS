import { apiFetch as fetch } from "./diagnostic-log.js";
const copy = {
  es:{
    contract:"Contrato", independent:"Sin contrato asociado", find:"Buscar contratos compatibles", more:"Cargar más contratos",
    noContracts:"No hay contratos compatibles activos.", invalidLink:"Revisa el contrato, el tipo de operación y la fecha de inicio.",
    linkNote:"Elige un contrato para asociar este vencimiento. No repitas una cuota que ya esté en la lista.",
    principalMinor:"Capital",interestMinor:"Intereses",feeMinor:"Comisiones",statementMinor:"Saldo al corte",minimumMinor:"Pago mínimo",
    detail:"Desglose opcional",loanHint:"Si añades el desglose, capital, intereses y comisiones deben sumar el importe de la cuota. Usa cero donde corresponda.",
    cardHint:"Escribe como importe lo que planeas pagar. Debe estar entre el mínimo y el saldo al corte. El resto puede generar intereses.",
    unpaid:"Saldo al corte después del pago previsto, sin cargos nuevos",
    title:"Por cobrar y pagar", create:"Registrar obligación", save:"Guardar obligación",
    help:"Registra cada vencimiento por separado. Una obligación no mueve dinero. Vincula un ingreso o gasto ya registrado para reflejar el cobro o pago.",
    cash:"Efectivo", transfer:"Transferencia", deposit:"Depósito", reversal:"Reverso", installment:"Abono",
    forecast:"Este vencimiento es una previsión. Si el contrato tiene la opción Movimientos, registra allí el abono y selecciona esta cuota. El capital no es un ingreso ni un gasto.",
    kind:"Concepto", invoice:"Factura", loan:"Préstamo", card:"Tarjeta", other:"Otro",
    direction:"Operación", receivable:"Por cobrar", payable:"Por pagar", both:"Ambas",
    amount:"Importe", counterparty:"Persona o entidad", dueDate:"Vencimiento", note:"Nota (opcional)",
    state:"Estado", open:"Pendientes", closed:"Finalizadas", all:"Todas", refresh:"Actualizar",
    loading:"Consultando…", saving:"Guardando…", saved:"Obligación guardada.", error:"No se pudo completar. Revisa los datos y vuelve a intentarlo.",
    conflict:"Hubo cambios. Revisa el saldo actualizado antes de continuar.", invalid:"Revisa el importe y los decimales de la moneda.",
    required:"Escribe un texto.", capacity:"La consulta supera el límite. Revisa los filtros.",
    prev:"Anterior", next:"Siguiente", empty:"No hay obligaciones con estos filtros.",
    remaining:"Pendiente", paid:"Aplicado", overdue:"Vencida", today:"Vence hoy", complete:"Saldada", cancelled:"Cancelada",
    link:"Vincular movimiento", linkHelp:"Busca por fecha del diario y elige un solo movimiento. Se aplicará su importe completo sin duplicar el asiento.",
    search:"Buscar", day:"Fecha del movimiento", noEntries:"No hay movimientos compatibles disponibles en esta fecha.",
    apply:"Aplicar abono", confirm:"¿Aplicar este movimiento?", linked:"Movimiento vinculado.", history:"Historial de abonos",
    reversed:"Movimiento revertido", unlink:"Desvincular", unlinked:"Desvinculado", unlinkHelp:"Se conservará el movimiento original en el diario.",
    removed:"Vínculo retirado.", cancel:"Cancelar obligación", reason:"Motivo", confirmAction:"Confirmar", totals:"Pendiente en todo el espacio",
  },
  en:{
    contract:"Contract", independent:"No linked contract", find:"Find matching contracts", more:"Load more contracts",
    noContracts:"No active matching contracts.", invalidLink:"Check the contract, transaction type and start date.",
    linkNote:"Select a contract to link this due date. Do not enter the same installment twice.",
    principalMinor:"Principal",interestMinor:"Interest",feeMinor:"Fees",statementMinor:"Statement balance",minimumMinor:"Minimum payment",
    detail:"Optional breakdown",loanHint:"Principal, interest and fees must add up to the installment. Use zero where applicable.",
    cardHint:"Enter your planned payment as the amount. It must be between the minimum and the statement balance. The rest may accrue interest.",
    unpaid:"Statement balance after the planned payment, before new charges",
    title:"Receivables and payables", create:"Record obligation", save:"Save obligation",
    help:"Record each due date separately. An obligation does not move money. Link a recorded income or expense to reflect collection or payment.",
    cash:"Cash", transfer:"Transfer", deposit:"Deposit", reversal:"Reversal", installment:"Payment",
    forecast:"This due date is a forecast. If Transactions is available on the contract, record the payment there and select this installment. Principal is neither income nor spending.",
    kind:"Type", invoice:"Invoice", loan:"Loan", card:"Card", other:"Other",
    direction:"Direction", receivable:"Receivable", payable:"Payable", both:"Both",
    amount:"Amount", counterparty:"Person or organization", dueDate:"Due date", note:"Note (optional)",
    state:"Status", open:"Outstanding", closed:"Closed", all:"All", refresh:"Refresh",
    loading:"Loading…", saving:"Saving…", saved:"Obligation saved.", error:"Could not complete. Review the data and try again.",
    conflict:"Changes detected. Check the updated balance before continuing.", invalid:"Check the amount and currency decimals.",
    required:"Enter text.", capacity:"The query exceeds the limit. Check your filters.",
    prev:"Previous", next:"Next", empty:"No obligations match these filters.",
    remaining:"Outstanding", paid:"Applied", overdue:"Overdue", today:"Due today", complete:"Settled", cancelled:"Cancelled",
    link:"Link transaction", linkHelp:"Search by journal date and select one transaction. Its entire amount will be applied without creating another entry.",
    search:"Search", day:"Transaction date", noEntries:"No eligible transactions are available on this date.",
    apply:"Apply payment", confirm:"Apply this transaction?", linked:"Transaction linked.", history:"Payment history",
    reversed:"Reversed transaction", unlink:"Unlink", unlinked:"Unlinked", unlinkHelp:"The original journal entry will be kept.",
    removed:"Link removed.", cancel:"Cancel obligation", reason:"Reason", confirmAction:"Confirm", totals:"Outstanding in this space",
  },
};

function node(tag,text="") {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}
function action(text,fn) {
  const button = node("button",text);
  button.type = "button";
  button.addEventListener("click",fn);
  return button;
}
function disclosure(title,...content) {
  const details = node("details");
  details.append(node("summary",title),...content);
  return details;
}
function field(parent,title,name,type="text") {
  const label = node("label",title);
  const el = node(["select","textarea"].includes(type) ? type : "input");
  el.name = name;
  if (type==="date") {
    el.type = "date";
    el.min = "1000-01-01";
    el.max = "9999-12-31";
  }
  if (type==="decimal") {
    el.inputMode = "decimal";
    el.maxLength = 20;
  }
  if (type==="textarea") el.maxLength = 500;
  el.required = name!=="note";
  el.addEventListener("input",()=>el.setCustomValidity(""));
  label.append(el);
  parent.append(label);
  return el;
}
function invalid(input,text) {
  input.setCustomValidity(text);
  input.reportValidity();
}

export function createObligations(locale,parseAmount,formatAmount,route,onChange = () => {}) {
  const panel = document.getElementById("obligations");
  const help = node("p"), status = node("p"), toolbar = node("div"), content = node("div");
  toolbar.className = "obligation-filters";
  status.setAttribute("role","status");
  panel.append(help,toolbar,status,content);
  let book, today, language, data, message, pending;
  let filters, request = 0, writing = false;
  const allowed = () => book && book.role!=="cashier";
  const manager = () => ["owner","administrator"].includes(book.role);
  const money = amount => formatAmount(String(amount),language,book.currency);
  const path = (row,sub) => "obligations/"+encodeURIComponent(row.id)+"/"+sub;

  function select(parent,name,values,value) {
    const w = copy[language];
    const input = field(parent,w[name],name,"select");
    for (const key of values) input.add(new Option(w[key],key));
    input.value = value;
    return input;
  }

  function createForm() {
    const w = copy[language], form = node("form");
    form.className = "obligation-create";
    const direction = select(form,"direction",["payable","receivable"],"payable");
    const kind = select(form,"kind",["invoice","loan","card","other"],"invoice");
    const warning = node("p",w.forecast);
    form.append(warning);
    const party = field(form,w.counterparty,"counterparty");
    party.maxLength = 100;
    const contractBox=node("div");
    form.append(contractBox);
    const contract=field(contractBox,w.contract,"contractId","select");
    contract.required=false;
    const options=new Map();
    const hintContract=node("p");
    hintContract.setAttribute("role","status");
    let generation=0,offset=0,filter;
    const search=action(w.find,async()=>{
      const version=++generation;
      search.disabled=true;
      hintContract.textContent=w.loading;
      try {
        const response=await fetch(route("finance/contracts",{status:"active",offset}));
        const result=await response.json();
        if (!form.isConnected || version!==generation || writing) return;
        if(!response.ok || result.currency!==book.currency) throw Error();
        for (const row of result.contracts) {
          if(row.kind!==filter || row.archivedAt || options.has(row.id)) continue;
          options.set(row.id,row);
          contract.add(new Option(row.name+" · "+row.counterparty+" · "+row.startDate,row.id));
        }
        offset=result.nextOffset;
        search.hidden=offset===null;
        search.textContent=w.more;
        hintContract.textContent=options.size?w.linkNote:search.hidden?w.noContracts:w.more;
        if(options.size) contract.focus();
      } catch {
        if (version===generation) hintContract.textContent=w.error;
      } finally {
        if(version===generation && !writing) search.disabled=false;
      }
    });
    contractBox.append(search,hintContract);
    function chooseContract() {
      const row=options.get(contract.value);
      party.readOnly=Boolean(row);
      party.value=row?.counterparty ?? "";
      dueDate.min=row?.startDate ?? "1000-01-01";
    }
    contract.onchange=chooseContract;
    function updateContracts() {
      const next=kind.value==="card"?"card":kind.value==="loan"?(direction.value==="receivable"?"lent":"borrowed"):null;
      if(filter===next) return;
      filter=next; generation++; offset=0;
      options.clear();
      if(party.readOnly) chooseContract();
      contractBox.hidden=!filter;
      contract.replaceChildren(new Option(w.independent,""));
      hintContract.textContent="";
      search.disabled=search.hidden=false;
      search.textContent=w.find;
    }
    const amount = field(form,w.amount+" · "+book.currency,"amount","decimal");
    const breakdown = node("fieldset");
    breakdown.append(node("legend",w.detail));
    form.append(breakdown);
    const hint=node("p");
    breakdown.append(hint);
    const components = {};
    function resetDetails() {
      breakdown.hidden=!["loan","card"].includes(kind.value);
      for(const key of Object.keys(components)) delete components[key];
      for(const label of breakdown.querySelectorAll("label")) label.remove();
      if(breakdown.hidden) return;
      const card=kind.value==="card";
      hint.textContent=card?w.cardHint:w.loanHint;
      for(const key of card?["statementMinor","minimumMinor"]:["principalMinor","interestMinor","feeMinor"]) {
        components[key]=field(breakdown,w[key],key,"decimal");
        components[key].required=false;
      }
    }
    function clearValidation() {
      for(const input of Object.values(components)) input.setCustomValidity("");
    }
    form.addEventListener("input",clearValidation);
    const dueDate = field(form,w.dueDate,"dueDate","date");
    dueDate.value = today;
    const note = field(form,w.note,"note","textarea");
    form.append(node("button",w.save));
    function update() {
      const receivable = direction.value==="receivable";
      kind.querySelector('[value="card"]').disabled = receivable;
      if (receivable && kind.value==="card") kind.value = "invoice";
      updateContracts();
      if (breakdown.dataset.kind!==kind.value) {resetDetails();breakdown.dataset.kind=kind.value;}
      warning.hidden = !["loan","card"].includes(kind.value);
    }
    direction.addEventListener("change",update);
    kind.addEventListener("change",update);
    update();
    form.addEventListener("submit",event=>{
      event.preventDefault();
      if (!form.isConnected) return;
      if (!party.value.trim()) return invalid(party,w.required);
      const amountMinor = parseAmount(amount.value,book.currency);
      if (!amountMinor) return invalid(amount,w.invalid);
      const details={};
      if (Object.values(components).some(input=>input.value.trim())) {
        for (const [name,input] of Object.entries(components)) {
          const minor=parseAmount(input.value,book.currency,true);
          if(minor===null) return invalid(input,w.invalid);
          details[name]=minor;
        }
        if (kind.value==="loan" && BigInt(details.principalMinor)+BigInt(details.feeMinor)+BigInt(details.interestMinor)!==BigInt(amountMinor))
          return invalid(components.principalMinor,w.loanHint);
        if (kind.value==="card" && (BigInt(details.minimumMinor)>BigInt(amountMinor) || BigInt(details.statementMinor)<BigInt(amountMinor)))
          return invalid(components.statementMinor,w.cardHint);
      }
      void save("obligations",{...(contract.value?{contractId:contract.value}:{}),...(Object.keys(details).length?{breakdown:details}:{}),direction:direction.value,kind:kind.value,counterparty:party.value.trim(),
        amountMinor,dueDate:dueDate.value,note:note.value.trim()},"saved");
    });
    return disclosure(w.create,form);
  }

  function reasonForm(row,payment) {
    const w = copy[language], form = node("form");
    if (payment) form.append(node("p",w.unlinkHelp));
    const reason = field(form,w.reason,"reason","textarea");
    form.append(node("button",w.confirmAction));
    form.addEventListener("submit",event=>{
      event.preventDefault();
      if (!form.isConnected) return;
      if (!reason.value.trim()) return invalid(reason,w.required);
      const payload = {reason:reason.value.trim(),revision:row.revision};
      if (payment) payload.entryId = payment.entryId;
      void save(path(row,payment ? "unlink" : "cancel"),payload,payment ? "removed" : "cancelled");
    });
    return disclosure(payment ? w.unlink : w.cancel,form);
  }

  function history(row) {
    const w = copy[language], list = node("ul");
    for (const payment of row.payments) {
      const item = node("li",payment.effectiveDate+" · "+money(payment.amountMinor));
      if (payment.financeEventId) {
        item.append(node("p",(payment.reversalOf?w.reversal:w.installment)+" · "+w[payment.method]));
        for (const key of ["principalMinor","interestMinor","feeMinor"]) {
          if (payment[key]!=="0") item.append(node("p",w[key]+" · "+money(payment[key])));
        }
        list.append(item);
        continue;
      }
      if (payment.reversed) item.append(node("p",w.reversed));
      if (payment.unlinkedReason) item.append(node("p",w.unlinked+" · "+payment.unlinkedReason));
      if (!payment.reversed && !payment.unlinkedReason && !row.cancelledAt && manager()) item.append(reasonForm(row,payment));
      list.append(item);
    }
    return disclosure(w.history,list);
  }

  function pager(parent,offset,nextOffset,go) {
    const w = copy[language];
    const controls = node("div");
    controls.className = "obligation-pages";
    if (offset>0) controls.append(action(w.prev,()=>go(Math.max(0,offset-50))));
    if (nextOffset!=null) controls.append(action(w.next,()=>go(nextOffset)));
    if (controls.childElementCount) parent.append(controls);
  }

  function paymentForm(row) {
    const w = copy[language], form = node("form"), results = node("div");
    results.className = "obligation-candidates";
    results.setAttribute("aria-live","polite");
    const date = field(form,w.day,"day","date");
    date.value = date.max = today;
    form.append(node("button",w.search));
    let search = 0;
    date.addEventListener("input",()=>{ ++search; results.replaceChildren(); });
    form.addEventListener("submit",event=>{ event.preventDefault(); void find(0); });
    async function find(offset) {
      const id = ++search;
      const current = () => id===search && !writing && form.isConnected;
      if (!current()) return;
      results.textContent = w.loading;
      try {
        const response = await fetch(route(path(row,"candidates"),{date:date.value,offset}));
        const result = await response.json();
        if (!current()) return;
        if (!response.ok || result.currency!==book.currency || !Array.isArray(result.entries)) {
          results.textContent = response.status===422 ? w.capacity : w.error;
          return;
        }
        results.replaceChildren();
        if (!result.entries.length) results.textContent = w.noEntries;
        for (const entry of result.entries) {
          const detail = [entry.effectiveDate,money(entry.amountMinor),entry.categoryName,entry.note,
            "#"+entry.id.slice(-8)].filter(Boolean).join(" · ");
          const item = node("p",detail);
          item.append(action(w.apply,()=>{
            if (!current() || !item.isConnected) return;
            if (confirm([w.confirm,row.counterparty,detail].join("\n"))) {
              void save(path(row,"payments"),{entryId:entry.id,revision:row.revision},"linked");
            }
          }));
          results.append(item);
        }
        pager(results,offset,result.nextOffset,find);
      } catch {
        if (current()) results.textContent = w.error;
      }
    }
    return disclosure(w.link,node("p",w.linkHelp),form,results);
  }

  function card(row) {
    const w = copy[language];
    const item = node("article");
    const closed = !!row.cancelledAt || BigInt(row.remainingMinor)===0n;
    const state = row.cancelledAt ? "cancelled" : closed ? "complete" : row.dueDate<today ? "overdue" :
      row.dueDate===today ? "today" : "open";
    item.dataset.state = state;
    item.append(node("h4",row.counterparty),node("p",w[row.direction]+" · "+w[row.kind]+" · "+money(row.amountMinor)),
      node("p",w.dueDate+" · "+row.dueDate+" · "+w[state]));
    if (row.contractName) item.append(node("p",w.contract+" · "+row.contractName));
    if (row.breakdown) {
      for(const [key,value] of Object.entries(row.breakdown)) item.append(node("p",w[key]+" · "+money(value)));
      if(row.kind==="card" && !closed) item.append(node("p",w.unpaid+" · "+money(String(BigInt(row.breakdown.statementMinor)-BigInt(row.amountMinor)))));
    }
    if (row.note) item.append(node("p",row.note));
    if (row.cancelledAt) item.append(node("p",w.reason+" · "+row.cancelledReason));
    else item.append(node("strong",w.remaining+" · "+money(row.remainingMinor)),node("p",w.paid+" · "+money(row.paidMinor)));
    if (row.payments.length) item.append(history(row));
    if (!closed) {
      if (["loan","card"].includes(row.kind)) item.append(node("p",w.forecast));
      else if (manager()) item.append(paymentForm(row));
      if (manager() && BigInt(row.paidMinor)===0n) item.append(reasonForm(row));
    }
    return item;
  }

  function render() {
    language = locale();
    const w = copy[language];
    panel.querySelector("summary").textContent = w.title;
    help.textContent = w.help;
    status.textContent = w[message] ?? "";
    toolbar.replaceChildren();
    content.replaceChildren();
    if (!allowed()) return;
    for (const [name,values] of [["direction",["both","payable","receivable"]],["state",["all","open","closed"]]]) {
      const input = select(toolbar,name,values,filters[name]);
      input.addEventListener("change",()=>{
        filters[name] = input.value;
        filters.offset = 0;
        void load();
      });
    }
    toolbar.append(action(w.refresh,()=>load()));
    if (data) {
      const totals = node("div");
      totals.className = "totals";
      for (const key of ["receivable","payable"]) {
        const value = node("p",w[key]);
        value.append(node("strong",money(data[key+"Minor"])));
        totals.append(value);
      }
      content.append(node("h4",w.totals),totals);
      if (manager()) content.append(createForm());
      const list = node("div");
      list.className = "obligation-list";
      if (!data.obligations.length) list.append(node("p",w.empty));
      for (const row of data.obligations) list.append(card(row));
      content.append(list);
      pager(content,filters.offset,data.nextOffset,offset=>{
        filters.offset = offset;
        void load();
        panel.querySelector("summary").focus();
      });
    }
    if (writing || message==="loading") disable();
  }

  function disable() {
    for (const input of panel.querySelectorAll("input,textarea,select,button")) input.disabled = true;
  }

  async function load(after) {
    if (!allowed() || writing) return;
    const id = ++request;
    data = undefined;
    message = "loading";
    render();
    const query = {offset:filters.offset};
    if (filters.state!=="all") query.state = filters.state;
    if (filters.direction!=="both") query.direction = filters.direction;
    try {
      const response = await fetch(route("obligations",query));
      const result = await response.json();
      if (id!==request) return;
      if (response.ok && result.currency===book.currency && Array.isArray(result.obligations)) {
        data = result;
        message = after;
      } else message = response.status===422 ? "capacity" : "error";
    } catch {
      if (id!==request) return;
      message = "error";
    }
    render();
  }

  async function save(resource,values,success) {
    if (!allowed() || !manager() || !data || writing) return;
    const id = ++request;
    writing = true;
    disable();
    status.textContent = copy[language].saving;
    const body = JSON.stringify({...values,currency:book.currency});
    const headers = {"content-type":"application/json"};
    if (resource==="obligations") {
      if (pending?.body!==body) pending = {body,key:crypto.randomUUID()};
      headers["idempotency-key"] = pending.key;
    }
    try {
      const response = await fetch(route(resource),{method:"POST",headers,body});
      if (id!==request) return;
      if (!response.ok && response.status===409 && values.contractId) {
        const reason=await response.json();
        if (id!==request) return;
        if(reason.code==="FINANCE_LINK_CONFLICT") {
          writing=false;
          await load("invalidLink");
          return;
        }
      }
      if (response.ok) onChange();
      writing = false;
      if (response.ok && resource==="obligations") {
        pending = undefined;
        filters = {state:"open",direction:"both",offset:0};
      }
      await load(response.ok ? success : response.status===409 ? "conflict" : "error");
    } catch {
      if (id!==request) return;
      writing = false;
      data = undefined;
      message = "error";
      render();
    }
  }

  panel.addEventListener("toggle",()=>{
    if (panel.open && !data && message!=="loading") void load();
  });
  return {
    open(next,localDate) {
      ++request;
      book = next;
      today = localDate;
      filters = {state:"open",direction:"both",offset:0};
      data = message = pending = undefined;
      writing = false;
      panel.hidden = !allowed();
      panel.open = false;
      render();
    },
    refresh() {
      if (!allowed() || writing) return;
      if (panel.open) void load();
      else {
        ++request;
        data = message = undefined;
        render();
      }
    },
    render() { if (language!==locale()) render(); },
  };
}
