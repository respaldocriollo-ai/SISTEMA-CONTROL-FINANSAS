import assert from "node:assert/strict";
import { test } from "node:test";
import { plansQuery } from "../src/plans.ts";
import { budgetQuery } from "../src/budgets.ts";
import { monthlyFlows } from "../src/agenda.ts";
import { fixture } from "./planning-fixture.ts";

test("calendar isolates families and readers, validates dates and records completion only once", async () => {
  const {sql,call}=await fixture();
  try {
    const note={kind:"due",date:"2024-02-29",body:"Rent"};
    assert.equal((await call("notes","POST",note,"b")).status,404);
    assert.equal((await call("notes","POST",note,"a","k1","one","https://other.test")).status,403);
    assert.equal((await call("notes","POST",{...note,date:"2025-02-29"})).status,400);
    assert.equal((await call("calendar?month=2024-02","GET",undefined,"c")).status,404);
    assert.equal((await call("calendar?month=2024-13")).status,400);
    assert.equal((await call("notes","POST",note)).status,201);
    assert.equal((await call("notes","POST",note)).status,201);
    assert.equal((await call("notes","POST",{...note,body:"Different"})).status,409);
    const read=await call("calendar?month=2024-02","GET",undefined,"b");
    assert.equal(read.body.notes.length,1);
    assert.equal(read.body.notes[0].body,"Rent");
    assert.deepEqual(read.body.days,[]);
    assert.deepEqual((await call("calendar?month=2024-03")).body.notes,[]);
    assert.equal((await call("calendar?month=2025-12")).body.pending[0].body,"Rent");
    const completed=await call("notes/k1","PATCH",{completed:true});
    assert.equal(completed.status,200);
    assert.deepEqual((await call("calendar?month=2024-02")).body.pending,[]);
    assert.deepEqual(await call("notes/k1","PATCH",{completed:true}),completed);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM journal_entries").get()?.n,0);
    const bounds=["home","one","2024-02-01","2024-02-29"];
    const plan=sql.prepare("EXPLAIN QUERY PLAN "+monthlyFlows).all(...bounds,...bounds);
    assert.doesNotMatch(JSON.stringify(plan),/count\(DISTINCT\)/i);
    assert.match(JSON.stringify(plan),/finance_by_date/);
    assert.match(JSON.stringify(plan),/journal_by_date/);
  } finally {sql.close();}
});

test("supplier expenses retain historical names and can be reversed after archival",async()=>{
  const {sql,call}=await fixture();
  try {
    const vendor=await call("suppliers","POST",{name:"  Alpha  Shop "});
    assert.equal(vendor.status,201);
    const supplierId=vendor.body.id;
    const url="suppliers/"+supplierId;
    assert.equal((await call("suppliers","POST",{name:"alpha shop"})).status,409);
    assert.equal((await call("suppliers","POST",{name:"beta"},"b")).status,404);
    assert.equal((await call("suppliers","GET",undefined,"c")).status,404);
    const other=await call("suppliers","POST",{name:"Second"},"a","k1","two");
    const expense={kind:"expense",amountMinor:"450",currency:"USD",effectiveDate:"2024-02-28",
      lateReason:"Historical test",cashAccountId:"cash",categoryAccountId:"expense",supplierId};
    assert.equal((await call("entries","POST",{...expense,supplierId:other.body.id})).status,422);
    const posted=await call("entries","POST",expense);
    assert.equal(posted.status,201);
    assert.equal(posted.body.entry.supplierName,"Alpha Shop");
    assert.equal((await call("entries","POST",{...expense,supplierId:null})).status,409);
    assert.equal((await call(url,"PATCH",{revision:1,name:"Beta"})).status,200);
    assert.equal((await call(url,"PATCH",{revision:1,archived:true})).status,409);
    assert.equal((await call(url,"PATCH",{revision:2,archived:true})).status,200);
    assert.equal((await call("entries","POST",expense,"a","k2")).status,422);
    assert.equal((await call("entries","POST",expense)).body.entry.supplierName,"Alpha Shop");
    const reversed=await call("entries/"+posted.body.entry.id+"/reverse","POST",
      {reason:"Correction",effectiveDate:"2024-02-29"},"a","k3");
    assert.equal(reversed.status,201);
    assert.equal(reversed.body.entry.supplierName,"Alpha Shop");
    const days=(await call("calendar?month=2024-02")).body.days;
    assert.deepEqual(days.map((day:{expenseMinor:string})=>day.expenseMinor),["450","-450"]);
    const report=(await call("report?from=2024-02-01&to=2024-02-29")).body;
    assert.equal(report.expenseMinor,"0");
    assert.equal(report.transactions[1].supplierName,"Alpha Shop");
    assert.throws(()=>sql.exec("UPDATE journal_entries SET supplier_name='Beta'"),/IMMUTABLE_SUPPLIER/);
    assert.equal((await call(url,"PATCH",{revision:3,archived:false})).status,200);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM supplier_history WHERE book_id='one'").get()?.n,4);
    assert.deepEqual(sql.prepare("PRAGMA foreign_key_check").all(),[]);
  } finally {sql.close();}
});

