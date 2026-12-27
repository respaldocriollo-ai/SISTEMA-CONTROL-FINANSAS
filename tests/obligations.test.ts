import assert from "node:assert/strict";
import { test } from "node:test";
import { fixture } from "./planning-fixture.ts";
import { listObligations, listCandidates } from "../src/obligations.ts";

const bill = {currency:"USD",direction:"payable",kind:"invoice",counterparty:"Materials",
  dueDate:"2024-02-29",amountMinor:"1000",note:"Stock"};
const expense = {currency:"USD",kind:"expense",amountMinor:"450",effectiveDate:"2024-02-28",
  lateReason:"Historical posting",cashAccountId:"cash",categoryAccountId:"expense",note:"First part"};

test("obligations enforce role, family, book, origin, currency and duplicate protections",async()=>{
  const {sql,call} = await fixture();
  try {
    assert.deepEqual((await call("obligations")).body,
      {currency:"USD",receivableMinor:"0",payableMinor:"0",obligations:[],nextOffset:null});
    sql.exec("INSERT INTO cashier_grants VALUES ('g','home','one','c','a',1,NULL)");
    assert.equal((await call("obligations","GET",undefined,"c")).status,404);
    assert.equal((await call("obligations","GET",undefined,"x")).status,401);
    assert.equal((await call("obligations","POST",bill,"b")).status,404);
    assert.equal((await call("obligations","POST",bill,"a","k","one","https://other.test")).status,403);
    assert.equal((await call("obligations","POST",bill,"a","")).status,400);
    for (const patch of [{currency:"MXN"},{direction:"pay"},{kind:"card",direction:"receivable"},
      {counterparty:"   "},{kind:"income"},{dueDate:"2025-02-29"},{note:"A".repeat(501)},
      {amountMinor:"0"},{amountMinor:"1000000000001"},{amountMinor:1}]) {
      assert.equal((await call("obligations","POST",{...bill,...patch})).status,400);
    }
    const created=await call("obligations","POST",bill);
    assert.equal(created.status,201);
    assert.deepEqual(await call("obligations","POST",bill),created);
    assert.equal((await call("obligations","POST",{...bill,note:"changed"})).status,409);
    const path="obligations/"+created.body.id;
    const cancel={currency:"USD",revision:1,reason:"Supplier rejected"};
    assert.equal((await call(path+"/cancel","POST",cancel,"a","k","two")).status,409);
    assert.equal((await call(path+"/cancel","POST",cancel,"b")).status,404);
    assert.equal((await call(path+"/cancel","POST",{...cancel,reason:" "})).status,400);
    assert.equal((await call(path+"/cancel","POST",cancel)).status,201);
    assert.equal((await call(path+"/cancel","POST",cancel)).status,409);
    const closed=(await call("obligations?state=closed","GET",undefined,"b")).body;
    assert.equal(closed.obligations[0].cancelledReason,cancel.reason);
    assert.equal(closed.obligations[0].remainingMinor,"0");
    assert.equal(closed.payableMinor,"0");
    assert.deepEqual((await call("obligations?state=open")).body.obligations,[]);
    assert.deepEqual((await call("obligations","GET",undefined,"a","k","two")).body.obligations,[]);
    assert.throws(()=>sql.exec("UPDATE obligations SET amount_minor=1"),/IMMUTABLE/);
    assert.throws(()=>sql.exec("DELETE FROM obligation_events"),/IMMUTABLE/);
    assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM journal_entries").get()?.n,0);
  } finally {sql.close();}
});

