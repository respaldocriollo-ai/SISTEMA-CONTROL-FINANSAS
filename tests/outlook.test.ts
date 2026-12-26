import assert from "node:assert/strict";
import { test } from "node:test";
import { fixture } from "./planning-fixture.ts";
import { outlookParams, outlookQuery, outlookRange } from "../src/outlook.ts";

const datePlus=(date:string,days:number)=>new Date(Date.parse(date)+days*86400000).toISOString().slice(0,10);

test("outlook uses the book's civil day and rejects invalid windows and non-members",async()=>{
  assert.deepEqual(outlookRange(new Date("2024-03-01T00:01Z"),"America/Guayaquil",7),
    {today:"2024-02-29",through:"2024-03-07"});
  assert.deepEqual(outlookRange(new Date("2024-03-10T08:00Z"),"America/New_York",30),
    {today:"2024-03-10",through:"2024-04-09"});
  const {sql,call}=await fixture();
  try {
    sql.exec("INSERT INTO cashier_grants VALUES ('g','home','one','c','a',1,NULL)");
    assert.equal((await call("outlook","GET",undefined,"c")).status,404);
    assert.equal((await call("outlook","GET",undefined,"x")).status,401);
    assert.equal((await call("outlook","POST",{})).status,405);
    for (const days of ["","1","007","31","90.0"]) assert.equal((await call("outlook?days="+days)).status,400);
    for (const days of [7,30,90]) {
      const read=await call("outlook?days="+days,"GET",undefined,"b");
      assert.equal(read.status,200);
      assert.equal(read.body.through,datePlus(read.body.today,days));
      assert.equal(read.body.postingCount,0);
      assert.equal(read.body.afterPaymentsMinor,"0");
      assert.equal(read.body.payable.count,0);
      assert.equal(read.body.receivable.totalMinor,"0");
    }
    sql.exec("UPDATE books SET archived_at=1 WHERE id='one' AND family_id='home'");
    assert.equal((await call("outlook")).status,404);
  } finally {sql.close();}
});

test("outlook counts current reservations once, keeps overdrafts and never spends expected collections",async()=>{
  const {sql,call}=await fixture();
  try {
    sql.exec(`INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
      ('home','one','income','Income','income'),('home','one','reserve','Reserve','cash'),
      ('home','one','archived','Old','cash'),('home','one','negative','Negative','cash')`);
    const {today}= (await call("outlook")).body;
    const entry={kind:"income",amountMinor:"10000",currency:"USD",cashAccountId:"cash",categoryAccountId:"income",
      effectiveDate:datePlus(today,-1),lateReason:"Opening"};
    assert.equal((await call("entries","POST",entry)).status,201);
    for (const [fromAccountId,toAccountId,amountMinor] of [["cash","reserve","2500"],["cash","archived","500"],["negative","cash","100"]]) {
      const transfer={currency:"USD",fromAccountId,toAccountId,amountMinor,
        effectiveDate:entry.effectiveDate,lateReason:"Test"};
      assert.equal((await call("transfers","POST",transfer,"a",fromAccountId+toAccountId)).status,201);
    }
    const plan={kind:"investment",name:"Manual",targetMinor:"5000",valueMinor:"8000",valuedOn:entry.effectiveDate};
    for (const accountId of ["negative","reserve"]) {
      for (const revision of [0,1]) {
        assert.equal((await call("plans","POST",{accountId,currency:"USD",revision,plan})).status,201);
      }
    }
    sql.exec("UPDATE ledger_accounts SET archived_at=1 WHERE id IN ('archived','reserve')");
    const base={currency:"USD",counterparty:"Test",direction:"payable",kind:"invoice",amountMinor:"1000"};
    const schedules=[[-1,"invoice","payable"],[0,"card","payable"],[7,"loan","payable"],
      [8,"other","payable"],[90,"loan","receivable"],[91,"invoice","receivable"],
      [-1,"invoice","receivable"],[0,"other","receivable"],[3,"invoice","payable"]] as const;
    const ids=[];
    for (const [i,[days,kind,direction]] of schedules.entries()) {
      const created=await call("obligations","POST",{...base,kind,direction,dueDate:datePlus(today,days)},"a","o"+i);
      assert.equal(created.status,201);
      ids.push(created.body.id);
    }
    const params={currency:"USD",revision:1};
    assert.equal((await call("obligations/"+ids[8]+"/cancel","POST",{...params,reason:"Not due"})).status,201);
    const expense=await call("entries","POST",{...entry,kind:"expense",categoryAccountId:"expense",amountMinor:"400"},"a","spend");
    const link="obligations/"+ids[0]+"/payments";
    const entryId=expense.body.entry.id;
    assert.equal((await call(link,"POST",{...params,entryId})).status,201);
    const actual=(await call("outlook?days=7")).body;
    assert.equal(actual.ledgerMinor,"9600");
    assert.equal(actual.postingCount,8);
    assert.equal(actual.reservedMinor,"2500");
    assert.equal(actual.archivedMinor,"500");
    assert.equal(actual.availableMinor,"6600");
    assert.equal(actual.afterPaymentsMinor,"4000");
    assert.deepEqual(actual.payable,{count:3,overdueMinor:"600",todayMinor:"1000",upcomingMinor:"1000",
      totalMinor:"2600",loanMinor:"1000",cardMinor:"1000"});
    assert.equal(actual.receivable.totalMinor,"2000");
    assert.equal((await call("outlook")).body.afterPaymentsMinor,"3000");
    assert.equal((await call("outlook?days=90")).body.receivable.loanMinor,"1000");
    assert.equal((await call("outlook?days=90")).body.receivable.totalMinor,"3000");
    assert.equal((await call("outlook","GET",undefined,"a","k","two")).body.ledgerMinor,"0");
    assert.equal((await call("entries/"+entryId+"/reverse","POST",{reason:"Mistake",effectiveDate:today},"a","rev")).status,201);
    const reversed=(await call("outlook?days=7")).body;
    assert.equal(reversed.availableMinor,"7000");
    assert.equal(reversed.payable.overdueMinor,"1000");
    assert.equal(reversed.afterPaymentsMinor,"4000");
  } finally {sql.close();}
});

