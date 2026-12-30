import { test } from "node:test";
import assert from "node:assert/strict";
import { fixture, adapter } from "./planning-fixture.ts";
import { tokenHash } from "../src/identity/crypto.ts";
import { cashCutReportRoute } from "../src/cash-cut-report.ts";
import { cashClosuresRoute } from "../src/cash-closures.ts";

async function setup(){
  const {sql}=await fixture();
  sql.exec(`
    INSERT INTO users VALUES ('s1','SupervisorA','x',NULL),('s2','SupervisorB','x',NULL),
      ('operator','PrivateOperator','x',NULL),('multi','PrivateMulti','x',NULL);
    INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
      ('home','one','second','OtherBox','cash'),('home','one','income','Sales','income'),
      ('home','two','cash','OtherProject','cash'),('away','one','cash','OtherFamily','cash');
    INSERT INTO supervisor_grants(id,family_id,book_id,user_id,granted_by,created_at,account_ids) VALUES
      ('viewA','home','one','s1','a',1,'["cash"]'),('viewB','home','one','s2','a',1,'["second"]');
    INSERT INTO cashier_grants VALUES ('single','home','one','operator','a',1,NULL),('both','home','one','multi','a',1,NULL);
    INSERT INTO cashier_accounts VALUES
      ('single','home','one','cash'),('single','home','one','income'),
      ('both','home','one','cash'),('both','home','one','second');
    INSERT INTO cashier_shift_closures
      (grant_id,family_id,book_id,effective_date,id,closed_by,closed_at,currency,opening_cash_minor,
        counted_cash_minor,cash_net_minor,transfer_net_minor,card_net_minor,other_net_minor,unspecified_count,note)
      VALUES ('single','home','one','2025-01-01','shiftA','operator',15,'USD',1000,2450,1500,2000,0,0,0,'PRIVATE'),
        ('both','home','one','2025-01-01','shiftB','multi',16,'USD',1000,99999,98999,0,0,0,0,'PRIVATE');
    INSERT INTO cash_account_closures
      (family_id,book_id,account_id,effective_date,id,closed_by,closed_at,currency,opening_cash_minor,
       counted_cash_minor,cash_net_minor,internal_cash_net_minor,transfer_net_minor,card_net_minor,other_net_minor,
       deposit_net_minor,credit_card_net_minor,debit_card_net_minor,unspecified_count,note)
      VALUES ('home','one','cash','2025-01-01','dayA','operator',30,'USD',1000,2250,1300,-100,2000,0,0,50,0,0,0,'PRIVATE'),
             ('home','one','second','2025-01-01','dayB','multi',31,'USD',10,44321,44311,0,0,0,0,0,0,0,0,'PRIVATE');
    INSERT INTO journal_entries
      (family_id,book_id,id,actor_id,effective_date,created_at,currency,amount_minor,kind,cash_account_id,
        category_account_id,note,idempotency_key,request_hash,payment_lines,attendance_record,reversal_of_entry_id,reversal_reason)
      VALUES ('home','one','visitA','operator','2025-01-01',8,'USD',3500,'income','cash','income','PRIVATE','v1','h1',
         '[{"accountId":"cash","method":"cash","amountMinor":1500},{"accountId":"cash","method":"transfer","amountMinor":2000}]',1,NULL,NULL),
       ('home','one','visitB','multi','2025-01-01',7,'USD',8750,'income','second','income','PRIVATE','v2','h2',
         '[{"accountId":"second","method":"cash","amountMinor":8750}]',1,NULL,NULL),
       ('home','one','payment','a','2025-01-01',17,'USD',200,'expense','cash','expense','PRIVATE','e1','h3',
         '[{"accountId":"cash","method":"cash","amountMinor":200}]',0,NULL,NULL),
       ('home','one','split','a','2025-01-01',18,'USD',6570,'income','second','income','PRIVATE','p1','h4',
         '[{"accountId":"second","method":"cash","amountMinor":6520},{"accountId":"cash","method":"deposit","amountMinor":50}]',0,NULL,NULL),
       ('home','one','refund','a','2025-01-20',50,'USD',3500,'expense','cash','income','PRIVATE','r1','h5',
         '[{"accountId":"cash","method":"cash","amountMinor":1500},{"accountId":"cash","method":"transfer","amountMinor":2000}]',0,'visitA','PRIVATE');
  `);
  for(const [user,key] of [["s1","d"],["s2","e"]]){
    sql.prepare("INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES (?,?,?,?)")
      .run(await tokenHash(key.repeat(64)),user,Date.now(),Date.now()+120000);
  }
  const db=adapter(sql);
  function report(key="d",accountId="cash",familyId="home",book="one",from="2025-01-01",to="2025-01-31",extra="",method="GET"){
    const search=new URLSearchParams({familyId,accountId,from,to});
    const request=new Request(`https://app.test/api/v1/books/${book}/cash-cut-report?${search}${extra}`,{
      method,headers:{cookie:"__Host-finansas_session="+key.repeat(64)}});
    return cashCutReportRoute(request,db,new Headers());
  }
  return {sql,db,report};
}

