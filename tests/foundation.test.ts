import assert from "node:assert/strict";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { deliverEmail, type EmailMessage } from "../src/email.ts";
import type { Database } from "../src/database.ts";
import worker from "../src/worker.ts";

test("health reports the configured build and unknown API routes fail closed", async () => {
  const db = {
    prepare(query: string) {
      assert.equal(query, "SELECT 1 AS ready");
      const statement = {
        bind() { return statement; },
        async first() { return { ready: 1 }; },
        async all() { return { results: [] }; },
        async run() { return { meta: { changes: 0 } }; },
      };
      return statement;
    },
    async batch() { return []; },
  } as unknown as Database;
  const env = { APP_VERSION: "test-sha", DB: db };
  const health = await worker.fetch(new Request("https://app.test/api/v1/health"), env);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: "ok", version: "test-sha", dependencies: { d1: "ok" } });
  assert.equal(health.headers.get("cache-control"), "no-store");
  const missing = await worker.fetch(new Request("https://app.test/api/accounts"), env);
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).requestId, missing.headers.get("x-request-id"));
});

test("health marks D1 as degraded and keeps its failure detail private", async () => {
  const db = { prepare() { return { first: async () => { throw new Error("private database detail"); } }; } } as unknown as Database;
  const health = await worker.fetch(new Request("https://app.test/api/v1/health"), { APP_VERSION: "test-sha", DB: db });
  assert.equal(health.status, 503);
  const body = await health.json();
  assert.deepEqual(body, { status: "degraded", version: "test-sha", dependencies: { d1: "unavailable" },
    requestId: health.headers.get("x-request-id") });
  assert.equal(JSON.stringify(body).includes("private database detail"), false);
});

test("disabled email never calls the transport; enabled email requires a transport", async () => {
  const message: EmailMessage = {
    to: "test@example.org", template: "invitation", locale: "es", url: "https://app.test/invitation",
  };
  let sent = 0;
  const transport = { async send() { sent++; } };
  assert.equal(await deliverEmail(false, message, transport), "disabled");
  assert.equal(sent, 0);
  await assert.rejects(deliverEmail(true, message), /EMAIL_TRANSPORT_REQUIRED/);
  assert.equal(await deliverEmail(true, message, transport), "sent");
  assert.equal(sent, 1);
});

test("projects cannot reference a legal entity in another family", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(readFileSync("migrations/0001_workspace.sql", "utf8"));
    db.exec("INSERT INTO families VALUES ('a','Family A'), ('b','Family B')");
    db.exec("INSERT INTO legal_entities VALUES ('a','entity','Entity A','EC',NULL)");
    const insert = db.prepare("INSERT INTO books VALUES (?, ?, 'entity', 'project', 'Shop', 'USD', 'America/Guayaquil', NULL)");
    assert.throws(() => insert.run("b", "project"), /FOREIGN KEY/);
    assert.equal(insert.run("a", "project").changes, 1);
  } finally {
    db.close();
  }
});
