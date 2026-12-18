import { buildTablePdf, buildTableXlsx, decimalAmount, save } from "./report-export.js";

const strings = {
  es: {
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
    error: "No se pudo consultar el corte.", shareError: "No se pudo compartir. Puedes descargar el PDF.",
    project: "Proyecto", generatedAt: "Generado (UTC)", attentionTotal: "Atenciones registradas",
    registeredDays: "Días con conteo", closedDays: "Días con cierre", documentedDays: "Días del período",
    future: "Fecha futura", revision: "Revisión del conteo", attentionAfter: "Conteo registrado después del cierre",
    timeZone: "Zona horaria", flowTotals: "Flujos netos de cierres guardados",
    reference: "Referencia de cierre", closedAt: "Cierre guardado (UTC)",
  },
  en: {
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
    error: "Could not load the cash close report.", shareError: "Could not share. You can download the PDF.",
    project: "Project", generatedAt: "Generated (UTC)", attentionTotal: "Recorded visits",
    registeredDays: "Days with visit counts", closedDays: "Days with closes", documentedDays: "Days in period",
    future: "Future date", revision: "Visit count revision", attentionAfter: "Visit count recorded after close",
    timeZone: "Time zone", flowTotals: "Net flows from saved closes",
    reference: "Close reference", closedAt: "Close saved (UTC)",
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


function withCalendar(report) {
  const byDate = new Map(report.days.map(item => [item.date, item]));
  const days = [];
  for (let time = Date.parse(report.from); time <= Date.parse(report.to); time += dayMs) {
    const date = iso(time);
    days.push(byDate.get(date) ?? {date, attentions: null, future: date > report.today});
  }
  return days;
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

function coverage(days, words) {
  return [
    [words.attentionTotal, String(days.reduce((total, day) => total + (day.attentions ?? 0), 0))],
    [words.registeredDays, String(days.filter(day => day.attentions !== null).length)],
    [words.closedDays, String(days.filter(day => day.closureId).length)],
    [words.documentedDays, String(days.length)],
  ];
}

function metadata(report, days, words) {
  return [[words.project, report.project], [words.account, report.account],
    [words.from, report.from, words.to, report.to], [words.timeZone, report.timeZone], [words.generatedAt, report.generatedAt],
    ...coverage(days, words)];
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

export function buildCashCutFile(report, language, format) {
  const words = strings[language];
  const days = withCalendar(report);
  const numeric = value => /^-?\d+(?:\.\d+)?$/.test(value) ? {decimal: value} : value;
  const rows = metadata(report, days, words);
  if (format === "xlsx") {
    rows.unshift([words.title]);
    for (const row of rows.slice(-4)) row[1] = numeric(row[1]);
    rows.push(...netFlows(days, words, numeric), [], ["date", "attentions", "revision", "closure", "reference", "closedAt", "currency", ...amounts].map(key => words[key]));
    for (const row of days) rows.push([
      row.date, row.attentions === null ? words.missingAttention : numeric(String(row.attentions)),
      row.attentionRevision ? numeric(String(row.attentionRevision)) : "", auditStatus(row, words), row.closureId ?? "", row.closedAt ? new Date(row.closedAt).toISOString() : "",
      row.currency ?? "", ...amounts.map(key => numeric(amount(row[key], row.currency))),
    ]);
    return buildTableXlsx(rows, {columns: 19});
  }

  rows.push(...netFlows(days, words, value => value));
  // A PDF with no records includes the requested period and makes the absence explicit.
  if (!report.days.length) rows.push([words.empty]);
  for (const row of report.days) {
    rows.push([], [row.date, words.attentions + ": " + (row.attentions ?? words.missingAttention), auditStatus(row, words)]);
    if (row.attentionRevision) rows.push([words.revision, String(row.attentionRevision)]);
    if (!row.closureId) continue;
    rows.push([words.reference, row.closureId], [words.closedAt, new Date(row.closedAt).toISOString()]);
    for (let offset = 0; offset < amounts.length; offset += 2) {
      rows.push(amounts.slice(offset, offset + 2).map(key => words[key] + ": " + amount(row[key], row.currency) + " " + row.currency));
    }
  }
  return buildTablePdf(words.title, rows);
}

export function createCashCut(locale) {
  const panel = document.querySelector("#cash-cut");
  const form = document.querySelector("#cash-cut-form");
  const input = form.elements;
  const totals = document.querySelector("#cash-cut-totals");
  const status = document.querySelector("#cash-cut-status");
  const downloads = document.querySelector("#cash-cut-downloads");
  const share = document.querySelector("#cash-cut-share");
  const table = document.querySelector("#cash-cut-table");
  const body = document.querySelector("#cash-cut-days");
  let opened;
  let today;
  let report;
  let message;
  let epoch = 0;

  function render() {
    const words = strings[locale()];
    for (const node of panel.querySelectorAll("[data-cut]")) node.textContent = words[node.dataset.cut];
    status.textContent = words[message] ?? "";
    downloads.hidden = !report;
    share.hidden = typeof navigator.share !== "function" || typeof navigator.canShare !== "function";
    table.hidden = !report?.days.length;
    const days = report ? withCalendar(report) : [];
    totals.textContent = report ? [report.account, ...coverage(days, words).map(([label, value]) => label + ": " + value)].join(" · ") : "";
    body.replaceChildren(...(report?.days ?? []).map(row => {
      const tr = document.createElement("tr");
      for (const value of [row.date, row.attentions ?? words.missingAttention, auditStatus(row, words),
        amount(row.counted, row.currency), amount(row.difference, row.currency)]) {
        const cell = document.createElement("td");
        cell.textContent = value;
        tr.append(cell);
      }
      return tr;
    }));
  }

  function invalidate() {
    ++epoch;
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
    if (!opened) return;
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
    const query = new URLSearchParams({familyId: opened.familyId, accountId: input.account.value, from, to});
    try {
      const response = await fetch("/api/v1/books/" + encodeURIComponent(opened.id) + "/cash-cut-report?" + query);
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (request !== epoch) return;
      report = result;
      message = report.days.length ? undefined : "empty";
    } catch {
      if (request === epoch) message = "error";
    }
    if (request === epoch) render();
  }

  function filename(current, extension) {
    const account = current.account.normalize("NFKD").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 42);
    return ["corte", account || "caja", current.from, current.to].join("-") + "." + extension;
  }

  for (const button of downloads.querySelectorAll("[data-cut-format]")) {
    button.addEventListener("click", () => {
      if (report) save(buildCashCutFile(report, locale(), button.dataset.cutFormat), filename(report, button.dataset.cutFormat));
    });
  }
  share.addEventListener("click", async () => {
    if (!report) return;
    const current = report;
    try {
      const file = new File([buildCashCutFile(current, locale(), "pdf")], filename(current, "pdf"), {type: "application/pdf"});
      if (!navigator.canShare({files: [file]})) {
        save(file, file.name);
        return;
      }
      await navigator.share({files: [file]});
    } catch (error) {
      if (error.name !== "AbortError" && report === current) { message = "shareError"; render(); }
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
    open(book, cash = [], date) {
      invalidate();
      opened = book;
      today = date;
      panel.open = false;
      panel.hidden = !date || !cash.length || !["owner", "administrator", "cashier"].includes(book?.role);
      form.reset();
      input.account.replaceChildren(...cash.map(account => new Option(account.name, account.id)));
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
