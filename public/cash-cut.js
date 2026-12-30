import { apiFetch as fetch } from "./diagnostic-log.js";
import { buildTablePdf, buildTableXlsx, decimalAmount, save } from "./report-export.js";

const strings = {
  es: {
    manual: "Conteo manual", appliedCredit: "Saldo aplicado", visitCounts: "Atenciones con detalle", free: "Sin costo", prepaid: "Pagadas antes", paid: "Pagadas vigentes",
    control: "Control incluido", staff: "Personal", family: "Familiares", courtesy: "Cortesía", authorized: "Autorización",
    detailed: "Total con detalle", checkCount: "Revisar conteo", changeNet: "Cambio neto incluido en efectivo",
    separate: "El conteo manual y el total con detalle son dos formas de revisar las mismas atenciones. No los sumes.",
    collections: "Cobros y gastos del diario con sus reversos", shift: "Cierre de turno de una sola caja",
    receipts: "Cobros", expenses: "Gastos", unknownMethod: "Sin método", genericCard: "Tarjeta sin tipo",
    explanation: "La tabla muestra el cierre guardado. La raya indica que falta el conteo manual opcional. Las atenciones registradas ya se cuentan automáticamente.",
    title: "Reportes de cortes por caja", account: "Caja o profesional", period: "Período",
    daily: "Un día", week: "Esta semana", month: "Este mes", lastMonth: "Mes anterior",
    chooseMonth: "Elegir mes", custom: "Fechas personalizadas", monthLabel: "Mes y año",
    from: "Desde", to: "Hasta", view: "Consultar cortes", pdf: "Descargar PDF", xlsx: "Descargar Excel",
    share: "Compartir PDF", date: "Fecha", attentions: "Atenciones", closure: "Cierre",
    counted: "Contado", difference: "Diferencia", expected: "Esperado", opening: "Apertura",
    cash: "Efectivo neto", internal: "Traslados internos netos", transfer: "Transferencias netas",
    deposit: "Depósitos netos", creditCard: "Tarjeta crédito neta", debitCard: "Tarjeta débito neta",
    legacyCard: "Tarjeta sin especificar neta", other: "Otros netos", currency: "Moneda",
    closed: "Guardado", missing: "Sin cierre", missingAttention: "Sin registro", changed: "Movimientos posteriores",
    incomplete: "Pagos sin clasificar", invalid: "Elige un rango válido de hasta 366 días.",
    empty: "No hay cierres ni atenciones en este rango.", loading: "Consultando…",
    outdated: "Hubo cambios en los registros. Vuelve a consultar el corte antes de descargarlo.",
    error: "No se pudo consultar el corte.", shareError: "No se pudo compartir. Puedes descargar el PDF.",
    project: "Proyecto", generatedAt: "Generado (UTC)", attentionTotal: "Atenciones registradas", partialCount: "Conteo manual parcial",
    shareFallback: "Este navegador o permiso no permite compartir archivos. Se descargó el mismo PDF para compartirlo manualmente.",
    registeredDays: "Días con conteo", closedDays: "Días con cierre", documentedDays: "Días del período",
    exportScope: "Días a exportar", allDays: "Todo el período", onlyClosed: "Solo días con cierre guardado",
    selectedDays: "Días que marque", selectDay: "Incluir", includeDate: "Incluir fecha",
    chosen: "Días incluidos en la exportación", selectedRange: "Selección aplicada",
    sheetDaily: "Detalle diario", sheetSummary: "Resumen", future: "Fecha futura", revision: "Revisión del conteo", attentionAfter: "Actividad registrada después del cierre",
    timeZone: "Zona horaria", flowTotals: "Flujos netos de cierres guardados",
    reference: "Referencia de cierre", closedAt: "Cierre guardado (UTC)",
    methodBreakdown: "Desglose neto por método",
    reversalCount: "Reversos", changedVisits: "Los pagos y sus reversos no coinciden. Vuelve a consultar el corte antes de exportar.",
    service: "Servicio", visitNote: "Nota de atención", noNote: "Sin nota registrada", restricted: "Acceso restringido",
    visit: "Atención", noCharge: "Atenciones sin cobro nuevo", noChargeLabel: "Sin cobro nuevo", confidential: "CONFIDENCIAL",
    discrepancyFilter: "Filtrar descuadres", allCloseDates: "Todas las fechas", mismatchDates: "Fechas con descuadre",
    shortageDates: "Solo faltantes", surplusDates: "Solo sobrantes", shortage: "Faltante", surplus: "Sobrante",
    balanced: "Sin descuadre", reviewDay: "Revisar jornada", clearReview: "Finalizar revisión",
    filterStatus: "El filtro solo cambia lo visible; la selección para exportar no cambia.", visibleDates: "Fechas visibles",
    reviewing: "Revisando jornada",
    itemizedCount: "Atenciones con pago detallado", attendanceDetails: "Detalle de atenciones pagadas",
    visitRef: "Referencia de operación", visitAmount: "Importe neto", visitState: "Estado", reversed: "Reversado",
    discarded:"Descartada · pago conservado", deferred:"Reprogramada · pago conservado", visitActive: "Vigente", visitReversal: "Reverso de atención", originalRef: "Operación original",
    visitKind: "Tipo", visitRecorded: "Registrado (UTC)", methodsLabel: "Pagos", sheetAttendances: "Atenciones",
    sheetCashDetails: "Atenciones y finanzas",
    paymentCash: "Efectivo", paymentTransfer: "Transferencia", paymentDeposit: "Depósito bancario",
    paymentCreditCard: "Tarjeta de crédito", paymentDebitCard: "Tarjeta de débito", paymentOther: "Otro",
    financeDetails: "Movimientos de financiamiento", financeMovement: "Movimiento financiero", financeAmount: "Importe neto",
    financeDisbursement: "Desembolso", financePayment: "Pago", financeActive: "Vigente", financeReversed: "Reversado",
    attendanceLimit: "Un solo día supera 5.000 atenciones. No se generó un corte parcial.",
    financeLimit: "Un solo día supera 5.000 movimientos financieros. No se generó un corte parcial.",
  },
  en: {
    manual: "Manual count", appliedCredit: "Applied credit", visitCounts: "Itemized visits", free: "Free visits", prepaid: "Paid earlier", paid: "Active paid visits",
    control: "Included follow-up", staff: "Staff", family: "Family", courtesy: "Courtesy", authorized: "Authorized",
    detailed: "Itemized total", checkCount: "Check visit count", changeNet: "Net change included in cash",
    separate: "The manual count and itemized total describe the same visits. Do not add them together.",
    collections: "Journal receipts and expenses after reversals", shift: "Single-account shift close",
    receipts: "Receipts", expenses: "Expenses", unknownMethod: "Unspecified", genericCard: "Card (unspecified type)",
    explanation: "The table shows the saved close. A dash means the optional manual count is missing. Recorded visits are counted automatically.",
    title: "Cash close reports", account: "Cash account or professional", period: "Period",
    daily: "One day", week: "This week", month: "This month", lastMonth: "Last month",
    chooseMonth: "Choose month", custom: "Custom dates", monthLabel: "Month and year",
    from: "From", to: "Through", view: "View closes", pdf: "Download PDF", xlsx: "Download Excel",
    share: "Share PDF", date: "Date", attentions: "Visits", closure: "Close",
    counted: "Counted", difference: "Difference", expected: "Expected", opening: "Opening",
    cash: "Net cash", internal: "Net internal transfers", transfer: "Net bank transfers",
    deposit: "Net bank deposits", creditCard: "Net credit cards", debitCard: "Net debit cards",
    legacyCard: "Net unspecified cards", other: "Net other", currency: "Currency",
    closed: "Saved", missing: "No close", missingAttention: "Unrecorded", changed: "Later transactions",
    incomplete: "Unclassified payments", invalid: "Choose a valid range of up to 366 days.",
    empty: "There are no closes or visits for this range.", loading: "Loading…",
    outdated: "Records have changed. Run the report again before downloading.",
    error: "Could not load the cash close report.", shareError: "Could not share. You can download the PDF.",
    project: "Project", generatedAt: "Generated (UTC)", attentionTotal: "Recorded visits", partialCount: "Partial manual count",
    shareFallback: "This browser or permission cannot share files. The same PDF was downloaded so you can share it manually.",
    registeredDays: "Days with visit counts", closedDays: "Days with closes", documentedDays: "Days in period",
    exportScope: "Days to export", allDays: "Entire period", onlyClosed: "Only days with saved closes",
    selectedDays: "Days I select", selectDay: "Include", includeDate: "Include date",
    chosen: "Days included in the export", selectedRange: "Selected days",
    sheetDaily: "Daily detail", sheetSummary: "Summary", future: "Future date", revision: "Visit count revision", attentionAfter: "Visit activity recorded after close",
    timeZone: "Time zone", flowTotals: "Net flows from saved closes",
    reference: "Close reference", closedAt: "Close saved (UTC)",
    methodBreakdown: "Net breakdown by method",
    reversalCount: "Reversals", changedVisits: "Payments and reversals do not match. Reload the cash close report before exporting.",
    service: "Service", visitNote: "Visit note", noNote: "No note recorded", restricted: "Restricted access",
    visit: "Visit", noCharge: "Visits without a new payment", noChargeLabel: "No new payment", confidential: "CONFIDENTIAL",
    discrepancyFilter: "Filter discrepancies", allCloseDates: "All dates", mismatchDates: "Dates with a discrepancy",
    shortageDates: "Shortages only", surplusDates: "Surpluses only", shortage: "Shortage", surplus: "Surplus",
    balanced: "Balanced", reviewDay: "Review day", clearReview: "Finish review",
    filterStatus: "This filter only changes what's visible; the export selection stays unchanged.", visibleDates: "Visible dates",
    reviewing: "Reviewing day",
    itemizedCount: "Visits with itemized payments", attendanceDetails: "Paid visit details",
    visitRef: "Transaction reference", visitAmount: "Net amount", visitState: "State", reversed: "Reversed",
    discarded:"Dismissed · payment retained", deferred:"Rescheduled · payment retained", visitActive: "Active", visitReversal: "Visit reversal", originalRef: "Original transaction",
    visitKind: "Type", visitRecorded: "Recorded (UTC)", methodsLabel: "Payments", sheetAttendances: "Visits",
    sheetCashDetails: "Visits and finance",
    paymentCash: "Cash", paymentTransfer: "Transfer", paymentDeposit: "Bank deposit",
    paymentCreditCard: "Credit card", paymentDebitCard: "Debit card", paymentOther: "Other",
    financeDetails: "Financing movements", financeMovement: "Financing movement", financeAmount: "Net amount",
    financeDisbursement: "Disbursement", financePayment: "Payment", financeActive: "Active", financeReversed: "Reversed",
    attendanceLimit: "One day exceeds 5,000 itemized visits. No partial report was generated.",
    financeLimit: "One day exceeds 5,000 financing movements. No partial report was generated.",
  },
};

