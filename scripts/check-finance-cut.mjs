import {selectBook} from "./visit-screen.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const familyId = "synthetic-family";
const bookId = "synthetic-home";

async function api(page, path, method = "GET", data) {
  const result = await page.evaluate(async ({ path, method, data }) => {
    const response = await fetch(path, {
      method,
      headers: {
        accept: "application/json",
        ...(data === undefined ? {} : { "content-type": "application/json", origin: location.origin,
          "idempotency-key": crypto.randomUUID() }),
      },
      body: data === undefined ? undefined : JSON.stringify(data),
      cache: "no-store",
      redirect: "error",
    });
    return { status: response.status, body: await response.json().catch(() => ({})) };
  }, { path, method, data });
  assert.ok(result.status >= 200 && result.status < 300, `${method} ${path} failed: ${result.status} ${result.body.code ?? ""}`);
  return result.body;
}

function countText(text, needle) {
  return text.split(needle).length - 1;
}

function pdfHas(bytes, text) {
  const encoded = Buffer.from(text, "latin1").toString("hex");
  return bytes.toString("latin1").includes(encoded);
}

function pdfCount(bytes, text) {
  const encoded = Buffer.from(text, "latin1").toString("hex");
  return countText(bytes.toString("latin1"), encoded);
}

async function download(page, format) {
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.locator(`#cash-cut-downloads [data-cut-format="${format}"]`).click(),
  ]);
  assert.match(file.suggestedFilename(), new RegExp(`\\.${format}$`));
  return readFileSync(await file.path());
}

