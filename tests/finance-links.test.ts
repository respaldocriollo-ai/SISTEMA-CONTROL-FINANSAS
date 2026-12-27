import {test} from "node:test";
import assert from "node:assert/strict";
import {fixture} from "./planning-fixture.ts";

test("linked installment is scoped, idempotent, immutable, counted once and blocks premature archival",async()=>{
  const {call,sql}=await fixture();
  try {
    const path="finance/contracts";
    const contract={name:"Equipment",kind:"borrowed",counterparty:"Bank",currency:"USD",
      startDate:"2024-01-01",limitMinor:"100000"};
    const creation=await call(path,"POST",contract);
    assert.equal(creation.status,201);
    const contractId=creation.body.id;
    const due={contractId,direction:"payable",kind:"loan",counterparty:"Bank",currency:"USD",amountMinor:"11000",
      dueDate:"2024-02-01",breakdown:{principalMinor:"10000",interestMinor:"900",feeMinor:"100"}};
    const post=(body:unknown,key="first",book="one")=>call("obligations","POST",body,"a",key,book);
    for(const patch of [{contractId:"missing"},{counterparty:"Other"},{direction:"receivable"},
      {kind:"card",breakdown:undefined},{dueDate:"2023-12-31"}])
      assert.equal((await post({...due,...patch})).status,409);
    assert.equal((await post(due,"first","two")).status,409);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM obligations").get()?.n,0);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM finance_schedule_details").get()?.n,0);
    const saved=await post(due);
    assert.equal(saved.status,201);
    assert.deepEqual(await post(due),saved);
    assert.equal((await post({...due,contractId:undefined})).status,409);
    const list=(await call("obligations")).body;
    assert.deepEqual((await call("obligations?state=open&contractId="+contractId)).body,list);
    const other=(await call("obligations?state=open&contractId=other")).body;
    assert.equal(other.payableMinor,"0");
    assert.deepEqual(other.obligations,[]);
    assert.equal((await call("obligations?contractId=")).status,400);
    assert.equal(list.payableMinor,"11000");
    assert.equal(list.obligations[0].contractName,"Equipment");
    assert.equal(list.obligations[0].contractId,contractId);
    assert.throws(()=>sql.exec("DELETE FROM finance_schedule_links"),/IMMUTABLE/);
    const archive=()=>call(path+"/"+contractId,"PATCH",{currency:"USD",archived:true,revision:1,reason:"Closed"},"a","archive");
    assert.equal((await archive()).body.code,"FINANCE_OPEN_SCHEDULE");
    assert.equal((await call("obligations/"+saved.body.id+"/cancel","POST",{currency:"USD",revision:1,reason:"Wrong due date"})).status,201);
    assert.equal((await archive()).status,200);
    assert.equal((await post(due,"another")).status,409);
    assert.deepEqual(await post(due),saved);
    assert.equal((await call("obligations")).body.payableMinor,"0");
  } finally {sql.close();}
});
