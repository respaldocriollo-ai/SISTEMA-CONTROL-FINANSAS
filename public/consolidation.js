import { downloadConsolidation } from "./consolidation-export.js";
import { currencyCatalog } from "./currency-catalog.js";
import { formatAmount } from "./journal.js";

const copy = {
  es: {
    save: "Guardar estimación", history: "Estimaciones guardadas", saved: "Estimación guardada.",
    noHistory: "Todavía no hay estimaciones guardadas.", changed: "Los movimientos cambiaron. Calcula la estimación de nuevo antes de guardarla.",
    download: "Descargar CSV", downloadXlsx: "Descargar Excel", downloadPdf: "Descargar PDF",
    title: "Resumen familiar por moneda", from: "Desde", to: "Hasta", load: "Consultar",
    scope: "Incluye los espacios activos de esta familia. Los traslados internos quedan fuera de ingresos y egresos.",
    currency: "Moneda", income: "Ingresos", expense: "Egresos", net: "Neto",
    estimateHelp: "La estimación aplica una tasa manual por moneda a todo el período. Indica cuántas unidades de destino equivalen a una unidad de origen.",
    target: "Moneda de destino", quoteDate: "Fecha de cotización", source: "Fuente de las tasas",
    convert: "Calcular estimación", estimate: "Estimación", error: "No se pudo consultar el resumen.",
    quoteError: "Revisa las tasas, la fecha y la fuente.", loading: "Consultando…",
  },
  en: {
    save: "Save estimate", history: "Saved estimates", saved: "Estimate saved.",
    noHistory: "There are no saved estimates yet.", changed: "Transactions changed. Recalculate the estimate before saving it.",
    download: "Download CSV", downloadXlsx: "Download Excel", downloadPdf: "Download PDF",
    title: "Family summary by currency", from: "From", to: "Through", load: "View summary",
    scope: "Includes this family's active spaces. Internal transfers are excluded from income and expenses.",
    currency: "Currency", income: "Income", expense: "Expenses", net: "Net",
    estimateHelp: "The estimate applies one manual rate per currency to the entire period. Enter target units per source unit.",
    target: "Target currency", quoteDate: "Quote date", source: "Rate source",
    convert: "Calculate estimate", estimate: "Estimate", error: "Could not load the summary.",
    quoteError: "Check the rates, date and source.", loading: "Loading…",
  },
};

