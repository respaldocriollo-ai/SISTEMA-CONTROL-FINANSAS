import { downloadConsolidation } from "./consolidation-export.js";
import { currencyCatalog } from "./currency-catalog.js";
import { formatAmount } from "./journal.js";

const copy = {
  es: {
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
  const target = convert.elements.currency;
  target.replaceChildren(...currencyCatalog.map(item => new Option(item.code, item.code)));
  let familyId;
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
    convert.hidden = !report;
    download.hidden = !report;
    const quote = report?.estimate;
    estimate.textContent = quote ? [
      words.estimate, report.from + " – " + report.to, quote.quoteDate, quote.source,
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
    if (report) delete report.estimate;
    render();
    const query = new URLSearchParams({ familyId, from: period.elements.from.value, to: period.elements.to.value });
    try {
      const response = await fetch("/api/v1/reports/summary?" + query, payload ? {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
      } : undefined);
      const result = await response.json();
      if (request !== revision) return;
      if (!response.ok) {
        message = response.status === 422 ? "quoteError" : "error";
        return;
      }
      report = result;
      message = undefined;
      if (!payload) renderRates();
    } catch {
      if (request === revision) message = "error";
    } finally {
      if (request === revision) render();
    }
  }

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
      if (next === familyId) return;
      ++revision;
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
