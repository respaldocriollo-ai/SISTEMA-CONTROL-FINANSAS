import { apiFetch as fetch } from "./diagnostic-log.js";
const words = {
  es:{
    simulate:"Simular una reserva adicional",reserve:"Importe que quieres dejar intacto",
    percentage:"Porcentaje de cobros que esperas recibir",collected:"Cobros simulados",margin:"Margen tras pagos y reserva",
    deficit:"Faltante para pagos y reserva",reset:"Restablecer simulación",
    caution:"Esta simulación no mueve dinero. Un cobro puede llegar después del vencimiento. La reserva se suma a lo que ya apartaste en metas.",
    invalid:"Introduce un importe no negativo con los decimales de la moneda, sin separadores de miles.",
    title:"Capacidad de pago", horizon:"Días desde mañana", refresh:"Actualizar", loading:"Revisando saldos y vencimientos…",
    retry:"Reintentar", error:"No se pudo verificar el informe. Intenta actualizarlo.", updated:"Informe de vencimientos actualizado.",
    today:"Hoy", through:"Hasta", overdue:"Vencido", upcoming:"Desde mañana", payable:"Por pagar", receivable:"Por cobrar",
    loan:"Préstamos", card:"Tarjetas", forecasts:"Previsiones incluidas en el total. Confirma los saldos con la entidad.",
    balance:"Saldo contable", reserved:"Reservado para metas e inversiones", archived:"En cuentas archivadas sin meta",
    available:"Saldo disponible", after:"Saldo tras los pagos", short:"Faltante para cubrir los pagos",
    negative:"Saldo disponible negativo", exact:"Los pagos agotan el saldo", covered:"Los pagos registrados están cubiertos",
    empty:"Sin pagos pendientes en este plazo", missing:"Datos insuficientes para evaluar la capacidad de pago.",
    missingHelp:"Aún no hay movimientos de caja. Registra los saldos antes de interpretar la proyección.",
    overdueWarning:"Hay pagos vencidos. Revisa las fechas antes de asumir nuevos compromisos.",
    method:"El disponible descuenta los saldos positivos de metas, inversiones y otras cuentas archivadas. Mantiene todos los saldos negativos.",
    projection:"Se restan del disponible los pagos vencidos, los de hoy y los del plazo elegido. No se anticipan cobros ni ingresos futuros.",
    scenario:"Si además se cobra todo lo pendiente en el plazo", pending:"Los cobros pendientes no son dinero disponible.",
    navigate:"Revisar obligaciones", count:"Obligaciones", postings:"Líneas de caja registradas",
  },
  en:{
    simulate:"Simulate an additional reserve",reserve:"Amount to keep untouched",
    percentage:"Share of receivables you expect to collect",collected:"Simulated collections",margin:"Margin after payments and reserve",
    deficit:"Shortfall for payments and reserve",reset:"Reset simulation",
    caution:"This simulation does not move money. Collections may arrive after payments are due. The reserve is in addition to existing goals.",
    invalid:"Enter a nonnegative amount using the currency’s decimal places and no grouping separators.",
    title:"Payment capacity", horizon:"Days starting tomorrow", refresh:"Refresh", loading:"Checking balances and due dates…",
    retry:"Retry", error:"Could not verify this report. Try refreshing it.", updated:"Due date report updated.",
    today:"Today", through:"Through", overdue:"Overdue", upcoming:"Starting tomorrow", payable:"Payables", receivable:"Receivables",
    loan:"Loans", card:"Cards", forecasts:"Forecasts included in the total. Check balances with the provider.",
    balance:"Book balance", reserved:"Reserved for goals and investments", archived:"In archived accounts without a goal",
    available:"Available balance", after:"Balance after payments", short:"Payment shortfall",
    negative:"Negative available balance", exact:"Payments use the full balance", covered:"Recorded payments are covered",
    empty:"No payments due in this period", missing:"Insufficient data to assess payment capacity.",
    missingHelp:"There are no cash transactions yet. Record balances before interpreting the projection.",
    overdueWarning:"There are overdue payments. Review due dates before taking on new commitments.",
    method:"Available balance excludes positive balances in goals, investments and other archived accounts. All negative balances are retained.",
    projection:"Overdue payments, those due today and those due in the selected period are deducted. Future collections and income are excluded.",
    scenario:"If all amounts due are also collected in this period", pending:"Outstanding receivables are not available cash.",
    navigate:"Review obligations", count:"Obligations", postings:"Cash posting lines",
  },
};

function requireValid(condition) {
  if (!condition) throw Error("INVALID_OUTLOOK");
}