const dayMs = 86_400_000;
const iso = value => new Date(value).toISOString().slice(0, 10);
const monthEnd = month => {
  const start = new Date(month + "-01T00:00:00Z");
  start.setUTCMonth(start.getUTCMonth() + 1);
  return iso(start.getTime() - dayMs);
};
const flows = ["cash", "internal", "transfer", "deposit", "creditCard", "debitCard", "legacyCard", "other"];
const amounts = ["opening", "cash", "internal", "expected", "counted", "difference", ...flows.slice(2)];
const paymentLabels = {credit_applied:"appliedCredit", cash: "paymentCash", transfer: "paymentTransfer", deposit: "paymentDeposit",
  credit_card: "paymentCreditCard", debit_card: "paymentDebitCard", other: "paymentOther"};
const paymentName = (method, words) => words[paymentLabels[method]] ?? method;
const financeOperation = (operation, words) => operation === "disbursement" ? words.financeDisbursement : words.financePayment;


const freeReasons = ["control", "staff", "family", "courtesy", "authorized"];
const visitMeasures = ["detailed", "paid", "free", "prepaid"];
const hasExceptions = row => row.free || row.prepaid || row.deferred;

// The manual count already includes courtesy and prepaid visits. Compare it
// with the itemized records instead of adding it. Refunds stay in the audit
// trail but neither the reversal nor its original is an active payment.
function visitTotals(days, words) {
  if (!days.some(hasExceptions)) return [];
  return visitMeasures.map(key => [words[key], String(days.reduce((sum, day) => sum + day[key], 0))]);
}

function visitBreakdown(day, words) {
  if (!hasExceptions(day)) return [];
  const values = keys => keys.map(key => words[key] + ": " + day[key]);
  return [values(visitMeasures), values(freeReasons.filter(key => day[key])),
    ...(day.attentions != null && day.attentions !== day.detailed ? [[words.checkCount]] : [])]
    .filter(line => line.length);
}

function withCalendar(report) {
  const byDate = new Map(report.days.map(item => [item.date, item]));
  const deferredDates = new Set(), paidByDate = new Map();
  for (const item of report.attendances ?? []) {
    if (!item.isDeferred && !item.isReversal && !item.isReversed) paidByDate.set(item.date, (paidByDate.get(item.date) ?? 0) + 1);
    if (item.isDeferred) deferredDates.add(item.date);
  }
  const days = [];
  for (let time = Date.parse(report.from); time <= Date.parse(report.to); time += dayMs) {
    const date = iso(time);
    const row = byDate.get(date) ?? {date, attentions: null, future: date > report.today};
    const paid = paidByDate.get(date) ?? 0;
    const prepaid = row.freeVisits?.prepaid ?? 0;
    const reasons = Object.fromEntries(freeReasons.map(key => [key, row.freeVisits?.[key] ?? 0]));
    const free = Object.values(reasons).reduce((sum, count) => sum + count, 0);
    days.push({ ...row, ...reasons, paid, prepaid, free, detailed: paid + prepaid + free,
      deferred: deferredDates.has(date), itemizedAttentions: paid });
  }
  return days;
}

export function cashCutVisitTotals(report, language) {
  return visitTotals(withCalendar(report), strings[language]);
}

function auditStatus(row, words) {
  if (!row.closureId) return row.future ? words.future : words.missing;
  return [words.closed, row.incomplete ? words.incomplete : "", row.changed ? words.changed : "", row.attentionAfterClose ? words.attentionAfter : ""].filter(Boolean).join(" · ");
}

function amount(value, currency) {
  if (value === null || value === undefined) return "";
  try { return decimalAmount(value, currency); }
  catch { return value + " [minor]"; }
}

function manualCount(days, words) {
  const recorded = days.filter(day => day.attentions != null);
  const label = days.some(hasExceptions) ? words.manual : words.attentionTotal;
  if (!recorded.length) return [label, words.missingAttention];
  const partial = days.some(day => day.attentions == null && !day.future);
  return [partial ? words.partialCount : label,
    String(recorded.reduce((total, day) => total + day.attentions, 0))];
}

function coverage(days, words, periodDays = days.length) {
  return [
    ...visitTotals(days, words),
    manualCount(days, words),
    [words.itemizedCount, String(days.reduce((total, day) => total + (day.itemizedAttentions ?? 0), 0))],
    [words.registeredDays, String(days.filter(day => day.attentions !== null).length)],
    [words.closedDays, String(days.filter(day => day.closureId).length)],
    [words.documentedDays, String(periodDays)],
  ];
}

