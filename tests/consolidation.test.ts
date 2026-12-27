import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { consolidationRoute, consolidationSummarySql } from "../src/consolidation.ts";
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

test("family summary keeps each project's native currency separate and blocks conversions", async () => {
  const sql = new DatabaseSync(":memory:");
  try {
    const directory = new URL("../migrations/", import.meta.url);
    for (const name of readdirSync(directory).filter(name => name.endsWith(".sql")).sort()) {
      sql.exec(readFileSync(new URL(name, directory), "utf8"));
    }
    sql.exec(`
      INSERT INTO users VALUES ('owner','Owner','x',NULL);
      INSERT INTO families VALUES ('family','Family');
      INSERT INTO family_memberships VALUES ('family','owner','owner',NULL);
      INSERT INTO users VALUES ('other-owner','Other owner','y',NULL);
      INSERT INTO families VALUES ('foreign-family','Foreign family');
      INSERT INTO family_memberships VALUES ('foreign-family','other-owner','owner',NULL);
      INSERT INTO books(family_id,id,kind,name,currency,time_zone) VALUES
        ('family','usd-a','project','USD shop A','USD','UTC'),
        ('family','usd-b','project','USD shop B','USD','UTC'),
        ('family','jpy','project','JPY shop','JPY','UTC'),
        ('foreign-family','foreign-usd','project','Foreign USD','USD','UTC');
      INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
        ('family','usd-a','cash','Cash','cash'),('family','usd-a','income','Income','income'),('family','usd-a','expense','Expense','expense'),
        ('family','usd-b','cash','Cash','cash'),('family','usd-b','income','Income','income'),('family','usd-b','expense','Expense','expense'),
        ('family','jpy','cash','Cash','cash'),('family','jpy','income','Income','income'),('family','jpy','expense','Expense','expense');
    `);
    const addEntry = sql.prepare(`INSERT INTO journal_entries
      (family_id,book_id,id,actor_id,effective_date,created_at,currency,amount_minor,kind,
       cash_account_id,category_account_id,idempotency_key,request_hash)
      VALUES ('family',?,?, 'owner','2026-12-20',1,?,?,?,'cash',?,?,?)`);
    addEntry.run("usd-a", "usd-income-a", "USD", 10_000, "income", "income", "income-a", "hash-a");
    addEntry.run("usd-a", "usd-expense-a", "USD", 2_500, "expense", "expense", "expense-a", "hash-b");
    addEntry.run("usd-b", "usd-income-b", "USD", 3_000, "income", "income", "income-b", "hash-c");
    addEntry.run("jpy", "jpy-income", "JPY", 80_000, "income", "income", "income-j", "hash-d");

    assert.throws(() => addEntry.run("usd-a", "wrong-currency", "PEN", 100, "income",
      "income", "wrong-currency", "wrong-hash"), /CURRENCY_MISMATCH/);
    assert.throws(() => sql.exec("UPDATE journal_entries SET currency = 'PEN' WHERE id = 'usd-income-a'"),
      /CURRENCY_MISMATCH/);
    assert.throws(() => sql.exec("UPDATE books SET currency = 'PEN' WHERE id = 'usd-a'"),
      /BOOK_CURRENCY_IMMUTABLE/);

    const token = "c".repeat(64);
    sql.prepare("INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES (?,?,?,?)")
      .run(await tokenHash(token), "owner", Date.now(), Date.now() + 60_000);
    const db = adapter(sql);
    const origin = "https://app.test";
    const query = new URLSearchParams({ familyId: "family", from: "2026-12-01", to: "2026-12-31" });
    const plan = sql.prepare(`EXPLAIN QUERY PLAN ${consolidationSummarySql}`)
      .all("family", "owner", "2026-12-01", "2026-12-31", "2026-12-01", "2026-12-31")
      .map(row => String((row as { detail: string }).detail)).join("\n");
    assert.match(plan, /journal_by_date|journal_by_category_date/);
    const request = (method = "GET", path = "/api/v1/reports/summary") => consolidationRoute(
      new Request(`${origin}${path}?${query}`, { method, headers: { cookie: `__Host-finansas_session=${token}` } }),
      db, new Headers());
    assert.equal("concentration" in await (await request())!.json(), false);
    query.set("monitor", "1");
    const response = await request();
    assert.equal(response?.status, 200);
    const report = await response!.json();
    assert.deepEqual(report.totals, [
      { currency: "JPY", bookCount: 1, incomeMinor: "80000", expenseMinor: "0", netMinor: "80000" },
      { currency: "USD", bookCount: 2, incomeMinor: "13000", expenseMinor: "2500", netMinor: "10500" },
    ]);
    assert.deepEqual(report.concentration, [], "a 76.92% source stays below the 80% threshold");
    addEntry.run("usd-a", "extra", "USD", 2000, "income", "income", "income-extra", "hash-extra");
    const concentrated = await (await request())!.json();
    assert.deepEqual(concentrated.concentration,
      [{currency:"USD", source:"USD shop A", incomeMinor:"12000"}], "exactly 80% triggers for USD only");
    assert.equal("converted" in report, false);
    assert.equal("estimate" in report, false);
    assert.equal("total" in report, false, "the response has no cross-currency grand total");

    const foreignQuery = new URLSearchParams({ familyId: "foreign-family", from: "2026-12-01", to: "2026-12-31" });
    const foreignResponse = await consolidationRoute(new Request(`${origin}/api/v1/reports/summary?${foreignQuery}`,
      { headers: { cookie: `__Host-finansas_session=${token}` } }), db, new Headers());
    assert.equal(foreignResponse?.status, 404, "family membership is required to see consolidated totals");

    const entriesBefore = sql.prepare("SELECT COUNT(*) AS count FROM journal_entries").get() as { count: number };
    sql.prepare(`INSERT INTO consolidation_snapshots (family_id,id,actor_id,created_at,fingerprint,payload)
      VALUES ('family','00000000-0000-0000-0000-000000000000','owner',1,'legacy-fingerprint',?)`)
      .run(JSON.stringify({ from: "2026-12-01", to: "2026-12-31", estimate: { currency: "USD" } }));
    const snapshotsBefore = sql.prepare("SELECT COUNT(*) AS count FROM consolidation_snapshots").get() as { count: number };
    const conversion = await request("POST");
    assert.equal(conversion?.status, 410);
    assert.equal((await conversion?.json()).code, "CURRENCY_CONVERSION_DISABLED");
    const legacyHistory = await request("GET", "/api/v1/reports/summary/snapshots");
    assert.equal(legacyHistory?.status, 410);
    assert.equal((await legacyHistory?.json()).code, "CURRENCY_CONVERSION_DISABLED");
    const legacySnapshot = await request("GET", "/api/v1/reports/summary/snapshots/00000000-0000-0000-0000-000000000000");
    assert.equal(legacySnapshot?.status, 410);
    assert.equal((await legacySnapshot?.json()).code, "CURRENCY_CONVERSION_DISABLED");
    assert.equal((sql.prepare("SELECT COUNT(*) AS count FROM journal_entries").get() as { count: number }).count, entriesBefore.count);
    assert.equal((sql.prepare("SELECT COUNT(*) AS count FROM consolidation_snapshots").get() as { count: number }).count, snapshotsBefore.count);
  } finally {
    sql.close();
  }
});

