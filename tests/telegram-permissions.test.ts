import {test} from "node:test";
import assert from "node:assert/strict";
import {adapter,fixture} from "./planning-fixture.ts";
import {telegramContext,telegramPermissionRoute} from "../src/integrations/telegram-permissions.ts";
import {telegramStep,telegramActionAllowed} from "../src/integrations/telegram.ts";

async function setup(){
  const {sql,call:ledger}=await fixture();
  const db=adapter(sql);
  const now=Date.now();
  for(const [i,user] of ["a","b","c"].entries()){
    sql.prepare(`INSERT INTO telegram_links(id,user_id,language,chat_id,created_at,challenge_expires_at,start_update_id,linked_at)
      VALUES(?,?,'es',?,?,?,?,?)`).run("link_"+user,user,i+11,now-5000,now+295000,i+111,now-2000);
  }
  async function call(user:string,body?:unknown,book="one",origin="https://app.test"){
    const req=new Request("https://app.test/api/v1/books/"+book+"/telegram?familyId=home",{
      method:body?"PUT":"GET",headers:{origin,cookie:"__Host-finansas_session="+user.repeat(64),"content-type":"application/json"},
      body:JSON.stringify(body)});
    const res=await telegramPermissionRoute(req,db,new Headers());
    assert.ok(res);
    return {status:res.status,body:await res.json()};
  }
  return {sql,db,call,now,ledger};
}
const save={alias:"tienda",expense:true,report:true,revision:1,linkId:"link_a"};

test("Telegram scopes default off and preserve alias, revision, role and user boundaries",async()=>{
  const {sql,db,call,now}=await setup();
  try{
    assert.equal((await telegramContext(db,11,now))?.books.length,0);
    assert.equal((await call("a")).body.expense,0);
    assert.equal((await call("b",save)).status,409);
    assert.equal((await call("b",{...save,linkId:"link_b"})).status,409);
    assert.equal((await call("b",{...save,linkId:"link_b",expense:false})).status,200);
    assert.equal((await telegramContext(db,12,now))?.books[0].accounts.length,0);
    assert.equal((await call("c")).status,404);
    assert.equal((await call("x")).status,401);
    assert.equal((await call("a",save,"one","https://other.test")).status,403);
    assert.equal((await call("a",save)).status,200);
    assert.equal((await call("a",save)).status,409);
    assert.equal((await call("a",{...save,revision:2},"two")).status,409);
    assert.equal((await call("a",{...save,alias:"otro",revision:2})).status,409);
    assert.equal((await call("a",{...save,alias:"otro",revision:2},"two")).status,200);
    const ctx=await telegramContext(db,11,now);
    assert.ok(ctx);
    assert.equal(ctx.books.length,2);
    assert.equal(ctx.link?.scopeVersion,3);
    sql.exec("UPDATE family_memberships SET revoked_at=10 WHERE user_id='a'");
    assert.equal((await telegramContext(db,11,now))?.books.length,0);
    assert.equal((await call("a")).status,404);
  }finally{sql.close();}
});

test("a Telegram cashier draft uses only one grant, and revocation invalidates confirmed work",async()=>{
  const {sql,db,call,now}=await setup();
  try{
    sql.exec(`INSERT INTO cashier_grants VALUES ('grant','home','one','c','a',1,NULL);
      INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES('home','one','private','Other cash','cash');
      INSERT INTO cashier_accounts VALUES('grant','home','one','cash'),('grant','home','one','expense');`);
    assert.equal((await call("c",{...save,linkId:"link_c"})).status,409);
    assert.equal((await call("c",{...save,linkId:"link_c",report:false})).status,200);
    const ctx=await telegramContext(db,13,now);
    assert.ok(ctx);
    const book=ctx.books[0];
    assert.equal(book.canReport,false);
    assert.deepEqual(book.accounts.map(a=>a.id),["cash","expense"]);
    const message=(id:number,text:string)=>({update_id:id,message:{message_id:id,date:Math.floor(now/1000),
      from:{id:13,is_bot:false},chat:{id:13,type:"private"},text}});
    const draft=telegramStep(ctx,null,message(1,"/gasto tienda "+book.accounts[0].alias+" "+book.accounts[1].alias+" 12,30 efectivo"));
    assert.equal(draft.code,"draft");
    const confirmed=telegramStep(ctx,draft.state,message(2,"/confirmar 1"));
    assert.ok(confirmed.action);
    assert.ok(telegramActionAllowed(ctx,confirmed.action));
    sql.exec("UPDATE cashier_grants SET revoked_at=100 WHERE id='grant'");
    const revoked=await telegramContext(db,13,now);
    assert.ok(revoked);
    assert.equal(revoked.books.length,0);
    assert.equal(telegramActionAllowed(revoked,confirmed.action),false);
    sql.exec("UPDATE telegram_links SET revoked_at=100,chat_id=NULL WHERE id='link_c'");
    assert.equal(await telegramContext(db,13,now),null);
  }finally{sql.close();}
});

