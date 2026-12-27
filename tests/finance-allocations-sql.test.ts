import {test} from "node:test";
import assert from "node:assert/strict";
import {fixture} from "./planning-fixture.ts";

async function schedule(kind:"borrowed"|"lent"="borrowed",detailed=true){
  const {sql,call}=await fixture();
  sql.exec("INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES ('home','one','income','Interest','income')");
  const create=async (name:string)=>(await call("finance/contracts","POST",{currency:"USD",kind,name,
    counterparty:"Bank",startDate:"2024-01-01",limitMinor:"100000"},"a",name)).body.id;
  const contract=await create("main");
  const other=await create("other");
  const due=async (contractId:string,key:string)=>{
    const saved=await call("obligations","POST",{kind:"loan",direction:kind==="lent"?"receivable":"payable",
      amountMinor:"11000",currency:"USD",dueDate:"2024-02-01",counterparty:"Bank",contractId,
      ...(detailed?{breakdown:{principalMinor:"10000",interestMinor:"900",feeMinor:"100"}}:{})},"a",key);
    assert.equal(saved.status,201);
    return saved.body.id as string;
  };
  const installment=await due(contract,"installment");
  const unrelated=await due(other,"unrelated");
  type Input=Record<string,number|string|null>;
  const record=(sequence:number,patch:Input={})=>{
    const fields:Input={family_id:"home",book_id:"one",contract_id:contract,id:"event"+sequence,sequence,currency:"USD",
      operation:"payment",effective_date:"2024-01-12",local_today:"2024-02-01",recorded_at:Date.parse("2024-02-01T12:00Z"),
      actor_id:"a",reason:"Late import",idempotency_key:"k"+sequence,fingerprint:"b".repeat(64),principal_minor:10000,
      interest_minor:0,fee_minor:0,cash_account_id:"cash",method:"transfer",obligation_id:installment,
      obligation_revision:1,...patch};
    sql.prepare("INSERT INTO finance_events("+Object.keys(fields).join(",")+") VALUES("+
      Object.keys(fields).map(()=>"?").join(",")+")").run(...Object.values(fields));
  };
  const status=()=>sql.prepare("SELECT * FROM obligation_status WHERE family_id='home' AND book_id='one' AND id=?").get(installment)!;
  const draw=(principal:number)=>record(1,{operation:"disbursement",principal_minor:principal,
    effective_date:"2024-01-01",obligation_id:null,obligation_revision:null});
  const archive=()=>call("finance/contracts/"+contract,"PATCH",{currency:"USD",revision:1,
    archived:true,reason:"Complete"},"a","end");
  const cancel=(revision:number)=>call("obligations/"+installment+"/cancel","POST",{currency:"USD",revision,reason:"Incorrect term"});
  return {sql,record,status,draw,archive,cancel,installment,unrelated,contract,other};
}

test("SQL validates mandatory allocation, current revision, exact components, grant scope and cancellation",async()=>{
  const {sql,record,status,draw,cancel,installment,unrelated,other}=await schedule();
  try {
    draw(100000);
    const invalid:Record<string,string|null>[]=[{obligation_id:null},{obligation_revision:null},{operation:"disbursement"}];
    for(const patch of invalid)
      assert.throws(()=>record(2,patch),/FINANCE_SCHEDULE_MISMATCH/);
    assert.throws(()=>record(2,{obligation_id:null,obligation_revision:null}),/FINANCE_SCHEDULE_REQUIRED/);
    assert.throws(()=>record(2,{obligation_id:unrelated}),/FINANCE_SCHEDULE_CONFLICT/);
    assert.throws(()=>record(2,{obligation_revision:2}),/FINANCE_SCHEDULE_CONFLICT/);
    assert.throws(()=>record(2,{obligation_id:"unknown"}),/FINANCE_SCHEDULE_CONFLICT/);
    assert.throws(()=>record(2,{actor_id:"b"}),/FINANCE_SCOPE_DENIED/);
    assert.throws(()=>record(2,{principal_minor:10001}),/FINANCE_SCHEDULE_EXCESS/);
    assert.throws(()=>record(2,{principal_minor:5000,interest_minor:901,interest_category_id:"expense"}),/FINANCE_SCHEDULE_EXCESS/);
    assert.throws(()=>record(2,{principal_minor:5000,fee_minor:101,fee_category_id:"expense"}),/FINANCE_SCHEDULE_EXCESS/);
    assert.equal(status().revision,1);
    assert.equal(sql.prepare("SELECT count(*) n FROM finance_event_balances").get()?.n,1);
    record(2,{principal_minor:7000});
    assert.equal(status().paid_minor,7000);
    assert.equal((await cancel(2)).status,409);
    assert.throws(()=>record(3,{principal_minor:3000}),/FINANCE_SCHEDULE_CONFLICT/);
    assert.throws(()=>record(3,{principal_minor:3001,obligation_revision:2}),/FINANCE_SCHEDULE_EXCESS/);
    assert.throws(()=>sql.prepare("INSERT OR REPLACE INTO finance_schedule_links VALUES('home','one',?,?)")
      .run(installment,other),/FINANCE_LINK_CONFLICT/);
    assert.throws(()=>sql.prepare("INSERT OR REPLACE INTO finance_schedule_details VALUES('home','one',?,11000,0,0,NULL,NULL)")
      .run(installment),/FINANCE_SCHEDULE_CONFLICT/);
    assert.throws(()=>sql.exec("DELETE FROM finance_allocations"),/view/);
    assert.deepEqual(sql.prepare("PRAGMA foreign_key_check").all(),[]);
  } finally {sql.close();}
});

