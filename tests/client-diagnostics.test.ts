import {test} from "node:test";
import assert from "node:assert/strict";
const {safeEvent,apiFetch,clearDiagnostics,diagnosticSnapshot}=await import("../public/diagnostic-log.js" as string);
test("technical event allowlist strips IDs, payloads, raw errors and credentials",()=>{
  const request=crypto.randomUUID();
  const event=safeEvent("/api/v1/books/secret/entries/secret?token=secret",503,request,"a".repeat(40),"POST",2.8);
  assert.equal(event.operation,"entries");
  assert.equal(event.durationMs,3);
  assert.equal(event.requestId,request);
  assert.ok(!JSON.stringify(event).includes("secret"));
  const unknown=safeEvent("/api/v1/secret",500,"secret","secret","secret",0);
  assert.ok(!JSON.stringify(unknown).includes("secret"));
  assert.equal(safeEvent("/app.js",500),null);
});
test("bounded transient log observes service errors without changing responses",async(t)=>{
  clearDiagnostics();
  let status=401;
  const stub=t.mock.method(globalThis,"fetch",async()=>new Response("sensitive",{status}));
  for (const code of [400,401,403,404,409,422]) {
    status=code;
    assert.equal((await apiFetch("/api/v1/auth/login")).status,status);
  }
  assert.deepEqual(diagnosticSnapshot().events,[]);
  status=503;
  for(let i=0;i<14;i++) {
    const response=await apiFetch("/api/v1/books/sensitive/report?token=sensitive");
    assert.equal(await response.text(),"sensitive");
  }
  status=429;
  await apiFetch("/api/v1/health");
  assert.equal(diagnosticSnapshot().events.length,12);
  assert.equal(diagnosticSnapshot().events[0].status,429);
  assert.ok(!JSON.stringify(diagnosticSnapshot()).includes("sensitive"));
  stub.mock.mockImplementation(async()=>{throw Error("sensitive network failure");});
  await assert.rejects(apiFetch("/api/v1/health"),/sensitive network failure/);
  assert.equal(diagnosticSnapshot().events[0].status,0);
  const pending=apiFetch("/api/v1/health");
  clearDiagnostics();
  await assert.rejects(pending);
  assert.equal(diagnosticSnapshot().events.length,0);
});

test("browser diagnostics for contracts use a fixed finance label",()=>{
  const data=safeEvent("/api/v1/books/private/finance/contracts/private?familyId=private",503,crypto.randomUUID(),"local","PATCH",1);
  assert.equal(data.operation,"finance");
  assert.ok(!JSON.stringify(data).includes("private"));
});

test("screen failures contain only known local module and line, without arbitrary URLs or stack traces",async()=>{
  const {runtimeEvent}=await import("../public/diagnostic-log.js" as string);
  const origin="https://app.test";
  const event=runtimeEvent("runtime",origin+"/journal.js?token=private#private",123,origin);
  assert.equal(event.operation,"journal");
  assert.equal(event.line,123);
  assert.ok(!JSON.stringify(event).includes("private"));
  for(const path of ["/private.js","https://private.test/journal.js","/api/v1/books/private/journal.js","data:text/plain,private"]){
    const log=runtimeEvent("resource",path,32,origin);
    assert.equal(log.operation,"interface");
    assert.equal(log.line,null);
    assert.ok(!JSON.stringify(log).includes("private"));
  }
  assert.equal(runtimeEvent("private",null,null,origin),null);
  assert.equal(runtimeEvent("rejection",null,null,origin).operation,"interface");
  const fiscal=safeEvent("/api/v1/families/private/legal-entities/private/fiscal-workpaper?month=private",500);
  assert.equal(fiscal.operation,"fiscal-workpaper");
  assert.ok(!JSON.stringify(fiscal).includes("private"));
});
