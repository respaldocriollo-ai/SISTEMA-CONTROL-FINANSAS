import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { cashClosuresRoute } from "../src/cash-closures.ts";
import { cashCutReportRoute, financeReportSql } from "../src/cash-cut-report.ts";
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

test("financing cash events flow into account, project and cashier closes without crossing account scope", async () => {
  const sql = new DatabaseSync(":memory:");
  try {
    const directory = new URL("../migrations/", import.meta.url);
    for (const name of readdirSync(directory).filter(name => name.endsWith(".sql")).sort()) {
      sql.exec(readFileSync(new URL(name, directory), "utf8"));
    }
    const date = new Date().toISOString().slice(0, 10);
    const recordedAt = Date.now() - 10_000;
    sql.exec(`
      INSERT INTO users VALUES ('owner','Owner','x',NULL),('cashier','Assistant','x',NULL);
      INSERT INTO families VALUES ('family','Family');
      INSERT INTO books(family_id,id,kind,name,currency,time_zone) VALUES ('family','book','project','Project','USD','UTC');
      INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
        ('family','book','cash-a','Cash A','cash'),('family','book','cash-b','Cash B','cash');
      INSERT INTO family_memberships VALUES ('family','owner','owner',NULL);
      INSERT INTO finance_contracts(family_id,book_id,id,kind,name,counterparty,currency,start_date,
        limit_minor,cut_day,due_day,actor_id,created_at,idempotency_key,fingerprint)
      VALUES ('family','book','loan-a','borrowed','Loan A','Private counterparty','USD','2020-01-01',100000,NULL,NULL,
        'owner',1,'contract-a','${"a".repeat(64)}'),
        ('family','book','loan-b','borrowed','Loan B','Private counterparty','USD','2020-01-01',100000,NULL,NULL,
        'owner',1,'contract-b','${"b".repeat(64)}');
    `);
    const save = (event: {id: string; contract: string; sequence: number; operation: string; amount: number;
      account: string; method: string; reversal?: string; at?: number}) => {
      sql.prepare(`INSERT INTO finance_events
        (family_id,book_id,id,contract_id,sequence,currency,operation,effective_date,recorded_at,actor_id,
         reason,external_reference,idempotency_key,fingerprint,principal_minor,interest_minor,fee_minor,cash_account_id,
         purchase_account_id,interest_category_id,fee_category_id,method,purchase_event_id,reversal_of_event_id,local_today)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run("family","book",event.id,event.contract,event.sequence,"USD",event.operation,date,event.at ?? recordedAt,
          "owner","PRIVATE_REASON",`PRIVATE_REFERENCE-${event.id}`,`key-${event.id}`,"c".repeat(64),event.amount,0,0,
          event.account,null,null,null,event.method,null,event.reversal ?? null,date);
    };
    save({id:"draw-a",contract:"loan-a",sequence:1,operation:"disbursement",amount:10000,account:"cash-a",method:"transfer"});
    save({id:"pay-a",contract:"loan-a",sequence:2,operation:"payment",amount:2500,account:"cash-a",method:"cash"});
    save({id:"reverse-a",contract:"loan-a",sequence:3,operation:"payment",amount:2500,account:"cash-a",method:"cash",reversal:"pay-a"});
    save({id:"draw-b",contract:"loan-b",sequence:1,operation:"disbursement",amount:700,account:"cash-b",method:"deposit"});

    const ownerToken = "a".repeat(64);
    const cashierToken = "b".repeat(64);
    for (const [token, user] of [[ownerToken, "owner"], [cashierToken, "cashier"]]) {
      sql.prepare("INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES (?,?,?,?)")
        .run(await tokenHash(token), user, Date.now(), Date.now() + 60_000);
    }
    const db = adapter(sql);
    const origin = "https://app.test";
    const close = (accountId: string | null, token = ownerToken, method = "POST", opening = "1000", counted = "1000") => {
      const query = new URLSearchParams({familyId:"family", date});
      if (accountId) query.set("accountId", accountId);
      const body = method === "POST" ? JSON.stringify({date, openingCashMinor:opening, countedCashMinor:counted, note:""}) : undefined;
      return cashClosuresRoute(new Request(`${origin}/api/v1/books/book/cash-closure?${query}`, {
        method, headers:{cookie:`__Host-finansas_session=${token}`, ...(body ? {origin,"content-type":"application/json"} : {})}, body,
      }), db, new Headers());
    };

    const accountCloseResponse = await close("cash-a");
    assert.equal(accountCloseResponse?.status, 201, JSON.stringify(await accountCloseResponse?.clone().json()));
    const accountClose = (await accountCloseResponse!.json()).closure;
    assert.equal(accountClose.cashNetMinor, "0", "the payment and its reversal cancel in cash");
    assert.equal(accountClose.transferNetMinor, "10000", "the disbursement is counted in the transfer method");
    assert.equal(accountClose.expectedCashMinor, "1000", "non-cash finance flows do not inflate the till cash");

    save({id:"late-a",contract:"loan-a",sequence:4,operation:"payment",amount:1000,account:"cash-a",method:"cash",
      at:accountClose.closedAt + 1000});
    assert.equal(sql.prepare("SELECT COUNT(*) AS count FROM finance_events WHERE family_id='family' AND book_id='book' AND effective_date=? AND recorded_at>=? AND cash_account_id='cash-a'")
      .get(date, accountClose.closedAt)?.count, 1);
    const closureRead = await close("cash-a", ownerToken, "GET");
    assert.equal((await closureRead!.json()).closure.laterEntries, 1, "late finance events are counted after a saved close");

    const reportRequest = (token = ownerToken, account = "cash-a") => {
      const params = new URLSearchParams({familyId:"family",accountId:account,from:date,to:date});
      return cashCutReportRoute(new Request(`${origin}/api/v1/books/book/cash-cut-report?${params}`, {
        headers:{cookie:`__Host-finansas_session=${token}`},
      }), db, new Headers());
    };
    const reportResponse = await reportRequest();
    assert.equal(reportResponse?.status, 200);
    const report = await reportResponse!.json();
    assert.equal(report.days[0].changed, 1, "a finance movement posted after close marks the date changed");
    assert.deepEqual(report.financeMovements.map((row: {id:string;signedMinor:string;isReversed:boolean;isReversal:boolean}) =>
      [row.id,row.signedMinor,row.isReversed,row.isReversal]), [
        ["draw-a","10000",false,false], ["pay-a","-2500",true,false], ["reverse-a","2500",false,true], ["late-a","-1000",false,false],
      ]);
    assert.equal(report.financeMovements[0].principalMinor, "10000", "managers retain component checks in the report");
    assert.doesNotMatch(JSON.stringify(report), /PRIVATE_REASON|PRIVATE_REFERENCE|Private counterparty|loan-a/);
    assert.match(sql.prepare(`EXPLAIN QUERY PLAN ${financeReportSql}`).all("family","book","cash-a",date,date)
      .map(row => String(row["detail"] ?? "")).join("\n"), /finance_by_cash/);
    assert.equal((await reportRequest(ownerToken,"cash-b"))?.status, 200);

    sql.exec(`INSERT INTO cashier_grants VALUES ('grant','family','book','cashier','owner',1,NULL);
      INSERT INTO cashier_accounts VALUES ('grant','family','book','cash-a');`);
    const cashierReportResponse = await reportRequest(cashierToken);
    assert.equal(cashierReportResponse?.status, 200, "cashiers can see financing in their assigned cash account");
    const cashierReport = await cashierReportResponse!.json();
    assert.equal(cashierReport.financeMovements[0].signedMinor, "10000");
    assert.equal(cashierReport.financeMovements[0].method, "transfer");
    assert.equal("principalMinor" in cashierReport.financeMovements[0], false, "cashiers never receive financing components");
    assert.equal("contractId" in cashierReport.financeMovements[0], false);
    assert.equal((await reportRequest(cashierToken,"cash-b"))?.status, 404, "cashiers cannot access financing in another account");

    const projectCloseResponse = await close(null);
    assert.equal(projectCloseResponse?.status, 201, JSON.stringify(await projectCloseResponse?.clone().json()));
    const projectClose = (await projectCloseResponse!.json()).closure;
    assert.equal(projectClose.cashNetMinor, "-1000");
    assert.equal(projectClose.transferNetMinor, "10000");
    assert.equal(projectClose.depositNetMinor, "700");

    const cashierCloseResponse = await close(null, cashierToken);
    assert.equal(cashierCloseResponse?.status, 201, JSON.stringify(await cashierCloseResponse?.clone().json()));
    const cashierClose = (await cashierCloseResponse!.json()).closure;
    assert.equal(cashierClose.cashNetMinor, "-1000");
    assert.equal(cashierClose.transferNetMinor, "10000");
  } finally {
    sql.close();
  }
});
