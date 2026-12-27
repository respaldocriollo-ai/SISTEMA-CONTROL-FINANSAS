import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { cashCutReportRoute } from "../src/cash-cut-report.ts";
import type { Database, Statement } from "../src/database.ts";
import { tokenHash } from "../src/identity/crypto.ts";

function adapter(sql: DatabaseSync): Database {
  return {
    prepare(query) {
      const statement = sql.prepare(query);
      let values: (string | number | null)[] = [];
      const binding: Statement = {
        bind(...params) { values = params; return binding; },
        async first<T>() { return (statement.get(...values) as T | undefined) ?? null; },
        async all<T>() { return { results: statement.all(...values) as T[] }; },
        async run() { return { meta: { changes: Number(statement.run(...values).changes) } }; },
      };
      return binding;
    },
    async batch() { throw new Error("Batch is unavailable in this fixture"); },
  };
}

test("cash-cut report limits data to the assigned account and preserves missing counts", async () => {
  const sql = new DatabaseSync(":memory:");
  try {
    const directory = new URL("../migrations/", import.meta.url);
    for (const name of readdirSync(directory).filter(name => name.endsWith(".sql")).sort()) {
      sql.exec(readFileSync(new URL(name, directory), "utf8"));
    }
    sql.exec(`
      INSERT INTO users VALUES ('owner','Owner','x',NULL),('assistant','Assistant','x',NULL);
      INSERT INTO families VALUES ('family','Family');
      INSERT INTO books(family_id,id,kind,name,currency,time_zone) VALUES ('family','book','project','Project','USD','UTC');
      INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
        ('family','book','a','Doctor A','cash'),('family','book','b','Doctor B','cash'),
        ('family','book','income','Professional services','income');
      INSERT INTO family_memberships VALUES ('family','owner','owner',NULL);
      INSERT INTO cashier_grants VALUES ('grant','family','book','assistant','owner',1,NULL);
      INSERT INTO cashier_accounts VALUES ('grant','family','book','a');
      INSERT INTO cash_activity VALUES
        ('family','book','a','2024-02-01',1,5,'private detail','','assistant',1),
        ('family','book','a','2024-02-01',2,6,'private detail','private reason','assistant',5),
        ('family','book','a','2024-02-02',1,0,'private detail','','assistant',1),
        ('family','book','b','2024-02-01',1,9,'other doctor','','owner',1);
      INSERT INTO cash_account_closures
        (family_id, book_id, account_id, effective_date, id, closed_by, closed_at, currency,
          opening_cash_minor, counted_cash_minor, cash_net_minor, transfer_net_minor, card_net_minor,
          other_net_minor, deposit_net_minor, credit_card_net_minor, debit_card_net_minor,
          internal_cash_net_minor, unspecified_count, note)
      VALUES
        ('family','book','a','2024-02-01','close-1','assistant',3,'USD',100,225,150,75,0,0,0,20,0,-25,1,'private note'),
        ('family','book','a','2024-02-03','close-3','assistant',3,'USD',100,100,0,0,0,0,0,0,0,0,0,'private note'),
        ('family','book','a','2024-02-04','close-4','assistant',3,'USD',100,100,0,0,0,0,0,0,0,0,0,'private note'),
        ('family','book','a','2024-02-05','close-5','assistant',3,'USD',100,100,0,0,0,0,0,0,0,0,0,'private note');
      INSERT INTO journal_entries
        (family_id,book_id,id,actor_id,effective_date,created_at,currency,amount_minor,kind,cash_account_id,
         category_account_id,note,idempotency_key,request_hash,payment_lines,attendance_record)
      VALUES
        ('family','book','late-a','assistant','2024-02-01',4,'USD',1200,'income','a','income','',
         'late-a','hash-a','[{"accountId":"a","method":"transfer","amountMinor":1200}]',1),
        ('family','book','late-b','assistant','2024-02-01',4,'USD',500,'income','b','income','',
         'late-b','hash-b','[{"accountId":"b","method":"cash","amountMinor":500}]',0),
        ('family','book','before-close','assistant','2024-02-05',2,'USD',700,'income','a','income','',
         'before-close','hash-before','[{"accountId":"a","method":"cash","amountMinor":700}]',0);
      INSERT INTO journal_transfers
        (family_id,book_id,id,actor_id,effective_date,created_at,currency,amount_minor,
         from_account_id,to_account_id,note,idempotency_key,request_hash)
      VALUES
        ('family','book','into-a','owner','2024-02-03',5,'USD',900,'b','a','','into-a','hash-into'),
        ('family','book','out-of-a','owner','2024-02-04',5,'USD',1100,'a','b','','out-of-a','hash-out');
    `);
    const token = "a".repeat(64);
    sql.prepare("INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES (?,?,?,?)")
      .run(await tokenHash(token), "assistant", Date.now(), Date.now() + 60_000);
    const db = adapter(sql);
    const request = (accountId: string, to = "2024-02-29", cookie = token) => {
      const query = new URLSearchParams({ familyId: "family", accountId, from: "2024-02-01", to });
      return cashCutReportRoute(new Request("https://app.test/api/v1/books/book/cash-cut-report?" + query, {
        headers: { cookie: "__Host-finansas_session=" + cookie },
      }), db, new Headers());
    };
    const response = await request("a");
    assert.equal(response?.status, 200);
    const report = await response!.json();
    assert.equal(report.account, "Doctor A");
    assert.deepEqual(report.days.map((row: { attentions: number | null }) => row.attentions), [6, 0, null, null, null]);
    assert.equal(report.days[0].expected, "225");
    assert.equal(report.days[0].difference, "0");
    assert.equal(report.days[0].creditCard, "20");
    assert.equal(report.days[0].attentionAfterClose, 1);
    assert.equal(report.days[1].closureId, null);
    assert.deepEqual(report.attendances.map((item: { id: string; date: string; signedMinor: string; payments: unknown[] }) =>
      [item.id, item.date, item.signedMinor, item.payments]), [["late-a", "2024-02-01", "1200", [
        { method: "transfer", amountMinor: "1200", signedMinor: "1200" },
      ]]]);
    assert.deepEqual(report.days.filter((row: { closureId: string | null }) => row.closureId)
      .map((row: { date: string; changed: number }) => [row.date, row.changed]), [
        ["2024-02-01", 1], ["2024-02-03", 1], ["2024-02-04", 1], ["2024-02-05", 0],
      ]);
    assert.doesNotMatch(JSON.stringify(report), /private|other doctor/);
    assert.equal((await request("b"))?.status, 404);
    assert.equal((await request("a", "2026-02-29"))?.status, 400);
    assert.equal((await request("a", "2024-02-29", ""))?.status, 401);
    sql.exec("UPDATE cashier_grants SET revoked_at = 6 WHERE id = 'grant'");
    assert.equal((await request("a"))?.status, 404);
  } finally {
    sql.close();
  }
});

