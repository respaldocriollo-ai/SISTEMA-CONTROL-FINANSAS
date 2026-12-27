import test from "node:test";
import assert from "node:assert/strict";
import {fixture} from "./planning-fixture.ts";

const path="report?from=2025-01-01&to=2025-01-31";
test("category report packs a thousand mixed payments in deterministic order, refuses truncated reports",async()=>{
  const {sql,call}=await fixture();
  try{
    const start=Date.parse("2025-01-02T05:01:02.012Z");
    const note='Prueba "registro" ]}, {"transactions":[1] 🧾';
    const add=sql.prepare(`INSERT INTO journal_entries
      (family_id,book_id,id,actor_id,effective_date,created_at,currency,amount_minor,kind,cash_account_id,
       category_account_id,idempotency_key,request_hash,payment_lines,attendance_record,note)
      VALUES ('home','one',?,'a','2025-01-01',?,'USD',1400,'income','cash','fees',?,'synthetic',?,1,?)`);
    sql.exec("INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES ('home','one','fees','Fees','income')");
    const lines=JSON.stringify([{accountId:"cash",method:"cash",amountMinor:900},{accountId:"cash",method:"transfer",amountMinor:500}]);
    const insert=(i:number)=>add.run("row-"+i,start+i,"key-"+i,lines,note);
    for(let i=999;i>=0;i--) insert(i);
    const {body,status}=await call(path);
    assert.equal(status,200);
    assert.equal(body.incomeMinor,"1400000");
    assert.equal(body.netMinor,"1400000");
    assert.deepEqual(body.categories,[{accountId:"fees",name:"Fees",kind:"income",incomeMinor:"1400000",expenseMinor:"0",netMinor:"1400000",entryCount:"1000"}]);
    assert.equal(body.transactions.length,1000);
    for(const [i,t] of body.transactions.entries()){
      assert.equal(t.id,"row-"+i);
      assert.equal(t.note,note);
      assert.equal(t.createdAt,new Date(start+i).toISOString());
      assert.equal(t.isReversal,false);
      assert.equal(t.isReversed,false);
      assert.equal(t.attendanceRecord,1);
      assert.deepEqual(t.payments,[{method:"cash",amountMinor:"900",signedMinor:"900"},{method:"transfer",amountMinor:"500",signedMinor:"500"}]);
    }
    const empty=(await call(path,"GET",undefined,"a","k","two")).body;
    assert.equal(empty.netMinor,"0");
    assert.deepEqual(empty.transactions,[]);
    assert.deepEqual(empty.categories,[]);
    insert(1000);
    assert.equal((await call(path)).body.code,"REPORT_ENTRY_LIMIT");
  }finally{sql.close();}
});
