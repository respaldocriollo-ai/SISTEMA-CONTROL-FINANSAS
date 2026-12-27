import assert from "node:assert/strict";
import { test } from "node:test";
import { monthlyFinanceCash } from "../src/agenda.ts";
import worker from "../src/worker.ts";
import {adapter,fixture} from "./planning-fixture.ts";

test("calendar separates actual financing cash from income, expenses, principal, card accrual and expected payments",async()=>{
  const {sql,call}=await fixture();
  try {
    const db=adapter(sql);
    async function contract(kind:"card"|"borrowed"){
      const terms={currency:"USD",kind,name:kind,counterparty:"Private party",startDate:"2024-01-01",
        limitMinor:"100000",...(kind==="card"?{cutDay:10,dueDay:26}:{})};
      const result=await call("finance/contracts","POST",terms,"a",kind);
      assert.equal(result.status,201);
      let sequence=0;
      return async (date:string,event:object)=>{
        const url="https://app.test/api/v1/books/one/finance/contracts/"+result.body.id+"/events?familyId=home";
        const response=await worker.fetch(new Request(url,{
          method:"POST",body:JSON.stringify({currency:"USD",reason:"Private note",sequence:++sequence,effectiveDate:date,...event}),
          headers:{cookie:"__Host-finansas_session="+"a".repeat(64),origin:"https://app.test",
            "content-type":"application/json","idempotency-key":kind+sequence}
        }),{DB:db,FINANCE_EVENTS_ENABLED:"true"});
        assert.equal(response.status,201);
        return response.json() as Promise<{id:string}>;
      };
    }
    const loan=await contract("borrowed"),card=await contract("card");
    await loan("2024-01-06",{operation:"disbursement",principalMinor:"100000",method:"transfer",cashId:"cash"});
    const payment=await loan("2024-01-07",{operation:"payment",principalMinor:"10000",interestMinor:"800",feeMinor:"200",
      interestId:"expense",feeId:"expense",method:"cash",cashId:"cash"});
    await loan("2024-02-01",{reversalOf:payment.id});
    await card("2024-01-07",{operation:"purchase",principalMinor:"6000",purchaseId:"expense"});
    await card("2024-02-01",{operation:"payment",principalMinor:"6000",cashId:"cash",method:"cash"});
    const due=await call("obligations","POST",{kind:"other",currency:"USD",direction:"payable",counterparty:"Vendor",
      dueDate:"2024-01-07",amountMinor:"1000"});
    assert.equal(due.status,201);
    const jan=(await call("calendar?month=2024-01","GET",undefined,"b")).body;
    assert.deepEqual(jan.financeCash,[
      {date:"2024-01-06",method:"transfer",movements:1,incomingMinor:"100000",outgoingMinor:"0"},
      {date:"2024-01-07",method:"cash",movements:1,incomingMinor:"0",outgoingMinor:"11000"}
    ]);
    assert.deepEqual(jan.days,[{date:"2024-01-07",movements:2,incomeMinor:"0",expenseMinor:"7000"}]);
    assert.deepEqual(jan.dues,[{date:"2024-01-07",count:1,payableMinor:"1000",receivableMinor:"0"}]);
    const feb=(await call("calendar?month=2024-02")).body;
    assert.deepEqual(feb.financeCash,[{date:"2024-02-01",method:"cash",movements:2,incomingMinor:"11000",outgoingMinor:"6000"}]);
    assert.deepEqual(feb.days,[{date:"2024-02-01",movements:1,incomeMinor:"0",expenseMinor:"-1000"}]);
    assert.doesNotMatch(JSON.stringify(jan),/Private party|Private note/);
    // A journal entry may share an ID with a financing event. Count them as
    // distinct sources while counting the fee + interest of one payment once.
    sql.prepare(`INSERT INTO journal_entries(family_id,book_id,id,actor_id,effective_date,created_at,currency,amount_minor,
      kind,cash_account_id,category_account_id,idempotency_key,request_hash,reversal_of_entry_id,reversal_reason)
      VALUES('home','one',?,'a','2024-01-07',1,'USD',105,'expense','cash','expense','original','h',NULL,NULL),
        ('home','one','reversed','a','2024-01-08',2,'USD',105,'income','cash','expense','reverse','h',?,'Correction')`)
      .run(payment.id,payment.id);
    const merged=(await call("calendar?month=2024-01","GET",undefined,"b")).body;
    assert.deepEqual(merged.days,[
      {date:"2024-01-07",movements:3,incomeMinor:"0",expenseMinor:"7105"},
      {date:"2024-01-08",movements:1,incomeMinor:"0",expenseMinor:"-105"},
    ]);
    assert.deepEqual(merged.financeCash,jan.financeCash);
    assert.deepEqual(merged.dues,jan.dues);
    assert.deepEqual((await call("calendar?month=2024-01","GET",undefined,"a","k","two")).body.financeCash,[]);
    sql.exec("INSERT INTO cashier_grants VALUES ('g','home','one','c','a',1,NULL)");
    assert.equal((await call("calendar?month=2024-01","GET",undefined,"c")).status,404);
    const plan=sql.prepare("EXPLAIN QUERY PLAN "+monthlyFinanceCash).all("home","one","2024-01-01","2024-01-31");
    assert.match(JSON.stringify(plan),/finance_by_date/);
  } finally {sql.close();}
});
