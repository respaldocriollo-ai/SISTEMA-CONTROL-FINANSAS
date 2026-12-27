import {test} from "node:test";
import assert from "node:assert/strict";
import {fixture} from "./planning-fixture.ts";
import {financingEntry} from "../src/domain/financing.ts";
import {reverseEntry} from "../src/domain/journal.ts";

type Input=Record<string,string|number|null>;
const now=Date.parse("2025-02-01T12:00:00Z");
const draw={operation:"disbursement",principal_minor:100000,cash_account_id:"cash",method:"transfer"};
const pay={operation:"payment",principal_minor:10000,interest_minor:800,fee_minor:200,
  cash_account_id:"cash",interest_category_id:"expense",fee_category_id:"expense",method:"deposit"};
const buy={operation:"purchase",principal_minor:6000,purchase_account_id:"expense"};
const charge={operation:"charge",interest_minor:350,fee_minor:50,interest_category_id:"expense",fee_category_id:"expense"};
const refund={operation:"refund",principal_minor:1200,purchase_event_id:"e1",purchase_account_id:"expense"};
const settle={operation:"payment",principal_minor:5200,cash_account_id:"cash",method:"cash"};

async function setup(kind:"borrowed"|"lent"|"card"="borrowed") {
  const {sql}=await fixture();
  sql.exec(`
    INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
      ('home','one','income','Interest','income'), ('home','one','second','Second','cash'),
      ('home','one','expense2','Fee','expense'), ('home','two','foreign','Foreign','cash');
    INSERT INTO finance_contracts(family_id,book_id,id,kind,name,counterparty,currency,start_date,
      limit_minor,cut_day,due_day,actor_id,created_at,idempotency_key,fingerprint)
      VALUES('home','one','cash','${kind}','Equipment','Bank','USD','2024-01-01',100000,
        ${kind==="card"?"10,25":"NULL,NULL"},'a',1,'contractKey','digest');
  `);
  function save(n:number,parts:Input) {
    const row:Input={family_id:"home",book_id:"one",id:"e"+n,contract_id:"cash",sequence:n,
      currency:"USD",effective_date:"2025-02-01",local_today:"2025-02-01",recorded_at:now,
      actor_id:"a",reason:"Manual correction",idempotency_key:"key"+n,fingerprint:"a".repeat(64),
      principal_minor:0,interest_minor:0,fee_minor:0,...parts};
    sql.prepare("INSERT INTO finance_events ("+Object.keys(row).join(",")+") VALUES ("+
      Object.keys(row).map(()=>"?").join(",")+")").run(...Object.values(row));
  }
  function compare(n:number,parts:Input) {
    save(n,parts);
    const base={familyId:"home",bookId:"one",currency:"USD"};
    const account=(id:string|number|null,category:"cash"|"income"|"expense")=>id?{...base,id:String(id),kind:category}:undefined;
    const category=kind==="lent"?"income":"expense";
    const entry=financingEntry({...base,id:"cash",kind},{
      operation:parts.operation as Parameters<typeof financingEntry>[1]["operation"],
      principal:BigInt(parts.principal_minor??0),interest:BigInt(parts.interest_minor??0),fee:BigInt(parts.fee_minor??0),
      cash:account(parts.cash_account_id,"cash"),purchase:account(parts.purchase_account_id,"expense"),
      interestCategory:account(parts.interest_category_id,category),feeCategory:account(parts.fee_category_id,category),
    });
    const expected=(parts.reversal_of_event_id?reverseEntry(entry):entry).postings;
    const actual=sql.prepare("SELECT * FROM book_postings_v2 WHERE source_kind='finance' AND source_id=? ORDER BY ordinal").all("e"+n);
    assert.deepEqual(actual.map(r=>[r.ordinal,r.account_id,r.side,r.amount_minor]),
      expected.map((line,index)=>[index,line.account.id,line.side,Number(line.minor)]));
  }
  const total=(query:string)=>sql.prepare(query).get()?.n;
  const sum=(table:string,field:string)=>total("SELECT COALESCE(SUM("+field+"),0) n FROM "+table);
  const snapshot=()=>[sum("finance_event_deltas","delta_minor"),sum("cash_lines_v2","signed_minor"),
    sum("result_lines_v2","result_minor"),total("SELECT balance_minor n FROM finance_event_balances ORDER BY sequence DESC LIMIT 1")];
  const archive=()=>sql.exec(`INSERT INTO finance_contract_history VALUES
    ('home','one','cash',2,'archive','Done','a',2,'archiveKey','digest')`);
  return {sql,save,compare,snapshot,total,archive};
}

