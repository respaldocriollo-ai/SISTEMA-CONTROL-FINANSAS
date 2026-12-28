import {test} from "node:test";
import assert from "node:assert/strict";
import {fixture} from "./planning-fixture.ts";

test("register sync distinguishes a family revision from the cashier's own receipts",async()=>{
  const {sql,call}=await fixture();
  const path="sync?from=2024-01-31&to=2024-01-31";
  const post={currency:"USD",kind:"expense",amountMinor:"1000",effectiveDate:"2024-01-31",
    lateReason:"Historical posting",cashAccountId:"cash",categoryAccountId:"expense",note:"Private note"};
  try{
    assert.equal((await call(path,"GET",undefined,"c")).status,404);
    assert.equal((await call("sync?from=2024-01-01&to=2024-03-31")).status,400);
    assert.deepEqual((await call(path)).body,{revision:0});
    sql.exec(`INSERT INTO cashier_grants VALUES ('g','home','one','c','a',1,NULL);
      INSERT INTO cashier_accounts VALUES ('g','home','one','cash'), ('g','home','one','expense')`);
    assert.equal((await call("entries","POST",post)).status,201);
    assert.deepEqual((await call(path,"GET",undefined,"c")).body,{receipts:[]});
    const mine=await call("entries","POST",post,"c","mine");
    assert.equal(mine.status,201);
    assert.deepEqual((await call(path)).body,{revision:2});
    const data=await call(path+"&cash=cash","GET",undefined,"c");
    assert.equal(data.body.receipts.length,1);
    assert.equal(data.body.receipts[0].id,mine.body.entry.id);
    assert.ok(!("note" in data.body.receipts[0]));
    assert.deepEqual((await call(path+"&cash=other","GET",undefined,"c")).body,{receipts:[]});
    sql.exec("UPDATE cashier_grants SET revoked_at=2 WHERE id='g'");
    assert.equal((await call(path,"GET",undefined,"c")).status,404);
  }finally{sql.close();}
});