test("monthly grid starts Monday, includes leap day and rejects malformed months", async()=>{
  const {calendarDates}=await import("../public/agenda.js" as string);
  assert.equal(calendarDates("2024-01").offset,0);
  assert.equal(calendarDates("2024-09").offset,6);
  assert.equal(calendarDates("2024-02").dates.at(-1),"2024-02-29");
  assert.equal(calendarDates("2025-02").dates.length,28);
  assert.equal(calendarDates("2026-12").dates.at(-1),"2026-12-31");
  assert.throws(()=>calendarDates("2026-13"),/INVALID_MONTH/);
});

test("monthly allocations enforce scope, currency and revisions and never create transactions", async()=>{
  const {call,sql}=await fixture();
  try {
    const path="budgets?month=2024-02";
    const input={categoryId:"expense",revision:0,currency:"USD",limitMinor:"300"};
    assert.equal((await call(path,"POST",input,"b")).status,404);
    assert.equal((await call(path,"GET",undefined,"c")).status,404);
    assert.equal((await call(path,"POST",input,"a","k1","two")).status,409);
    assert.equal((await call(path,"POST",input,"a","k1","one","https://elsewhere.test")).status,403);
    assert.equal((await call("budgets?month=2024-13")).status,400);
    for (const fields of [{currency:"PEN"},{limitMinor:"0"},{limitMinor:"10.50"},{revision:-1},{limitMinor:null}]) {
      assert.equal((await call(path,"POST",{...input,...fields})).status,400);
    }
    assert.equal((await call(path,"POST",{...input,categoryId:"cash"})).status,409);
    assert.equal((await call(path,"POST",input)).status,201);
    assert.equal((await call(path,"POST",input)).status,409);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM journal_entries").get()?.n,0);
    assert.equal((await call("budgets?month=2024-03")).body.categories[0].limitMinor,null);
    const entry=await call("entries","POST",{kind:"expense",amountMinor:"350",currency:"USD",
      effectiveDate:"2024-02-29",lateReason:"Historical test",cashAccountId:"cash",categoryAccountId:"expense"});
    assert.equal(entry.status,201);
    const read=await call(path,"GET",undefined,"b");
    assert.equal(read.status,200);
    const {summarizeBudget}=await import("../public/budgets.js" as string);
    const totals=summarizeBudget(read.body.categories);
    assert.equal(totals.exceeded,1);
    assert.equal(totals.rows[0].difference,-50n);
    assert.equal((await call(path,"POST",{...input,revision:1,limitMinor:"350"})).status,201);
    assert.equal(summarizeBudget((await call(path)).body.categories).rows[0].status,"equal");
    assert.equal((await call("entries/"+entry.body.entry.id+"/reverse","POST",
      {effectiveDate:"2024-03-01",reason:"refund"},"a","reversal")).status,201);
    const march=summarizeBudget((await call("budgets?month=2024-03")).body.categories);
    assert.equal(march.uncovered,-350n);
    assert.equal(march.rows[0].status,"adjust");
    assert.equal((await call(path,"POST",{...input,revision:2,limitMinor:null})).status,201);
    assert.equal(summarizeBudget((await call(path)).body.categories).uncovered,350n);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM monthly_budgets").get()?.n,3);
    assert.throws(()=>sql.exec("UPDATE monthly_budgets SET limit_minor=999"),/BUDGET_REVISION_IMMUTABLE/);
    const plan=sql.prepare("EXPLAIN QUERY PLAN "+budgetQuery).all("home","one","2024-02-01","2024-02-31","2024-02","home","one");
    assert.match(JSON.stringify(plan),/journal_by_date|journal_by_category_date/);
  } finally {sql.close();}
});