import {telegramLinkRoute} from "../src/integrations/telegram-link.ts";
test("verified private webhook posts once on confirmation and summarizes only when opted in",async()=>{
  const {sql,db,call}=await setup();
  const config={TELEGRAM_ENABLED:"true",TELEGRAM_COMMANDS_ENABLED:"true",TELEGRAM_WEBHOOK_SECRET:"s".repeat(48),TELEGRAM_BOT_USERNAME:"testingbot"};
  try{
    assert.equal((await call("a",save)).status,200);
    const ctx=await telegramContext(db,11,Date.now());
    assert.ok(ctx);
    const [cash,expense]=ctx.books[0].accounts;
    async function webhook(id:number,text:string,options={secret:config.TELEGRAM_WEBHOOK_SECRET,enabled:"true"}) {
      const req=new Request("https://app.test/api/v1/telegram/webhook",{
        method:"POST",headers:{"content-type":"application/json","x-telegram-bot-api-secret-token":options.secret},
        body:JSON.stringify({update_id:id,message:{message_id:id,text,date:Math.floor(Date.now()/1000),
          from:{id:11,is_bot:false},chat:{id:11,type:"private"}}})});
      const res=await telegramLinkRoute(req,db,new Headers(),{...config,TELEGRAM_COMMANDS_ENABLED:options.enabled});
      assert.ok(res);
      return res.json();
    }
    assert.deepEqual(await webhook(10,"/ayuda",{enabled:"false",secret:config.TELEGRAM_WEBHOOK_SECRET}),{ok:true});
    assert.equal((await webhook(11,"/ayuda",{enabled:"true",secret:"wrong"})).code,"FORBIDDEN");
    const draft=await webhook(12,"/gasto tienda "+cash.alias+" "+expense.alias+" 5,25 efectivo prueba");
    assert.match(draft.text,/confirmar 12/);
    const count=()=>sql.prepare("SELECT COUNT(*) n FROM journal_entries").get()?.n;
    assert.equal(count(),0);
    const saved=await webhook(13,"/confirmar 12");
    assert.equal(saved.text,"Gasto registrado.");
    assert.deepEqual(await webhook(13,"/confirmar 12"),{ok:true});
    assert.equal(count(),1);
    const summary=await webhook(14,"/resumen tienda hoy");
    assert.match(summary.text,/5,25/);
    assert.doesNotMatch(summary.text,/prueba/);
    assert.equal(summary.protect_content,true);
    assert.equal((await call("a",{...save,revision:2,expense:false,report:false})).status,200);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM telegram_state").get()?.n,0);
    assert.doesNotMatch((await webhook(15,"/resumen tienda hoy")).text,/5,25/);
  }finally{sql.close();}
});

test("Telegram recovers a lost response after journal commit and rejects a changed grant at the write",async()=>{
  const {sql,db,call}=await setup();
  try{
    await call("a",save);
    const ctx=await telegramContext(db,11,Date.now());
    assert.ok(ctx);
    const [cash,expense]=ctx.books[0].accounts;
    const cmd="/gasto tienda "+cash.alias+" "+expense.alias+" 9,90 debito";
    const {telegramCommand}=await import("../src/integrations/telegram-commands.ts");
    const post=(n:number,text:string)=>telegramCommand(db,{update_id:n,message:{message_id:n,date:Math.floor(Date.now()/1000),text,
      chat:{id:11,type:"private"},from:{id:11,is_bot:false}}},new Headers());
    await post(30,cmd);
    sql.exec(`CREATE TRIGGER test_crash BEFORE UPDATE OF pending_json ON telegram_state
      WHEN OLD.pending_json IS NOT NULL AND NEW.pending_json IS NULL
      BEGIN SELECT RAISE(ABORT,'interrupted'); END`);
    await assert.rejects(post(31,"/confirmar 30"),/interrupted/);
    sql.exec("DROP TRIGGER test_crash");
    assert.equal((await post(31,"/confirmar 30"))?.text,"Gasto registrado.");
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM journal_entries").get()?.n,1);
    await post(32,cmd);
    const prepare=db.prepare.bind(db);
    let changed=false;
    db.prepare=query=>{
      if(!changed && query.includes("INSERT INTO journal_entries")){
        changed=true;
        sql.exec("UPDATE telegram_book_permissions SET expense=0 WHERE link_id='link_a'");
      }
      return prepare(query);
    };
    assert.equal(await post(33,"/confirmar 32"),undefined);
    assert.equal(changed,true);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM journal_entries").get()?.n,1);
  }finally{sql.close();}
});