test("SQL mirrors the borrowing template, separates principal from result and closes only settled contracts",async()=>{
  const {sql,compare,save,snapshot,archive,total}=await setup();
  try {
    compare(1,draw);
    compare(2,pay);
    assert.deepEqual(snapshot(),[90000,89000,-1000,90000]);
    assert.equal(total("SELECT COUNT(*) n FROM journal_postings"),0);
    assert.equal(total("SELECT COUNT(*) n FROM cash_lines_v2 WHERE ledger_account_id='cash' AND method='deposit'"),1);
    assert.throws(archive,/FINANCE_OPEN_BALANCE/);
    assert.throws(()=>save(3,{...draw,principal_minor:1}),/FINANCE_LIMIT_EXCEEDED/);
    assert.throws(()=>save(3,{...draw,reversal_of_event_id:"e1"}),/FINANCE_OVERPAYMENT/);
    compare(3,{...pay,reversal_of_event_id:"e2"});
    assert.deepEqual(snapshot(),[100000,100000,0,100000]);
    assert.throws(()=>save(4,{...pay,reversal_of_event_id:"e2"}),/FINANCE_REVERSAL_CONFLICT/);
    assert.throws(()=>save(4,{...pay,reversal_of_event_id:"e3"}),/FINANCE_REVERSAL_CONFLICT/);
    compare(4,{...settle,principal_minor:100000});
    archive();
    assert.throws(()=>save(5,draw),/FINANCE_ARCHIVED/);
    assert.deepEqual(snapshot(),[0,0,0,0]);
    assert.deepEqual(sql.prepare("PRAGMA foreign_key_check").all(),[]);
  } finally {sql.close();}
});

test("lent principal is an asset and an interest-only repayment has no principal posting",async()=>{
  const {sql,compare,save,snapshot,total}=await setup("lent");
  try {
    const income={...pay,interest_category_id:"income",fee_category_id:"income"};
    assert.throws(()=>save(1,{...income,principal_minor:0}),/FINANCE_OVERPAYMENT/);
    compare(1,{...draw,principal_minor:50000});
    compare(2,{...income,principal_minor:5000,interest_minor:500,fee_minor:0,fee_category_id:null});
    assert.deepEqual(snapshot(),[45000,-44500,500,45000]);
    compare(3,{...income,principal_minor:0});
    assert.deepEqual(snapshot(),[45000,-43500,1500,45000]);
    assert.equal(total("SELECT COUNT(*) n FROM book_postings_v2 WHERE account_id='contract:cash' AND account_kind='asset'"),2);
    assert.throws(()=>save(4,pay),/FINANCE_ACCOUNT_INVALID/);
    assert.throws(()=>save(4,{...income,principal_minor:45001}),/FINANCE_OVERPAYMENT/);
  } finally {sql.close();}
});

test("card purchases, charges, refunds and settlement use the same order and signs as financingEntry",async()=>{
  const {sql,compare,save,snapshot}=await setup("card");
  try {
    compare(1,buy);
    compare(2,charge);
    compare(3,refund);
    compare(4,settle);
    assert.deepEqual(snapshot(),[0,-5200,-5200,0]);
    assert.throws(()=>save(5,refund),/FINANCE_OVERPAYMENT/);
    compare(5,{...settle,reversal_of_event_id:"e4"});
    compare(6,{...charge,reversal_of_event_id:"e2"});
    compare(7,{...refund,reversal_of_event_id:"e3"});
    compare(8,{...buy,reversal_of_event_id:"e1"});
    assert.deepEqual(snapshot(),[0,0,0,0]);
    assert.throws(()=>save(9,refund),/FINANCE_REFUND_INVALID/);
  } finally {sql.close();}
});