test("budget alerts remain separate from spending without limits",async()=>{
  const {summarizeBudget}=await import("../public/budgets.js" as string);
  const summary=summarizeBudget([{spentMinor:"250",limitMinor:"500"},{spentMinor:"900",limitMinor:null},
    {spentMinor:"9007199254740999",limitMinor:"100"}]);
  assert.equal(summary.allocated,600n);
  assert.equal(summary.tracking,9007199254741249n);
  assert.equal(summary.uncovered,900n);
  assert.equal(summary.exceeded,1);
  assert.equal(summary.rows[0].difference,250n);
});

test("account plans isolate family books, exclude cashiers and enforce immutable revisions", async () => {
  const {sql,call}=await fixture();
  try {
    const plan={kind:"saving",name:"Education",targetMinor:"50000",dueDate:"2028-02-29",valueMinor:null,valuedOn:null};
    const body={currency:"USD",accountId:"cash",revision:0,plan};
    assert.equal((await call("plans","GET",undefined,"x")).status,401);
    assert.equal((await call("plans","GET",undefined,"c")).status,404);
    sql.exec("INSERT INTO cashier_grants VALUES ('g','home','one','c','a',1,NULL)");
    assert.equal((await call("plans","GET",undefined,"c")).status,404);
    assert.equal((await call("plans","POST",body,"b")).status,404);
    assert.equal((await call("plans","POST",body,"a","k","one","https://other.test")).status,403);
    assert.equal((await call("plans","POST",body,"a","k","two")).status,409);
    assert.equal((await call("plans","POST",{...body,accountId:"expense"})).status,409);
    assert.equal((await call("plans","POST",{...body,currency:"PEN"})).status,400);
    for (const patch of [{kind:"loan"},{name:"  "},{targetMinor:10},{targetMinor:"0"},{targetMinor:"1000000000001"},
      {dueDate:"2027-02-29"},{valueMinor:"500",valuedOn:"2025-01-01"},
      {kind:"investment",valueMinor:"100"},{kind:"investment",valuedOn:"2024-01-01"},
      {kind:"investment",valueMinor:"0",valuedOn:"9999-01-01"}]) {
      assert.equal((await call("plans","POST",{...body,plan:{...plan,...patch}})).status,400);
    }
    assert.equal((await call("plans","POST",body)).status,201);
    assert.equal((await call("plans","POST",body)).status,409);
    assert.deepEqual((await call("plans","GET",undefined,"b")).body.accounts[0].plan,plan);
    assert.deepEqual((await call("plans","GET",undefined,"a","k","two")).body.accounts,[]);
    sql.exec("UPDATE ledger_accounts SET archived_at=1 WHERE id='cash'");
    assert.equal((await call("plans","POST",{...body,revision:1})).status,409);
    assert.equal((await call("plans")).body.accounts[0].archivedAt,1);
    assert.equal((await call("plans","POST",{...body,revision:1,plan:null})).status,201);
    assert.deepEqual((await call("plans")).body.accounts,[]);
    assert.equal((await call("plans","POST",{...body,revision:2,plan:null})).status,409);
    assert.throws(()=>sql.exec("UPDATE account_plans SET name='Y'"),/IMMUTABLE/);
    assert.throws(()=>sql.exec("DELETE FROM account_plans"),/IMMUTABLE/);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM account_plans WHERE actor_id='a'").get()?.n,2);
  } finally {sql.close();}
});