// Run after checkFinanceEvents in the disposable local USD D1 only.
export async function checkFinanceCut(page, today) {
  assert.equal(new URL(page.url()).hostname, "127.0.0.1");
  assert.equal(await page.inputValue("#books"), `${familyId}:${bookId}`);
  assert.match(today, /^\d{4}-\d{2}-\d{2}$/);

  const prefix = `/api/v1/books/${bookId}/`;
  const listed = await api(page, `${prefix}finance/contracts?familyId=${familyId}`);
  const loan = listed.contracts.find(contract => contract.name === "Caja a plazo");
  const card = listed.contracts.find(contract => contract.name === "Compras a crédito");
  assert.ok(loan?.id && card?.id, "checkFinanceEvents must leave the test loan and card in D1");
  const loanHistory = await api(page, `${prefix}finance/contracts/${encodeURIComponent(loan.id)}/events?familyId=${familyId}`);
  const cardHistory = await api(page, `${prefix}finance/contracts/${encodeURIComponent(card.id)}/events?familyId=${familyId}`);
  const loanCashIds = loanHistory.events.filter(event => event.cashId).map(event => event.id);
  const cardCashIds = cardHistory.events.filter(event => event.cashId).map(event => event.id);
  const reversedLoanIds = new Set(loanHistory.events.filter(event => event.reversalOf).map(event => event.reversalOf));
  assert.equal(loanCashIds.length, 3, "loan draw, payment and reversal are the three expected cash events");
  assert.equal(cardCashIds.length, 1, "only the card settlement touches cash");

  const isolatedAccount = await api(page, `${prefix}accounts?familyId=${familyId}`, "POST", {
    name: "Caja aislada del corte", kind: "cash",
  });
  assert.ok(isolatedAccount.account?.id);
  const privateContract = await api(page, `${prefix}finance/contracts?familyId=${familyId}`, "POST", {
    currency: "USD", counterparty: "CONTRAPARTE_PRIVADA_CORTE", startDate: today,
    limitMinor: "1000000", name: "CONTRATO_PRIVADO_CORTE", kind: "borrowed",
  });
  const privateEvent = await api(page, `${prefix}finance/contracts/${encodeURIComponent(privateContract.id)}/events?familyId=${familyId}`, "POST", {
    currency: "USD", sequence: 1, effectiveDate: today, operation: "disbursement", principalMinor: "77700",
    interestMinor: "0", feeMinor: "0", cashId: isolatedAccount.account.id, method: "deposit",
    reason: "MOTIVO_PRIVADO_CORTE", reference: "REFERENCIA_PRIVADA_CORTE",
  });

  // A genuine split-payment attention must remain one visit in every export.
  const attendance = await api(page, `${prefix}entries?familyId=${familyId}`, "POST", {
    kind: "income", effectiveDate: today, currency: "USD", amountMinor: "1234", cashAccountId: "test-cash",
    categoryAccountId: "test-income", note: "NOTA_PRIVADA_CORTE", attendanceRecord: true,
    payments: [
      { accountId: "test-cash", method: "cash", amountMinor: "700" },
      { accountId: "test-cash", method: "transfer", amountMinor: "534" },
    ],
  });
  const attendanceId = attendance.entry?.id;
  assert.ok(attendanceId);

  // Re-open the selected book so the report's live account selector gets the newly created second box.
  await selectBook(page,"synthetic-family:synthetic-shop");
  await page.waitForFunction(() => document.querySelector("#books").value === "synthetic-family:synthetic-shop");
  await selectBook(page,`${familyId}:${bookId}`);
  await page.waitForFunction(accountId =>
    [...document.querySelector('#cash-cut-form [name="account"]').options].some(option => option.value === accountId),
  isolatedAccount.account.id);

  const nav = page.locator("#navigation");
  if (!await nav.evaluate(el => el.open)) await page.locator("#nav-toggle").click();
  if(!await nav.locator('[data-target="cash-cut"]').isVisible()) await nav.locator('[data-nav-label="analysis"]').click();
  await nav.locator('[data-target="cash-cut"]').click();
  const panel = page.locator("#cash-cut");
  await panel.waitFor({ state: "visible" });
  assert.ok(await panel.evaluate(el => el.open), "navigation opens the cash-cut panel");
  const form = page.locator("#cash-cut-form");
  await form.locator('[name="account"]').selectOption("test-cash");
  await form.locator('[name="period"]').selectOption("daily");
  await form.locator('[name="from"]').fill(today);
  const [response] = await Promise.all([
    page.waitForResponse(item => new URL(item.url()).pathname.endsWith("/cash-cut-report")),
    form.getByRole("button", { name: "Consultar cortes", exact: true }).click(),
  ]);
  assert.equal(response.status(), 200, "the real report endpoint returns the selected cash account");
  const report = await response.json();
  assert.equal(report.account, "Efectivo");
  assert.equal(report.attendances.length, 1);
  assert.equal(report.attendances[0].id, attendanceId);
  assert.equal(report.attendances[0].payments.length, 2);
  assert.equal(report.financeMovements.some(event => event.id === privateEvent.id), false,
    "financing posted to another cash account stays out of this report");
  assert.deepEqual(new Set(report.financeMovements.map(event => event.id)), new Set([...loanCashIds, ...cardCashIds]));
  const reportJson = JSON.stringify(report);
  assert.doesNotMatch(reportJson, /NOTA_PRIVADA_CORTE|CONTRAPARTE_PRIVADA_CORTE|CONTRATO_PRIVADO_CORTE|MOTIVO_PRIVADO_CORTE|REFERENCIA_PRIVADA_CORTE|Banco local|Caja a plazo|Compras a crédito/);
  for (const contractId of [loan.id, card.id, privateContract.id]) assert.equal(reportJson.includes(contractId), false);
  assert.equal("contractId" in report.financeMovements[0], false);
  assert.ok(report.financeMovements.every(event => "principalMinor" in event), "the manager receives components for client validation");

  const byMethod = new Map();
  const loanIdSet = new Set(loanCashIds);
  const loanMovements = report.financeMovements.filter(event => loanIdSet.has(event.id));
  assert.equal(loanMovements.reduce((sum, event) => sum + BigInt(event.signedMinor), 0n), 100000n,
    "the surviving loan cash balance is exactly $1,000.00");
  for (const event of report.financeMovements) {
    byMethod.set(event.method, (byMethod.get(event.method) ?? 0n) + BigInt(event.signedMinor));
  }
  assert.equal(byMethod.get("deposit"), 100000n, "the loan deposit remains $1,000.00 after the payment reversal");
  assert.equal(byMethod.get("transfer"), 0n, "the $95 payment and its reversal cancel by transfer method");
  assert.equal(byMethod.get("cash"), -9100n, "only the separate $91 card settlement leaves cash");
  assert.equal(report.financeMovements.reduce((sum, event) => sum + BigInt(event.signedMinor), 0n), 90900n);

  await panel.locator("#cash-cut-downloads").waitFor({ state: "visible" });
  const financeDetails = page.locator("#cash-cut-finance-panel");
  if (!await financeDetails.evaluate(el => el.open)) await financeDetails.locator("summary").click();
  const attendanceDetails = page.locator("#cash-cut-attendance-panel");
  if (!await attendanceDetails.evaluate(el => el.open)) await attendanceDetails.locator("summary").click();
  await page.locator("#cash-cut-finance-panel").locator("li").first().waitFor();
  assert.equal(await page.locator("#cash-cut-attendances li").count(), 1, "one mixed-payment attendance renders once");
  assert.equal(await page.locator("#cash-cut-finance-panel li").count(), report.financeMovements.length);

  const xlsx = await download(page, "xlsx");
  const workbook = xlsx.toString("utf8");
  assert.match(workbook, /name="Atenciones y finanzas"/);
  assert.equal(countText(workbook, attendanceId), 1, "the workbook has one row for the split-payment attendance");
  for (const eventId of [...loanCashIds, ...cardCashIds]) {
    assert.equal(countText(workbook, eventId), 1 + Number(reversedLoanIds.has(eventId)),
      "a reversed financing reference appears once more only in its reversal row");
  }
  assert.equal(countText(workbook, privateEvent.id), 0, "the other cash account's financing is absent from Excel");
  assert.match(workbook, /Depósito bancario/);
  assert.match(workbook, /1000\.00/);
  assert.match(workbook, /95\.00/);
  assert.match(workbook, /7\.00/);
  assert.match(workbook, /5\.34/);
  assert.doesNotMatch(workbook, /NOTA_PRIVADA_CORTE|CONTRAPARTE_PRIVADA_CORTE|CONTRATO_PRIVADO_CORTE|MOTIVO_PRIVADO_CORTE|REFERENCIA_PRIVADA_CORTE|Banco local|Caja a plazo|Compras a crédito|777\.00/);
  for (const contractId of [loan.id, card.id, privateContract.id]) assert.equal(countText(workbook, contractId), 0);

  const pdf = await download(page, "pdf");
  assert.ok(pdfHas(pdf, "Movimientos de financiamiento"));
  assert.ok(pdfHas(pdf, "Depósito bancario"));
  assert.equal(pdfCount(pdf, attendanceId), 1, "the PDF contains the split-payment attendance once");
  for (const eventId of [...loanCashIds, ...cardCashIds]) {
    assert.equal(pdfCount(pdf, eventId), 1 + Number(reversedLoanIds.has(eventId)),
      "a reversed financing reference appears once more only in its reversal block");
  }
  assert.equal(pdfCount(pdf, privateEvent.id), 0, "the other cash account's financing is absent from PDF");
  for (const value of ["1000.00 USD", "95.00 USD", "7.00 USD", "5.34 USD"]) assert.ok(pdfHas(pdf, value), value);
  for (const secret of ["NOTA_PRIVADA_CORTE", "CONTRAPARTE_PRIVADA_CORTE", "CONTRATO_PRIVADO_CORTE",
    "MOTIVO_PRIVADO_CORTE", "REFERENCIA_PRIVADA_CORTE", "Banco local", "Caja a plazo", "Compras a crédito", "777.00"])
    assert.equal(pdfHas(pdf, secret), false, secret);
  for (const contractId of [loan.id, card.id, privateContract.id]) assert.equal(pdfCount(pdf, contractId), 0);

  console.log("Verified scoped financing cash report, net-by-method, private fields, and real PDF/XLSX exports.");
}
