import {simulateFinance} from "./finance-model.js";

const copy = {
  es:{
    title:"Simular préstamos y tarjetas", notice:"Solo simulación. Los importes son hipotéticos. Nada se guarda en el diario ni cambia tu saldo real.",
    setup:"Escenario", type:"Operación", borrowed:"Préstamo recibido", lent:"Préstamo otorgado", card:"Tarjeta de crédito propia",
    opening:"Caja inicial simulada", limit:"Límite de crédito", next:"Añadir movimiento simulado", kind:"Movimiento",
    disbursement:"Desembolso", payment:"Pago", purchase:"Compra", charge:"Intereses y comisiones", refund:"Devolución", reverse:"Reverso",
    date:"Fecha", reference:"Movimiento original", principal:"Capital", amount:"Importe", interest:"Intereses", fee:"Comisiones",
    add:"Añadir a la simulación", undo:"Quitar último añadido", reset:"Reiniciar simulación",
    confirm:"¿Descartar todos los movimientos de esta simulación?", resetDone:"Simulación reiniciada.",
    locked:"Para cambiar el escenario, reinicia la simulación. Puedes añadir fechas futuras. Se calcularán en orden cronológico.",
    dates:"Puedes probar fechas futuras. Al cambiar de espacio se borrará la simulación.",
    allocation:"En este escenario, el pago cubre primero intereses, después comisiones y al final capital. El gasto se reconoce en la compra y en los cargos.",
    capital:"El capital modifica caja y deuda. Solo los intereses y las comisiones afectan al resultado.",
    summary:"Resultado de la simulación", asOf:"Hasta hoy", projected:"Proyección", cash:"Caja", cashDelta:"Cambio en caja",
    debt:"Deuda pendiente", collectible:"Pendiente de cobro", available:"Crédito disponible", income:"Ingresos",
    expense:"Gastos", result:"Resultado neto", outstandingInterest:"Intereses pendientes", outstandingFee:"Comisiones pendientes",
    history:"Movimientos simulados", breakdown:"Ver asiento simulado", balance:"Saldo pendiente", resultDelta:"Cambio en el resultado",
    debit:"Debe", credit:"Haber", older:"Anteriores", newer:"Más recientes", original:"Original",
    payable:"Préstamo por pagar", receivable:"Préstamo por cobrar", purchases:"Compras", interestExpense:"Gasto por intereses",
    feeExpense:"Gasto por comisiones", interestIncome:"Ingreso por intereses", feeIncome:"Ingreso por comisiones",
    empty:"Añade un movimiento para calcular su efecto en caja, deuda y resultado.",
    added:"Movimiento añadido a la simulación.", removed:"Último movimiento añadido retirado.",
    INVALID_AMOUNT:"Revisa los importes y los decimales de la moneda.", INVALID_DATE:"Revisa la fecha del movimiento.",
    INVALID_EVENT:"Comprueba los importes y el tipo de operación.", INVALID_REFERENCE:"Elige un original válido con fecha anterior o igual.",
    ALREADY_REVERSED:"Ese movimiento ya se revirtió.", BALANCE_EXCEEDED:"El importe supera el saldo pendiente o el valor de la compra.",
    CREDIT_LIMIT:"Se supera el límite de la tarjeta.", CASH_OVERDRAFT:"La caja simulada quedaría en negativo. Revisa el saldo inicial y las fechas.",
    EVENT_LIMIT:"La simulación alcanzó su límite de movimientos.", error:"No se pudo simular. Revisa los datos.",
  },
  en:{
    title:"Simulate loans and cards", notice:"Simulation only. These are hypothetical amounts. Nothing is saved in the journal or changes your real balance.",
    setup:"Scenario", type:"Operation", borrowed:"Loan received", lent:"Loan granted", card:"Own credit card",
    opening:"Simulated opening cash", limit:"Credit limit", next:"Add simulated transaction", kind:"Transaction",
    disbursement:"Disbursement", payment:"Payment", purchase:"Purchase", charge:"Interest and fees", refund:"Refund", reverse:"Reversal",
    date:"Date", reference:"Original transaction", principal:"Principal", amount:"Amount", interest:"Interest", fee:"Fees",
    add:"Add to simulation", undo:"Remove last added", reset:"Reset simulation",
    confirm:"Discard all transactions in this simulation?", resetDone:"Simulation reset.",
    locked:"Reset the simulation to change the scenario. Future dates are allowed. Calculations use chronological order.",
    dates:"You can try future dates. Changing spaces clears the simulation.",
    allocation:"In this scenario, payments cover interest first, then fees and finally principal. Purchases and charges count as expenses when incurred.",
    capital:"Principal affects cash and debt. Only interest and fees affect net result.",
    summary:"Simulation result", asOf:"Through today", projected:"Projection", cash:"Cash", cashDelta:"Cash change",
    debt:"Outstanding debt", collectible:"To collect", available:"Available credit", income:"Income",
    expense:"Expenses", result:"Net result", outstandingInterest:"Interest due", outstandingFee:"Fees due",
    history:"Simulated transactions", breakdown:"View simulated journal entry", balance:"Outstanding balance", resultDelta:"Net result change",
    debit:"Debit", credit:"Credit", older:"Older", newer:"Newer", original:"Original",
    payable:"Loan payable", receivable:"Loan receivable", purchases:"Purchases", interestExpense:"Interest expense",
    feeExpense:"Fee expense", interestIncome:"Interest income", feeIncome:"Fee income",
    empty:"Add a transaction to calculate its effect on cash, debt and net result.",
    added:"Transaction added to the simulation.", removed:"Last added transaction removed.",
    INVALID_AMOUNT:"Check amounts and currency decimals.", INVALID_DATE:"Check the transaction date.",
    INVALID_EVENT:"Check the amounts and operation type.", INVALID_REFERENCE:"Select a valid original on or before this date.",
    ALREADY_REVERSED:"This transaction has already been reversed.", BALANCE_EXCEEDED:"Amount exceeds the outstanding balance or purchase value.",
    CREDIT_LIMIT:"The card limit would be exceeded.", CASH_OVERDRAFT:"Simulated cash would become negative. Check opening cash and dates.",
    EVENT_LIMIT:"Simulation has reached its transaction limit.", error:"Could not simulate. Check the inputs.",
  },
};

