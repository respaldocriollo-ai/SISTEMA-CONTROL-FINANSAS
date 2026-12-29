import {test} from "node:test";
import assert from "node:assert/strict";
import {fixture,adapter} from "./planning-fixture.ts";
import {catalogRoute} from "../src/catalog.ts";

const site="https://app.test";
const goods={name:"Goods",archivedAt:null};
async function setup(){
  const {sql}=await fixture();
  const db=adapter(sql);
  async function request(id="expense",data:unknown=goods,user="a",book="one",origin=site){
    const url=site+"/api/v1/books/"+book+(id?"/accounts/"+id:"")+"?familyId=home";
    const response=await catalogRoute(new Request(url,{method:id?"DELETE":"PATCH",
      headers:{origin,cookie:"__Host-finansas_session="+user.repeat(64),"content-type":"application/json"},
      body:JSON.stringify(data)}),db,new Headers());
    assert.ok(response);
    return response.status;
  }
  const alias=()=>sql.prepare("SELECT id FROM telegram_account_aliases WHERE family_id='home' AND book_id='one' AND account_id='expense'").get()?.id;
  return {request,sql,db,alias};
}

test("owner removes only unused manual or suggested categories with explicit stale-state protection",async()=>{
  const {request,sql,alias}=await setup();
  try{
    sql.exec(`INSERT INTO ledger_accounts(family_id,book_id,id,name,kind,template_key,archived_at) VALUES
      ('home','one','wage','Salary','income','salary',100),('away','one','expense','Goods','expense',NULL,NULL)`);
    const initial=Number(alias());
    assert.equal(await request("expense",goods,"a","one","https://elsewhere.test"),403);
    for(const user of ["b","c"])assert.equal(await request("expense",goods,user),404);
    sql.exec("UPDATE family_memberships SET role='administrator' WHERE user_id='b'");
    assert.equal(await request("expense",goods,"b"),404);
    assert.equal(await request("cash",{name:"Cash",archivedAt:null}),404);
    assert.equal(await request("expense",{}),400);
    assert.equal(await request("expense",{...goods,name:"Other"}),409);
    assert.equal(await request("wage",{name:"Salary",archivedAt:null}),409);
    assert.equal(await request("wage",{name:"Salary",archivedAt:100}),200);
    assert.equal(await request(),200);
    assert.equal(alias(),undefined);
    assert.equal(await request(),404);
    assert.equal(sql.prepare("SELECT family_id FROM ledger_accounts WHERE id='expense'").get()?.family_id,"away");
    sql.exec("INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES ('home','one','expense','Goods','expense')");
    assert.ok(Number(alias())>initial);
    assert.deepEqual(sql.prepare("PRAGMA foreign_key_check").all(),[]);
  }finally{sql.close();}
});

test("even revoked assignments, historical budgets and journal entries preserve categories and their stable Telegram aliases",async()=>{
  for(const change of [
    "INSERT INTO cashier_grants VALUES('g','home','one','c','a',1,2); INSERT INTO cashier_accounts VALUES('g','home','one','expense')",
    "INSERT INTO monthly_budgets VALUES('home','one','2026-10','expense',1,NULL,'a',1)",
    `INSERT INTO journal_entries(family_id,book_id,id,actor_id,effective_date,created_at,currency,amount_minor,kind,cash_account_id,
       category_account_id,idempotency_key,request_hash) VALUES ('home','one','e','a','2026-01-01',1,'USD',100,'expense','cash','expense','key','hash')`,
    `INSERT INTO fee_agreements VALUES('home','one','cash',1,'2026-01','{"payment":"expense","rules":[]}', 'a',1)`,
    `INSERT INTO journal_import_batches(id,family_id,book_id,created_by,payload_hash,payload_json,row_count,status,created_at,expires_at)
       VALUES('test','home','one','a',printf('%064d',1),'[{"categoryAccountId":"expense"}]',1,'preview',1,9999999999999)`,
    `INSERT INTO telegram_links(id,user_id,chat_id,language,created_at,challenge_expires_at,start_update_id,linked_at,expires_at)
         VALUES('l','a',1,'es',0,300000,1,5,9999999999999);
       INSERT INTO telegram_book_permissions(link_id,user_id,family_id,book_id,alias,role,expense,report,updated_at)
         VALUES('l','a','home','one','shop','owner',1,0,1);
       INSERT INTO telegram_state VALUES('l',1,'{}','{"entry":{"categoryAccountId":"expense"}}',9999999999999)`
  ]){
    const {request,sql,db,alias}=await setup();
    try{
      const initial=alias();
      const batch=db.batch;
      db.batch=async statements=>{sql.exec(change);return batch(statements);};
      assert.equal(await request(),409);
      assert.equal(alias(),initial);
      assert.ok(sql.prepare("SELECT 1 FROM ledger_accounts WHERE id='expense'").get());
    }finally{sql.close();}
  }
});

test("only owner can rename the active household without changing its family, legal entity or archive status",async()=>{
  const {request,sql}=await setup();
  try{
    sql.exec("INSERT INTO books(family_id,id,kind,name,currency,time_zone) VALUES('home','h','household','House','USD','UTC')");
    const data={household:true,name:"New name",previousName:"House"};
    assert.equal(await request("",data,"b","h"),404);
    assert.equal(await request("",{...data,archived:true},"a","h"),400);
    assert.equal(await request("",data,"a","h"),200);
    assert.equal(await request("",data,"a","h"),404);
    assert.equal(sql.prepare("SELECT name FROM books WHERE id='h' AND archived_at IS NULL AND legal_entity_id IS NULL").get()?.name,"New name");
    assert.equal(sql.prepare("SELECT name FROM families WHERE id='home'").get()?.name,"Home");
  }finally{sql.close();}
});