test("large outlook aggregates once per cash line and obligation using scoped index lookups",async t=>{
  const {sql}=await fixture();
  try {
    sql.exec(`INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES ('home','one','income','Earned','income');
      WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<5000)
      INSERT INTO journal_entries(family_id,book_id,id,actor_id,effective_date,created_at,currency,amount_minor,kind,
        cash_account_id,category_account_id,idempotency_key,request_hash,payment_lines)
      SELECT 'home','one','e'||i,'a',CASE WHEN i=5000 THEN '2024-02-01' ELSE '2024-01-01' END,1,'USD',100,
        'income','cash','income','k'||i,'x',
        '[{"accountId":"cash","amountMinor":60,"method":"cash"},{"accountId":"cash","amountMinor":40,"method":"transfer"}]' FROM n;
      WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<1000)
      INSERT INTO obligations SELECT 'home','one','o'||i,'receivable','invoice','Test',200,'2024-01-31','','a',1,'n'||i FROM n;
      INSERT INTO obligation_events SELECT 'home','one',id,2,'payment','e'||substr(id,2),NULL,NULL,'a',1 FROM obligations;
      INSERT INTO obligation_events VALUES ('home','one','o1',3,'payment','e5000',NULL,NULL,'a',2);
      INSERT INTO obligation_events VALUES ('home','one','o2',3,'unlink','e2',2,'Wrong','a',2);`);
    const args=outlookParams("home","one","2024-01-01","2024-01-31");
    const plan=sql.prepare("EXPLAIN QUERY PLAN "+outlookQuery).all(...args).map(r=>String(r.detail)).join("\n");
    for (const index of ["journal_payments_by_account","obligations_by_due","obligation_one_cancel","obligation_one_unlink",
      "journal_one_reversal_per_entry","sqlite_autoindex_obligation_events_1","sqlite_autoindex_journal_entries_1"]) {
      assert.ok(plan.includes(index),"Missing "+index);
    }
    assert.doesNotMatch(plan,/SEARCH e USING INDEX journal_by_date/);
    const start=performance.now();
    const rows=sql.prepare(outlookQuery).all(...args);
    t.diagnostic("SQLite 5,000 entries, 10,000 payment lines, 1,000 obligations, 1,002 events: "+(performance.now()-start).toFixed(1)+" ms");
    assert.equal(rows.length,2);
    assert.equal(rows[0].ledgerMinor,"499900");
    assert.equal(rows[0].postingCount,9998);
    assert.equal(rows.find(r=>r.direction==="receivable")?.totalMinor,"100100");
    assert.equal(rows.find(r=>r.direction==="receivable")?.count,1000);
    assert.equal(rows.find(r=>r.direction==="payable")?.totalMinor,"0");
  } finally {sql.close();}
});