function metadata(report, days, words, periodDays) {
  return [[words.project, report.project], [words.account, report.account],
    [words.from, report.from, words.to, report.to], [words.timeZone, report.timeZone], [words.generatedAt, report.generatedAt],
    ...coverage(days, words, periodDays)];
}

function netFlows(days, words, numeric) {
  const groups = new Map();
  for (const row of days) {
    if (!row.closureId) continue;
    if (!groups.has(row.currency)) groups.set(row.currency, Object.fromEntries(flows.map(key => [key, 0n])));
    const group = groups.get(row.currency);
    for (const key of flows) group[key] += BigInt(row[key]);
  }
  if (!groups.size) return [];
  const rows = [[], [words.flowTotals]];
  for (const [currency, amounts] of groups) {
    rows.push([words.currency, currency]);
    for (const key of flows) rows.push([words[key], numeric(amount(String(amounts[key]), currency))]);
  }
  return rows;
}

// These are live journal totals, not a substitute for the original closure.
// Keep them separate from the immutable count and never include grant identifiers.
function supervisionGroups(scope, words, selectedDates, numeric) {
  if (!scope) return [];
  const include = row => !selectedDates || selectedDates.has(row.date);
  const money = value => numeric(amount(value, scope.currency));
  const methodLabel = key => key === "unspecified" ? words.unknownMethod :
    key === "card" ? words.genericCard : paymentName(key, words);
  const groups = scope.days.filter(include).map(row => [
    [words.collections, row.date, scope.currency],
    [words.methodsLabel, words.receipts, words.expenses],
    ...row.methods.map(line => [methodLabel(line.method), money(line.incomeMinor), money(line.expenseMinor)]),
    ["Total", money(row.incomeMinor), money(row.expenseMinor)],
  ]);
  for (const shift of scope.shifts.filter(include)) {
    groups.push([[words.shift, shift.date, scope.currency], [words.closedAt, new Date(shift.closedAt).toISOString()],
      ...amounts.filter(key => key !== "internal").map(key => [words[key], money(shift[key])]),
      ...(shift.incomplete ? [[words.incomplete, String(shift.incomplete)]] : []),
      ...(shift.changed ? [[words.changed]] : [])]);
  }
  return groups;
}

// One row per visit, even when a receipt is split across several methods.
// A reversal never pulls a note from a date outside the selection.
function byVisitTime(a,b) {
  return a.date.localeCompare(b.date) || a.recordedAt - b.recordedAt;
}

function visitDetails(report, attendances, days, words) {
  const included=new Map(days.map(day=>[day.date,day]));
  const byId=new Map(), free=[];
  const clean=note=>note.replace(/[\r\n\t]+/g," ").trim()||words.noNote;
  for(const item of report?.visitNotes??[]){
    const day=included.get(item.date);
    if(!day)continue;
    if(item.kind==="paid")byId.set(item.entryId,item);
    else free.push({date:item.date,recordedAt:item.recordedAt,category:item.category,note:clean(item.note),
      label:item.kind==="prepaid"?words.prepaid:words.free,state:words[item.kind],currency:day.currency,
      signedMinor:"0",payments:[],id:"",noCharge:true});
  }
  const paid=attendances.map(visit=>{
    const detail=byId.get(visit.id);
    const note=visit.isReversal?"":detail?clean(detail.note):report.visitNotes?words.restricted:"";
    return {...visit,label:visit.isReversal?words.visitReversal:words.visit,
      state:visit.isReversal||visit.isReversed?words.reversed:visit.isDiscarded?words.discarded:
        visit.isDeferred?words.deferred:words.visitActive,category:detail?.category??"",note};
  });
  free.sort(byVisitTime);
  return {paid,free};
}

