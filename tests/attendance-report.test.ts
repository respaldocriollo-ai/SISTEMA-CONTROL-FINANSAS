import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { attendanceReportBatchesSql, attendanceReportSql, cashCutReportRoute } from "../src/cash-cut-report.ts";
import type { Database, Statement } from "../src/database.ts";
import { journalRoute } from "../src/journal-routes.ts";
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

test("paid professional attentions keep mixed methods linked, scoped and reversible", async () => {
  const sql = new DatabaseSync(":memory:");
  try {
    const directory = new URL("../migrations/", import.meta.url);
    for (const name of readdirSync(directory).filter(name => name.endsWith(".sql")).sort()) {
      sql.exec(readFileSync(new URL(name, directory), "utf8"));
    }
    sql.exec(`
      INSERT INTO users VALUES ('owner','Owner','x',NULL),('cashier','Assistant','x',NULL);
      INSERT INTO families VALUES ('family','Family');
      INSERT INTO family_memberships VALUES ('family','owner','owner',NULL);
      INSERT INTO books(family_id,id,kind,name,currency,time_zone) VALUES ('family','book','project','Project','USD','UTC');
      INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
        ('family','book','doctor-a','Doctor A','cash'),
        ('family','book','doctor-b','Doctor B','cash'),('family','book','fees','Professional services','income'),
        ('family','book','expense','Supplies','expense');
      INSERT INTO cashier_grants VALUES ('grant','family','book','cashier','owner',1,NULL);
      INSERT INTO cashier_accounts VALUES ('grant','family','book','doctor-a'),('grant','family','book','fees');
    `);
    const plan = sql.prepare(`EXPLAIN QUERY PLAN ${attendanceReportSql}`).all(
      "family", "book", "doctor-a", "2026-01-01", "2026-12-31",
      "family", "book", "doctor-a", "2026-01-01", "2026-12-31");
    const planText = plan.map(row => String(row["detail"] ?? "")).join("\n");
    assert.match(planText, /journal_attendance_by_account_date/);
    assert.match(planText, /journal_one_reversal_per_entry/);
    assert.match(planText, /journal_reversals_by_date/);
    const ownerToken = "a".repeat(64);
    const cashierToken = "b".repeat(64);
    for (const [token, user] of [[ownerToken, "owner"], [cashierToken, "cashier"]]) {
      sql.prepare("INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES (?,?,?,?)")
        .run(await tokenHash(token), user, Date.now(), Date.now() + 60_000);
    }
    const db = adapter(sql);
    const today = new Date().toISOString().slice(0, 10);
    const yesterday = new Date(Date.parse(today) - 86_400_000).toISOString().slice(0, 10);
    const origin = "https://app.test";
    const journal = (body: unknown, token = ownerToken, key = "attention-one") => journalRoute(
      new Request(`${origin}/api/v1/books/book/entries?familyId=family`, {
        method: "POST", headers: { origin, "content-type": "application/json", cookie: `__Host-finansas_session=${token}`, "idempotency-key": key },
        body: JSON.stringify(body),
      }), db, new Headers());
    const base = {
      kind: "income", effectiveDate: yesterday, currency: "USD", amountMinor: "10000",
      cashAccountId: "doctor-a", categoryAccountId: "fees", note: "PRIVATE_ATTENDANCE_NOTE",
      lateReason: "PRIVATE_LATE_REASON",
      attendanceRecord: true,
    };
    const payments = [
      { accountId: "doctor-a", method: "cash", amountMinor: "6000" },
      { accountId: "doctor-a", method: "transfer", amountMinor: "4000" },
    ];

    const response = await journal({ ...base, payments });
    assert.equal(response?.status, 201, JSON.stringify(await response?.clone().json()));
    const { entry } = await response!.json();
    assert.equal(entry.attendanceRecord, 1);
    assert.deepEqual(entry.payments.map((line: { method: string; amountMinor: string }) => [line.method, line.amountMinor]),
      [["cash", "6000"], ["transfer", "4000"]]);
    assert.equal((await journal({ ...base, payments }))?.status, 201, "same idempotency request replays");
    assert.equal((await journal({ ...base, payments, attendanceRecord: false }))?.status, 409,
      "attendance classification is covered by idempotency");

    const wrongKind = await journal({ ...base, kind: "expense", payments, amountMinor: "10000", categoryAccountId: "expense", effectiveDate: today }, ownerToken, "attention-expense");
    assert.equal(wrongKind?.status, 422);
    assert.equal((await wrongKind?.json()).code, "INVALID_ATTENDANCE_PAYMENT_SPLIT");
    const otherAccount = await journal({ ...base, payments: [payments[0], { accountId: "doctor-b", method: "transfer", amountMinor: "4000" }] }, cashierToken, "attention-other-account");
    assert.equal(otherAccount?.status, 422);
    assert.equal((await otherAccount?.json()).code, "INVALID_ATTENDANCE_PAYMENT_SPLIT");
    const hiddenAccount = await journal({ ...base, cashAccountId: "doctor-b", payments: [
      { accountId: "doctor-b", method: "cash", amountMinor: "10000" },
    ] }, cashierToken, "attention-hidden-account");
    assert.equal(hiddenAccount?.status, 422);

    const query = new URLSearchParams({ familyId: "family", accountId: "doctor-a", from: yesterday, to: today });
    const reportRequest = () => cashCutReportRoute(new Request(`${origin}/api/v1/books/book/cash-cut-report?${query}`, {
      headers: { cookie: `__Host-finansas_session=${cashierToken}` },
    }), db, new Headers());
    const report = await reportRequest();
    assert.equal(report?.status, 200);
    let data = await report!.json();
    assert.equal(data.days[0].date, yesterday, "attendance creates a report day without a manual count or close");
    assert.ok(!JSON.stringify(data).includes("PRIVATE_ATTENDANCE_NOTE"));
    assert.ok(!JSON.stringify(data).includes("PRIVATE_LATE_REASON"));
    assert.equal("note" in data.attendances[0], false);
    assert.equal("lateReason" in data.attendances[0], false);
    assert.deepEqual(data.attendances.map((item: { amountMinor: string; signedMinor: string; payments: unknown[] }) =>
      [item.amountMinor, item.signedMinor, item.payments]), [["10000", "10000", [
        { method: "cash", amountMinor: "6000", signedMinor: "6000" },
        { method: "transfer", amountMinor: "4000", signedMinor: "4000" },
      ]]]);

    const reversal = await journalRoute(new Request(`${origin}/api/v1/books/book/entries/${entry.id}/reverse?familyId=family`, {
      method: "POST", headers: { origin, "content-type": "application/json", cookie: `__Host-finansas_session=${ownerToken}`, "idempotency-key": "reverse-attention" },
      body: JSON.stringify({ effectiveDate: today, reason: "Duplicate payment" }),
    }), db, new Headers());
    assert.equal(reversal?.status, 201, JSON.stringify(await reversal?.clone().json()));
    assert.equal((await reversal!.json()).entry.attendanceRecord, 0);
    const reversedReport = await reportRequest();
    data = await reversedReport!.json();
    assert.equal(data.attendances.length, 2);
    const original = data.attendances.find((item: { id: string }) => item.id === entry.id);
    const adjustment = data.attendances.find((item: { isReversal: boolean }) => item.isReversal);
    assert.equal(original.isReversed, true);
    assert.equal(original.signedMinor, "10000", "original visit stays on its effective date");
    assert.equal(adjustment.originalId, entry.id);
    assert.equal(adjustment.signedMinor, "-10000", "reversal is reported on its own effective date");
    assert.deepEqual(adjustment.payments.map((line: { signedMinor: string }) => line.signedMinor), ["-6000", "-4000"]);
    assert.equal(data.days[0].date, yesterday);

    const addPackedBoundaryEntry = sql.prepare(`INSERT INTO journal_entries
      (family_id, book_id, id, actor_id, effective_date, created_at, currency, amount_minor, kind,
       cash_account_id, category_account_id, idempotency_key, request_hash, payment_lines, attendance_record)
      VALUES ('family','book',?,'owner',?,?,'USD',1400,'income','doctor-a','fees',?,?,?,1)`);
    for (let index = 0; index < 249; index++) {
      const id = `packed-${String(index).padStart(3, "0")}`;
      addPackedBoundaryEntry.run(id, today, Date.now() + index, `packed-key-${index}`, "packed-hash",
        JSON.stringify([{accountId: "doctor-a", method: "cash", amountMinor: 900},
          {accountId: "doctor-a", method: "transfer", amountMinor: 500}]));
    }
    const packedRows = sql.prepare(attendanceReportBatchesSql).all(
      "family", "book", "doctor-a", yesterday, today, "family", "book", "doctor-a", yesterday, today) as {
        batch: number; rowCount: number; invalidRows: number; payloadBytes: number; payload: string;
      }[];
    assert.deepEqual(packedRows.map(row => [row.batch, row.rowCount, row.invalidRows]), [[0, 250, 0], [1, 1, 0]]);
    assert.ok(packedRows.every(row => row.payloadBytes < 1_900_000));
    const boundaryReportResponse = await reportRequest();
    assert.equal(boundaryReportResponse?.status, 200);
    const boundaryReport = await boundaryReportResponse!.json();
    const legacyRows = sql.prepare(attendanceReportSql).all(
      "family", "book", "doctor-a", yesterday, today, "family", "book", "doctor-a", yesterday, today) as {
        id: string; date: string; amountMinor: string; currency: string; recordedAt: number;
        discarded: number; deferred: number; isReversed: number; isReversal: number; originalId: string; paymentsJson: string;
      }[];
    const legacyAttendances = legacyRows.map(({paymentsJson, isReversed, isReversal, discarded, deferred, amountMinor, ...item}) => {
      const reversalFlag = isReversal === 1;
      const sign = reversalFlag ? "-" : "";
      const payments = JSON.parse(paymentsJson) as {method: string; amountMinor: number}[];
      return {...item, amountMinor, signedMinor: sign + amountMinor, isReversed: isReversed === 1,
        isDiscarded: discarded === 1, isDeferred: deferred === 1, isReversal: reversalFlag, payments: payments.map(payment => ({method: payment.method,
          amountMinor: String(payment.amountMinor), signedMinor: sign + String(payment.amountMinor)}))};
    });
    assert.equal(boundaryReport.attendances.length, 251);
    assert.deepEqual(boundaryReport.attendances, legacyAttendances,
      "SQL packed JSON preserves mixed methods, reversal signs, fields and global ordering across a 250-row boundary");
    const oversizedLines = Array.from({length: 11}, (_, index) =>
      ({accountId: "doctor-a", method: "cash", amountMinor: index === 10 ? 130 : 127}));
    addPackedBoundaryEntry.run("invalid-eleven-payments", today, Date.now() + 300,
      "invalid-eleven-payments-key", "invalid-hash", JSON.stringify(oversizedLines));
    const invalidPacking = await reportRequest();
    assert.equal(invalidPacking?.status, 500);
    assert.equal((await invalidPacking?.json()).code, "ATTENDANCE_DATA_INVALID",
      "the packer must reject malformed legacy split data instead of truncating it");

    const bulk = sql.prepare(`INSERT INTO journal_entries
      (family_id, book_id, id, actor_id, effective_date, created_at, currency, amount_minor, kind,
       cash_account_id, category_account_id, idempotency_key, request_hash, payment_lines, attendance_record)
      VALUES ('family','book',?,'owner',?,?,'USD',1,'income','doctor-a','fees',?,?,?,1)`);
    for (let index = 0; index < 5000; index++) {
      bulk.run(`bulk-${index}`, today, Date.now() + index, `bulk-key-${index}`, "fixture-hash",
        JSON.stringify([{accountId: "doctor-a", method: "cash", amountMinor: 1}]));
    }
    const largePackedRows = sql.prepare(attendanceReportBatchesSql).all(
      "family", "book", "doctor-a", yesterday, today, "family", "book", "doctor-a", yesterday, today) as {
        batch: number; rowCount: number; invalidRows: number; payloadBytes: number; payload: string;
      }[];
    assert.equal(largePackedRows.length, 21, "5001 rows are held in 21 bounded JSON cells");
    assert.equal(largePackedRows.reduce((count, row) => count + row.rowCount, 0), 5001);
    assert.equal(largePackedRows.reduce((count, row) => count + row.invalidRows, 0), 1);
    assert.ok(largePackedRows.every((row, index) => row.batch === index &&
      row.rowCount <= 250 && row.payloadBytes <= 1_900_000 && JSON.parse(row.payload).length === row.rowCount));
    const limited = await reportRequest();
    assert.equal(limited?.status, 422);
    assert.equal((await limited?.json()).code, "ATTENDANCE_REPORT_LIMIT");
  } finally {
    sql.close();
  }
});