test("card limits and per-purchase refunds hold at every effective date including retroactive entries",async()=>{
  const {sql,save,snapshot}=await setup("card");
  try {
    const jan=(n:number)=>"2025-01-"+String(n).padStart(2,"0");
    save(1,{...buy,effective_date:jan(5)});
    save(2,{...buy,principal_minor:94000,effective_date:jan(7)});
    save(3,{...settle,principal_minor:70000,effective_date:jan(8)});
    assert.throws(()=>save(4,{...buy,principal_minor:1,effective_date:jan(6)}),/FINANCE_LIMIT_EXCEEDED/);
    assert.throws(()=>save(4,{...settle,principal_minor:7000,effective_date:jan(6)}),/FINANCE_OVERPAYMENT/);
    assert.throws(()=>save(4,{...refund,purchase_account_id:"expense2"}),/FINANCE_REFUND_INVALID/);
    assert.throws(()=>save(4,{...refund,effective_date:jan(4)}),/FINANCE_REFUND_INVALID/);
    save(4,{...refund,principal_minor:5000,effective_date:jan(9)});
    assert.throws(()=>save(5,{...refund,principal_minor:1001}),/FINANCE_REFUND_INVALID/);
    assert.throws(()=>save(5,{...buy,reversal_of_event_id:"e1"}),/FINANCE_REVERSAL_CONFLICT/);
    save(5,{...refund,principal_minor:5000,effective_date:jan(12),reversal_of_event_id:"e4"});
    assert.throws(()=>save(6,{...refund,effective_date:jan(10)}),/FINANCE_REFUND_INVALID/);
    assert.throws(()=>save(6,{...buy,effective_date:jan(10),reversal_of_event_id:"e1"}),/FINANCE_REVERSAL_CONFLICT/);
    save(6,{...refund,principal_minor:6000,effective_date:jan(13)});
    assert.deepEqual(snapshot(),[24000,-70000,-94000,24000]);
  } finally {sql.close();}
});

test("SQL rejects malformed finance events, duplicate references, shared cash and stale sequences",async()=>{
  const {sql,save,total}=await setup();
  try {
    const cases:[string,Input[]][]=[
      ["SCOPE_DENIED",[{currency:"EUR"},{book_id:"two"},{family_id:"away"},{actor_id:"b"},{actor_id:"c"}]],
      ["SEQUENCE_CONFLICT",[{sequence:2},{sequence:0}]],
      ["ACCOUNT_INVALID",[{cash_account_id:"expense"},{cash_account_id:"foreign"},{purchase_account_id:"expense"}]],
      ["METHOD_INVALID",[{method:"credit_card"},{method:null},{cash_account_id:null}]],
      ["OPERATION_INVALID",[{operation:"purchase"},{operation:"xyz"},{fee_minor:1}]],
      ["AMOUNT_INVALID",[{principal_minor:0},{principal_minor:-1},{principal_minor:1000000000001}]],
      ["DATE_INVALID",[{effective_date:"2025-02-30"},{effective_date:"2023-12-31"},{effective_date:"2025-02-02"},
        {local_today:"2025-02-03"}]],
      ["REASON_REQUIRED",[{effective_date:"2024-11-05",reason:null},{reason:" "}]],
      ["IDEMPOTENCY_CONFLICT",[{fingerprint:"fake"},{idempotency_key:""}]],
      ["REFERENCE_CONFLICT",[{external_reference:" "}]],
    ];
    for (const [code,variants] of cases) for (const variant of variants)
      assert.throws(()=>save(1,{...draw,...variant}),new RegExp("FINANCE_"+code));
    sql.exec(`INSERT INTO cashier_grants VALUES ('g','home','one','c','a',1,NULL);
      INSERT INTO cashier_accounts VALUES ('g','home','one','cash')`);
    assert.throws(()=>save(1,draw),/FINANCE_SHARED_CASH/);
    sql.exec("UPDATE cashier_grants SET revoked_at=2 WHERE id='g'");
    sql.exec("UPDATE ledger_accounts SET archived_at=1 WHERE id='cash'");
    assert.throws(()=>save(1,draw),/FINANCE_ACCOUNT_INVALID/);
    sql.exec("UPDATE ledger_accounts SET archived_at=NULL WHERE id='cash'");
    save(1,{...draw,external_reference:"F-001"});
    assert.throws(()=>save(2,{...pay,external_reference:"F-001"}),/FINANCE_REFERENCE_CONFLICT/);
    assert.throws(()=>save(2,{...pay,idempotency_key:"key1"}),/FINANCE_IDEMPOTENCY_CONFLICT/);
    assert.throws(()=>save(2,{...pay,sequence:3}),/FINANCE_SEQUENCE_CONFLICT/);
    assert.throws(()=>save(2,{...draw,principal_minor:90000,reversal_of_event_id:"e1"}),/FINANCE_REVERSAL_CONFLICT/);
    sql.exec(`INSERT INTO account_reconciliations VALUES
      ('home','one','close','cash','a','2025-02-01','2025-02-01',1,'USD',0,100000,100000,0,'','receipt','digest')`);
    assert.throws(()=>save(2,pay),/FINANCE_RECONCILED/);
    assert.equal(total("SELECT COUNT(*) n FROM finance_events"),1);
  } finally {sql.close();}
});

