import assert from "node:assert/strict";
import { test } from "node:test";
import { diagnosticEvent } from "../src/diagnostics.ts";

test("technical diagnostics identify the API module without recording resource IDs", () => {
  const event = diagnosticEvent({
    code: "INTERNAL_ERROR",
    requestId: "request-1",
    version: "build-1",
    method: "POST",
    url: "https://app.test/api/v1/books/secret-book-id/entries/secret-entry-id?note=private",
    durationMs: 12.6,
  });
  assert.deepEqual(event, {
    code: "INTERNAL_ERROR", requestId: "request-1", version: "build-1", method: "POST",
    route: "/api/v1/books/:bookId/entries", durationMs: 13,
  });
  assert.equal(JSON.stringify(event).includes("secret"), false);
  assert.equal(JSON.stringify(event).includes("private"), false);
});

test("diagnostic duration cannot be negative and non-API routes are grouped", () => {
  assert.equal(diagnosticEvent({ code: "E", requestId: "r", version: "v", method: "GET",
    url: "https://app.test/assets/app.js", durationMs: -1 }).route, "/non-api");
  assert.equal(diagnosticEvent({ code: "E", requestId: "r", version: "v", method: "GET",
    url: "https://app.test/api/v1/health", durationMs: -1 }).durationMs, 0);
});

test("diagnostics distinguish report routes without copying unrecognized path segments", () => {
  const route = (path: string) => diagnosticEvent({ code: "E", requestId: "r", version: "v", method: "GET",
    url: "https://app.test" + path, durationMs: 1 }).route;
  assert.equal(route("/api/v1/books/resource/cash-cut-report?accountId=private"), "/api/v1/books/:bookId/cash-cut-report");
  assert.equal(route("/api/v1/reports/summary"), "/api/v1/reports/summary");
  assert.equal(route("/api/v1/books/resource/unrecognized-operation"), "/api/v1/books");
  assert.equal(route("/api/v1/private-resource"), "/api/unknown");
});

test("contract diagnostics keep account, family and contract identifiers private",()=>{
  const data=diagnosticEvent({code:"E",requestId:"r",version:"v",method:"PATCH",
    url:"https://app.test/api/v1/books/private/finance/contracts/private?familyId=private",durationMs:1});
  assert.equal(data.route,"/api/v1/books/:bookId/finance");
  assert.ok(!JSON.stringify(data).includes("private"));
});

test("diagnostic templates distinguish statement and event errors without exposing accounts or contracts",async()=>{
  const {safeEvent}=await import("../public/diagnostic-log.js" as string);
  for(const [path,route,operation] of [
    ["books/private/accounts/secret/statement","books/:bookId/accounts/:accountId/statement","account-statement"],
    ["books/private/finance/contracts/secret/events","books/:bookId/finance/contracts/:contractId/events","finance-events"],
    ["device-delegations","device-delegations","device-delegations"],
    ["books/private/notifications","books/:bookId/notifications","notifications"],
    ["books/private/legal-entity-events","books/:bookId/legal-entity-events","legal-entity-events"],
  ]){
    const url="https://app.test/api/v1/"+path+"?familyId=private";
    const data=diagnosticEvent({url,method:"GET",durationMs:20,code:"INTERNAL_ERROR",version:"local",requestId:"id"});
    const client=safeEvent(url,500,crypto.randomUUID(),"local","GET",20);
    assert.equal(data.route,"/api/v1/"+route);
    assert.equal(client.operation,operation);
    assert.doesNotMatch(JSON.stringify({data,client}),/secret|private/);
  }
});