export function buildCashCutFile(report, language, format, selectedDates) {
  const words = strings[language];
  const calendar = withCalendar(report);
  const days = calendar.filter(row => !selectedDates || selectedDates.has(row.date));
  const attendances = (report.attendances ?? []).filter(item => !selectedDates || selectedDates.has(item.date));
  const financeMovements = (report.financeMovements ?? []).filter(item => !selectedDates || selectedDates.has(item.date));
  const attendanceDates = new Set(attendances.map(item => item.date));
  const {paid,free}=visitDetails(report,attendances,days,words);
  const pdfDays = selectedDates ? days : days.filter(row =>
    row.closureId || row.attentions !== null || hasExceptions(row) || row.itemizedAttentions || attendanceDates.has(row.date));
  const numeric = value => /^-?\d+(?:\.\d+)?$/.test(value) ? {decimal: value} : value;
  const rows = metadata(report, days, words, calendar.length);
  if (selectedDates) rows.splice(3, 0, [words.selectedRange, String(days.length)]);
  if (format === "xlsx") {
    const breakdown = days.some(hasExceptions) ? [...visitMeasures, ...freeReasons] : [];
    const showChange = days.some(day => day.changeNet != null);
    for (const row of rows.slice(-5 - (breakdown.length ? visitMeasures.length : 0))) row[1] = numeric(row[1]);
    const header = ["date", breakdown.length ? "manual" : "attentions", "itemizedCount", "revision", "closure", "reference", "closedAt", "currency", ...amounts,
      ...breakdown, ...(showChange ? ["changeNet"] : [])]
      .map(key => words[key]);
    const daily = days.map(row => [
      row.date, row.attentions === null ? words.missingAttention : numeric(String(row.attentions)),
      numeric(String(row.itemizedAttentions)), row.attentionRevision ? numeric(String(row.attentionRevision)) : "", auditStatus(row, words),
      row.closureId ?? "", row.closedAt ? new Date(row.closedAt).toISOString() : "",
      row.currency ?? "", ...amounts.map(key => numeric(amount(row[key], row.currency))),
      ...breakdown.map(key => numeric(String(row[key]))),
      ...(showChange ? [numeric(amount(row.changeNet, row.currency))] : []),
    ]);
    const hasCredit = attendances.some(visit => visit.payments?.some(payment => payment.method === "credit_applied"));
    const visitHeader = [words.date, words.visitKind, words.service, words.visitNote, words.visitAmount,
      words.paymentCash, words.paymentTransfer, words.paymentDeposit, words.paymentCreditCard, words.paymentDebitCard,
      words.paymentOther, words.visitState, words.visitRecorded, ...(hasCredit ? [words.appliedCredit] : []), words.visitRef, words.originalRef];
    const paymentTotal = (visit, method) => {
      const total = (visit.payments ?? []).filter(payment => payment.method === method)
        .reduce((sum, payment) => sum + BigInt(payment.signedMinor ?? payment.amountMinor), 0n);
      return numeric(amount(total.toString(), visit.currency));
    };
    const visitRows = [...paid,...free].sort(byVisitTime)
      .map(visit => [visit.date, visit.label, visit.category, visit.note, numeric(amount(visit.signedMinor, visit.currency)),
      paymentTotal(visit, "cash"), paymentTotal(visit, "transfer"), paymentTotal(visit, "deposit"),
      paymentTotal(visit, "credit_card"), paymentTotal(visit, "debit_card"), paymentTotal(visit, "other"),
      visit.state, new Date(visit.recordedAt).toISOString(), ...(hasCredit ? [paymentTotal(visit,"credit_applied")] : []),
      visit.id, visit.isReversal ? visit.originalId : ""]);
    const financeRows = financeMovements.map(movement => [movement.date, financeOperation(movement.operation, words),
      "", "", numeric(amount(movement.signedMinor, movement.currency)),
      ...["cash", "transfer", "deposit", "credit_card", "debit_card", "other"].map(method =>
        movement.method === method ? numeric(amount(movement.signedMinor, movement.currency)) : ""),
      movement.isReversal || movement.isReversed ? words.financeReversed : words.financeActive,
      new Date(movement.recordedAt).toISOString(), ...(hasCredit ? [""] : []), movement.id, movement.isReversal ? movement.originalId : ""]);
    return buildTableXlsx([header, ...daily], {
      columns: header.length, widths: [14, 14, 14, 16, 38, 40, 28, 12, ...Array(amounts.length).fill(18), ...breakdown.map(() => 24), 36], name: words.sheetDaily, freeze: true,
      summary: { name: words.sheetSummary, rows: [[words.title], ...rows, ...netFlows(days, words, numeric),
        ...supervisionGroups(report.supervision, words, selectedDates, numeric).flatMap(group => [[], ...group])] },
      details: { name: words.sheetCashDetails, rows: [visitHeader, ...visitRows, ...financeRows],
        widths: [16, 21, 30, 64, 18, 18, 18, 18, 18, 18, 18, 25, 30, ...(hasCredit?[24]:[]), 40, 40] },
    });
  }

  if (days.some(hasExceptions)) rows.push([words.separate]);
  rows.push(...netFlows(days, words, value => value));
  const supervision = supervisionGroups(report.supervision, words, selectedDates, value => value);
  if (!pdfDays.length && !supervision.length) rows.push([words.empty]);
  const singleDay = days.length === 1;
  const groups = pdfDays.map(row => {
    const line = [row.date, (hasExceptions(row) ? words.manual : words.attentions) + ": " + (row.attentions ?? words.missingAttention),
      words.itemizedCount + ": " + row.itemizedAttentions, auditStatus(row, words)];
    const display = key => words[key] + ": " + amount(row[key], row.currency) + " " + row.currency;
    const detail = visitBreakdown(row, words);
    if (row.changeNet != null) detail.push([display("changeNet")]);
    if (!singleDay) {
      if (!row.closureId) return [line, ...detail];
      const methodRows = [];
      for (let offset = 0; offset < flows.length; offset += 2) methodRows.push(flows.slice(offset, offset + 2).map(display));
      return [line, ...detail, [words.reference + ": " + row.closureId,
        words.closedAt + ": " + new Date(row.closedAt).toISOString()],
      ["expected", "counted", "difference"].map(display), [words.methodBreakdown], ...methodRows];
    }
    const group = [[], line, ...detail];
    if (row.attentionRevision) group.push([words.revision, String(row.attentionRevision)]);
    if (!row.closureId) return group;
    group.push([words.reference, row.closureId], [words.closedAt, new Date(row.closedAt).toISOString()]);
    for (let offset = 0; offset < amounts.length; offset += 2) {
      group.push(amounts.slice(offset, offset + 2).map(display));
    }
    return group;
  });
  groups.push(...supervision);
  const time=new Intl.DateTimeFormat(language,{hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZone:report.timeZone||"UTC"});
  const localDate=new Intl.DateTimeFormat("sv-SE",{timeZone:report.timeZone||"UTC"});
  function addVisit(visit,index){
    const label=visit.label+" "+(index+1);
    const payments=visit.payments.map(payment=>paymentName(payment.method,words)+": "+
      amount(payment.signedMinor??payment.amountMinor,visit.currency)+" "+visit.currency).join(" · ");
    const value=amount(visit.signedMinor,visit.currency)+" "+visit.currency;
    const late = localDate.format(visit.recordedAt) !== visit.date;
    const lines=[
      {kind:"group",weights:[27,52,21],cells:[late ? visit.date : visit.date+" · "+time.format(visit.recordedAt),visit.category||label,value]},
      ...(visit.note?[{kind:"plain",weights:[23,77],align:[],cells:[words.visitNote,visit.note]}]:[]),
      {kind:"stripe",weights:[23,77],cells:[words.methodsLabel,payments||words.noChargeLabel]},
      {kind:"plain",weights:[23,77],cells:[words.visitState,visit.state]},
    ];
    if(late)lines.push({kind:"note",weights:[28,72],cells:[words.visitRecorded,new Date(visit.recordedAt).toISOString()]});
    if(visit.id)lines.push({kind:"note",weights:[28,72],cells:[words.visitRef,visit.id]});
    if(visit.isReversal)lines.push({kind:"note",weights:[28,72],cells:[words.originalRef,visit.originalId]});
    // Keep the section heading on the same page as the first visit.
    if(index===0)groups.at(-1).push(...lines);
    else groups.push(lines);
  }
  if(paid.length){
    const reversals=paid.filter(v=>v.isReversal).length;
    const active=paid.filter(v=>!v.isDeferred&&!v.isReversed&&!v.isReversal).length;
    groups.push([{kind:"section",weights:[54,25,21],cells:[words.attendanceDetails+" ("+(paid.length-reversals)+")",
      words.paid+": "+active,words.reversalCount+": "+reversals]}]);
    paid.forEach(addVisit);
  }
  if(free.length){
    groups.push([{kind:"section",cells:[words.noCharge+" ("+free.length+")"]}]);
    free.forEach(addVisit);
  }
  if (financeMovements.length) {
    groups.push([[words.financeDetails + " (" + financeMovements.length + ")"]]);
    for (const movement of financeMovements) {
      groups.push([
        {kind:"group",weights:[18,24,58],cells:[movement.date, financeOperation(movement.operation, words), words.visitRef + ": " + movement.id]},
        ...(movement.isReversal ? [[words.originalRef,movement.originalId]] : []),
        [words.financeAmount + ": " + amount(movement.signedMinor, movement.currency) + " " + movement.currency,
          words.methodsLabel + ": " + paymentName(movement.method, words)],
        [words.visitState + ": " + (movement.isReversal || movement.isReversed ? words.financeReversed : words.financeActive),
          words.visitRecorded + ": " + new Date(movement.recordedAt).toISOString()],
      ]);
    }
  }
  const intro=rows.map(cells=>cells[0]===words.flowTotals?{cells,kind:"section"}:
    cells[0]===words.separate?{cells,kind:"note"}:cells);
  return buildTablePdf(words.title,intro,{repeat:metadata(report,days,words).slice(0,3),groups,badge:words.confidential});
}

// Sharing and downloading intentionally use the exact same document.
export function buildCashCutShareFile(report, language, selectedDates) {
  return buildCashCutFile(report, language, "pdf", selectedDates);
}