test("partial settlements link real journal entries only once and reversal reopens only the matching obligation",async()=>{
  const {sql,call} = await fixture();
  try {
    const first="obligations/"+(await call("obligations","POST",bill)).body.id;
    const second="obligations/"+(await call("obligations","POST",bill,"a","k2")).body.id;
    const candidates="/candidates?date="+expense.effectiveDate;
    const posted=(await call("entries","POST",expense)).body.entry;
    const entryId=posted.id;
    const payload={revision:1,entryId,currency:"USD"};
    const list=()=>call("obligations");
    assert.equal((await call(first+candidates)).body.entries[0].id,entryId);
    assert.equal((await call(first+candidates,"GET",undefined,"b")).status,404);
    assert.equal((await call(first+"/payments","POST",payload)).status,201);
    assert.equal((await call(first+"/payments","POST",payload)).status,409);
    assert.equal((await call(second+"/payments","POST",payload)).status,409);
    assert.deepEqual((await call(second+candidates)).body.entries,[]);
    assert.equal((await list()).body.payableMinor,"1550");
    assert.equal((await call(first+"/cancel","POST",{...payload,revision:2,reason:"Test"})).status,409);
    assert.equal((await call(first+"/unlink","POST",{...payload,revision:2,reason:"Wrong bill"})).status,201);
    assert.equal((await list()).body.payableMinor,"2000");
    assert.equal((await call(second+"/payments","POST",payload)).status,201);
    const extra=(await call("entries","POST",{...expense,amountMinor:"551"},"a","k2")).body.entry;
    assert.equal((await call(second+"/payments","POST",{...payload,revision:2,entryId:extra.id})).status,409);
    const final=(await call("entries","POST",{...expense,amountMinor:"550"},"a","k3")).body.entry;
    assert.equal((await call(second+"/payments","POST",{...payload,revision:2,entryId:final.id})).status,201);
    const paid=(await call("obligations?state=closed")).body.obligations[0];
    assert.equal(paid.paidMinor,"1000");
    assert.equal(paid.remainingMinor,"0");
    assert.equal(paid.payments.length,2);
    const reverse=await call("entries/"+entryId+"/reverse","POST",{reason:"Wrong post",effectiveDate:"2024-02-29"},"a","k4");
    assert.equal(reverse.status,201);
    const reopened=(await list()).body;
    assert.equal(reopened.payableMinor,"1450");
    const settled=reopened.obligations.find((v:{id:string})=>v.id===paid.id);
    assert.equal(settled.payments[0].reversed,true);
    assert.equal(settled.payments[1].reversed,false);
    assert.equal(settled.remainingMinor,"450");
    assert.equal(reopened.obligations.find((v:{id:string})=>v.id!==paid.id).payments[0].unlinkedReason,"Wrong bill");
    assert.equal((await call(second+"/payments","POST",{...payload,revision:3})).status,409);
    assert.equal((await call(second+"/unlink","POST",{...payload,revision:3,reason:"Already reversed"})).status,409);
    assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM journal_entries").get()?.n,4);
    assert.deepEqual(sql.prepare("PRAGMA foreign_key_check").all(),[]);
  } finally {sql.close();}
});

test("receivables require income, financing is forecast-only and simultaneous assignments have one winner",async()=>{
  const {sql,call}=await fixture();
  try {
    sql.exec("INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES ('home','one','income','Service','income')");
    const due={...bill,direction:"receivable",kind:"other"};
    const paths=[];
    for (const [i,input] of [due,due,{...bill,kind:"card"},{...due,kind:"loan"}].entries()) {
      paths.push("obligations/"+(await call("obligations","POST",input,"a","create"+i)).body.id);
    }
    const receipt=(await call("entries","POST",{...expense,kind:"income",categoryAccountId:"income"})).body.entry;
    const spend=(await call("entries","POST",expense,"a","k2")).body.entry;
    const payload={entryId:receipt.id,revision:1,currency:"USD"};
    const wrong={...payload,entryId:spend.id};
    assert.equal((await call(paths[0]+"/payments","POST",wrong)).status,409);
    assert.equal((await call(paths[2]+"/payments","POST",wrong)).status,409);
    assert.equal((await call(paths[3]+"/payments","POST",payload)).status,409);
    const date="/candidates?date="+expense.effectiveDate;
    assert.deepEqual((await call(paths[2]+date)).body.entries,[]);
    assert.deepEqual((await call(paths[3]+date)).body.entries,[]);
    const incomeCandidates=(await call(paths[0]+date)).body.entries;
    assert.equal(incomeCandidates.length,1);
    assert.equal(incomeCandidates[0].categoryName,"Service");
    const race=await Promise.all(paths.slice(0,2).map(path=>call(path+"/payments","POST",payload)));
    assert.deepEqual(race.map(r=>r.status).sort(),[201,409]);
    assert.equal((await call("obligations?direction=payable")).body.receivableMinor,"2550");
    const winner=paths[race.findIndex(r=>r.status===201)];
    assert.equal((await call(winner+"/unlink","POST",{...payload,revision:2,reason:"Incorrect"})).status,201);
    assert.equal((await call(winner+"/payments","POST",{...payload,revision:3})).status,201);
    assert.equal((await call(winner+"/unlink","POST",{...payload,revision:2,reason:"Stale"})).status,409);
    assert.equal((await call("obligations")).body.receivableMinor,"2550");
    const reversed=(await call("entries/"+spend.id+"/reverse","POST",
      {reason:"Correction",effectiveDate:"2024-02-29"},"a","k3")).body.entry;
    assert.equal((await call(winner+"/payments","POST",{...payload,revision:4,entryId:reversed.id})).status,409);
    assert.equal((await call("obligations")).body.payableMinor,"1000");
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM obligation_events WHERE actor_id='a'").get()?.n,3);
  } finally {sql.close();}
});

