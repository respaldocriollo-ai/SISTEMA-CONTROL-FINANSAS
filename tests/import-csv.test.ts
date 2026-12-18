import test from "node:test";
import assert from "node:assert/strict";
const { importCsvTemplate, parseImportCsv } = await import("../public/imports.js" as string) as {
  importCsvTemplate: () => string;
  parseImportCsv: (source: string) => Record<string, string>[];
};

test("CSV import parses semicolon files, quoted separators and optional notes", () => {
  const csv = importCsvTemplate() + '2026-01-02;expense;12,34;USD;Efectivo;Alimentación;cash;"Café; pan";';
  const rows = parseImportCsv(csv);
  assert.deepEqual(rows, [{ date: "2026-01-02", kind: "expense", amount: "12,34", currency: "USD",
    cash_account: "Efectivo", category: "Alimentación", payment_method: "cash", note: "Café; pan", late_reason: "" }]);
});

test("CSV import supports commas and escaped quotes but rejects malformed rows", () => {
  const rows = parseImportCsv('date,kind,amount,currency,cash_account,category,payment_method,note,late_reason\n' +
    '2026-01-02,expense,2.50,USD,Cash,Food,cash,"Tea ""green""",');
  assert.equal(rows[0].note, 'Tea "green"');
  assert.throws(() => parseImportCsv('date;kind;amount;currency;cash_account;category;payment_method\n"unfinished'), /INVALID_CSV_QUOTE/);
  assert.throws(() => parseImportCsv('date;kind;amount;currency;cash_account;category;payment_method\n2026-01-02;expense'), /INVALID_CSV_COLUMNS/);
});

test("CSV import rejects missing columns and enforces bounded size and rows", () => {
  assert.throws(() => parseImportCsv("date;kind\n2026-01-01;expense"), /INVALID_IMPORT_HEADER/);
  assert.throws(() => parseImportCsv("x".repeat(32 * 1024 + 1)), /IMPORT_FILE_TOO_LARGE/);
  const header = importCsvTemplate();
  const row = "2026-01-02;expense;1;USD;Cash;Food;cash;;\r\n";
  assert.throws(() => parseImportCsv(header + row.repeat(101)), /IMPORT_ROW_LIMIT/);
});