export function createConsolidation(locale) {
  const panel = document.querySelector("#consolidation");
  const period = document.querySelector("#consolidation-period");
  const convert = document.querySelector("#consolidation-convert");
  const rates = document.querySelector("#consolidation-rates");
  const totals = document.querySelector("#consolidation-totals");
  const status = document.querySelector("#consolidation-status");
  const estimate = document.querySelector("#consolidation-estimate");
  const download = document.querySelector("#consolidation-downloads");
  const save = document.querySelector("#consolidation-save");
  const history = document.querySelector("#consolidation-history");
  const historyList = document.querySelector("#consolidation-history-list");
  const target = convert.elements.currency;
  target.replaceChildren(...currencyCatalog.map(item => new Option(item.code, item.code)));
  let familyId;
  let canSave = false;
  let historyRequest = 0;
  let report;
  let message;
  let revision = 0;

  function money(minor, currency) {
    try {
      return formatAmount(minor, locale(), currency);
    } catch {
      return minor + " (" + currency + ")";
    }
  }
  function render() {
    const words = copy[locale()];
    for (const node of panel.querySelectorAll("[data-copy]")) node.textContent = words[node.dataset.copy];
    status.textContent = words[message] ?? "";
    totals.replaceChildren(...(report?.totals ?? []).map(item => {
      const row = document.createElement("tr");
      for (const value of [item.currency, ...["incomeMinor", "expenseMinor", "netMinor"].map(key => money(item[key], item.currency))]) {
        const cell = document.createElement("td");
        cell.textContent = value;
        row.append(cell);
      }
      return row;
    }));
    convert.hidden = !report || Boolean(report.snapshot);
    save.hidden = !canSave || !report?.fingerprint || !report.estimate || Boolean(report.snapshot);
    save.disabled = message === "loading";
    download.hidden = !report;
    const quote = report?.estimate;
    estimate.textContent = quote ? [
      report.snapshot ? words.saved + " " + report.snapshot.author + " · " +
        new Date(report.snapshot.createdAt).toLocaleString(locale()) : words.estimate, report.from + " – " + report.to, quote.quoteDate, quote.source,
      ...["income", "expense", "net"].map(key => words[key] + " " + money(quote[key + "Minor"], quote.currency)),
      ...report.converted.filter(row => row.currency !== quote.currency).map(row => row.currency + " → " + quote.currency + " × " + row.rate),
    ].join(" · ") : "";
  }

  function renderRates() {
    rates.replaceChildren(...(report?.totals ?? []).filter(row => row.currency !== target.value).map(row => {
      const label = document.createElement("label");
      const input = document.createElement("input");
      input.name = row.currency;
      input.inputMode = "decimal";
      input.maxLength = 37;
      input.required = true;
      label.append(row.currency + " → " + target.value, input);
      return label;
    }));
  }

  async function load(payload) {
    if (!familyId) return;
    const request = ++revision;
    message = "loading";
    if (report && !payload?.save) delete report.estimate;
    render();
    const query = new URLSearchParams({ familyId, from: period.elements.from.value, to: period.elements.to.value });
    try {
      const response = await fetch("/api/v1/reports/summary?" + query, payload ? {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
      } : undefined);
      const result = await response.json();
      if (request !== revision) return;
      if (!response.ok) {
        message = response.status === 409 ? "changed" : response.status === 422 ? "quoteError" : "error";
        return;
      }
      report = result;
      message = undefined;
      if (!payload) renderRates();
      if (result.snapshot) {
        message = "saved";
        if (history.open) void refreshHistory();
      }
    } catch {
      if (request === revision) message = "error";
    } finally {
      if (request === revision) render();
    }
  }

  const historyUrl = (id = "") => "/api/v1/reports/summary/snapshots" + (id ? "/" + id : "") +
    "?" + new URLSearchParams({familyId});

  async function refreshHistory() {
    if (!familyId) return;
    const current = ++historyRequest;
    historyList.replaceChildren(Object.assign(document.createElement("li"), {textContent: copy[locale()].loading}));
    try {
      const response = await fetch(historyUrl());
      if (!response.ok) throw new Error();
      const {snapshots} = await response.json();
      if (current !== historyRequest) return;
      historyList.replaceChildren(...snapshots.map(item => {
        const row = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = [item.from + " – " + item.to, item.currency, item.author,
          new Date(item.createdAt).toLocaleString(locale())].join(" · ");
        button.addEventListener("click", async () => {
          const request = ++revision;
          try {
            const response = await fetch(historyUrl(item.id));
            if (!response.ok) throw new Error();
            const snapshot = await response.json();
            if (request !== revision) return;
            report = snapshot;
            message = undefined;
            period.elements.from.value = snapshot.from;
            period.elements.to.value = snapshot.to;
          } catch {
            if (request === revision) message = "error";
          }
          render();
        });
        row.append(button);
        return row;
      }));
      if (!snapshots.length) historyList.append(Object.assign(document.createElement("li"), {textContent: copy[locale()].noHistory}));
    } catch {
      if (current === historyRequest) historyList.replaceChildren(
        Object.assign(document.createElement("li"), {textContent: copy[locale()].error}));
    }
  }

  history.addEventListener("toggle", () => { if (history.open) void refreshHistory(); });
  save.addEventListener("click", () => {
    if (!report?.estimate || !report.fingerprint || !canSave) return;
    const {currency, quoteDate, source} = report.estimate;
    const quotes = Object.fromEntries(report.converted.map(row => [row.currency, row.rate]));
    void load({currency, quoteDate, source, rates: quotes, save: true, fingerprint: report.fingerprint});
  });

  for (const button of download.querySelectorAll("button")) {
    button.addEventListener("click", () => {
      if (report) downloadConsolidation(report, locale(), button.dataset.format);
    });
  }
  period.addEventListener("submit", event => { event.preventDefault(); void load(); });
  convert.addEventListener("submit", event => {
    event.preventDefault();
    const values = new FormData(convert);
    const quotes = Object.fromEntries(Array.from(rates.querySelectorAll("input"), input =>
      [input.name, input.value.trim().replace(",", ".")]));
    void load({ currency: target.value, quoteDate: values.get("quoteDate"), source: values.get("source"), rates: quotes });
  });
  period.addEventListener("input", () => { ++revision; report = undefined; message = undefined; render(); });
  convert.addEventListener("input", () => {
    ++revision;
    if (report) delete report.estimate;
    message = undefined;
    render();
  });
  target.addEventListener("change", renderRates);
  return {
    render,
    open(book) {
      const next = book && book.role !== "cashier" ? book.familyId : undefined;
      canSave = ["owner", "administrator"].includes(book?.role);
      if (next === familyId) return;
      ++revision;
      ++historyRequest;
      history.open = false;
      historyList.replaceChildren();
      familyId = next;
      panel.hidden = !next;
      panel.open = false;
      message = undefined;
      report = undefined;
      convert.reset();
      rates.replaceChildren();
      if (book && next) {
        const today = new Intl.DateTimeFormat("en-CA", { timeZone: book.timeZone }).format(new Date());
        period.elements.to.value = today;
        period.elements.from.value = today.slice(0, 8) + "01";
        convert.elements.quoteDate.value = today;
        target.value = currencyCatalog.some(item => item.code === book.currency) ? book.currency : "USD";
      }
      render();
    },
  };
}