test("two independent supervisors see only their box, payment lines and single-box shifts",async()=>{
  const {sql,db,report}=await setup();
  try{
    const response=await report("d","cash","home","one","2025-01-01","2025-01-31","&includeNotes=1");
    assert.equal(response?.status,200);
    const data=await response!.json();
    assert.equal(data.visitNotes,undefined);
    assert.doesNotMatch(JSON.stringify(data),/PRIVATE|Private|OtherBox|visitB|dayB|98999|99999|6520|8750|44321|principalMinor|interestMinor|feeMinor/);
    assert.equal(data.days[0].expected,"2200");
    assert.equal(data.days[0].difference,"50");
    assert.equal(data.days[0].transfer,"2000");
    assert.deepEqual(data.attendances[0].payments.map((x:{method:string})=>x.method),["cash","transfer"]);
    const scope=data.supervision;
    assert.equal(scope.grantId,"viewA");
    assert.deepEqual(scope.days[0],{date:"2025-01-01",incomeMinor:"3550",expenseMinor:"200",
      cashIncomeMinor:"1500",cashExpenseMinor:"200",methods:[
        {method:"cash",incomeMinor:"1500",expenseMinor:"200"},
        {method:"deposit",incomeMinor:"50",expenseMinor:"0"},
        {method:"transfer",incomeMinor:"2000",expenseMinor:"0"}]});
    assert.equal(scope.days[1].incomeMinor,"-3500");
    assert.equal(scope.days[1].expenseMinor,"0");
    assert.equal(scope.shifts.length,1);
    assert.equal(scope.shifts[0].expected,"2500");
    assert.equal(scope.shifts[0].difference,"-50");
    assert.equal(scope.shifts[0].changed,0);
    sql.exec(`INSERT INTO journal_entries
      (family_id,book_id,id,actor_id,effective_date,created_at,currency,amount_minor,kind,cash_account_id,
        category_account_id,note,idempotency_key,request_hash,payment_lines,cashier_grant_id)
      VALUES('home','one','afterClose','operator','2025-01-01',40,'USD',123,'income','cash','income','PRIVATE','x1','hx',
        '[{"accountId":"cash","method":"cash","amountMinor":123}]','single')`);
    const updated=await (await report())!.json();
    assert.equal(updated.supervision.shifts[0].changed,1);
    assert.equal(updated.supervision.shifts[0].expected,"2500");
    assert.equal(updated.days[0].changed,1);
    assert.equal(updated.days[0].expected,"2200");
    assert.equal(updated.supervision.days[0].incomeMinor,"3673");
    const other=await (await report("e","second"))!.json();
    assert.equal(other.supervision.shifts.length,0);
    assert.equal(other.supervision.days[0].incomeMinor,"15270");
    assert.doesNotMatch(JSON.stringify(other),/visitA|dayA|viewA|99999|PRIVATE/);
    assert.equal((await report("d","second"))?.status,404);
    assert.equal((await report("e","cash"))?.status,404);
    assert.equal((await report("d","cash","away"))?.status,404);
    assert.equal((await report("d","cash","home","two"))?.status,404);
    assert.equal((await report("d","cash","home","one","2025-01-01","2025-01-01","&accountId=second"))?.status,400);
    assert.equal((await report("d","cash","home","one","2025-01-01","2025-01-01","","POST"))?.status,405);
    for(const [method,params] of [["GET","shifts=1"],["GET","shiftId=shiftB"],["GET","accountId=cash"],["POST","accountId=cash"]]){
      const request=new Request("https://app.test/api/v1/books/one/cash-closure?familyId=home&date=2025-01-01&"+params,
        {method,headers:{cookie:"__Host-finansas_session="+"d".repeat(64),origin:"https://app.test"}});
      assert.equal((await cashClosuresRoute(request,db,new Headers()))?.status,404);
    }
    sql.exec("UPDATE ledger_accounts SET archived_at=20 WHERE id='second'");
    assert.equal((await report("e","second"))?.status,404);
    assert.equal((await (await report())!.json()).supervision.shifts.length,1);
    assert.equal((await (await report("a"))!.json()).supervision,undefined);
  } finally {sql.close();}
});

