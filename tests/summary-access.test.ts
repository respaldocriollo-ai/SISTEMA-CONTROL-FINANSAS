import worker from "../src/worker.ts";
import {test} from "node:test";
import assert from "node:assert/strict";
import {fixture,adapter} from "./planning-fixture.ts";

test("summary requires a current membership in the actual family and a valid session",async()=>{
  const {sql,call}=await fixture();
  const path="summary?from=2024-01-01&to=2024-01-31";
  const read=(user:string)=>call(path,"GET",undefined,user);
  try {
    assert.equal((await call("entries","POST",{currency:"USD",kind:"expense",amountMinor:"1000",
      effectiveDate:"2024-01-31",lateReason:"Historical posting",cashAccountId:"cash",categoryAccountId:"expense"})).status,201);
    assert.equal((await read("b")).body.netMinor,"-1000");
    assert.equal((await read("c")).status,404);
    assert.equal((await read("d")).status,401);
    assert.equal((await call(path,"GET",undefined,"a","k","missing")).status,404);
    assert.equal((await call("summary?from=2024-01-01&to=2025-02-01")).status,400);
    sql.exec("UPDATE family_memberships SET revoked_at=1 WHERE user_id='b'");
    assert.equal((await read("b")).status,404);
    sql.exec("UPDATE sessions SET revoked_at=created_at+1 WHERE user_id='a'");
    assert.equal((await read("a")).status,401);
  } finally {sql.close();}
});

test("worker dispatches account writes to the catalog and reads to the journal",async()=>{
  const {sql}=await fixture();
  const DB=adapter(sql);
  const origin="https://app.test";
  const send=(resource:string,body?:object)=>worker.fetch(new Request(
    origin+"/api/v1/books/one/"+resource+"?familyId=home&from=2024-01-01&to=2024-01-31",{
      method:body?"POST":"GET",body:JSON.stringify(body),
      headers:{origin,"content-type":"application/json",cookie:"__Host-finansas_session="+"a".repeat(64)}
    }),{DB});
  try {
    assert.equal((await send("accounts",{kind:"income",name:"Ventas"})).status,201);
    assert.equal((await send("accounts")).status,200);
    assert.equal((await send("summary")).status,200);
  } finally {sql.close();}
});