function amount(value,signed=false) {
  requireValid(typeof value==="string" && /^-?\d+$/.test(value) && (signed || !value.startsWith("-")));
  return BigInt(value);
}

// Reconcile the server's subtotals before presenting a capacity judgment.
export function analyzeOutlook(data,currency,days) {
  requireValid(data?.currency===currency && data.days===days && [7,30,90].includes(days));
  requireValid(typeof data.today==="string" && /^\d{4}-\d{2}-\d{2}$/.test(data.today));
  const start = Date.parse(data.today);
  requireValid(Number.isFinite(start) && new Date(start).toISOString().slice(0,10)===data.today &&
    new Date(start+days*86400000).toISOString().slice(0,10)===data.through);
  requireValid(Number.isSafeInteger(data.postingCount) && data.postingCount>=0);
  const available = amount(data.availableMinor,true);
  requireValid(amount(data.ledgerMinor,true)-amount(data.reservedMinor)-amount(data.archivedMinor)===available);
  for (const side of [data.payable,data.receivable]) {
    const total = amount(side?.totalMinor);
    requireValid(Number.isSafeInteger(side.count) && side.count>=0 && (side.count===0)===(total===0n));
    requireValid(amount(side.overdueMinor)+amount(side.todayMinor)+amount(side.upcomingMinor)===total);
    requireValid(amount(side.loanMinor)+amount(side.cardMinor)<=total);
  }
  const after = amount(data.afterPaymentsMinor,true);
  const due = amount(data.payable.totalMinor);
  requireValid(available-due===after);
  const state = !data.postingCount ? "missing" : !due ? (available<0n ? "negative" : "empty")
    : after<0n ? "short" : after===0n ? "exact" : "covered";
  return {state,after,ifCollected:after+amount(data.receivable.totalMinor)};
}

function node(tag,text="") {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}

// Rounding down avoids treating a fraction of a minor unit as collected cash.
export function simulateReserve(after, receivables, percent, reserve) {
  requireValid(typeof after==="bigint" && Number.isInteger(percent) && percent>=0 && percent<=100);
  const collected=amount(receivables)*BigInt(percent)/100n;
  return {collected, margin:after+collected-amount(reserve)};
}