export function validateCashCutPart(part, range) {
  const inRange = row => row && typeof row.date === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(row.date) && row.date >= range.from && row.date <= range.to;
  if (part?.from !== range.from || part.to !== range.to ||
      (part.supervision !== undefined && (!part.supervision ||
        !["grantId", "familyId", "bookId", "accountId", "currency"].every(key =>
          typeof part.supervision[key] === "string" && part.supervision[key]) ||
        !Array.isArray(part.supervision.days) || !part.supervision.days.every(row => inRange(row) && Array.isArray(row.methods)) ||
        !Array.isArray(part.supervision.shifts) || !part.supervision.shifts.every(inRange))) ||
      !Array.isArray(part.days) || !part.days.every(row => inRange(row) &&
        (row.freeVisits === undefined || [...freeReasons, "prepaid"].every(key =>
          Number.isSafeInteger(row.freeVisits?.[key]) && row.freeVisits[key] >= 0 && row.freeVisits[key] <= 1_000_000_000)) &&
        (row.changeNet == null || (typeof row.changeNet === "string" && /^-?(0|[1-9][0-9]*)$/.test(row.changeNet)))) ||
      !Array.isArray(part.attendances) || !part.attendances.every(row => inRange(row) && Array.isArray(row.payments)) ||
      !Array.isArray(part.financeMovements) || !part.financeMovements.every(row => inRange(row) &&
        typeof row.id === "string" && typeof row.signedMinor === "string" &&
        (row.operation === "disbursement" || row.operation === "payment") &&
        ["cash", "transfer", "deposit"].includes(row.method) && typeof row.isReversal === "boolean" &&
        typeof row.isReversed === "boolean")) {
    throw new Error("INVALID_REPORT_RESPONSE");
  }
  if(part.visitNotes!==undefined){
    if(!Array.isArray(part.visitNotes)||part.supervision)throw new Error("INVALID_REPORT_RESPONSE");
    const paid=new Map(part.attendances.filter(v=>!v.isReversal).map(v=>[v.id,v]));
    const remaining=new Map(part.days.map(d=>[d.date,{...d.freeVisits}]));
    for(const row of part.visitNotes){
      if(!inRange(row)||typeof row.note!=="string"||typeof row.category!=="string"||
        !Number.isSafeInteger(row.recordedAt))throw new Error("INVALID_REPORT_RESPONSE");
      if(row.kind==="paid"){
        const visit=paid.get(row.entryId);
        if(!visit||visit.date!==row.date||visit.recordedAt!==row.recordedAt)throw new Error("INVALID_REPORT_RESPONSE");
        paid.delete(row.entryId);
      }else{
        const counts=remaining.get(row.date);
        if(row.entryId!==null||![...freeReasons,"prepaid"].includes(row.kind)||!(counts?.[row.kind]>0))
          throw new Error("INVALID_REPORT_RESPONSE");
        counts[row.kind]--;
      }
    }
  }
  return part;
}

// Keep two requests at most in flight, including retries for high-volume days.
export async function loadCashCutRange(from, to, readRange, signal) {
  const first = Date.parse(from);
  const last = Date.parse(to);
  if (!Number.isFinite(first) || !Number.isFinite(last) || first > last ||
      last - first >= 366 * dayMs || iso(first) !== from || iso(last) !== to) {
    throw new Error("INVALID_REPORT_RANGE");
  }
  async function read(start, end) {
    signal.throwIfAborted();
    const range = { from: iso(start), to: iso(end) };
    try {
      return [validateCashCutPart(await readRange(range), range)];
    } catch (error) {
      if (!new Set(["ATTENDANCE_REPORT_LIMIT", "FINANCE_REPORT_LIMIT", "SHIFT_REPORT_LIMIT"]).has(error.code) || start === end) throw error;
      const middle = start + Math.floor((end - start) / (2 * dayMs)) * dayMs;
      const left = await read(start, middle);
      return left.concat(await read(middle + dayMs, end));
    }
  }
  const parts = [];
  const chunk = 14 * dayMs;
  for (let start = first; start <= last; start += 2 * chunk) {
    const batch = [read(start, Math.min(last, start + chunk - dayMs))];
    if (start + chunk <= last) batch.push(read(start + chunk, Math.min(last, start + 2 * chunk - dayMs)));
    parts.push(...(await Promise.all(batch)).flat());
  }
  signal.throwIfAborted();
  const base = parts[0];
  if (parts.some(part => Array.isArray(part.visitNotes)!==Array.isArray(base.visitNotes) || part.account !== base.account || part.project !== base.project ||
      part.timeZone !== base.timeZone || part.today !== base.today ||
      ["grantId", "familyId", "bookId", "accountId", "currency"].some(key =>
        part.supervision?.[key] !== base.supervision?.[key]))) {
    throw new Error("INVALID_REPORT_RESPONSE");
  }
  const days = parts.flatMap(part => part.days);
  const attendances = parts.flatMap(part => part.attendances);
  const financeMovements = parts.flatMap(part => part.financeMovements);
  const byDate = new Map(days.map(day => [day.date, day.currency]));
  const byId = new Map();
  const invalid = () => { throw new Error("INVALID_REPORT_RESPONSE"); };
  if (byDate.size !== days.length || new Set(byDate.values()).size > 1) invalid();
  for (const visit of attendances) {
    if (typeof visit.id !== "string" || !visit.id || byId.has(visit.id) ||
        !visit.currency || byDate.get(visit.date) !== visit.currency ||
        typeof visit.isReversal !== "boolean" || !visit.payments.length) invalid();
    byId.set(visit.id, visit);
    const signed = line => {
      if (typeof line?.amountMinor !== "string" || !/^[1-9][0-9]*$/.test(line.amountMinor) ||
          line.signedMinor !== (visit.isReversal ? "-" : "") + line.amountMinor) invalid();
      return BigInt(line.signedMinor);
    };
    let total = 0n;
    for (const payment of visit.payments) {
      if (!Object.hasOwn(paymentLabels, payment?.method)) invalid();
      total += signed(payment);
    }
    if (total !== signed(visit)) invalid();
  }
  // A reversal may have arrived between two date segments. Never export
  // an active original beside its refund, or two refunds for one payment.
  const reversed = new Set();
  for (const visit of attendances) {
    if (!visit.isReversal) continue;
    const original = byId.get(visit.originalId);
    if (typeof visit.originalId !== "string" || !visit.originalId || visit.isReversed !== true ||
        reversed.has(visit.originalId) || (original && (
      original.isReversal || original.isReversed !== true || original.amountMinor !== visit.amountMinor ||
      original.payments.length !== visit.payments.length ||
      original.payments.some((line, i) => line.method !== visit.payments[i].method ||
        line.amountMinor !== visit.payments[i].amountMinor)
    ))) throw Object.assign(new Error("INCONSISTENT_REVERSAL"), {code:"INCONSISTENT_REVERSAL"});
    // An original outside the reporting period is valid.
    reversed.add(visit.originalId);
  }
  const financeIds = new Set();
  for (const movement of financeMovements) {
    if (typeof movement.id !== "string" || !movement.id || financeIds.has(movement.id) ||
        !movement.currency || byDate.get(movement.date) !== movement.currency ||
        typeof movement.originalId !== "string" || !Number.isFinite(movement.recordedAt)) invalid();
    financeIds.add(movement.id);
    const componentKeys = ["principalMinor", "interestMinor", "feeMinor"];
    const hasComponents = componentKeys.filter(key => Object.hasOwn(movement, key));
    if (typeof movement.signedMinor !== "string" || !/^-?[1-9][0-9]*$/.test(movement.signedMinor) ||
        (hasComponents.length !== 0 && hasComponents.length !== componentKeys.length)) invalid();
    if (hasComponents.length === componentKeys.length) {
      const amounts = componentKeys.map(key => movement[key]);
      if (amounts.some(value => typeof value !== "string" || !/^-?(?:0|[1-9][0-9]*)$/.test(value)) ||
          BigInt(movement.signedMinor) !== BigInt(movement.principalMinor) + BigInt(movement.interestMinor) + BigInt(movement.feeMinor)) invalid();
    }
  }
  const merged = { ...base, from, to, days, attendances, financeMovements };
  if (base.visitNotes) merged.visitNotes=parts.flatMap(part=>part.visitNotes);
  if (base.supervision) merged.supervision = { ...base.supervision,
    days: parts.flatMap(part => part.supervision.days), shifts: parts.flatMap(part => part.supervision.shifts) };
  return merged;
}

export function classifyCashCutDifference(value) {
  if (value === null || value === undefined) return "none";
  if (typeof value !== "string" || !/^-?(?:0|[1-9][0-9]*)$/.test(value)) return "invalid";
  const amountMinor = BigInt(value);
  return amountMinor < 0n ? "shortage" : amountMinor > 0n ? "surplus" : "balanced";
}

