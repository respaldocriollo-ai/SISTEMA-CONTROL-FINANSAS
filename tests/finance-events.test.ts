import {consolidationSummarySql} from "../src/consolidation.ts";
import {test} from "node:test";
import assert from "node:assert/strict";
import {adapter,fixture} from "./planning-fixture.ts";
import worker from "../src/worker.ts";

async function setup(kind="borrowed"){
  const {sql,call}=await fixture();
  const {body:{id}}=await call("finance/contracts","POST",{currency:"USD",kind,name:"Equipment",
    counterparty:"Bank",startDate:"2024-01-01",limitMinor:"100000",
    ...(kind==="card"?{cutDay:15,dueDay:30}:{})});
  const db=adapter(sql);
  async function send(body?:unknown,key="expense",actor="a",enabled=true,origin="https://app.test",book="one",query=""){
    const res=await worker.fetch(new Request("https://app.test/api/v1/books/"+book+"/finance/contracts/"+id+"/events?familyId=home"+query,
      {method:body?"POST":"GET",body:body?JSON.stringify(body):undefined,
        headers:{cookie:"__Host-finansas_session="+actor.repeat(64),origin,"content-type":"application/json","idempotency-key":key}}),
      {DB:db,...(enabled?{FINANCE_EVENTS_ENABLED:"true"}:{})});
    return {status:res.status,body:await res.json()};
  }
  return {sql,call,send,id};
}

const common={sequence:1,currency:"USD",effectiveDate:"2024-01-12",reason:"Historical event"};
const principal={...common,operation:"disbursement",cashId:"cash",method:"transfer",principalMinor:"100000"};
const payment={...common,operation:"payment",sequence:2,principalMinor:"10000",interestMinor:"1000",cashId:"cash",method:"deposit",interestId:"expense"};

test("finance event API is opt-in, validates business inputs and retries without a duplicate",async()=>{
  const {sql,send,call}=await setup();
  try{
    assert.equal((await send(principal,"p","a",false)).status,404);
    assert.equal((await send(principal,"p","x")).status,401);
    assert.equal((await send(principal,"p","b")).status,404);
    assert.equal((await send(principal,"p","a",true,"https://else.test")).status,403);
    assert.equal((await send(principal,"p","a",true,undefined,"two")).status,404);
    for(const invalid of [{principalMinor:100},{principalMinor:"0"},{currency:"MXN"},{effectiveDate:"2024-02-30"},
      {sequence:0},{postings:[]},{method:"card"},{operation:"refund"},{interestId:"expense"},{reason:""}]){
      assert.ok([400,422].includes((await send({...principal,...invalid},"p")).status));
    }
    const original=await send(principal,"p");
    assert.equal(original.status,201,JSON.stringify(original));
    assert.deepEqual(await send(principal,"p"),original);
    assert.equal((await send({...principal,reason:"Other"},"p")).status,409);
    const second=await send(payment,"q");
    assert.equal(second.status,201,JSON.stringify(second));
    assert.equal((await send()).body.events.length,2);
    assert.equal((await send(undefined,"","b")).body.events[0].interestMinor,"1000");
    const balance=()=>sql.prepare("SELECT SUM(delta_minor) n FROM finance_event_deltas").get()?.n;
    assert.equal(balance(),90000);
    assert.equal((await call("outlook")).body.ledgerMinor,"89000");
    const trial=await call("trial-balance?from=2024-01-01&to=2024-01-31");
    assert.equal(trial.body.totals.closingCreditMinor,"90000");
    assert.equal(trial.body.rows.find((r:{kind:string})=>r.kind==="liability").closingCreditMinor,"90000");
    assert.equal(sql.prepare("SELECT SUM(signed_minor) n FROM cash_lines_v2").get()?.n,89000);
    assert.equal(sql.prepare("SELECT SUM(result_minor) n FROM result_lines_v2").get()?.n,-1000);
    const period=["2024-01-01","2024-01-31"];
    const summary=sql.prepare(consolidationSummarySql).get("home","a",...period,...period);
    assert.equal(summary?.expenseMinor,"1000");
    assert.equal(summary?.incomeMinor,"0");
    const reverse={...common,sequence:3,reversalOf:second.body.id,reason:"Incorrect installment"};
    assert.equal((await send(reverse,"r")).status,201);
    assert.equal(balance(),100000);
    assert.equal((await send({...reverse,sequence:4},"r2")).status,409);
    assert.equal((await send({...payment,principalMinor:"100001",sequence:4},"over")).status,422);
  }finally{sql.close();}
});

test("card event records expense before settlement and rejects a refund beyond the purchase",async()=>{
  const {sql,send}=await setup("card");
  try{
    const charge=await send({...common,operation:"purchase",purchaseId:"expense",principalMinor:"6000"},"buy");
    assert.equal(charge.status,201,JSON.stringify(charge));
    const refund={...common,operation:"refund",sequence:2,purchaseId:"expense",principalMinor:"1200",purchaseEventId:charge.body.id};
    assert.equal((await send(refund,"refund")).status,201);
    assert.equal((await send({...refund,sequence:3,principalMinor:"5000"},"excess")).status,422);
    assert.equal((await send({...common,operation:"payment",method:"transfer",sequence:3,principalMinor:"4800",
      effectiveDate:"2024-02-10",cashId:"cash"},"payment")).status,201);
    assert.equal(sql.prepare("SELECT SUM(result_minor) n FROM result_lines_v2 WHERE effective_date<'2024-02-01'").get()?.n,-4800);
    assert.equal(sql.prepare("SELECT SUM(signed_minor) n FROM cash_lines_v2 WHERE effective_date>='2024-02-01'").get()?.n,-4800);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM result_lines_v2 WHERE effective_date>='2024-02-01'").get()?.n,0);
  }finally{sql.close();}
});
