import { buildTablePdf, buildTableXlsx, decimalAmount, save } from "./report-export.js";

function reportRows(report, locale) {
  const es = locale === "es";
  const number = (minor, currency) => {
    try {
      return { decimal: decimalAmount(minor, currency) };
    } catch {
      return String(minor) + (es ? " unidades menores" : " minor units");
    }
  };
  const rows = [
    [es ? "Desde" : "From", report.from],
    [es ? "Hasta" : "Through", report.to],
    es ? ["Moneda original", "Espacios", "Ingresos", "Egresos", "Neto"] :
      ["Original currency", "Spaces", "Income", "Expenses", "Net"],
    ...report.totals.map(row => [row.currency, { decimal: String(row.bookCount) },
      ...["incomeMinor", "expenseMinor", "netMinor"].map(key => number(row[key], row.currency))]),
  ];
  if (report.snapshot) {
    rows.push([], [es ? "Referencia guardada" : "Saved reference", report.snapshot.id],
      [es ? "Guardado por" : "Saved by", report.snapshot.author],
      [es ? "Fecha de guardado (UTC)" : "Saved at (UTC)", new Date(report.snapshot.createdAt).toISOString()]);
  }
  const estimate = report.estimate;
  if (estimate) {
    rows.push([], [es ? "Estimación" : "Estimate", estimate.currency],
      [es ? "Fecha de cotización" : "Quote date", estimate.quoteDate],
      [es ? "Fuente" : "Source", estimate.source],
      es ? ["Moneda original", "Tasa", "Ingresos convertidos", "Egresos convertidos", "Neto convertido"] :
        ["Original currency", "Rate", "Converted income", "Converted expenses", "Converted net"],
      ...report.converted.map(row => [row.currency, row.rate,
        number(row.convertedIncomeMinor, estimate.currency), number(row.convertedExpenseMinor, estimate.currency),
        number(String(BigInt(row.convertedIncomeMinor) - BigInt(row.convertedExpenseMinor)), estimate.currency)]),
      [es ? "Ingresos estimados" : "Estimated income", number(estimate.incomeMinor, estimate.currency)],
      [es ? "Egresos estimados" : "Estimated expenses", number(estimate.expenseMinor, estimate.currency)],
      [es ? "Neto estimado" : "Estimated net", number(estimate.netMinor, estimate.currency)]);
  }
  return rows;
}

export function consolidationCsv(report, locale) {
  const es = locale === "es";
  const delimiter = es ? ";" : ",";
  const cell = value => {
    if (typeof value === "object") return es ? value.decimal.replace(".", ",") : value.decimal;
    const safe = /^\s*[=+@-]/.test(value) ? "'" + value : value;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  return "\uFEFF" + reportRows(report, locale).map(row => row.map(cell).join(delimiter)).join("\r\n");
}

export function downloadConsolidation(report, locale, format) {
  const title = locale === "es" ? "Resumen familiar por moneda" : "Family summary by currency";
  const rows = reportRows(report, locale);
  const blob = format === "xlsx" ? buildTableXlsx([[title], ...rows]) :
    format === "pdf" ? buildTablePdf(title, rows) :
      new Blob([consolidationCsv(report, locale)], { type: "text/csv;charset=utf-8" });
  save(blob, "finansas-" + report.from + "-" + report.to + "." + format);
}
