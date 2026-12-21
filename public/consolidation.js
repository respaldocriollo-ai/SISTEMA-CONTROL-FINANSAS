import { downloadConsolidation } from "./consolidation-export.js";
import { formatAmount } from "./journal.js";

const copy = {
  es: {
    title: "Resumen familiar por moneda", from: "Desde", to: "Hasta", load: "Consultar",
    scope: "El informe muestra cada moneda por separado. No convierte ni suma importes de monedas distintas.",
    currency: "Moneda", spaces: "Proyectos", income: "Ingresos", expense: "Egresos", net: "Neto",
    download: "Descargar CSV", downloadXlsx: "Descargar Excel", downloadPdf: "Descargar PDF",
    error: "No se pudo consultar el resumen.",
    invalid: "La fecha final debe ser igual o posterior a la inicial, con hasta 366 días entre ambas.",
    unavailable: "No hay proyectos activos disponibles para este resumen.", loading: "Consultando…",
  },
  en: {
    title: "Family summary by currency", from: "From", to: "Through", load: "View summary",
    scope: "The report shows each currency separately. It does not convert or add amounts from different currencies.",
    currency: "Currency", spaces: "Projects", income: "Income", expense: "Expenses", net: "Net",
    download: "Download CSV", downloadXlsx: "Download Excel", downloadPdf: "Download PDF",
    error: "Could not load the summary.",
    invalid: "Choose an end date on or after the start date, with no more than 366 days between them.",
    unavailable: "There are no active projects available for this summary.", loading: "Loading…",
  },
};

export function createConsolidation(locale) {
  const panel = document.querySelector("#consolidation");
  const period = document.querySelector("#consolidation-period");
  const totals = document.querySelector("#consolidation-totals");
  const status = document.querySelector("#consolidation-status");
  const download = document.querySelector("#consolidation-downloads");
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
    download.hidden = !report;
    totals.replaceChildren(...(report?.totals ?? []).map(item => {
      const row = document.createElement("tr");
      for (const value of [item.currency, item.bookCount,
        ...["incomeMinor", "expenseMinor", "netMinor"].map(key => money(item[key], item.currency))]) {
        const cell = document.createElement("td");
        cell.textContent = String(value);
        row.append(cell);
      }
      return row;
    }));
  }

  async function load() {
    if (!familyId) return;
    const request = ++revision;
    report = undefined;
    const from = period.elements.from.value;
    const to = period.elements.to.value;
    if (!from || !to || from > to || Date.parse(to) - Date.parse(from) > 366 * 86_400_000) {
      message = "invalid";
      render();
      return;
    }
    message = "loading";
    render();
    const query = new URLSearchParams({ familyId, from, to });
    try {
      const response = await fetch("/api/v1/reports/summary?" + query);
      const result = await response.json();
      if (request !== revision) return;
      if (!response.ok) {
        message = response.status === 404 ? "unavailable" : "error";
        return;
      }
      if (result?.from !== from || result.to !== to || !Array.isArray(result.totals)) {
        message = "error";
        return;
      }
      report = result;
      message = undefined;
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
  period.addEventListener("input", () => {
    ++revision;
    report = undefined;
    message = undefined;
    render();
  });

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
      if (book && next) {
        const today = new Intl.DateTimeFormat("en-CA", { timeZone: book.timeZone }).format(new Date());
        period.elements.to.value = today;
        period.elements.from.value = today.slice(0, 8) + "01";
      }
      render();
    },
  };
}
