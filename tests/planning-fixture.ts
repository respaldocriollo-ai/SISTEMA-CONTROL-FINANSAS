import {cashActivityRoute} from "../src/cash-activity.ts";
import {feesRoute} from "../src/professional-fees.ts";
import {trialBalanceRoute} from "../src/trial-balance.ts";
import { financeContractsRoute } from "../src/finance-contracts.ts";
import { inventoryRoute } from "../src/inventory.ts";
import { outlookRoute } from "../src/outlook.ts";
import { obligationsRoute } from "../src/obligations.ts";
import {plansRoute} from "../src/plans.ts";
import {ledgerOperationsRoute} from "../src/ledger-operations.ts";
import {budgetRoute} from "../src/budgets.ts";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { agendaRoute } from "../src/agenda.ts";
import { journalRoute } from "../src/journal-routes.ts";
import type { Database, Statement } from "../src/database.ts";
import { tokenHash } from "../src/identity/crypto.ts";

export function adapter(sql: DatabaseSync): Database {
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
    async batch(statements) {
      sql.exec("BEGIN");
      try {
        const results=[];
        for (const statement of statements) results.push(await statement.run());
        sql.exec("COMMIT");
        return results;
      } catch (error) {
        sql.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

export async function fixture() {
  const sql = new DatabaseSync(":memory:");
  const dir = new URL("../migrations/", import.meta.url);
  for (const file of readdirSync(dir).filter(file => file.endsWith(".sql")).sort()) {
    sql.exec(readFileSync(new URL(file,dir),"utf8"));
  }
  sql.exec(`
    INSERT INTO families VALUES ('home','Home'), ('away','Away');
    INSERT INTO users VALUES ('a','Owner','x',NULL),('b','Reader','x',NULL),('c','Other','x',NULL);
    INSERT INTO family_memberships VALUES ('home','a','owner',NULL),('home','b','reader',NULL),('away','c','owner',NULL);
    INSERT INTO books(family_id,id,kind,name,currency,time_zone) VALUES
      ('home','one','project','Shop','USD','UTC'), ('home','two','project','Cafe','USD','UTC'),
      ('away','one','project','Other','USD','UTC');
    INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
      ('home','one','cash','Cash','cash'),('home','one','expense','Goods','expense');
  `);
  for (const id of ["a","b","c"]) sql.prepare(
    "INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES (?,?,?,?)")
    .run(await tokenHash(id.repeat(64)),id,Date.now(),Date.now()+60000);
  const db=adapter(sql);
  async function call(path:string, method="GET", body?:unknown, user="a", key="k1", book="one", origin="https://app.test") {
    const [resource,query=""]=path.split("?");
    const req=new Request("https://app.test/api/v1/books/"+book+"/"+resource+"?familyId=home&"+query,{
      method, headers:{origin,"content-type":"application/json","idempotency-key":key,
        cookie:"__Host-finansas_session="+user.repeat(64)},body:JSON.stringify(body),
    });
    const route = resource==="cash-activity" ? cashActivityRoute : resource==="trial-balance" ? trialBalanceRoute : resource.startsWith("finance/contracts") ? financeContractsRoute :
      resource.startsWith("obligations") ? obligationsRoute :
      resource.startsWith("inventory") ? inventoryRoute :
      resource==="outlook" ? outlookRoute :
      resource==="plans" ? plansRoute :
      resource==="transfers" ? ledgerOperationsRoute :
      resource==="sync" || resource.startsWith("entries") || resource==="report" || resource==="summary" || resource==="notifications" ? journalRoute :
      resource==="fees" ? feesRoute : resource==="budgets" ? budgetRoute : agendaRoute;
    const response = await route(req,db,new Headers());
    assert.ok(response);
    return {status:response.status,body:await response.json()};
  }
  return {sql,call};
}