export function createOutlook(locale,formatAmount,route,parseAmount) {
  const panel = document.getElementById("outlook");
  const toolbar = node("div"), label = node("label"), title = node("span"), days = node("select");
  toolbar.className = "outlook-controls";
  for (const n of [7,30,90]) days.add(new Option(String(n),String(n)));
  label.append(title,days);
  const reload = node("button"), review = node("button"), status = node("p"), content = node("div");
  reload.type = review.type = "button";
  status.setAttribute("role","status");
  toolbar.append(label,reload);
  panel.append(toolbar,status,content,review);
  let language, message, book, data, result, controller;
  const enabled = () => book && book.role!=="cashier";
  const money = value => formatAmount(String(value),language,book.currency);

  function line(list,key,value) {
    list.append(node("dt",words[language][key]),node("dd",value));
  }

  let reserveText="", percentage=0;
  function scenario() {
    const w=words[language];
    const group=node("fieldset");
    group.className="outlook-scenario";
    const reserve=node("input"), share=node("input");
    reserve.type="text";
    reserve.inputMode="decimal";
    reserve.maxLength=24;
    reserve.placeholder="0";
    reserve.value=reserveText;
    reserve.autocomplete="off";
    const label=node("label",w.reserve+" ("+book.currency+")");
    label.append(reserve);
    const slider=node("label",w.percentage);
    const percent=node("span");
    share.type="range";
    share.min="0";
    share.max="100";
    share.step="1";
    share.value=String(percentage);
    slider.append(percent,share);
    slider.hidden=data.receivable.count===0;
    const reset=node("button",w.reset);
    reset.type="button";
    const status=node("div");
    status.setAttribute("role","status");
    function calculate() {
      reserveText=reserve.value;
      percentage=Number(share.value);
      percent.textContent=percentage+" %";
      share.setAttribute("aria-valuetext",percent.textContent);
      const value=parseAmount(reserveText.trim() || "0",book.currency,true);
      reserve.setAttribute("aria-invalid",String(value===null));
      status.replaceChildren();
      if(value===null) {
        status.append(node("p",w.invalid));
        return;
      }
      const {collected,margin}=simulateReserve(result.after,data.receivable.totalMinor,percentage,value);
      const list=node("dl");
      if(!slider.hidden) line(list,"collected",money(collected));
      line(list,margin<0n?"deficit":"margin",money(margin<0n?-margin:margin));
      status.append(list);
    }
    reserve.addEventListener("input",calculate);
    share.addEventListener("input",calculate);
    reset.addEventListener("click",()=>{
      reserve.value="";
      share.value="0";
      calculate();
      reserve.focus();
    });
    group.append(node("legend",w.simulate),node("p",w.caution),label,slider,status,reset);
    calculate();
    return group;
  }

  function breakdown(key) {
    const w = words[language], row = data[key];
    const card = node("article");
    card.className = "outlook-"+key;
    card.append(node("h4",w[key]),node("strong",money(row.totalMinor)));
    const amounts = node("dl");
    line(amounts,"count",row.count);
    for (const item of ["overdue","today","upcoming"]) line(amounts,item,money(row[item+"Minor"]));
    card.append(amounts);
    if (BigInt(row.loanMinor) || BigInt(row.cardMinor)) {
      const forecasts = node("dl");
      for (const item of ["loan","card"]) {
        if (BigInt(row[item+"Minor"])) line(forecasts,item,money(row[item+"Minor"]));
      }
      card.append(node("p",w.forecasts),forecasts);
    }
    return card;
  }

  function render() {
    language = locale();
    const w = words[language];
    panel.querySelector("summary").textContent = w.title;
    title.textContent = w.horizon;
    reload.textContent = message==="error" ? w.retry : w.refresh;
    reload.setAttribute("aria-disabled",String(message==="loading"));
    status.textContent = w[message] ?? "";
    review.textContent = w.navigate;
    review.hidden = !enabled() || !!document.getElementById("obligations")?.hidden;
    content.setAttribute("aria-busy",String(message==="loading"));
    content.replaceChildren();
    if (!data) return;
    const summary = node("article");
    summary.dataset.capacity = result.state;
    summary.append(node("h4",w[result.state]));
    if (result.state==="missing") summary.append(node("p",w.missingHelp));
    else {
      if (result.state==="short") summary.append(node("strong",money(-result.after)));
      const list = node("dl");
      line(list,"available",money(data.availableMinor));
      line(list,"payable",money(data.payable.totalMinor));
      line(list,"after",money(result.after));
      summary.append(list,node("p",w.projection));
      if (BigInt(data.receivable.totalMinor)>0n) {
        summary.append(node("p",w.scenario+" · "+money(result.ifCollected)),node("p",w.pending));
      }
    }
    if (BigInt(data.payable.overdueMinor)>0n) summary.append(node("strong",w.overdueWarning));
    const range = node("p",w.today+" · "+data.today+" · "+w.through+" "+data.through);
    const grid = node("div");
    grid.className = "outlook-breakdown";
    grid.append(breakdown("payable"),breakdown("receivable"));
    content.append(range,summary,grid);
    if (data.postingCount) {
      const list = node("dl");
      line(list,"postings",data.postingCount);
      line(list,"balance",money(data.ledgerMinor));
      line(list,"reserved",money(data.reservedMinor));
      line(list,"archived",money(data.archivedMinor));
      line(list,"available",money(data.availableMinor));
      const calculation = node("details");
      calculation.append(node("summary",w.available+" · "+money(data.availableMinor)),list,node("p",w.method));
      content.append(calculation,scenario());
    }
  }

  function clear() {
    reserveText="";
    percentage=0;
    controller?.abort();
    controller = data = message = result = undefined;
  }

  async function refresh() {
    clear();
    if (!enabled() || !panel.open) return render();
    const current = controller = new AbortController();
    const period = Number(days.value);
    message = "loading";
    render();
    try {
      const response = await fetch(route("outlook",{days:period}),{signal:current.signal});
      if (!response.ok) throw Error("OUTLOOK_UNAVAILABLE");
      const body = await response.json();
      if (current!==controller) return;
      result = analyzeOutlook(body,book.currency,period);
      data = body;
      message = "updated";
    } catch {
      if (current!==controller) return;
      message = "error";
    }
    controller = undefined;
    render();
  }

  panel.addEventListener("toggle",refresh);
  days.addEventListener("change",refresh);
  reload.addEventListener("click",()=>{ if (!controller) void refresh(); });
  review.addEventListener("click",()=>{
    const obligations = document.getElementById("obligations");
    if (!enabled() || !obligations || obligations.closest("[hidden]")) return;
    const summary = obligations.querySelector("summary");
    if (!obligations.open) summary.click();
    summary.focus({preventScroll:true});
    obligations.scrollIntoView({block:"start"});
  });
  return {
    open(next) {
      clear();
      book = next;
      days.value = "30";
      panel.hidden = !enabled();
      panel.open = false;
      render();
    },
    refresh,
    render() { if (language!==locale()) render(); },
  };
}