test("investment observations never post cash, transfers and reversals change actual balances only once",async()=>{
  const {sql,call}=await fixture();
  try {
    sql.exec("INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES ('home','one','source','Source','cash')");
    const plan={kind:"investment",name:"Seed",targetMinor:"20000",dueDate:null,valueMinor:"12000",valuedOn:"2024-01-05"};
    const body={currency:"USD",accountId:"cash",revision:0,plan};
    assert.equal((await call("plans","POST",body)).status,201);
    assert.equal((await call("plans")).body.accounts[0].balanceMinor,"0");
    const deposit={currency:"USD",fromAccountId:"source",toAccountId:"cash",effectiveDate:"2024-01-01",amountMinor:"10000",lateReason:"Historical"};
    const withdrawal={...deposit,fromAccountId:"cash",toAccountId:"source",amountMinor:"2000"};
    assert.equal((await call("transfers","POST",deposit)).status,201);
    assert.equal((await call("transfers","POST",withdrawal,"a","k2")).status,201);
    const expense={kind:"expense",amountMinor:"450",currency:"USD",effectiveDate:"2024-01-02",
      lateReason:"Historical test",cashAccountId:"cash",categoryAccountId:"expense"};
    const posted=await call("entries","POST",expense);
    assert.equal(posted.status,201);
    assert.equal((await call("plans")).body.accounts[0].balanceMinor,"7550");
    const reversed=await call("entries/"+posted.body.entry.id+"/reverse","POST",
      {reason:"Correction",effectiveDate:"2024-01-03"},"a","k3");
    assert.equal(reversed.status,201);
    const accounts=(await call("plans")).body.accounts;
    assert.equal(accounts[0].balanceMinor,"8000");
    assert.equal(accounts[1].balanceMinor,"-8000");
    assert.deepEqual(accounts[0].plan,plan);
    assert.equal((await call("plans","POST",{...body,revision:1,plan:{...plan,valueMinor:"0"}})).status,201);
    assert.equal((await call("plans")).body.accounts[0].plan.valueMinor,"0");
    assert.equal((await call("plans")).body.accounts[0].balanceMinor,"8000");
    const report=(await call("report?from=2024-01-01&to=2024-01-31")).body;
    assert.deepEqual([report.incomeMinor,report.expenseMinor],["0","0"]);
    const explain=sql.prepare("EXPLAIN QUERY PLAN "+plansQuery).all("home","one","home","one");
    assert.match(JSON.stringify(explain),/SEARCH r USING COVERING INDEX sqlite_autoindex_account_plans/);
    assert.deepEqual(sql.prepare("PRAGMA foreign_key_check").all(),[]);
  } finally {sql.close();}
});

test("calendar separates unpaid commitments by direction, date and book from posted money",async()=>{
  const {call,sql}=await fixture();
  try{
    const bill={currency:"USD",direction:"payable",kind:"invoice",counterparty:"Materials",
      dueDate:"2024-02-29",amountMinor:"1000"};
    const create=async(patch:object,key:string)=>{
      const response=await call("obligations","POST",{...bill,...patch},"a",key);
      assert.equal(response.status,201);
      return response.body.id;
    };
    const id=await create({},"first");
    await create({direction:"receivable",amountMinor:"700"},"second");
    await create({dueDate:"2024-03-01"},"march");
    const month=async(book="one")=>(await call("calendar?month=2024-02","GET",undefined,"b","k",book)).body;
    const feb=await month();
    assert.deepEqual(feb.days,[]);
    assert.deepEqual(feb.dues,[{date:"2024-02-29",count:2,payableMinor:"1000",receivableMinor:"700"}]);
    assert.deepEqual((await month("two")).dues,[]);
    assert.equal((await call("obligations/"+id+"/cancel","POST",{revision:1,currency:"USD",reason:"Wrong invoice"})).status,201);
    assert.deepEqual((await month()).dues,[{date:"2024-02-29",count:1,payableMinor:"0",receivableMinor:"700"}]);
    const {monthlyDues}=await import("../src/agenda.ts");
    const plan=sql.prepare("EXPLAIN QUERY PLAN "+monthlyDues).all("home","one","2024-02-01","2024-02-29");
    assert.ok(plan.some(row=>String(row.detail).includes("obligations_by_due")));
  }finally{sql.close();}
});