test("Telegram daily method totals isolate split lines, dates and financing and suppress oversized results",async()=>{
  const {sql,db,call,ledger}=await setup();
  try{
    sql.exec(`INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
      ('home','one','second','PRIVATE BOX','cash'),('home','one','income','PRIVATE CATEGORY','income')`);
    const entry={currency:"USD",effectiveDate:"2024-02-29",lateReason:"PRIVATE REASON",note:"PRIVATE NOTE",
      cashAccountId:"cash",categoryAccountId:"income",amountMinor:"2000",kind:"income",payments:[
        {accountId:"cash",method:"transfer",amountMinor:"700"},
        {accountId:"cash",method:"cash",amountMinor:"300"},
        {accountId:"second",method:"transfer",amountMinor:"1000"}]};
    const income=await ledger("entries","POST",entry);
    assert.equal(income.status,201);
    assert.equal((await ledger("entries","POST",{...entry,effectiveDate:"2024-02-28"},"a","prior")).status,201);
    assert.equal((await ledger("entries","POST",{...entry,kind:"expense",amountMinor:"125",categoryAccountId:"expense",
      payments:[{accountId:"cash",method:"transfer",amountMinor:"125"}]},"a","expense")).status,201);
    const contract=await ledger("finance/contracts","POST",{currency:"USD",kind:"borrowed",name:"PRIVATE",
      counterparty:"PRIVATE",startDate:"2024-01-01",limitMinor:"100000"},"a","contract");
    assert.equal(contract.status,201);
    const {default:worker}=await import("../src/worker.ts");
    const res=await worker.fetch(new Request("https://app.test/api/v1/books/one/finance/contracts/"+contract.body.id+"/events?familyId=home",{
      method:"POST",body:JSON.stringify({currency:"USD",reason:"PRIVATE",sequence:1,effectiveDate:entry.effectiveDate,
        operation:"disbursement",cashId:"cash",method:"deposit",principalMinor:"777"}),
      headers:{cookie:"__Host-finansas_session="+"a".repeat(64),origin:"https://app.test",
        "content-type":"application/json","idempotency-key":"borrow"}
    }),{DB:db,FINANCE_EVENTS_ENABLED:"true"});
    assert.equal(res.status,201);
    assert.equal((await call("a",save)).status,200);
    const ctx=await telegramContext(db,11,Date.now());
    const alias=ctx?.books[0].accounts.find(a=>a.id==="cash")?.alias;
    assert.ok(alias);
    const {telegramCommand}=await import("../src/integrations/telegram-commands.ts");
    const post=(n:number,date="2024-02-29")=>telegramCommand(db,{update_id:n,message:{message_id:n,date:Math.floor(Date.now()/1000),
      text:"/pagos tienda "+alias+" "+date,chat:{id:11,type:"private"},from:{id:11,is_bot:false}}},new Headers());
    const report=await post(1);
    assert.ok(report?.protect_content);
    assert.match(report.text,/Transferencia · Entradas: 7,00 USD · Salidas: 1,25 USD/);
    assert.match(report.text,/Efectivo · Entradas: 3,00 USD/);
    assert.match(report.text,/Depósito · Entradas: 7,77 USD/);
    assert.match(report.text,/Flujo neto · 16,52 USD/);
    assert.doesNotMatch(report.text,/PRIVATE|Goods|Shop|Cash/);
    assert.equal(await post(1),undefined);
    assert.match((await post(2,"2024-03-01"))!.text,/Flujo neto · 0,00 USD/);
    assert.equal(sql.prepare("SELECT count(*) n FROM journal_entries").get()?.n,3);
    sql.exec(`WITH RECURSIVE more(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM more WHERE i<998)
      INSERT INTO journal_entries(family_id,book_id,id,actor_id,effective_date,created_at,currency,amount_minor,kind,
        cash_account_id,category_account_id,note,late_reason,idempotency_key,request_hash,payment_lines)
      SELECT family_id,book_id,'clone'||i,actor_id,effective_date,created_at,currency,amount_minor,kind,
        cash_account_id,category_account_id,note,late_reason,'clone'||i,request_hash,payment_lines
        FROM journal_entries CROSS JOIN more WHERE idempotency_key='expense'`);
    assert.match((await post(3))!.text,/^Demasiados movimientos/);
  }finally{sql.close();}
});