export function filterCashCutDays(days, filter) {
  if (filter === "all") return days;
  if (!["mismatch", "shortage", "surplus"].includes(filter)) return [];
  return days.filter(day => {
    if (!day.closureId) return false;
    const kind = classifyCashCutDifference(day.difference);
    return filter === "mismatch" ? kind === "shortage" || kind === "surplus" : kind === filter;
  });
}

// A visit is counted once, while a split payment contributes to each method.
// A retained payment still affects receipts even when the visit was deferred.
// An applied credit settles a charge with money already received.
export function cutReceiptTotals(visits) {
  const methods = new Map();
  let net = 0n, credit = 0n;
  for (const visit of visits) {
    for (const line of visit.payments) {
      const value = BigInt(line.signedMinor);
      if (line.method === "credit_applied") credit += value;
      else {
        methods.set(line.method, (methods.get(line.method) ?? 0n) + value);
        net += value;
      }
    }
  }
  return {methods, net, credit};
}

function part(tag, label, style) {
  const element = document.createElement(tag);
  if (style) element.className = style;
  if (label != null) element.textContent = label;
  return element;
}

function comparison(title, total, rows) {
  const chart = part("div", null, "cut-comparison");
  chart.append(part("h4", title), part("strong", total));
  const absolute = value => value < 0n ? -value : value;
  const peak = rows.reduce((max, row) => absolute(row.value) > max ? absolute(row.value) : max, 0n);
  for (const {label, display, value} of rows) {
    const line = part("div", null, "cut-comparison-row");
    const track = part("div", null, "cut-track");
    track.setAttribute("aria-hidden", "true");
    const bar = part("span");
    // Convert to Number only after scaling the ratio to basis points.
    bar.style.width = (peak ? Number(absolute(value) * 10000n / peak) / 100 : 0) + "%";
    if (value < 0n) line.classList.add("cut-negative");
    track.append(bar);
    line.append(part("span", label), part("b", display), track);
    chart.append(line);
  }
  return chart;
}

function drawOverview(root, words, days, visits, report, scope, canOpen, accountId) {
  root.replaceChildren();
  root.hidden = !report || !report.days.length;
  if (root.hidden) return;
  const es = words === strings.es;
  const caption = part("div", null, "cut-caption");
  caption.append(part("h3", report.account), part("span", scope));
  root.append(caption);
  if (!days.length) {
    root.append(part("p", es ? "La selección no incluye fechas." : "No dates selected."));
    return;
  }
  const {methods, net, credit} = cutReceiptTotals(visits);
  const currency = report.days[0].currency;
  const money = value => decimalAmount(value, currency) + " " + currency;
  const sum = key => days.reduce((n, d) => n + d[key], 0);
  const composition = ["paid", "free", "prepaid"].map(key => ({
    label: words[key], value: BigInt(sum(key)), display: sum(key)
  }));
  const receipts = Array.from(methods, ([method, value]) => ({
    label: paymentName(method, words), value, display: money(value)
  }));
  const charts = part("div", null, "cut-comparisons");
  charts.append(comparison(words.visitCounts, sum("detailed"), composition),
    comparison(es ? "Cobros netos de atenciones" : "Net visit receipts", money(net), receipts));
  root.append(charts);
  if (days.some(day => day.attentions != null && day.attentions !== day.detailed)) {
    root.append(part("p", words.checkCount + " · " + words.separate));
  }
  if (credit) root.append(part("p", words.appliedCredit + " · " + money(credit) +
    (es ? " (sin cobro nuevo)" : " (no new payment)")));
  if (visits.some(v => v.isDeferred || v.isReversal || v.isReversed))
    root.append(part("p", es ? "El neto incluye los pagos conservados y los reversos de estas fechas." :
      "Net receipts include retained payments and reversals dated within this selection."));
  const choices = days.filter(day => day.date <= report.today);
  if (canOpen && choices.length) {
    const actions = part("div", null, "cut-open-book");
    const dates = part("select");
    dates.setAttribute("aria-label", es ? "Día de la libreta" : "Notebook date");
    for (const day of choices.reverse()) dates.add(new Option(day.date, day.date));
    if (choices.length > 1) actions.append(dates);
    const button = part("button", es ? "Abrir libreta del día" : "Open daily notebook");
    button.type = "button";
    button.addEventListener("click", () => document.dispatchEvent(new CustomEvent("open-cash-notebook",
      {detail: {accountId, date: dates.value}})));
    actions.append(button);
    root.append(actions, part("p", es
      ? "Revisa las notas en la libreta. En Excel están en la hoja Atenciones y finanzas."
      : "Check notes in the notebook. In Excel, open the Visits and finance sheet.", "cut-reference"));
  }
}

function showVisitPage(list, visits, words, zone) {
  list.replaceChildren();
  list.parentElement.querySelector(".cut-more")?.remove();
  if (!visits.length) return;
  const clock = new Intl.DateTimeFormat(words === strings.es ? "es" : "en", {
    timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  });
  const size = 10;
  const more = part("button", words === strings.es ? "Ver más atenciones" : "Show more visits");
  more.type = "button";
  let cursor = visits.length;
  function appendPage() {
    const start = cursor;
    while (cursor > 0 && start - cursor < size) {
      const item = visits[--cursor];
      const row = part("li");
      const title = part("div", null, "cut-line");
      const time = Number.isFinite(item.recordedAt) ? " · " + clock.format(item.recordedAt) : "";
      title.append(part("strong", item.date + time), part("b", amount(item.signedMinor, item.currency) + " " + item.currency));
      row.append(title);
      if (item.category) row.append(part("strong", item.category));
      if (item.note) row.append(part("div", words.visitNote + " · " + item.note));
      if (item.noCharge) row.append(part("div", words.noChargeLabel));
      for (const payment of item.payments) row.append(part("div", paymentName(payment.method, words) +
        " · " + amount(payment.signedMinor, item.currency) + " " + item.currency));
      const state = item.isReversal ? words.visitReversal : item.state;
      const ref = item.isReversal ? item.id + " · " + words.originalRef + " " + item.originalId : item.id;
      row.append(part("span", ref ? state + " · " + ref : state, "cut-reference"));
      list.append(row);
    }
    more.hidden = !cursor;
    if (start < visits.length) {
      const next = list.children[visits.length - start];
      next.tabIndex = -1;
      next.focus();
    }
  }
  more.addEventListener("click", appendPage);
  more.className = "cut-more";
  list.after(more);
  appendPage();
}