function node(tag,text="") {
  const item = document.createElement(tag);
  item.textContent = text;
  return item;
}

function button(label,fn) {
  const el = node("button",label);
  el.type = "button";
  el.addEventListener("click",fn);
  return el;
}

export function createFinancePreview(locale,parseAmount,formatAmount) {
  const panel = document.getElementById("finance-preview");
  const notice = node("p"), form = node("form"), status = node("p"), actions = node("div"), output = node("div");
  const summary = node("div"), history = node("div");
  status.setAttribute("role","status");
  actions.className = "simulation-actions";
  history.className = "simulation-history";
  output.append(summary,history);
  panel.append(notice,form,status,actions,output);
  let language, book, today, values, events, result, message, offset;
  const money = value=>formatAmount(value,language,book.currency);
  const enabled = ()=>book && book.role!=="cashier";
  const isCard = ()=>values.type==="card";

  function reset() {
    values = {type:"borrowed",opening:"0",limit:"",kind:"disbursement",date:today,
      principal:"",interest:"",fee:"",reference:""};
    events = [];
    result = message = undefined;
    offset = 0;
  }

  function entryFields() {
    const w = copy[language];
    form.replaceChildren();
    const setup = node("fieldset"), transaction = node("fieldset");
    setup.append(node("legend",w.setup));
    transaction.append(node("legend",w.next));
    setup.disabled = events.length>0;
    function field(parent,key,type,caption=w[key],required=true) {
      const label = node("label",caption+(type==="decimal" ? " · "+book.currency : ""));
      const input = node(type==="select" ? "select" : "input");
      input.name = key;
      input.required = required;
      if (type==="decimal") {
        input.inputMode = "decimal";
        input.maxLength = 20;
      }
      if (type==="date") {
        input.type = "date";
        input.min = "1000-01-01";
        input.max = "9999-12-31";
      }
      if (type!=="select") input.value = values[key];
      input.addEventListener("input",()=>{
        values[key] = input.value;
        input.setCustomValidity("");
        status.textContent = "";
        message = undefined;
      });
      label.append(input);
      parent.append(label);
      return input;
    }
    function select(parent,key,choices) {
      const input = field(parent,key,"select");
      for (const option of choices) input.add(new Option(w[option],option));
      input.value = values[key];
      input.addEventListener("change",()=>{
        values[key] = input.value;
        if (key==="type") values.kind = isCard() ? "purchase" : "disbursement";
        values.principal = values.interest = values.fee = values.reference = "";
        entryFields();
        form.elements.namedItem(key).focus();
      });
    }

    select(setup,"type",["borrowed","lent","card"]);
    field(setup,"opening","decimal");
    if (isCard()) field(setup,"limit","decimal");
    setup.append(node("p",events.length ? w.locked : w.dates));
    const kinds = isCard() ? ["purchase","charge","payment"] : ["disbursement","payment"];
    const reversed = new Set(events.filter(row=>row.kind==="reverse").map(row=>row.originalId));
    const originals = events.filter(event=>event.kind!=="reverse" && !reversed.has(event.id));
    if (originals.some(event=>event.kind==="purchase")) kinds.push("refund");
    if (originals.length) kinds.push("reverse");
    if (!kinds.includes(values.kind)) values.kind = kinds[0];
    select(transaction,"kind",kinds);
    field(transaction,"date","date");
    const kind = values.kind;
    if (kind==="refund" || kind==="reverse") {
      const picker = field(transaction,"reference","select");
      picker.add(new Option("",""));
      for (const event of originals) {
        if (kind==="refund" && event.kind!=="purchase") continue;
        const amount = BigInt(event.principalMinor)+BigInt(event.interestMinor)+BigInt(event.feeMinor);
        picker.add(new Option(["#"+event.id,event.date,w[event.kind],money(String(amount))].join(" · "),event.id));
      }
      picker.value = values.reference;
    }
    const loanPayment = !isCard() && kind==="payment";
    if (!["charge","reverse"].includes(kind)) field(transaction,"principal","decimal",isCard() ? w.amount : w.principal,!loanPayment);
    if (kind==="charge" || loanPayment) {
      field(transaction,"interest","decimal",w.interest,false);
      field(transaction,"fee","decimal",w.fee,false);
    }
    transaction.append(node("p",isCard() ? w.allocation : w.capital));
    form.append(setup,transaction,node("button",w.add));
  }

  function drawHistory() {
    history.replaceChildren();
    if (!result) return;
    const w = copy[language], heading = node("h4",w.history+" · "+events.length);
    heading.tabIndex = -1;
    history.append(heading);
    const end = result.rows.length-offset;
    for (const row of result.rows.slice(Math.max(0,end-20),end).reverse()) {
      const item = node("article");
      const original = row.originalId;
      item.append(node("strong",["#"+row.id,row.date,w[row.kind],original && w.original+" #"+original,
        row.projected && w.projected].filter(Boolean).join(" · ")));
      item.append(node("p",[w.cashDelta+" "+money(row.cashDeltaMinor),w.balance+" "+money(row.balanceMinor),
        w.resultDelta+" "+money(row.resultDeltaMinor)].join(" · ")));
      const details = node("details"), postings = node("ul");
      for (const line of row.postings) postings.append(node("li",[w[line.side],w[line.account],money(line.amountMinor)].join(" · ")));
      details.append(node("summary",w.breakdown),postings);
      item.append(details);
      history.append(item);
    }
    const page = delta=>{
      offset += delta;
      drawHistory();
      history.querySelector("h4").focus();
    };
    if (offset) history.append(button(w.newer,()=>page(-20)));
    if (end>20) history.append(button(w.older,()=>page(20)));
  }

  function render() {
    language = locale();
    const w = copy[language];
    panel.querySelector("summary").textContent = w.title;
    notice.textContent = w.notice;
    status.textContent = w[message] ?? "";
    form.replaceChildren();
    actions.replaceChildren();
    summary.replaceChildren();
    history.replaceChildren();
    if (!enabled()) return;
    entryFields();
    if (events.length) actions.append(button(w.undo,()=>{
      const previous = events.slice(0,-1);
      result = previous.length ? calculate(previous) : undefined;
      events = previous;
      values.reference = "";
      message = "removed";
      offset = 0;
      render();
      form.elements.kind.focus();
    }));
    actions.append(button(w.reset,()=>{
      if (events.length && !confirm(w.confirm)) return;
      reset();
      message = "resetDone";
      render();
      form.elements.type.focus();
    }));
    if (!result) {
      summary.append(node("p",w.empty));
      return;
    }
    const projected = result.rows.some(row=>row.projected);
    const heading = projected ? w.summary+" · "+w.projected+" · "+result.rows.at(-1).date : w.summary;
    if (projected) {
      const current = result.asOfToday;
      const line = node("p",[w.cash+" "+money(current.cashMinor),w.balance+" "+money(current.balanceMinor),
        w.result+" "+money(current.resultMinor)].join(" · "));
      line.dataset.asOf = today;
      summary.append(node("h4",w.asOf+" · "+today),line);
    }
    const grid = node("div");
    grid.className = "simulation-totals";
    const fields = [["cash","cash"],["cashDelta","cashDelta"],["balance",isCard() || values.type==="borrowed" ? "debt" : "collectible"],
      ["income","income"],["expense","expense"],["result","result"]];
    if (isCard()) fields.push(["availableCredit","available"],["principal","principal"],["outstandingInterest","outstandingInterest"],["outstandingFee","outstandingFee"]);
    for (const [key,label] of fields) {
      const cell = node("p",w[label]);
      cell.dataset.simulation = key;
      cell.append(node("strong",money(result[key+"Minor"])));
      grid.append(cell);
    }
    summary.append(node("h4",heading),grid);
    drawHistory();
  }

  function amount(key,zero=true) {
    const input = form.elements.namedItem(key);
    if (!input || !values[key] && !input.required) return "0";
    const value = parseAmount(values[key],book.currency,zero);
    if (value===null) {
      input.setCustomValidity(copy[language].INVALID_AMOUNT);
      input.reportValidity();
      throw Error("INVALID_AMOUNT");
    }
    return value;
  }

  function calculate(rows) {
    return simulateFinance({currency:book.currency,today,type:values.type,allowFuture:true,
      openingCashMinor:amount("opening"),limitMinor:isCard() ? amount("limit",false) : "0",events:rows});
  }

  form.addEventListener("submit",event=>{
    event.preventDefault();
    if (!enabled()) return;
    try {
      const row = {id:String(events.length+1),kind:values.kind,date:values.date,principalMinor:amount("principal"),
        interestMinor:amount("interest"),feeMinor:amount("fee")};
      if (["reverse","refund"].includes(row.kind)) row.originalId = values.reference;
      const next = [...events,row];
      const preview = calculate(next);
      result = preview;
      events = next;
      values.principal = values.interest = values.fee = values.reference = "";
      message = "added";
      offset = 0;
      render();
      status.tabIndex = -1;
      status.focus();
    } catch (error) {
      message = Object.hasOwn(copy[language],error.message) ? error.message : "error";
      status.textContent = copy[language][message];
    }
  });

  return {
    open(next,localDate) {
      book = next;
      today = localDate;
      panel.hidden = !enabled();
      panel.open = false;
      reset();
      render();
    },
    render() { if (language!==locale()) render(); },
  };
}