test("paginated obligations and candidates never truncate global outstanding totals", async()=>{
  const {sql,call}=await fixture();
  try {
    for(const query of ["state=done","offset=-1","offset=1.2","direction=card"]) {
      assert.equal((await call("obligations?"+query)).status,400);
    }
    let path="";
    for (let i=0;i<51;i++) {
      const create=await call("obligations","POST",{...bill,amountMinor:"1000000000000"},"a","o"+i);
      assert.equal(create.status,201);
      path="obligations/"+create.body.id;
      assert.equal((await call("entries","POST",expense,"a","e"+i)).status,201);
    }
    const page1=(await call("obligations?state=open")).body;
    const page2=(await call("obligations?state=open&offset="+page1.nextOffset)).body;
    assert.equal(page1.nextOffset,50);
    assert.equal(page2.nextOffset,null);
    assert.equal(page1.payableMinor,"51000000000000");
    assert.equal(page2.payableMinor,page1.payableMinor);
    assert.equal(new Set([...page1.obligations,...page2.obligations].map(o=>o.id)).size,51);
    const empty=(await call("obligations?direction=receivable")).body;
    assert.deepEqual(empty.obligations,[]);
    assert.equal(empty.payableMinor,page1.payableMinor);
    const search=path+"/candidates?date="+expense.effectiveDate;
    const first=(await call(search)).body;
    const second=(await call(search+"&offset="+first.nextOffset)).body;
    assert.equal(first.nextOffset,50);
    assert.equal(second.nextOffset,null);
    assert.equal(new Set([...first.entries,...second.entries].map(e=>e.id)).size,51);
    assert.equal((await call(path+"/candidates?date=2024-02-30")).status,400);
    const summary=sql.prepare("EXPLAIN QUERY PLAN "+listObligations).all("home","one",null,null,null,null,null,0,"home","one");
    const candidates=sql.prepare("EXPLAIN QUERY PLAN "+listCandidates).all("home","one","id",expense.effectiveDate,0);
    assert.match(JSON.stringify(summary),/obligation_one_cancel/);
    assert.match(JSON.stringify(candidates),/SEARCH e USING INDEX (?:journal_by_date|invoice_match_journal) \(family_id=\? AND book_id=\? AND effective_date=\?/);
    assert.match(JSON.stringify(candidates),/obligation_entry_links/);
  } finally {sql.close();}
});

test("forecast breakdown stays atomic, scoped and counted only once",async()=>{
  const {sql,call}=await fixture();
  try {
    const loan={...bill,kind:"loan",breakdown:{principalMinor:"900",interestMinor:"90",feeMinor:"10"}};
    const card={...bill,kind:"card",breakdown:{statementMinor:"2000",minimumMinor:"100"}};
    const post=(data:unknown,key="first")=>call("obligations","POST",data,"a",key);
    for (const breakdown of [null,{},[],{...loan.breakdown,feeMinor:"9"},{...loan.breakdown,feeMinor:10},
        {...loan.breakdown,feeMinor:"010"},{...loan.breakdown,extra:0},card.breakdown]) {
      assert.equal((await post({...loan,breakdown})).status,400);
    }
    for(const breakdown of [{statementMinor:"900",minimumMinor:"400"},{statementMinor:"2000",minimumMinor:"1001"}]) {
      assert.equal((await post({...card,breakdown})).status,400);
    }
    assert.equal((await post({...bill,breakdown:loan.breakdown})).status,400);
    const created=await post(loan);
    assert.equal(created.status,201);
    assert.deepEqual(await post(loan),created);
    assert.equal((await post({...loan,breakdown:undefined})).status,409);
    assert.equal((await post({...loan,breakdown:{...loan.breakdown,feeMinor:"20",interestMinor:"80"}})).status,409);
    assert.equal((await post(card,"card")).status,201);
    const list=(await call("obligations")).body;
    assert.equal(list.payableMinor,"2000");
    for(const item of list.obligations) assert.deepEqual(item.breakdown,item.kind==="card"?card.breakdown:loan.breakdown);
    assert.equal((await call("obligations","GET",undefined,"a","k","two")).body.obligations.length,0);
    assert.throws(()=>sql.exec("UPDATE finance_schedule_details SET fee_minor=5"),/IMMUTABLE/);
    assert.throws(()=>sql.exec("DELETE FROM finance_schedule_details"),/IMMUTABLE/);
    sql.exec("CREATE TRIGGER fail_detail BEFORE INSERT ON finance_schedule_details BEGIN SELECT RAISE(ABORT,'test rollback'); END");
    await assert.rejects(post(loan,"rollback"),/test rollback/);
    assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM obligations").get()?.n,2);
  } finally {sql.close();}
});
