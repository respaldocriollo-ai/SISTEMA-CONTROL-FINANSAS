import {test} from "node:test";
import assert from "node:assert/strict";
import {fixture,adapter} from "./planning-fixture.ts";
import {agendaRoute,calendarSnapshot} from "../src/agenda.ts";

async function setup(){
  const {sql}=await fixture();
  const db=adapter(sql);
  const prepare=db.prepare.bind(db);
  let queries=0;
  db.prepare=query=>{queries++;return prepare(query);};
  async function read(month="2024-02",user="a",family="home",book="one"){
    queries=0;
    const path="https://app.test/api/v1/books/"+book+"/calendar?familyId="+family+"&month="+month;
    const response=await agendaRoute(new Request(path,{headers:{cookie:"__Host-finansas_session="+user.repeat(64)}}),
      db,new Headers({"cache-control":"no-store","x-request-id":"test"}));
    assert.ok(response);
    assert.equal(response.headers.get("cache-control"),"no-store");
    assert.match(response.headers.get("content-type")??"",/^application\/json/);
    assert.equal(response.headers.get("x-request-id"),"test");
    assert.equal(queries,1,"session, scope and data must share one statement");
    return {status:response.status,data:await response.json()};
  }
  const note=sql.prepare(`INSERT INTO financial_notes(family_id,book_id,id,effective_date,kind,body,created_at,actor_id)
    VALUES('home','one',?,?,?,?,?,'a')`);
  return {sql,read,note};
}

test("one calendar snapshot preserves escaped user text, integer timestamps, empty arrays, order and true booleans",async()=>{
  const {sql,read,note}=await setup();
  try{
    const text='{"fake":[true,null,"áé"]} 👨‍👧\n\t" \\ / </script> \u2028';
    note.run("z","2024-02-29","due",text,19);
    note.run("a","2024-02-29","reminder","[]",19);
    note.run("n","2024-02-01","note","null",10);
    note.run("earlier","2024-01-31","due","before",1);
    note.run("later","2024-03-01","reminder","after",21);
    sql.exec("UPDATE financial_notes SET completed_at=20,completed_by='a' WHERE id='a'");
    const {data}=await read("2024-02","b");
    assert.deepEqual(data,{month:"2024-02",currency:"USD",days:[],financeCash:[],dues:[],notes:[
      {id:"n",date:"2024-02-01",kind:"note",body:"null",createdAt:10,completedAt:null},
      {id:"a",date:"2024-02-29",kind:"reminder",body:"[]",createdAt:19,completedAt:20},
      {id:"z",date:"2024-02-29",kind:"due",body:text,createdAt:19,completedAt:null}
    ],pending:[
      {id:"earlier",date:"2024-01-31",kind:"due",body:"before"},
      {id:"z",date:"2024-02-29",kind:"due",body:text},
      {id:"later",date:"2024-03-01",kind:"reminder",body:"after"}
    ],hasMore:false});
    for(let i=0;i<8;i++) note.run("new"+i,"2024-03-02","due","x",100+i);
    const more=(await read()).data;
    assert.equal(more.hasMore,true);
    assert.equal(more.pending.length,10);
    assert.equal(more.pending[9].id,"new6");
    assert.equal((await read("2025-02")).data.notes.length,0);
  }finally{sql.close();}
});

test("snapshot validates active session, family membership and month in order without disclosing private notes",async()=>{
  const {sql,read,note}=await setup();
  try{
    note.run("private","2024-02-01","due","hidden",10);
    sql.exec("INSERT INTO cashier_grants VALUES ('g','home','one','c','a',1,NULL)");
    assert.equal((await read("broken","f")).status,401);
    assert.equal((await read("broken","c")).status,404);
    assert.equal((await read(undefined,"b","")).data.code,"INVALID_INPUT");
    for(const month of ["2024-2","2024-00","2024-02-29","0000-01","2024-13"]) assert.equal((await read(month)).data.code,"INVALID_MONTH");
    assert.equal((await read(undefined,"c","away")).data.pending.length,0);
    assert.equal((await read(undefined,"a","home","two")).data.notes.length,0);
    sql.exec("UPDATE family_memberships SET revoked_at=1 WHERE user_id='b'");
    assert.equal((await read(undefined,"b")).status,404);
    sql.exec("UPDATE books SET archived_at=1 WHERE family_id='home' AND id='one'");
    assert.equal((await read()).status,404);
    sql.exec("UPDATE users SET disabled_at=1 WHERE id='a'");
    assert.equal((await read()).status,401);
    sql.exec("UPDATE sessions SET revoked_at=1 WHERE user_id='c'");
    assert.equal((await read(undefined,"c","away")).status,401);
  }finally{sql.close();}
});

test("calendar rejects oversized note sets, preserves monetary strings and does not scan payment splits",async()=>{
  const {sql,read,note}=await setup();
  try{
    const plan=sql.prepare("EXPLAIN QUERY PLAN "+calendarSnapshot).all().map(row=>row.detail).join("\n");
    for(const index of ["journal_by_date","finance_by_date","obligations_by_due","financial_notes_by_date","financial_notes_open"])
      assert.ok(plan.includes(index),index);
    assert.doesNotMatch(plan,/journal_payments|journal_transfers/);
    sql.exec(`INSERT INTO journal_entries(family_id,book_id,id,actor_id,effective_date,created_at,currency,amount_minor,
      kind,cash_account_id,category_account_id,idempotency_key,request_hash)
      VALUES('home','one','a','a','2024-02-29',1,'USD',1000000000000,'expense','cash','expense','a','h'),
      ('home','one','b','a','2024-02-29',2,'USD',1,'expense','cash','expense','b','h');`);
    for(let n=0;n<200;n++) note.run("item"+n,"2024-02-29","note","漢".repeat(500),n);
    const full=(await read()).data;
    assert.equal(full.notes.length,200);
    assert.deepEqual(full.days,[{date:"2024-02-29",movements:2,incomeMinor:"0",expenseMinor:"1000000000001"}]);
    note.run("overflow","2024-02-29","note","x",201);
    assert.deepEqual(await read(),{status:422,data:{code:"NOTES_LIMIT",requestId:"test"}});
  }finally{sql.close();}
});