test("a failed final posting rolls back event, postings and snapshot, and stored evidence is immutable",async()=>{
  const {sql,save,total,snapshot}=await setup();
  try {
    save(1,draw);
    sql.exec(`CREATE TRIGGER missing_last BEFORE INSERT ON finance_postings
      WHEN NEW.event_id='e2' AND NEW.ordinal=3 BEGIN SELECT RAISE(IGNORE); END`);
    assert.throws(()=>save(2,pay),/FINANCE_IMBALANCE/);
    assert.deepEqual(snapshot(),[100000,100000,0,100000]);
    assert.equal(total("SELECT COUNT(*) n FROM finance_event_balances"),1);
    assert.equal(total("SELECT COUNT(*) n FROM finance_postings"),2);
    sql.exec("DROP TRIGGER missing_last");
    save(2,pay);
    assert.throws(()=>sql.exec("INSERT INTO finance_postings VALUES('home','one','e1',2,NULL,'cash','debit',1)"),
      /FINANCE_TEMPLATE_MISMATCH/);
    assert.throws(()=>sql.exec("INSERT OR REPLACE INTO finance_postings SELECT * FROM finance_postings LIMIT 1"),
      /FINANCE_TEMPLATE_MISMATCH/);
    for (const table of ["finance_events","finance_postings","finance_event_balances"]) {
      assert.throws(()=>sql.exec("DELETE FROM "+table),/IMMUTABLE_FINANCE/);
      assert.throws(()=>sql.exec("UPDATE "+table+" SET book_id='two'"),/IMMUTABLE_FINANCE/);
    }
  } finally {sql.close();}
});

test("reversing a loan cannot strand its outstanding interest-only payment",async()=>{
  const {sql,compare,save}=await setup();
  try {
    const interest={...pay,principal_minor:0,fee_minor:0,fee_category_id:null};
    compare(1,draw);
    compare(2,interest);
    const reverse={...draw,reversal_of_event_id:"e1"};
    assert.throws(()=>save(3,reverse),/FINANCE_REVERSAL_CONFLICT/);
    compare(3,{...interest,reversal_of_event_id:"e2"});
    compare(4,reverse);
  } finally {sql.close();}
});

test("v2 keeps every ordinary split, reversal and transfer even when IDs collide with finance",async()=>{
  const {sql,save,total}=await setup();
  try {
    const payments=JSON.stringify([{accountId:"cash",method:"cash",amountMinor:"900"},
      {accountId:"second",method:"transfer",amountMinor:"500"}]);
    const add=sql.prepare(`INSERT INTO journal_entries(family_id,book_id,id,actor_id,effective_date,created_at,currency,
      amount_minor,kind,cash_account_id,category_account_id,idempotency_key,request_hash,payment_lines,reversal_of_entry_id,reversal_reason)
      VALUES('home','one',?,'a','2025-02-01',1,'USD',1400,?,'cash','expense',?,'hash',?,?,?)`);
    add.run("e1","expense","entry1",payments,null,null);
    add.run("e2","income","entry2",payments,"e1","Incorrect expense");
    sql.exec(`INSERT INTO journal_transfers VALUES
      ('home','one','e1','a','2025-02-01',1,'USD',200,'cash','second','',NULL,'transfer','hash')`);
    const legacy=`SELECT family_id,book_id,source_kind,entry_id,account_id,side,amount_minor,effective_date,created_at,COUNT(*)
      FROM journal_postings GROUP BY 1,2,3,4,5,6,7,8,9`;
    const modern=`SELECT family_id,book_id,source_kind,source_id,substr(account_id,8),side,amount_minor,effective_date,created_at,COUNT(*)
      FROM book_postings_v2 WHERE source_kind<>'finance' GROUP BY 1,2,3,4,5,6,7,8,9`;
    for (const query of [legacy+" EXCEPT "+modern,modern+" EXCEPT "+legacy]) assert.deepEqual(sql.prepare(query).all(),[]);
    assert.equal(total("SELECT SUM(result_minor) n FROM result_lines_v2"),0);
    assert.equal(total("SELECT SUM(signed_minor) n FROM cash_lines_v2"),0);
    assert.equal(total("SELECT COUNT(*) n FROM cash_lines_v2 WHERE method='cash'"),2);
    save(1,draw);
    assert.equal(total("SELECT COUNT(*) n FROM book_postings_v2 WHERE source_id='e1'"),7);
    assert.equal(total("SELECT SUM(signed_minor) n FROM cash_lines_v2"),100000);
    assert.equal(total("SELECT SUM(result_minor) n FROM result_lines_v2"),0);
  } finally {sql.close();}
});