test("family summary downloads preserve separate currency rows in CSV, XLSX and PDF", async () => {
  const { buildConsolidationFile, consolidationCsv } = await import("../public/consolidation-export.js" as string) as {
    buildConsolidationFile(report: unknown, locale: string, format: string): Blob;
    consolidationCsv(report: unknown, locale: string): string;
  };
  const report = { from: "2026-12-01", to: "2026-12-31", totals: [
    { currency: "JPY", bookCount: 1, incomeMinor: "80000", expenseMinor: "0", netMinor: "80000" },
    { currency: "USD", bookCount: 2, incomeMinor: "13000", expenseMinor: "2500", netMinor: "10500" },
  ] };
  const csv = consolidationCsv(report, "es");
  assert.match(csv, /JPY/);
  assert.match(csv, /USD/);
  assert.match(csv, /80000/);
  assert.doesNotMatch(csv, /convertid|estimaci|cotizaci/i);

  const xlsx = await buildConsolidationFile(report, "es", "xlsx").text();
  assert.match(xlsx, /JPY/);
  assert.match(xlsx, /USD/);
  assert.doesNotMatch(xlsx, /convertid|estimaci|cotizaci/i);
  const pdf = await buildConsolidationFile(report, "es", "pdf").text();
  assert.ok(pdf.includes(Buffer.from("JPY").toString("hex")));
  assert.ok(pdf.includes(Buffer.from("USD").toString("hex")));
  assert.ok(!pdf.toLowerCase().includes(Buffer.from("convertido").toString("hex")));
});
