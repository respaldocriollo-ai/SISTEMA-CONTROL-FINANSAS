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
        ('family','book','a','Doctor A','cash'),('family','book','b','Doctor B','cash');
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
        ('family','book','a','2024-02-03','close-3','assistant',3,'USD',100,100,0,0,0,0,0,0,0,0,0,'private note');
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
    assert.deepEqual(report.days.map((row: { attentions: number | null }) => row.attentions), [6, 0, null]);
    assert.equal(report.days[0].expected, "225");
    assert.equal(report.days[0].difference, "0");
    assert.equal(report.days[0].creditCard, "20");
    assert.equal(report.days[0].attentionAfterClose, 1);
    assert.equal(report.days[1].closureId, null);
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
  };
  const full = await buildCashCutFile(report, "es", "xlsx").text();
  assert.match(full, /name="Detalle diario"/);
  assert.match(full, /name="Resumen"/);
  assert.match(full, /autoFilter ref="A1:S30"/);
  assert.match(full, /state="frozen"/);
  assert.match(full, /<c r="B2"><v>0<\/v><\/c>/);
  assert.match(full, /Fecha futura/);
  const selection = new Set(["2024-02-01", "2024-02-29"]);
  const chosen = await buildCashCutFile(report, "es", "xlsx", selection).text();
  assert.match(chosen, /autoFilter ref="A1:S3"/);
  assert.match(chosen, /2024-02-29/);
  assert.doesNotMatch(chosen, /2024-02-15/);
});