export function createCashCut(locale) {
  const panel = document.querySelector("#cash-cut");
  const form = document.querySelector("#cash-cut-form");
  const input = form.elements;
  const totals = document.querySelector("#cash-cut-totals");
  const explanation = document.querySelector("#cash-cut-explanation");
  const status = document.querySelector("#cash-cut-status");
  const downloads = document.querySelector("#cash-cut-downloads");
  const privacy = document.createElement("p");
  privacy.id = "cash-cut-privacy";
  downloads.before(privacy);
  const share = document.querySelector("#cash-cut-share");
  const exportScope = document.querySelector("#cash-cut-export-scope");
  const selection = document.querySelector("#cash-cut-selection");
  const checkHeading = document.querySelector("#cash-cut-check-heading");
  const table = document.querySelector("#cash-cut-table");
  const body = document.querySelector("#cash-cut-days");
  const dayControls = document.querySelector("#cash-cut-day-controls");
  const dayFilter = document.querySelector("#cash-cut-day-filter");
  const filterStatus = document.querySelector("#cash-cut-filter-status");
  const reviewStatus = document.querySelector("#cash-cut-review-status");
  const reviewClear = document.querySelector("#cash-cut-review-clear");
  const attendancePanel = document.querySelector("#cash-cut-attendance-panel");
  const attendanceList = document.querySelector("#cash-cut-attendances");
  const countsPanel = document.createElement("details");
  countsPanel.id = "cash-cut-visit-counts";
  const countsTitle = document.createElement("summary");
  const countsHelp = document.createElement("p");
  const countsList = document.createElement("ul");
  countsPanel.append(countsTitle, countsHelp, countsList);
  const overview = part("section");
  overview.id = "cash-cut-overview";
  totals.before(overview, attendancePanel, countsPanel);
  const financePanel = document.createElement("details");
  financePanel.id = "cash-cut-finance-panel";
  const financeSummary = document.createElement("summary");
  const financeList = document.createElement("ol");
  financePanel.append(financeSummary, financeList);
  table.after(financePanel);
  const chosenAccount = document.createElement("p");
  chosenAccount.id = "cash-cut-chosen-account";
  chosenAccount.setAttribute("role", "status");
  chosenAccount.style.overflowWrap = "anywhere";
  input.account.closest("label").after(chosenAccount);
  input.account.setAttribute("aria-describedby", chosenAccount.id);
  let opened;
  let today;
  let report;
  let message;
  let reviewDate;
  let epoch = 0;
  let pendingRequest;
  const selected = new Set();

  function exportDates() {
    if (!report || exportScope.value === "all") return undefined;
    return exportScope.value === "closed" ? new Set(report.days.filter(row => row.closureId).map(row => row.date)) : selected;
  }

  function renderExportState() {
    const dates = exportDates();
    selection.hidden = dates === undefined;
    selection.textContent = dates ? strings[locale()].chosen + ": " + dates.size : "";
    for (const button of downloads.querySelectorAll("button")) button.disabled = dates?.size === 0;
  }

  function render() {
    const words = strings[locale()];
    const account = input.account;
    if (account.options[0]?.value === "") account.options[0].text = locale() === "es" ? "Elige una caja" : "Choose a cash account";
    chosenAccount.hidden = panel.hidden || !account.value || account.options.length < 2;
    chosenAccount.textContent = chosenAccount.hidden ? "" : words.account + " · " + account.selectedOptions[0].text;

    for (const node of panel.querySelectorAll("[data-cut]")) node.textContent = words[node.dataset.cut];
    status.textContent = words[message] ?? "";
    downloads.hidden = !report;
    privacy.hidden = !report;
    privacy.textContent = locale() === "es"
      ? "El PDF y el Excel contienen información interna, incluidas las notas de atención autorizadas y el cuadre. Compartir PDF envía el mismo informe. Revisa el destinatario."
      : "PDF and Excel contain internal information, including authorized visit notes and reconciliation. Share PDF sends the same report. Check the recipient.";
    downloads.setAttribute("role", "group");
    downloads.setAttribute("aria-label", words.exportScope);
    table.setAttribute("role", "region");
    table.setAttribute("aria-label", words.title);
    table.tabIndex = 0;
    share.setAttribute("aria-describedby", "cash-cut-privacy");
    explanation.hidden = !report?.days.length;
    const manual = Boolean(report) && exportScope.value === "selected";
    checkHeading.hidden = !manual;
    table.hidden = !manual && !report?.days.length;
    const days = report ? withCalendar(report) : [];
    const visibleDays = filterCashCutDays(days, dayFilter.value);
    dayControls.hidden = !report?.days.length;
    filterStatus.textContent = report ? words.visibleDates + ": " + visibleDays.length + "/" + days.length + ". " + words.filterStatus : "";
    reviewStatus.hidden = !reviewDate;
    reviewStatus.textContent = reviewDate ? words.reviewing + ": " + reviewDate : "";
    reviewClear.hidden = !reviewDate;
    function renderDetails() {
      const detailDates = reviewDate ? new Set([reviewDate]) : exportDates();
      const extraDays = days.filter(day => (hasExceptions(day) || day.changeNet != null) &&
        (!detailDates || detailDates.has(day.date)));
      countsPanel.hidden = !extraDays.length;
      countsTitle.textContent = [extraDays.some(hasExceptions) && words.visitCounts,
        extraDays.some(day => day.changeNet != null) && words.changeNet].filter(Boolean).join(" · ");
      countsHelp.textContent = extraDays.some(hasExceptions) ? words.separate : "";
      countsList.replaceChildren(...extraDays.map(day => {
        const row = document.createElement("li");
        const lines = visitBreakdown(day, words).flat();
        if (day.changeNet != null) lines.push(words.changeNet + ": " + amount(day.changeNet,day.currency) + " " + day.currency);
        row.textContent = [day.date, ...lines].join(" · ");
        return row;
      }));
      const visibleAttendances = (report?.attendances ?? []).filter(item => !detailDates || detailDates.has(item.date));
      const selectedDays = days.filter(day => !detailDates || detailDates.has(day.date));
      const {paid,free} = visitDetails(report,visibleAttendances,selectedDays,words);
      const visits = free.length ? [...paid,...free].sort(byVisitTime) : paid;
      attendancePanel.hidden = !visits.length;
      attendancePanel.querySelector("summary").textContent = (free.length ? words.visitCounts : words.attendanceDetails) +
        (reviewDate ? " · " + reviewDate : "");
      const scope = reviewDate || (detailDates ? words.selectedRange + " · " + selectedDays.length :
        report?.from === report?.to ? report?.from : report.from + " – " + report.to);
      drawOverview(overview, words, selectedDays, visibleAttendances, report, scope,
        opened?.kind === "project" && ["owner", "administrator", "cashier"].includes(opened.role), account.value);
      showVisitPage(attendanceList, visits, words, report?.timeZone);
      const visibleFinance = (report?.financeMovements ?? []).filter(item => !detailDates || detailDates.has(item.date));
      financePanel.hidden = !visibleFinance.length;
      financeSummary.textContent = words.financeDetails + (reviewDate ? " · " + reviewDate : "");
      financeList.replaceChildren(...visibleFinance.map(item => {
        const row = document.createElement("li");
        row.textContent = [item.date, financeOperation(item.operation, words), item.id,
          amount(item.signedMinor, item.currency) + " " + item.currency, paymentName(item.method, words),
          item.isReversal || item.isReversed ? words.financeReversed : words.financeActive].join(" · ");
        return row;
      }));
    }
    renderDetails();
    // Never label a missing optional manual tally as an unrecorded visit.
    const stats = [words.closedDays + " · " + days.filter(day => day.closureId).length + "/" + days.length];
    if (days.some(day => day.attentions != null)) {
      stats.push(manualCount(days, {...words, attentionTotal:words.manual}).join(" · "));
    }
    totals.textContent = report ? stats.join(" · ") : "";
    const heading = table.querySelector('[data-cut="attentions"]');
    if (heading) heading.textContent = words.manual;
    const recorded = table.querySelector('[data-cut="itemizedCount"]');
    if (recorded) recorded.textContent = words.visitCounts;
    body.replaceChildren(...visibleDays.map(row => {
      const tr = document.createElement("tr");
      if (reviewDate === row.date) tr.dataset.reviewing = "true";
      if (manual) {
        const select = document.createElement("td");
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.checked = selected.has(row.date);
        checkbox.setAttribute("aria-label", words.includeDate + " " + row.date);
        checkbox.addEventListener("change", () => {
          if (checkbox.checked) selected.add(row.date);
          else selected.delete(row.date);
          renderExportState();
          renderDetails();
        });
        const label = document.createElement("label");
        label.className = "cut-date-choice";
        label.append(checkbox);
        select.append(label);
        tr.append(select);
      }
      const differenceKind = classifyCashCutDifference(row.difference);
      const differenceText = row.closureId && differenceKind !== "invalid" && differenceKind !== "none"
        ? words[differenceKind] + ": " + amount(row.difference, row.currency) : "";
      for (const value of [row.date, row.attentions ?? "—", row.detailed,
        auditStatus(row, words), amount(row.expected, row.currency), amount(row.counted, row.currency), differenceText]) {
        const cell = document.createElement("td");
        cell.textContent = value;
        tr.append(cell);
      }
      const action = document.createElement("td");
      const review = document.createElement("button");
      review.type = "button";
      review.textContent = words.reviewDay;
      review.setAttribute("aria-label", words.reviewDay + " " + row.date);
      review.setAttribute("aria-pressed", String(reviewDate === row.date));
      review.dataset.reviewDate = row.date;
      review.addEventListener("click", () => {
        reviewDate = row.date;
        render();
        countsPanel.open = !countsPanel.hidden;
        attendancePanel.open = !attendancePanel.hidden;
        financePanel.open = !financePanel.hidden;
        body.querySelector("button[data-review-date=\"" + row.date + "\"]")?.focus();
      });
      action.append(review);
      tr.append(action);
      return tr;
    }));
    renderExportState();
  }

  function invalidate() {
    ++epoch;
    pendingRequest?.abort();
    pendingRequest = undefined;
    exportScope.value = "all";
    selected.clear();
    reviewDate = undefined;
    dayFilter.value = "all";
    report = undefined;
    message = undefined;
  }
  function setDates() {
    const period = input.period.value;
    input.month.placeholder = locale() === "es" ? "AAAA-MM" : "YYYY-MM";
    document.querySelector("#cash-cut-month").hidden = period !== "chooseMonth";
    document.querySelector("#cash-cut-to").hidden = period === "daily";
    input.to.required = period !== "daily";
    input.month.required = period === "chooseMonth";
    const editable = ["daily", "custom"].includes(period);
    input.from.readOnly = !editable;
    input.to.readOnly = period !== "custom";
    if (period === "week") {
      const date = new Date(today + "T00:00:00Z");
      input.from.value = iso(date.getTime() - ((date.getUTCDay() + 6) % 7) * dayMs);
      input.to.value = today;
    } else if (["month", "lastMonth", "chooseMonth"].includes(period)) {
      const month = period === "lastMonth" ? iso(Date.parse(today.slice(0, 7) + "-01") - dayMs).slice(0, 7) :
        period === "month" ? today.slice(0, 7) : input.month.value;
      const validMonth = /^[0-9]{4}-(0[1-9]|1[0-2])$/.test(month);
      input.from.value = validMonth ? month + "-01" : "";
      input.to.value = validMonth ? monthEnd(month) : "";
    }
  }

  async function load() {
    invalidate();
    if (!opened || panel.hidden || !input.account.value) return;
    const request = epoch;
    const from = input.from.value;
    const to = input.period.value === "daily" ? from : input.to.value;
    if (!from || !to || from > to || Date.parse(to) - Date.parse(from) >= 366 * dayMs) {
      message = "invalid";
      render();
      return;
    }
    message = "loading";
    render();
    const controller = new AbortController();
    pendingRequest = controller;
    const path = "/api/v1/books/" + encodeURIComponent(opened.id) + "/cash-cut-report?";
    const scope = {familyId: opened.familyId, accountId: input.account.value, includeNotes:"1"};
    async function readRange(range) {
      const query = new URLSearchParams({ ...scope, ...range });
      const response = await fetch(path + query, { signal: controller.signal });
      if (!response.ok) {
        const detail = await response.json().catch(() => ({}));
        const failure = new Error(detail.code ?? "REPORT_FAILED");
        failure.code = detail.code;
        throw failure;
      }
      return response.json();
    }
    try {
      const result = await loadCashCutRange(from, to, readRange, controller.signal);
      if (request !== epoch) return;
      report = result;
      attendancePanel.open = true;
      message = report.days.length ? undefined : "empty";
    } catch (error) {
      controller.abort();
      if (request === epoch) message = error.code === "ATTENDANCE_REPORT_LIMIT" ? "attendanceLimit" :
        error.code === "FINANCE_REPORT_LIMIT" ? "financeLimit" :
        error.code === "INCONSISTENT_REVERSAL" ? "changedVisits" : "error";
    } finally {
      if (request === epoch) {
        pendingRequest = undefined;
        render();
      }
    }
  }

  function filename(current, extension) {
    const account = current.account.normalize("NFKD").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 42);
    const suffix = exportScope.value === "closed" ? "cerrados" : exportScope.value === "selected" ? "seleccion" : "";
    return ["corte", account || "caja", current.from, current.to, suffix].filter(Boolean).join("-") + "." + extension;
  }

  exportScope.addEventListener("change", render);
  dayFilter.addEventListener("change", render);
  reviewClear.addEventListener("click", () => {
    const previous = reviewDate;
    reviewDate = undefined;
    render();
    const origin = Array.from(body.querySelectorAll("[data-review-date]")).find(button => button.dataset.reviewDate === previous);
    (origin ?? dayFilter).focus();
  });
  for (const button of downloads.querySelectorAll("[data-cut-format]")) {
    button.addEventListener("click", () => {
      if (report) save(buildCashCutFile(report, locale(), button.dataset.cutFormat, exportDates()), filename(report, button.dataset.cutFormat));
    });
  }
  share.addEventListener("click", async () => {
    if (!report) return;
    const current = report;
    message = undefined;
    status.textContent = "";
    const dates = exportDates();
    if (dates?.size === 0) return;
    const chosen = dates && [...dates].sort().join(",");
    const pdfName = filename(current,"pdf");
    let pdf, file;
    try {
      pdf = buildCashCutShareFile(current, locale(), dates);
    } catch {
      message = "shareError";
      render();
      return;
    }
    let canShareFile = false;
    try {
      file = new File([pdf], pdfName, {type: "application/pdf"});
      canShareFile = typeof navigator.share === "function" && typeof navigator.canShare === "function" &&
        navigator.canShare({files: [file]});
    } catch { /* Unsupported file types use the accessible download fallback. */ }
    const downloadFallback = () => {
      const now = exportDates();
      if (report !== current || chosen !== (now && [...now].sort().join(","))) return;
      save(pdf, pdfName);
      message = "shareFallback";
      render();
    };
    if (!canShareFile) {
      downloadFallback();
      return;
    }
    try {
      await navigator.share({files: [file]});
    } catch (error) {
      if (error?.name === "AbortError") return;
      if (error?.name === "NotAllowedError" || error?.name === "TypeError") downloadFallback();
      else if (report === current) { message = "shareError"; render(); }
    }
  });
  form.addEventListener("input", () => {
    invalidate();
    setDates();
    render();
  });
  form.addEventListener("submit", event => { event.preventDefault(); void load(); });
  return {
    render,
    changed() {
      if (!report && !pendingRequest) return;
      invalidate();
      message = "outdated";
      render();
    },
    open(book, cash = [], date) {
      invalidate();
      opened = book;
      today = date;
      panel.open = false;
      panel.hidden = !date || !cash.length || !["owner", "administrator", "cashier"].includes(book?.role);
      form.reset();
      input.account.replaceChildren(...cash.map(account => new Option(account.name, account.id)));
      if (opened?.role === "cashier" && cash.length > 1) {
        input.account.prepend(new Option("", "", true, true));
      }
      if (date) {
        input.from.value = input.to.value = date;
        input.month.value = date.slice(0, 7);
        setDates();
      }
      render();
    },
    show(accountId, date) {
      if (!opened || panel.hidden || !Array.from(input.account.options).some(option => option.value === accountId)) return;
      input.period.value = "daily";
      input.account.value = accountId;
      input.from.value = date;
      setDates();
      panel.open = true;
      panel.querySelector("summary").focus();
      void load();
    },
  };
}
