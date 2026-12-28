import {test} from "node:test";
import assert from "node:assert/strict";
import {adapter,fixture} from "./planning-fixture.ts";
import {cashiersRoute} from "../src/cashiers.ts";

const origin="https://app.test";
const update={accountIds:["second","income"]};
async function setup(){
  const {sql}=await fixture();
  const db=adapter(sql);
  sql.exec(`
    INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
      ('home','one','second','Other','cash'),('home','one','income','Income','income'),
      ('home','two','hidden','Hidden','income');
    INSERT INTO cashier_grants VALUES ('first','home','one','c','a',1,NULL),('other','home','two','c','a',1,NULL);
    INSERT INTO cashier_accounts VALUES ('first','home','one','cash'),('first','home','one','expense');
    INSERT INTO cashier_shift_closures(grant_id,family_id,book_id,effective_date,id,closed_by,closed_at,currency,
      opening_cash_minor,counted_cash_minor,cash_net_minor,transfer_net_minor,card_net_minor,other_net_minor,unspecified_count)
      VALUES('first','home','one','2026-01-01','day','c',99,'USD',1,2,1,0,0,0,0);
    INSERT INTO telegram_links(id,user_id,chat_id,language,created_at,challenge_expires_at,start_update_id,linked_at)
      VALUES ('bot','c',42,'es',1,300001,1,2);
    INSERT INTO telegram_book_permissions(link_id,user_id,family_id,book_id,alias,role,grant_id,expense,report,updated_at) VALUES
      ('bot','c','home','one','local','cashier','first',1,0,1),
      ('bot','c','home','two','other','cashier','other',1,0,1);
  `);
  const edit=async(actor="a",body:unknown=update,id="first",site=origin,book="one",family="home")=>{
    const request=new Request(origin+"/api/v1/books/"+book+"/cashiers/"+id+"?familyId="+family,{
      headers:{origin:site,cookie:"__Host-finansas_session="+actor.repeat(64),"content-type":"application/json"},
      method:"PUT",body:JSON.stringify(body)});
    const response=await cashiersRoute(request,db,new Headers());
    assert.ok(response);
    return {status:response.status,body:await response.json()};
  };
  const scope=(grant:string)=>sql.prepare("SELECT account_id FROM cashier_accounts WHERE grant_id=? ORDER BY account_id")
    .all(grant).map(r=>r.account_id);
  const count=(table:string,filter="1")=>sql.prepare("SELECT COUNT(*) n FROM "+table+" WHERE "+filter).get()!.n;
  const history=async(actor="a",after="",book="one",family="home")=>{
    const url=origin+"/api/v1/books/"+book+"/cashiers?familyId="+family+"&history=1&after="+encodeURIComponent(after);
    const request=new Request(url,{headers:{cookie:"__Host-finansas_session="+actor.repeat(64)}});
    const response=await cashiersRoute(request,db,new Headers());
    assert.ok(response);
    return {status:response.status,body:await response.json()};
  };
  return {sql,edit,scope,count,history};
}

test("cashier scope changes preserve prior shifts, replace only the selected grant and withdraw Telegram",async()=>{
  const {sql,edit,scope,count}=await setup();
  try{
    sql.exec("UPDATE family_memberships SET role='administrator' WHERE user_id='b'");
    const replies=await Promise.all([edit("b"),edit("a",{accountIds:["cash","income"]})]);
    assert.deepEqual(replies.map(r=>r.status).sort(),[200,409]);
    const winner=replies.find(r=>r.status===200)!.body.grant;
    assert.deepEqual(scope(winner.id),[...winner.accountIds].sort());
    assert.deepEqual(scope("first"),["cash","expense"]);
    assert.equal(count("cashier_grants","revoked_at IS NULL AND user_id='c' AND book_id='one'"),1);
    assert.equal(count("cashier_grants","id='first' AND revoked_at IS NOT NULL"),1);
    assert.equal(count("cashier_grants","id='other' AND revoked_at IS NULL"),1);
    assert.equal(count("cashier_shift_closures","grant_id='first' AND counted_cash_minor=2"),1);
    assert.equal(count("cashier_scope_changes","previous_grant_id='first'"),1);
    assert.equal(count("telegram_book_permissions","grant_id='first' AND expense=0"),1);
    assert.equal(count("telegram_book_permissions","grant_id='other' AND expense=1"),1);
    assert.throws(()=>sql.exec("DELETE FROM cashier_scope_changes"),/IMMUTABLE_CASHIER_CHANGE/);
    assert.throws(()=>sql.exec("UPDATE cashier_scope_changes SET recorded_at=0"),/IMMUTABLE_CASHIER_CHANGE/);
  }finally{sql.close();}
});