test("a retroactive payment must not overfill a period before a later reversal",async()=>{
  const {sql,record,status,draw,cancel,unrelated}=await schedule("borrowed",false);
  try {
    draw(100000);
    record(2,{principal_minor:7000});
    const reverse={reversal_of_event_id:"event2",principal_minor:7000,obligation_revision:2,effective_date:"2024-01-20"};
    assert.throws(()=>record(3,{...reverse,obligation_id:unrelated}),/FINANCE_SCHEDULE_MISMATCH/);
    assert.throws(()=>record(3,{...reverse,obligation_id:null,obligation_revision:null}),/FINANCE_SCHEDULE_MISMATCH/);
    record(3,reverse);
    assert.equal(status().paid_minor,0);
    assert.equal(status().revision,3);
    assert.throws(()=>record(4,{principal_minor:5000,obligation_revision:3,effective_date:"2024-01-15"}),/FINANCE_SCHEDULE_EXCESS/);
    assert.deepEqual(sql.prepare("SELECT amount_minor FROM finance_allocations ORDER BY revision").all()
      .map(row=>row.amount_minor),[7000,-7000]);
    assert.equal(sql.prepare("SELECT count(*) n FROM finance_postings").get()?.n,6);
    assert.equal((await cancel(3)).status,201);
    assert.equal(status().revision,4);
    assert.throws(()=>record(4,{principal_minor:5000,obligation_revision:4}),/FINANCE_SCHEDULE_CONFLICT/);
  } finally {sql.close();}
});

test("collecting a loan recognizes only interest and fee and permits archiving after settlement",async()=>{
  const {sql,record,status,draw,archive}=await schedule("lent");
  try {
    draw(10000);
    record(2);
    assert.equal(status().paid_minor,10000);
    assert.equal((await archive()).body.code,"FINANCE_OPEN_SCHEDULE");
    record(3,{obligation_revision:2,principal_minor:0,interest_minor:900,fee_minor:100,
      interest_category_id:"income",fee_category_id:"income"});
    assert.equal(status().paid_minor,11000);
    assert.equal(status().revision,3);
    assert.equal(sql.prepare("SELECT SUM(result_minor) n FROM result_lines_v2").get()?.n,1000);
    assert.equal(sql.prepare("SELECT SUM(signed_minor) n FROM cash_lines_v2").get()?.n,1000);
    assert.equal((await archive()).status,200);
  } finally {sql.close();}
});

test("a rejected posting cannot leave a receipt or settle a due amount",async()=>{
  const {sql,record,status,draw}=await schedule();
  try {
    draw(10000);
    sql.exec(`CREATE TRIGGER failed_cash_line BEFORE INSERT ON finance_postings
      WHEN NEW.event_id='event2' AND NEW.account_id='cash' BEGIN SELECT RAISE(ABORT,'ROLLBACK_PAYMENT'); END`);
    assert.throws(()=>record(2),/ROLLBACK_PAYMENT/);
    assert.equal(status().paid_minor,0);
    assert.equal(status().revision,1);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM finance_allocations").get()?.n,0);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM finance_events").get()?.n,1);
    sql.exec("DROP TRIGGER failed_cash_line");
    record(2);
    assert.equal(status().paid_minor,10000);
  } finally {sql.close();}
});
