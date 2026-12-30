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
    const date=Math.floor(Date.now()/1000);
    const post=(n:number,text:string)=>telegramCommand(db,{update_id:n,message:{message_id:n,date,text,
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

test("a session ending before the permission read or write cannot disclose or extend access",async()=>{
  for(const method of ["GET","PUT"]){
    const {sql,db,call}=await setup();
    try{
      assert.equal((await call("a",save)).status,200);
      const previous=sql.prepare("SELECT * FROM telegram_book_permissions").get();
      let changed=false;
      const prepare=db.prepare.bind(db);
      db.prepare=query=>{
        if(!changed && query.includes("WITH allowed AS")){
          changed=true;
          sql.exec("UPDATE sessions SET revoked_at=5 WHERE user_id='a'");
        }
        return prepare(query);
      };
      const result=await call("a",method==="PUT"?{...save,report:false,revision:2}:undefined);
      assert.ok(changed);
      assert.equal(result.status,method==="PUT"?409:404);
      assert.ok(!result.body.linkId && !result.body.alias);
      assert.deepEqual(sql.prepare("SELECT * FROM telegram_book_permissions").get(),previous);
    }finally{sql.close();}
  }
});

async function resilienceFixture(){
  const {sql,db,call}=await setup();
  assert.equal((await call("a",save)).status,200);
  const ctx=await telegramContext(db,11,Date.now());
  assert.ok(ctx);
  const [cash,expense]=ctx.books[0].accounts;
  const draft="/gasto tienda "+cash.alias+" "+expense.alias+" 7,35 efectivo";
  const {telegramCommand}=await import("../src/integrations/telegram-commands.ts");
  const date=Math.floor(Date.now()/1000);
  function post(id:number,text:string,messageId=id,sent=date){
    return telegramCommand(db,{update_id:id,message:{message_id:messageId,date:sent,text,
      chat:{id:11,type:"private"},from:{id:11,is_bot:false}}},new Headers());
  }
  const count=()=>sql.prepare("SELECT COUNT(*) n FROM journal_entries").get()?.n;
  const state=()=>sql.prepare("SELECT revision,pending_json FROM telegram_state WHERE link_id='link_a'").get();
  return {sql,db,call,post,date,draft,count,state};
}

test("interruption before posting: only the same private delivery can resume, concurrent retries commit once",async()=>{
  const {sql,post,date,draft,count,state}=await resilienceFixture();
  try{
    assert.match((await post(40,draft))!.text,/confirmar 40/);
    sql.exec(`CREATE TRIGGER stop_before_entry BEFORE INSERT ON journal_entries
      BEGIN SELECT RAISE(ABORT,'interrupted-before-write'); END`);
    const confirm="/confirmar 40";
    await assert.rejects(post(41,confirm),/interrupted-before-write/);
    sql.exec("DROP TRIGGER stop_before_entry");
    const pending=state();
    assert.ok(pending?.pending_json);
    assert.doesNotMatch(String(pending.pending_json),/confirmar/);
    assert.equal(await post(41,"/cancelar"),undefined);
    assert.equal(await post(41,confirm,900),undefined);
    assert.equal(await post(41,confirm,41,date-1),undefined);
    assert.match((await post(42,"/proyectos"))!.text,/Procesando/);
    assert.deepEqual(state(),pending);
    assert.equal(count(),0);
    const responses=await Promise.all([post(41,confirm),post(41,confirm),post(41,confirm)]);
    assert.deepEqual(responses.filter(Boolean).map(row=>row!.text),["Gasto registrado."]);
    assert.equal(state()?.pending_json,null);
    assert.equal(await post(41,confirm),undefined);
    assert.equal(count(),1);
  }finally{sql.close();}
});

test("an interrupted expense cannot resume after the scope was removed and restored",async()=>{
  const {sql,call,post,draft,count,state}=await resilienceFixture();
  try{
    await post(50,draft);
    sql.exec(`CREATE TRIGGER stop_before_entry BEFORE INSERT ON journal_entries
      BEGIN SELECT RAISE(ABORT,'interrupted'); END`);
    await assert.rejects(post(51,"/confirmar 50"),/interrupted/);
    sql.exec("DROP TRIGGER stop_before_entry");
    assert.ok(state()?.pending_json);
    assert.equal((await call("a",{...save,revision:2,expense:false})).status,200);
    assert.equal(state(),undefined);
    assert.equal((await call("a",{...save,revision:3})).status,200);
    assert.match((await post(51,"/confirmar 50"))!.text,/caducó/);
    assert.equal(count(),0);
  }finally{sql.close();}
});

test("overlap retries once when a revision changes, never after a scope change",async()=>{
  for(const conflict of ["once","always","scope"]){
    const {sql,db,post}=await resilienceFixture();
    try{
      await post(60,"/ayuda");
      const prepare=db.prepare.bind(db);
      let attempts=0;
      db.prepare=query=>{
        if(query.startsWith("INSERT INTO telegram_state")){
          attempts++;
          if(conflict==="scope")sql.exec("UPDATE telegram_book_permissions SET report=0 WHERE link_id='link_a'");
          else if(conflict==="always" || attempts===1)sql.exec("UPDATE telegram_state SET revision=revision+1");
        }
        return prepare(query);
      };
      const result=await post(61,"/proyectos");
      assert.equal(attempts,conflict==="scope"?1:2);
      if(conflict==="once")assert.match(result!.text,/tienda/);
      else assert.equal(result,undefined);
    }finally{sql.close();}
  }
});

test("old Telegram updates do not recover access when a book is enabled again",async()=>{
  const {sql,post,date,draft,count,call}=await resilienceFixture();
  try{
    sql.exec(`UPDATE telegram_links SET created_at=created_at-10000,linked_at=linked_at-10000,
      challenge_expires_at=challenge_expires_at-10000 WHERE id='link_a'`);
    assert.equal((await call("a",{...save,revision:2,expense:false,report:false})).status,200);
    assert.equal((await call("a",{...save,revision:3})).status,200);
    assert.doesNotMatch((await post(70,"/proyectos",70,date-3))!.text,/tienda/);
    assert.match((await post(71,draft,71,date-3))!.text,/no disponible/);
    assert.match((await post(72,"/confirmar 71",72,date-3))!.text,/caducó/);
    assert.match((await post(73,"/resumen tienda hoy",73,date-3))!.text,/no disponible/);
    assert.equal(count(),0);
    assert.match((await post(74,"/proyectos",74,Math.floor(Date.now()/1000)))!.text,/tienda/);
  }finally{sql.close();}
});

test("a report is suppressed if the account is disabled just before finishing the webhook",async()=>{
  const {sql,db,post}=await resilienceFixture();
  try{
    const prepare=db.prepare.bind(db);
    let changed=false;
    db.prepare=query=>{
      if(query.startsWith("UPDATE telegram_state SET pending_json=NULL")){
        changed=true;
        sql.exec("UPDATE users SET disabled_at=42 WHERE id='a'");
      }
      return prepare(query);
    };
    assert.equal(await post(81,"/resumen tienda hoy"),undefined);
    assert.equal(changed,true);
  }finally{sql.close();}
});

test("an assistant selects an authorized cash desk twice, writes once and still has no reporting permission",async()=>{
  const {sql,db,call}=await setup();
  try{
    sql.exec(`INSERT INTO cashier_grants VALUES('desk','home','one','c','a',1,NULL);
      INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
        ('home','one','desk2','Second desk','cash'),('home','one','private','Hidden desk','cash');
      INSERT INTO cashier_accounts VALUES('desk','home','one','cash'),('desk','home','one','desk2'),('desk','home','one','expense');`);
    assert.equal((await call("c",{...save,linkId:"link_c",report:false})).status,200);
    const ctx=await telegramContext(db,13,Date.now());
    assert.ok(ctx);
    const accounts=ctx.books[0].accounts;
    const alias=(id:string)=>accounts.find(a=>a.id===id)!.alias;
    const {telegramCommand}=await import("../src/integrations/telegram-commands.ts");
    const command=(id:number,text:string)=>telegramCommand(db,{update_id:id,message:{message_id:id,date:Math.floor(Date.now()/1000),text,
      chat:{id:13,type:"private"},from:{id:13,is_bot:false}}},new Headers());
    const cash=alias("desk2");
    const base="/gasto tienda "+cash+" "+alias("expense")+" 9,50 efectivo";
    assert.doesNotMatch((await command(10,"/cuentas tienda"))!.text,/Hidden desk/);
    assert.match((await command(11,base+" 3 transferencia 6,50"))!.text,/mixtos/);
    assert.match((await command(12,base+" paciente 12345678"))!.text,/datos personales/);
    const persisted=sql.prepare("SELECT state_json,pending_json FROM telegram_state WHERE link_id='link_c'").get();
    assert.doesNotMatch(JSON.stringify(persisted),/paciente|12345678|transferencia/);
    assert.match((await command(13,base))!.text,/Second desk/);
    assert.match((await command(14,"/confirmar 13"))!.text,/No se registró/);
    assert.match((await command(15,"/confirmar 13 "+alias("cash")))!.text,/No se registró/);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM journal_entries").get()?.n,0);
    assert.equal((await command(16,"/confirmar 13 "+cash))!.text,"Gasto registrado.");
    assert.equal(await command(16,"/confirmar 13 "+cash),undefined);
    const rows=sql.prepare("SELECT actor_id,cash_account_id,category_account_id,cashier_grant_id,kind,amount_minor,payment_lines FROM journal_entries").all();
    assert.equal(rows.length,1);
    const row=rows[0];
    assert.equal(row.actor_id,"c");
    assert.equal(row.cash_account_id,"desk2");
    assert.equal(row.category_account_id,"expense");
    assert.equal(row.cashier_grant_id,"desk");
    assert.equal(row.kind,"expense");
    assert.equal(row.amount_minor,950);
    assert.deepEqual(JSON.parse(String(row.payment_lines)),[{method:"cash",accountId:"desk2",amountMinor:950}]);
    assert.match((await command(17,"/resumen tienda hoy"))!.text,/no disponible/);
    assert.match((await command(18,"/pagos tienda "+cash+" hoy"))!.text,/no disponible/);
  }finally{sql.close();}
});

test("an interrupted late confirmation does not block the chat past the original draft deadline",async t=>{
  for(const committed of [false,true]){
    const {sql,post,date,draft,count,state}=await resilienceFixture();
    const clock=t.mock.method(Date,"now",()=>date*1000+900);
    try{
      // Keep the simulated confirmation on the same civil date near UTC midnight.
      if(new Date(date*1000).getUTCHours()===23)sql.exec("UPDATE books SET time_zone='America/Guayaquil'");
      await post(120,draft);
      clock.mock.mockImplementation(()=> (date+290)*1000);
      sql.exec(committed
        ? `CREATE TRIGGER interrupt BEFORE UPDATE OF pending_json ON telegram_state
             WHEN OLD.pending_json IS NOT NULL AND NEW.pending_json IS NULL
             BEGIN SELECT RAISE(ABORT,'interrupted'); END`
        : "CREATE TRIGGER interrupt BEFORE INSERT ON journal_entries BEGIN SELECT RAISE(ABORT,'interrupted'); END");
      const confirm=()=>post(121,"/confirmar 120",121,date+290);
      await assert.rejects(confirm(),/interrupted/);
      sql.exec("DROP TRIGGER interrupt");
      const pending=state();
      assert.ok(pending?.pending_json);
      assert.match((await post(122,"/proyectos",122,date+290))!.text,/Procesando/);
      assert.deepEqual(state(),pending);
      clock.mock.mockImplementation(()=> (date+300)*1000);
      assert.match((await post(123,"/proyectos",123,date+300))!.text,/tienda/);
      assert.equal(state()?.pending_json,null);
      assert.equal(await confirm(),undefined);
      assert.equal(count(),Number(committed));
    }finally{clock.mock.restore();sql.close();}
  }
});

test("a delayed financial response expires with the message even when its state is still live",async t=>{
  const {sql,db,post,date,state}=await resilienceFixture();
  // The request arrives after 290 seconds of delay. The Worker still has ten
  // seconds to process it, but the DB clock reaches the deadline at final CAS.
  const clock=t.mock.method(Date,"now",()=> (date+290)*1000);
  let dbSeconds=date+290;
  sql.function("unixepoch",(_unit)=>dbSeconds);
  const prepare=db.prepare.bind(db);
  db.prepare=query=>{
    if(query.startsWith("UPDATE telegram_state SET pending_json=NULL"))dbSeconds=date+300;
    return prepare(query);
  };
  try{
    assert.equal(await post(130,"/resumen tienda hoy"),undefined);
    assert.equal(dbSeconds,date+300);
    assert.ok(state()?.pending_json);
    clock.mock.mockImplementation(()=> (date+301)*1000);
    assert.match((await post(131,"/proyectos",131,date+301))!.text,/tienda/);
    assert.equal(state()?.pending_json,null);
  }finally{clock.mock.restore();sql.close();}
});

test("guided private visit, mixed collection, shift isolation, repeat delivery and withdrawal",async()=>{
  const {sql,db,call}=await setup();
  const config={TELEGRAM_ENABLED:"true",TELEGRAM_COMMANDS_ENABLED:"true",TELEGRAM_WEBHOOK_SECRET:"s".repeat(48),TELEGRAM_BOT_USERNAME:"testingbot"};
  async function send(id:number,text:string){
    const request=new Request("https://app.test/api/v1/telegram/webhook",{
      method:"POST",headers:{"content-type":"application/json","x-telegram-bot-api-secret-token":config.TELEGRAM_WEBHOOK_SECRET},
      body:JSON.stringify({update_id:id,message:{message_id:id,text,date:Math.floor(Date.now()/1000),
        from:{id:13,is_bot:false},chat:{id:13,type:"private"}}})});
    const res=await telegramLinkRoute(request,db,new Headers(),config);
    assert.equal(res?.status,200);
    return res!.json();
  }
  try{
    sql.exec(`INSERT INTO cashier_grants VALUES ('desk','home','one','c','a',1,NULL);
      INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
        ('home','one','income','Consultas','income'),('home','one','secret','Other','income'),('home','one','cash2','Other desk','cash');
      INSERT INTO cashier_accounts VALUES ('desk','home','one','cash'),('desk','home','one','cash2'),('desk','home','one','income');`);
    const grant={...save,linkId:"link_c",expense:false,report:false,income:true,shift:true};
    assert.equal((await call("b",{...grant,linkId:"link_b"})).status,409);
    assert.equal((await call("c",grant)).status,200);
    const menu=await send(1,"/ayuda");
    assert.match(menu.text,/atencion/);
    assert.doesNotMatch(JSON.stringify(menu),/resumen|pagos|gasto/);
    const projects=await send(2,"/atencion");
    const boxes=await send(3,projects.reply_markup.keyboard[0][0].text);
    const path=boxes.reply_markup.keyboard[0][0].text;
    assert.match(path,/Cash/);
    const accounts=(await telegramContext(db,13,Date.now()))!.books[0].accounts;
    const cash=accounts.find(a=>a.id==="cash")!.alias;
    const other=accounts.find(a=>a.id==="cash2")!.alias;
    const service=accounts.find(a=>a.id==="income")!.alias;
    const categories=await send(4,path);
    assert.doesNotMatch(categories.text,/Other/);
    const selected=categories.reply_markup.keyboard[0][0].text;
    assert.match((await send(5,selected)).text,/Mixto/);
    assert.match((await send(6,"35 efectivo 15 transferencia 21")).text,/suma/);
    assert.match((await send(7,"35 efectivo 15 efectivo 20")).text,/suma/);
    await send(8,"Pago mixto");
    const preview=await send(9,"35 efectivo 15 transferencia 20");
    assert.match(preview.text,/Una atención/);
    assert.match(preview.text,/15,00 USD/);
    const confirm=preview.reply_markup.keyboard[0][0].text;
    assert.equal(confirm,"Confirmar · 9");
    const saved=await send(10,confirm);
    assert.equal(saved.text,"Ingreso registrado.");
    assert.equal(saved.reply_markup.keyboard[0][0].text,"Otra atención aquí");
    assert.deepEqual(await send(10,confirm),{ok:true});
    const extra=await send(11,"Ingreso Consultas en Cash por 5 crédito");
    assert.equal((await send(12,extra.reply_markup.keyboard[0][0].text)).text,"Ingreso registrado.");
    const shift=await send(13,"/turno tienda "+cash);
    assert.match(shift.text,/vigentes · 1/);
    assert.match(shift.text,/Cambio en efectivo · 15,00 USD/);
    assert.match(shift.text,/40,00 USD/);
    assert.match(shift.text,/Último movimiento vigente en esta caja · 5,00 USD/);
    assert.doesNotMatch((await send(14,"/turno tienda "+other)).text,/40,00/);
    assert.match((await send(15,"/resumen tienda hoy")).text,/no disponible/);
    assert.match((await send(16,"/atencion tienda "+cash+" "+service+" 50 efectivo")).text,/50,00/);
    sql.exec("UPDATE cashier_grants SET revoked_at=1 WHERE id='desk'");
    await send(17,"/confirmar 16 "+cash);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM journal_entries").get()?.n,2);
    assert.equal((await telegramContext(db,13,Date.now()))?.books.length,0);
  }finally{sql.close();}
});

test("linked private chat answers greetings, ordinary expense questions and unsupported text safely",async()=>{
  const {sql,db,call}=await setup();
  const config={TELEGRAM_ENABLED:"true",TELEGRAM_COMMANDS_ENABLED:"true",TELEGRAM_WEBHOOK_SECRET:"s".repeat(48),TELEGRAM_BOT_USERNAME:"testingbot"};
  async function send(id:number,text:string,patch:Record<string,unknown>={}){
    const req=new Request("https://app.test/api/v1/telegram/webhook",{
      method:"POST",headers:{"content-type":"application/json","x-telegram-bot-api-secret-token":config.TELEGRAM_WEBHOOK_SECRET},
      body:JSON.stringify({update_id:id,message:{message_id:id,text,date:Math.floor(Date.now()/1000),
        from:{id:11,is_bot:false},chat:{id:11,type:"private"},...patch}})});
    const res=await telegramLinkRoute(req,db,new Headers(),config);
    assert.equal(res?.status,200);
    return res!.json();
  }
  try{
    assert.match((await send(1,"Hola")).text,/Mi Telegram/);
    assert.equal((await call("a",save)).status,200);
    const greeting=await send(2,"¡Hola!");
    assert.equal(greeting.method,"sendMessage");
    assert.equal(greeting.protect_content,true);
    assert.match(greeting.text,/Hola/);
    assert.match(JSON.stringify(greeting.reply_markup),/Ver resumen/);
    const phrase="Q quiero que me ayudes con un resumen de los gastos ingresados hasta el momento";
    const reply=await send(3,phrase);
    assert.deepEqual(reply.reply_markup.keyboard.flat().map((b:{text:string})=>b.text),
      ["Hoy","Esta semana","Este mes","Ayer","Semana pasada","Mes pasado","Menú"]);
    assert.deepEqual(await send(3,phrase),{ok:true});
    const summary=await send(4,reply.reply_markup.keyboard.flat()[2].text);
    assert.match(summary.text,/Gastos/);
    const fallback=await send(5,"TextoPrivado sin comando");
    assert.match(fallback.text,/ayuda/);
    assert.doesNotMatch(JSON.stringify(fallback),/TextoPrivado/);
    assert.doesNotMatch(String(sql.prepare("SELECT state_json value FROM telegram_state").get()!.value),/TextoPrivado/);
    for(const patch of [{forward_origin:{}},{chat:{id:11,type:"group"}},{edit_date:1},{from:{id:11,is_bot:true}}])
      assert.deepEqual(await send(6,"Hola",patch),{ok:true});
    const buttons=(r:{reply_markup:{keyboard:{text:string}[][]}})=>r.reply_markup.keyboard.flat().map(b=>b.text);
    assert.ok(greeting.reply_markup.is_persistent);
    assert.doesNotMatch(JSON.stringify(greeting.reply_markup),/\//);
    const purchase=await send(7,"Hoy hice una compra de insumos");
    assert.match(buttons(purchase)[0],/Shop/);
    const box=await send(8,buttons(purchase)[0]);
    const category=await send(9,buttons(box)[0]);
    const methods=await send(10,buttons(category)[0]);
    assert.ok(buttons(methods).includes("Depósito"));
    assert.match((await send(11,"25,20")).text,/método/);
    const first=await send(12,"Depósito");
    assert.match(first.text,/25,20 USD/);
    assert.doesNotMatch(first.text,/\/confirmar/);
    const change=await send(13,buttons(first)[1]);
    assert.ok(buttons(change).includes("Transferencia"));
    assert.match((await send(14,"Transferencia")).text,/importe/);
    const second=await send(15,"30");
    assert.match(second.text,/30,00 USD/);
    assert.notEqual(buttons(first)[0],buttons(second)[0]);
    assert.doesNotMatch((await send(16,buttons(first)[0])).text,/Gasto registrado/);
    await send(17,"Cancelar");
    await send(18,buttons(second)[0]);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM journal_entries").get()!.n,0);
  }finally{sql.close();}
});

test("Telegram explains late family income without inflating today's balance, leaking notes or counting split payments twice",async()=>{
  const {sql,db,call,ledger}=await setup();
  try{
    sql.exec(`INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES ('home','one','sales','Servicios','income');
      INSERT INTO family_memberships VALUES ('home','c','administrator',NULL);`);
    assert.equal((await call("a",{...save,income:true})).status,200);
    assert.equal((await call("a",{...save,alias:"cafe",revision:2,income:true},"two")).status,200);
    const {telegramCommand}=await import("../src/integrations/telegram-commands.ts");
    const post=(id:number,text:string)=>telegramCommand(db,{update_id:id,message:{message_id:id,date:Math.floor(Date.now()/1000),text,
      chat:{id:11,type:"private"},from:{id:11,is_bot:false}}},new Headers());
    const today=new Date().toISOString().slice(0,10);
    async function add(day:string,amount:number,key:string){
      const data={currency:"USD",kind:"income",amountMinor:String(amount),cashAccountId:"cash",categoryAccountId:"sales",
        effectiveDate:day,lateReason:day===today?"":"PRIVATE REASON",note:"PRIVATE NOTE",payments:[
          {accountId:"cash",method:"cash",amountMinor:String(amount-500)},{accountId:"cash",method:"transfer",amountMinor:"500"}]};
      assert.equal((await ledger("entries","POST",data,"c",key)).status,201);
    }
    await add("2024-02-20",10000,"one");
    await add("2024-02-26",4000,"two");
    const menu=await post(1,"Hola");
    assert.match(JSON.stringify(menu),/Ingresos de hoy.*Registrados hoy/);
    const result=await post(2,"¿De qué eran los ingresos del día de hoy de la cuenta de tienda?");
    assert.equal(result?.protect_content,true);
    assert.match(result!.text,/Shop.*\n.*0,00 USD.*\n.*\n.*140,00 USD/);
    assert.match(result!.text,/2024-02-20 · Servicios · 100,00 USD/);
    assert.match(result!.text,/2024-02-26 · Servicios · 40,00 USD/);
    assert.doesNotMatch(result!.text,/PRIVATE|Cash|Cafe/);
    assert.equal((await ledger("summary?from="+today+"&to="+today)).body.incomeMinor,"0");
    await add(today,2500,"three");
    const prompt=await post(3,"Registrados hoy");
    assert.match(prompt!.text,/espacio/);
    const registered=await post(4,"Shop");
    assert.match(registered!.text,/registrados ese día · 165,00 USD/);
    assert.doesNotMatch(registered!.text,/PRIVATE/);
    const detail=await post(5,"de la cuenta de tienda");
    assert.match(detail!.text,/fecha de ese día · 25,00 USD/);
    assert.match(detail!.text,/otra fecha · 140,00 USD/);
    assert.equal((await post(6,"Ingresos de hoy en Cafe"))?.text.includes("Servicios"),false);
    assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM journal_entries").get()?.n,3);
    const summary=await post(7,"/resumen tienda 2024-02-01 2024-02-29");
    assert.equal(summary!.reply_markup!.keyboard[0][0].text,"Ver desglose");
    const drill=await post(8,"ver desglose");
    assert.match(drill!.text,/Shop · 2024-02-01 – 2024-02-29/);
    assert.match(drill!.text,/Ingresos del período · 140,00 USD/);
    assert.doesNotMatch(drill!.text,/25,00 USD|PRIVATE/);
    for(let i=0;i<7;i++)await add("2024-02-18",1000+i,"page"+i);
    const first=await post(9,"Ver desglose");
    assert.match(first!.text,/Página 1 \/ 2/);
    assert.equal(first!.reply_markup!.keyboard[0][0].text,"Ver más ingresos");
    const second=await post(10,"Ver más ingresos");
    assert.match(second!.text,/Página 2 \/ 2/);
    assert.equal((first!.text+second!.text).match(/Servicios/g)?.length,9);
    assert.doesNotMatch(JSON.stringify(second!.reply_markup),/Ver más ingresos/);
    const dated=await post(11,"Ingresos registrados el "+today+" en tienda");
    assert.match(dated!.text,/registrados ese día · 235,21 USD/);
    const datedMore=await post(12,"Ver más ingresos");
    const allPages=dated!.text+datedMore!.text;
    assert.match(datedMore!.text,/Página 2 \/ 2/);
    assert.equal(allPages.match(/Servicios/g)?.length,10);
    assert.match(allPages,/2024-02-20 · Servicios · 100,00 USD/);
    assert.doesNotMatch(allPages,/PRIVATE/);
    assert.equal((await call("a",{...save,revision:3,income:false})).status,200);
    assert.doesNotMatch((await post(13,"/detalle today tienda"))!.text,/Servicios|140,00|Shop/);
  }finally{sql.close();}
});

test("Telegram drawer reads only current grant and own physical counts without shared activity, reviewer or notes",async()=>{
  const {sql,db,call}=await setup();
  const {receptionRoute}=await import("../src/reception.ts");
  const {telegramCommand}=await import("../src/integrations/telegram-commands.ts");
  try{
    sql.exec(`INSERT INTO cashier_grants VALUES ('desk','home','one','c','a',1,NULL);
      INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES('home','one','extra','PRIVATE BOX','cash');
      INSERT INTO cashier_accounts VALUES ('desk','home','one','cash'),('desk','home','one','extra')`);
    const perm={...save,linkId:"link_c",report:false,shift:true};
    assert.equal((await call("c",perm)).status,200);
    const send=(id:number,text:string)=>telegramCommand(db,{update_id:id,message:{message_id:id,date:Math.floor(Date.now()/1000),text,
      chat:{id:13,type:"private"},from:{id:13,is_bot:false}}},new Headers());
    async function event(user:string,body:object){
      const result=await receptionRoute(new Request("https://app.test/api/v1/books/one/reception?familyId=home",{
        method:"POST",headers:{origin:"https://app.test",cookie:"__Host-finansas_session="+user.repeat(64),"content-type":"application/json"},
        body:JSON.stringify({note:"PRIVATE NOTE",...body})}),db,new Headers());
      assert.equal(result?.status,201);
    }
    await event("a",{action:"configure",accounts:["cash","extra"],version:0});
    await event("c",{action:"open",amount:"2500",version:1});
    await event("a",{action:"fund",amount:"1500",version:2,expected:"2500"});
    await event("c",{action:"close",amount:"4000",expected:"4000",reserve:"1000",version:3});
    const prompt=await send(1,"¿Ya cerré la caja?");
    assert.match(prompt!.text,/recepción/);
    const history=await send(2,"Shop");
    assert.match(history!.text,/Apertura · 25,00 USD/);
    assert.match(history!.text,/Cierre contado · 40,00 USD/);
    assert.match(history!.text,/Fondo previsto · 10,00 USD/);
    assert.match(history!.text,/Entrega prevista · 30,00 USD/);
    assert.doesNotMatch(history!.text,/PRIVATE|15,00|Owner|Fondo adicional/);
    assert.equal((await call("c",{...perm,shift:false,revision:2})).status,200);
    assert.doesNotMatch((await send(3,"/recepcion tienda"))!.text,/40,00|25,00|Shop/);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM reception_events").get()!.n,4);
  }finally{sql.close();}
});

test("expense detail, category ranking, follow-up dates and permission withdrawal are scoped to the selected space",async()=>{
  const {sql,db,call,ledger}=await setup();
  try{
    const {telegramCommand}=await import("../src/integrations/telegram-commands.ts");
    const post=(id:number,text:string)=>telegramCommand(db,{update_id:id,message:{message_id:id,date:Math.floor(Date.now()/1000),text,
      chat:{id:11,type:"private"},from:{id:11,is_bot:false}}},new Headers());
    assert.equal((await call("a",save)).status,200);
    assert.equal((await call("a",{...save,alias:"cafe",revision:2},"two")).status,200);
    const day=new Date().toISOString().slice(0,10);
    sql.exec("INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES('home','one','water','Water','expense')");
    for(const [index,id] of ["water","expense","expense"].entries()){
      const res=await ledger("entries","POST",{kind:"expense",categoryAccountId:id,cashAccountId:"cash",
        effectiveDate:day,currency:"USD",amountMinor:"1500",note:"PRIVATE",payments:[{accountId:"cash",method:"cash",amountMinor:"1500"}]},"a","test"+index);
      assert.equal(res.status,201);
    }
    const menu=await post(1,"Hola");
    assert.match(JSON.stringify(menu?.reply_markup),/📊 Gráficas/);
    const choices=await post(2,"📊 Gráficas");
    assert.match(JSON.stringify(choices?.reply_markup),/Gastos por rubro este mes/);
    assert.doesNotMatch(JSON.stringify(choices?.reply_markup),/Ingresos por rubro/);
    const books=await post(3,"Gastos por rubro este mes");
    assert.match(books!.text,/Elige un espacio/);
    const chart=await post(4,"Shop");
    const ranked=await post(5,"¿En qué gastamos más este mes en tienda?");
    assert.equal(chart!.text,ranked!.text);
    assert.match(ranked!.text,/Gastos por rubro.*45,00 USD\n• Goods · 30,00 USD\n███████░░░  66,7 %\n• Water · 15,00 USD\n███░░░░░░░  33,3 %/);
    assert.doesNotMatch(ranked!.text,/PRIVATE/);
    const previous=await post(6,"¿Y ayer?");
    assert.match(previous!.text,/Shop.*\nGastos por rubro.*0,00 USD/);
    const spending=await post(7,"¿En qué se nos fue la plata hoy en tienda?");
    assert.match(spending!.text,/45,00 USD/);
    assert.equal(spending!.text.match(/Goods/g)?.length,2);
    const prepare=db.prepare.bind(db);
    let revoked=false;
    db.prepare=query=>{
      if(!revoked && query.includes("WITH lines AS")){
        sql.exec("UPDATE telegram_book_permissions SET expense=0 WHERE link_id='link_a'");
        revoked=true;
      }
      return prepare(query);
    };
    const denied=await post(8,"Ver desglose");
    assert.ok(revoked);
    assert.equal(denied,undefined,"the invalidated Telegram session sends no reply");
  }finally{sql.close();}
});
