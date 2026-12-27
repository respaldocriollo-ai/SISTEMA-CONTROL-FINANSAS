import {test} from "node:test";
import assert from "node:assert/strict";
import {adapter,fixture} from "./planning-fixture.ts";
import worker from "../src/worker.ts";

test("monthly detail matches categories for card refunds, reversals and subsequent settlement",async()=>{
  const {sql,call}=await fixture();
  try {
    const {body:{id}}=await call("finance/contracts","POST",{currency:"USD",kind:"card",name:"Travel",
      counterparty:"Bank",startDate:"2024-01-01",limitMinor:"100000",cutDay:15,dueDay:30});
    const db=adapter(sql);
    let sequence=0;
    async function post(event:object){
      const body={currency:"USD",effectiveDate:"2024-01-12",reason:"History",sequence:++sequence,...event};
      const res=await worker.fetch(new Request("https://app.test/api/v1/books/one/finance/contracts/"+id+"/events?familyId=home",
        {method:"POST",body:JSON.stringify(body),headers:{cookie:"__Host-finansas_session="+"a".repeat(64),
          origin:"https://app.test","content-type":"application/json","idempotency-key":"report"+sequence}}),
        {DB:db,FINANCE_EVENTS_ENABLED:"true"});
      assert.equal(res.status,201);
      return res.json();
    }
    const purchase=await post({operation:"purchase",purchaseId:"expense",principalMinor:"6000"});
    const refund=await post({operation:"refund",purchaseId:"expense",principalMinor:"1200",purchaseEventId:purchase.id});
    const report=async()=> (await call("report?from=2024-01-01&to=2024-01-31")).body;
    const {validateProjectReport}=await import("../public/expense-analysis.js" as string);
    const jan=await report();
    const period={from:"2024-01-01",to:"2024-01-31",currency:"USD"};
    validateProjectReport(jan,period);
    assert.equal(jan.expenseMinor,"4800");
    assert.equal(jan.categories[0].expenseMinor,"4800");
    const credit=jan.transactions.find((t:{financeOperation:string})=>t.financeOperation==="refund");
    assert.deepEqual(credit.payments,[{method:"own_card_accrual",amountMinor:"1200",signedMinor:"-1200"}]);
    await post({reversalOf:refund.id});
    const corrected=await report();
    validateProjectReport(corrected,period);
    assert.equal(corrected.expenseMinor,"6000");
    assert.equal(corrected.transactions.find((t:{isReversal:boolean})=>t.isReversal).payments[0].signedMinor,"1200");
    await post({operation:"payment",principalMinor:"6000",cashId:"cash",method:"transfer",effectiveDate:"2024-02-10"});
    const feb=(await call("report?from=2024-02-01&to=2024-02-29")).body;
    assert.deepEqual([feb.expenseMinor,feb.transactions.length],["0",0]);
  }finally{sql.close();}
});

test("loan forecasts use the payment date, show components and reopen only on reversal date",async()=>{
  const {sql,call}=await fixture();
  try {
    const {body:{id}}=await call("finance/contracts","POST",{currency:"USD",kind:"borrowed",name:"Equipment",
      counterparty:"Bank",startDate:"2024-01-01",limitMinor:"100000"});
    const due=await call("obligations","POST",{contractId:id,direction:"payable",kind:"loan",counterparty:"Bank",
      currency:"USD",amountMinor:"11000",dueDate:"2024-02-01",
      breakdown:{principalMinor:"10000",interestMinor:"900",feeMinor:"100"}},"a","due");
    assert.equal(due.status,201);
    const db=adapter(sql);
    let sequence=0;
    async function post(event:object){
      const body={currency:"USD",reason:"History",sequence:++sequence,...event};
      const res=await worker.fetch(new Request("https://app.test/api/v1/books/one/finance/contracts/"+id+"/events?familyId=home",
        {method:"POST",body:JSON.stringify(body),headers:{cookie:"__Host-finansas_session="+"a".repeat(64),
          origin:"https://app.test","content-type":"application/json","idempotency-key":"loan"+sequence}}),
        {DB:db,FINANCE_EVENTS_ENABLED:"true"});
      const result=await res.json();
      assert.equal(res.status,201,JSON.stringify(result));
      return result;
    }
    await post({operation:"disbursement",cashId:"cash",method:"transfer",principalMinor:"100000",effectiveDate:"2024-01-02"});
    const payment=await post({operation:"payment",cashId:"cash",method:"deposit",principalMinor:"5000",
      interestMinor:"500",interestId:"expense",feeMinor:"100",feeId:"expense",effectiveDate:"2024-01-12",
      obligationId:due.body.id,obligationRevision:1});
    const read=async()=> (await call("obligations?contractId="+id)).body.obligations[0];
    const partial=await read();
    assert.equal(partial.remainingMinor,"5400");
    assert.equal(partial.payments[0].method,"deposit");
    assert.equal(partial.payments[0].amountMinor,"5600");
    assert.equal((await call("obligations/"+due.body.id+"/cancel","POST",
      {currency:"USD",revision:partial.revision,reason:"Wrong"},"a","cancel")).status,409);
    await post({effectiveDate:"2024-01-20",reversalOf:payment.id});
    const reopened=await read();
    assert.equal(reopened.remainingMinor,"11000");
    assert.equal(reopened.payments[1].reversalOf,payment.id);
    assert.equal(reopened.payments[1].feeMinor,"-100");
    const {outlookParams,outlookQuery}=await import("../src/outlook.ts");
    const snapshot=(day:string)=>{
      const row=sql.prepare(outlookQuery).all(...outlookParams("home","one",day,"2024-02-02")).find(r=>r.direction==="payable");
      return [row?.ledgerMinor,row?.totalMinor];
    };
    assert.deepEqual(snapshot("2024-01-11"),["100000","11000"]);
    assert.deepEqual(snapshot("2024-01-12"),["94400","5400"]);
    assert.deepEqual(snapshot("2024-01-20"),["100000","11000"]);
  } finally {sql.close();}
});
