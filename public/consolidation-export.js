import { buildTablePdf, buildTableXlsx, decimalAmount, save } from "./report-export.js";

export function consolidationRows(report, locale) {
  const es = locale === "es";
  const number = (minor, currency) => {
    try {
      return { decimal: decimalAmount(minor, currency) };
    } catch {
      return String(minor) + (es ? " unidades menores" : " minor units");
    }
  };
  return [
    [es ? "Desde" : "From", report.from],
    [es ? "Hasta" : "Through", report.to],
    es ? ["Moneda", "Proyectos", "Ingresos", "Egresos", "Neto"] :
      ["Currency", "Projects", "Income", "Expenses", "Net"],
    ...report.totals.map(row => [row.currency, { decimal: String(row.bookCount) },
      ...["incomeMinor", "expenseMinor", "netMinor"].map(key => number(row[key], row.currency))]),
  ];
}

export function consolidationCsv(report, locale) {
  const es = locale === "es";
  const delimiter = es ? ";" : ",";
  const cell = value => {
    if (typeof value === "object") return es ? value.decimal.replace(".", ",") : value.decimal;
    const safe = /^\s*[=+@-]/.test(String(value)) ? "'" + value : String(value);
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  return "\uFEFF" + consolidationRows(report, locale).map(row => row.map(cell).join(delimiter)).join("\r\n");
}

export function buildConsolidationFile(report, locale, format) {
  const title = locale === "es" ? "Resumen familiar por moneda" : "Family summary by currency";
  const rows = consolidationRows(report, locale);
  return format === "xlsx" ? buildTableXlsx([[title], ...rows],{headers:[4],pairs:[2,3],widths:[22,20,22,22,22]}) :
    format === "pdf" ? buildTablePdf(title, rows.map((cells,i)=>i===2?{cells,kind:"heading"}:cells),{repeat:rows.slice(0,2)}) :
      new Blob([consolidationCsv(report, locale)], { type: "text/csv;charset=utf-8" });
}

export function downloadConsolidation(report, locale, format) {
  const blob = buildConsolidationFile(report, locale, format);
  save(blob, "finansas-" + report.from + "-" + report.to + "." + format);
}