test("cash-cut workbook includes all February days or only the chosen dates", async () => {
  const { buildCashCutFile } = await import("../public/cash-cut.js" as string) as {
    buildCashCutFile(report: unknown, locale: string, format: string, selectedDates?: Set<string>): Blob;
  };
  const report = {
    project: "Consultorio", account: "Dra. Lucía", timeZone: "UTC",
    from: "2024-02-01", to: "2024-02-29", today: "2024-02-28", generatedAt: "2024-02-28T17:00:00Z",
    days: [{date: "2024-02-01", attentions: 0, attentionRevision: 1, closureId: null}],
    financeMovements: [{id:"finance-1",date:"2024-02-01",recordedAt:1709140000001,currency:"USD",
      operation:"disbursement",method:"transfer",signedMinor:"2500",principalMinor:"2500",interestMinor:"0",feeMinor:"0",
      originalId:"finance-1",isReversed:false,isReversal:false}],
    attendances: [{id: "attendance-1", date: "2024-02-01", amountMinor: "1000", signedMinor: "1000",
      originalId: "attendance-1", currency: "USD", recordedAt: 1709140000000, isReversed: false,
      isReversal: false, payments: [
        {method: "cash", amountMinor: "600", signedMinor: "600"},
        {method: "transfer", amountMinor: "400", signedMinor: "400"},
      ]}, {id: "reversal-1", originalId: "attendance-1", date: "2024-02-02", amountMinor: "1000",
      signedMinor: "-1000", currency: "USD", recordedAt: 1709226400000, isReversed: true, isReversal: true,
      payments: [{method: "cash", amountMinor: "600", signedMinor: "-600"},
        {method: "transfer", amountMinor: "400", signedMinor: "-400"}]}],
  };
  const full = await buildCashCutFile(report, "es", "xlsx").text();
  assert.match(full, /name="Detalle diario"/);
  assert.match(full, /name="Resumen"/);
  assert.match(full, /name="Atenciones y finanzas"/);
  assert.match(full, /autoFilter ref="A1:T30"/);
  assert.match(full, /attendance-1/);
  assert.match(full, /autoFilter ref="A1:M4"/);
  assert.match(full, /6\.00/);
  assert.match(full, /4\.00/);
  assert.match(full, /reversal-1/);
  assert.match(full, /finance-1/);
  assert.match(full, /-6\.00/);
  assert.match(full, /state="frozen"/);
  assert.match(full, /<c r="B2"><v>0<\/v><\/c>/);
  assert.match(full, /Fecha futura/);
  const pdf = await buildCashCutFile(report, "es", "pdf").text();
  assert.ok(pdf.includes(Buffer.from("Detalle de atenciones pagadas").toString("hex")));
  assert.ok(pdf.includes(Buffer.from("Movimientos de financiamiento").toString("hex")));
  assert.ok(pdf.includes(Buffer.from("Transferencia").toString("hex")));
  assert.ok(pdf.includes(Buffer.from("Transferencia: 4.00 USD").toString("hex")));
  assert.ok(pdf.includes(Buffer.from("Reverso de atención", "latin1").toString("hex")));
  assert.ok(pdf.includes(Buffer.from("Efectivo: -6.00 USD").toString("hex")));
  const selection = new Set(["2024-02-01", "2024-02-29"]);
  const chosen = await buildCashCutFile(report, "es", "xlsx", selection).text();
  assert.match(chosen, /autoFilter ref="A1:T3"/);
  assert.match(chosen, /attendance-1/);
  assert.match(chosen, /2024-02-29/);
  assert.doesNotMatch(chosen, /2024-02-15/);
  const onlyLaterDate = await buildCashCutFile(report, "es", "xlsx", new Set(["2024-02-29"])).text();
  assert.doesNotMatch(onlyLaterDate, /attendance-1/);
});

test("a cash-cut part must match the requested range before merging", async () => {
  const { validateCashCutPart } = await import("../public/cash-cut.js" as string) as {
    validateCashCutPart(part: unknown, range: { from: string; to: string }): unknown;
  };
  const range = { from: "2026-12-01", to: "2026-12-31" };
  const part = { ...range, days: [{ date: range.from }], attendances: [{ date: range.to, payments: [] }], financeMovements: [] };
  assert.equal(validateCashCutPart(part, range), part);
  assert.throws(() => validateCashCutPart({ ...part, from: range.to }, range), /INVALID_REPORT_RESPONSE/);
  assert.throws(() => validateCashCutPart({ ...part, days: [{ date: "2027-01-01" }] }, range), /INVALID_REPORT_RESPONSE/);
  assert.throws(() => validateCashCutPart({ ...part, attendances: null }, range), /INVALID_REPORT_RESPONSE/);
});