test("editing requires a current manager, active accounts, nonempty change and fixed project and user",async()=>{
  const {sql,edit,count}=await setup();
  try{
    assert.equal((await edit("x")).status,401);
    for(const user of ["b","c"])assert.equal((await edit(user)).status,404);
    assert.equal((await edit("a",update,"first","https://other.test")).status,403);
    assert.equal((await edit("a",update,"first",origin,"one","away")).status,404);
    assert.equal((await edit("a",update,"first",origin,"two")).status,409);
    for(const body of [{...update,username:"other"},{accountIds:["cash","cash"]},{accountIds:["cash"]},
      {accountIds:Array.from({length:21},(_,i)=>String(i))}]){
      assert.equal((await edit("a",body)).status,400);
    }
    for(const accountIds of [["cash","hidden"],["cash","second"],["income","expense"],["expense","cash"]]){
      assert.equal((await edit("a",{accountIds})).status,422);
    }
    sql.exec("UPDATE ledger_accounts SET archived_at=1 WHERE id='income'");
    assert.equal((await edit()).status,422);
    sql.exec("UPDATE users SET disabled_at=1 WHERE id='c'");
    assert.equal((await edit()).status,409);
    assert.equal(count("cashier_scope_changes"),0);
    assert.equal(count("cashier_grants","id='first' AND revoked_at IS NULL"),1);
  }finally{sql.close();}
});

test("failed replacement rolls back the previous grant, Telegram access and audit",async()=>{
  const {sql,edit,count}=await setup();
  try{
    sql.exec("CREATE TRIGGER synthetic_failure BEFORE INSERT ON cashier_accounts BEGIN SELECT RAISE(ABORT,'fixture failure'); END");
    await assert.rejects(edit(),/fixture failure/);
    assert.equal(count("cashier_grants","id='first' AND revoked_at IS NULL"),1);
    assert.equal(count("cashier_grants"),2);
    assert.equal(count("cashier_scope_changes"),0);
    assert.equal(count("telegram_book_permissions","grant_id='first' AND expense=1"),1);
  }finally{sql.close();}
});

test("cashier history preserves exact names across renames and exposes no access identifiers",async()=>{
  const {sql,edit,history}=await setup();
  try{
    sql.exec(`UPDATE family_memberships SET role='administrator' WHERE user_id='b';
      UPDATE ledger_accounts SET name='Desk "North"',archived_at=1 WHERE id='cash' AND family_id='home' AND book_id='one'`);
    assert.equal((await edit("b",{accountIds:["second","expense"]})).status,200);
    sql.exec(`UPDATE ledger_accounts SET name='Renamed' WHERE id='second';
      UPDATE users SET username='former' WHERE id='b';
      UPDATE cashier_grants SET revoked_at=100 WHERE revoked_at IS NULL`);
    const page=(await history()).body;
    assert.equal(page.nextCursor,null);
    assert.equal(page.changes.length,1);
    const [event]=page.changes;
    assert.deepEqual(Object.keys(event).sort(),["after","before","changedAt","changedBy","username"]);
    assert.equal(event.changedBy,"Reader");
    assert.equal(event.username,"Other");
    assert.ok(event.changedAt>0);
    assert.ok(event.before.some((a:{name:string})=>a.name==='Desk "North"'));
    assert.ok(event.after.some((a:{name:string})=>a.name==="Other"));
    for(const item of event.before){
      assert.deepEqual(Object.keys(item).sort(),["archived","kind","name","removed"]);
      assert.equal(item.removed,Number(item.kind==="cash"));
      assert.equal(item.archived,Number(item.kind==="cash"));
    }
    for(const item of event.after){
      assert.deepEqual(Object.keys(item).sort(),["added","kind","name"]);
      assert.equal(item.added,Number(item.kind==="cash"));
    }
    assert.deepEqual((await history("b")).body,page);
    assert.deepEqual((await history("a","","two")).body,{changes:[],nextCursor:null});
    assert.deepEqual((await history("c","","one","away")).body,{changes:[],nextCursor:null});
    assert.equal((await history("c")).status,404);
    assert.equal((await history("x")).status,401);
    sql.exec("UPDATE family_memberships SET revoked_at=5 WHERE user_id='b'");
    assert.equal((await history("b")).status,404);
    assert.throws(()=>sql.exec("DELETE FROM cashier_scope_snapshots"),/IMMUTABLE_CASHIER_HISTORY/);
    assert.throws(()=>sql.exec("UPDATE cashier_scope_snapshots SET manager='x'"),/IMMUTABLE_CASHIER_HISTORY/);
  }finally{sql.close();}
});

test("cashier history cursor avoids duplicates with concurrent inserts and timestamp ties",async()=>{
  const {sql,history}=await setup();
  try{
    const insert=sql.prepare("INSERT INTO cashier_scope_changes VALUES (?,?,'home','one','a',?,?)");
    let previous="first";
    for(let i=0;i<12;i++){
      const id="new-"+i.toString().padStart(2,"0");
      insert.run(id,previous,1000,JSON.stringify(i%2?["cash","expense"]:["second","income"]));
      previous=id;
    }
    const page=(await history()).body;
    assert.equal(page.changes.length,10);
    assert.equal(page.nextCursor,"00000000000003e8.new-02");
    insert.run("new-12",previous,1001,JSON.stringify(["second","income"]));
    const tail=(await history("a",page.nextCursor)).body;
    assert.equal(tail.changes.length,2);
    assert.equal(tail.nextCursor,null);
    assert.equal((await history()).body.changes[0].changedAt,1001);
    for(const cursor of ["invalid","ffffffffffffffff.new-01"])assert.equal((await history("a",cursor)).status,400);
    assert.equal((await history("b",page.nextCursor)).status,404);
  }finally{sql.close();}
});