test("withdrawal or session revocation while loading a report suppresses the entire response",async()=>{
  for(const action of ["withdraw","session","replace"]){
    const {sql,db,report}=await setup();
    try{
      const prepare=db.prepare.bind(db);
      let intercepted=false;
      db.prepare=query=>{
        if(!intercepted && query.includes("CROSS JOIN cashier_shift_closures")){
          intercepted=true;
          if(action==="session")sql.exec("UPDATE sessions SET revoked_at=100 WHERE user_id='s1'");
          else if(action==="withdraw")sql.exec("UPDATE supervisor_grants SET revoked_at=100,revoked_by='a' WHERE id='viewA'");
          else sql.exec(`INSERT INTO supervisor_grants(id,family_id,book_id,user_id,granted_by,created_at,account_ids,replaces)
            VALUES('viewNew','home','one','s1','a',100,'["cash","second"]','viewA')`);
        }
        return prepare(query);
      };
      const denied=await report();
      assert.equal(intercepted,true);
      assert.equal(denied?.status,404);
      assert.doesNotMatch(await denied!.text(),/visitA|dayA|viewA/);
      assert.equal((await report())?.status,action==="session"?401:action==="replace"?200:404);
    }finally{sql.close();}
  }
});

test("supervisor PDF and Excel include only selected dates, movements and shifts, with consistent grants across pages",async()=>{
  const {sql,report}=await setup();
  try{
    const {buildCashCutFile,loadCashCutRange}=await import("../public/cash-cut.js" as string);
    const fetchRange=async(range:{from:string;to:string})=>(await report("d","cash","home","one",range.from,range.to))!.json();
    const interval=["2025-01-01","2025-01-31"];
    const merged=await loadCashCutRange(...interval,fetchRange,new AbortController().signal);
    assert.equal(merged.supervision.days.length,2);
    assert.equal(merged.supervision.shifts.length,1);
    const selected=new Set(["2025-01-01"]);
    const sheet=await buildCashCutFile(merged,"es","xlsx",selected).text();
    assert.match(sheet,/Cobros y gastos del diario/);
    assert.match(sheet,/Cierre de turno de una sola caja/);
    assert.match(sheet,/>35\.50</);
    assert.match(sheet,/>25\.00</);
    assert.match(sheet,/>22\.00</);
    assert.doesNotMatch(sheet,/PRIVATE|viewA|visitB|dayB|refund|2025-01-20/);
    const pdf=await buildCashCutFile(merged,"en","pdf",selected).text();
    for(const term of ["Single-account shift close","Journal receipts","35.50","22.00","25.00"]){
      assert.ok(pdf.includes(Buffer.from(term).toString("hex")),term);
    }
    for(const term of ["PRIVATE","visitB","dayB","refund","2025-01-20","viewA"]){
      assert.ok(!pdf.includes(Buffer.from(term).toString("hex")),term);
    }
    await assert.rejects(loadCashCutRange(...interval,async(range:{from:string;to:string})=>{
      const page=await fetchRange(range);
      if(range.from!==interval[0])page.supervision.grantId="changed";
      return page;
    },new AbortController().signal),/INVALID_REPORT_RESPONSE/);
  }finally{sql.close();}
});
