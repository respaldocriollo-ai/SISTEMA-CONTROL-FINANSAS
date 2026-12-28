import assert from "node:assert/strict";
import {test} from "node:test";
import {adapter,fixture} from "./planning-fixture.ts";
import {booksRoute} from "../src/books.ts";
import {cashiersRoute} from "../src/cashiers.ts";
import {familyMembersRoute} from "../src/identity/family-members.ts";
import {encryptTotp,randomToken,totpAt} from "../src/identity/crypto.ts";
import {telegramCommand} from "../src/integrations/telegram-commands.ts";
import {telegramContext,telegramPermissionRoute} from "../src/integrations/telegram-permissions.ts";
const {readWorkspace}=await import("../public/resume-access.js" as string);

const origin="https://app.test";
const request=(user:string,path:string,body?:unknown,method=body?"POST":"GET")=>new Request(origin+"/api/v1/"+path,
  {method,body:JSON.stringify(body),headers:{origin,"content-type":"application/json",cookie:"__Host-finansas_session="+user.repeat(64)}});
async function setup(){
  const {sql}=await fixture();
  const db=adapter(sql);
  const key=randomToken();
  const secret=crypto.getRandomValues(new Uint8Array(20));
  sql.prepare("INSERT INTO totp_credentials VALUES ('a',?,'1',1,NULL)").run(await encryptTotp(secret,key,"a"));
  const read=(user:string)=>async(path:string,options:RequestInit)=>{
    assert.equal(options.cache,"no-store");
    const req=request(user,path.slice(8));
    req.headers.set("x-finansas-access",new Headers(options.headers).get("x-finansas-access")!);
    const result=await booksRoute(req,db,new Headers());
    assert.ok(result);
    return result;
  };
  const remove=async()=>{
    const otp=await totpAt(secret,Math.floor(Date.now()/30000));
    const response=await familyMembersRoute(request("a","families/home/members",
      {username:"Reader",role:"administrator",code:otp}),{DB:db,TOTP_KEY:key},new Headers());
    assert.equal(response?.status,200);
  };
  const telegram=(id:number,text:string)=>telegramCommand(db,{update_id:id,message:{message_id:id,date:Math.floor(Date.now()/1000),
    from:{id:88,is_bot:false},chat:{type:"private",id:88},text}},new Headers());
  return {db,sql,read,remove,telegram};
}

test("one revoked family disappears from a later page, same-id projects remain isolated and session changes invalidate pagination",async()=>{
  const {sql,read,remove}=await setup();
  try{
    sql.exec(`UPDATE family_memberships SET role='administrator' WHERE user_id='b';
      INSERT INTO family_memberships VALUES ('away','b','reader',NULL)`);
    for(let i=0;i<55;i++)sql.prepare("INSERT INTO books(family_id,id,name,kind,currency,time_zone) VALUES ('away',?,?,'project','USD','UTC')")
      .run("book"+i,"Unrelated "+i);
    const original=await readWorkspace(read("b"));
    assert.equal(original.books.length,58);
    let page=0;
    await assert.rejects(readWorkspace((path:string,options:RequestInit)=>read(++page===1?"b":"c")(path,options)),/SESSION_CHANGED/);
    await remove();
    const resumed=await readWorkspace(read("b"));
    assert.notEqual(original.view,resumed.view);
    assert.equal(resumed.books.length,56);
    assert.ok(resumed.books.every((book:{familyId:string})=>book.familyId==="away"));
    assert.ok(resumed.books.some((book:{id:string})=>book.id==="one"));
    assert.equal((await readWorkspace(read("b"))).view,resumed.view);
    sql.exec("UPDATE sessions SET revoked_at=1 WHERE user_id='b'");
    await assert.rejects(readWorkspace(read("b")),/SESSION_CHANGED/);
  }finally{sql.close();}
});

test("an edited grant with identical project and role changes the access validator and clears Telegram drafts",async()=>{
  const {sql,db,read,telegram}=await setup();
  try{
    sql.exec(`
      INSERT INTO cashier_grants VALUES ('original','home','one','c','a',1,NULL);
      INSERT INTO cashier_accounts VALUES ('original','home','one','cash'),('original','home','one','expense');
      INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES ('home','one','second','Replacement','cash');
      INSERT INTO telegram_links(id,user_id,language,chat_id,created_at,challenge_expires_at,start_update_id,linked_at)
        VALUES ('bot','c','es',88,1,300001,1,2);
      INSERT INTO telegram_book_permissions(link_id,user_id,family_id,book_id,alias,role,grant_id,expense,report,updated_at) VALUES ('bot','c','home','one','tienda','cashier','original',1,0,1);`);
    const original=await readWorkspace(read("c"));
    const context=await telegramContext(db,88,Date.now());
    assert.ok(context);
    const [cash,category]=context.books[0].accounts;
    assert.match((await telegram(10,"/gasto tienda "+cash.alias+" "+category.alias+" 1,00 efectivo"))!.text,/confirmar 10/);
    const result=await cashiersRoute(request("a","books/one/cashiers/original?familyId=home",
      {accountIds:["second","expense"]},"PUT"),db,new Headers());
    assert.equal(result?.status,200);
    const resumed=await readWorkspace(read("c"));
    assert.deepEqual(resumed.books,original.books);
    assert.notEqual(resumed.view,original.view);
    assert.doesNotMatch(JSON.stringify(resumed),/original|second|permission|grantId/);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM telegram_state").get()!.n,0);
    await telegram(11,"/confirmar 10");
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM journal_entries").get()!.n,0);
    assert.equal((await telegramContext(db,88,Date.now()))?.books.length,0);
    const stale=await telegramPermissionRoute(request("c","books/one/telegram?familyId=home",
      {alias:"tienda",linkId:"bot",revision:context.link!.scopeVersion,expense:true,report:false},"PUT"),db,new Headers());
    assert.equal(stale?.status,409);
  }finally{sql.close();}
});

test("family withdrawal invalidates a Telegram draft and reports only for withdrawn books",async()=>{
  const {sql,db,remove,telegram}=await setup();
  try{
    sql.exec(`
      UPDATE family_memberships SET role='administrator' WHERE user_id='b';
      INSERT INTO family_memberships VALUES ('away','b','reader',NULL);
      INSERT INTO telegram_links(id,user_id,language,chat_id,created_at,challenge_expires_at,start_update_id,linked_at)
        VALUES ('bot','b','es',88,1,300001,1,2);
      INSERT INTO telegram_book_permissions(link_id,user_id,family_id,book_id,alias,role,grant_id,expense,report,updated_at) VALUES ('bot','b','home','one','tienda','administrator',NULL,1,1,1),
        ('bot','b','away','one','otra','reader',NULL,0,1,1);`);
    const ctx=await telegramContext(db,88,Date.now());
    const [cash,category]=ctx!.books.find(b=>b.alias==="tienda")!.accounts;
    assert.match((await telegram(10,"/gasto tienda "+cash.alias+" "+category.alias+" 1,00 efectivo"))!.text,/confirmar 10/);
    await remove();
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM telegram_state").get()!.n,0);
    await telegram(11,"/confirmar 10");
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM journal_entries").get()!.n,0);
    assert.deepEqual((await telegramContext(db,88,Date.now()))?.books.map(b=>b.alias),["otra"]);
    assert.doesNotMatch((await telegram(12,"/resumen tienda hoy"))!.text,/USD/);
    assert.match((await telegram(13,"/resumen otra hoy"))!.text,/USD/);
  }finally{sql.close();}
});

test("workspace markers do not change the project creation projection",async()=>{
  const {sql}=await fixture();
  const db=adapter(sql);
  try{
    const input={familyId:"home",name:"Taller",currency:"PEN",timeZone:"America/Lima"};
    const res=await booksRoute(request("a","books",input),db,new Headers());
    assert.equal(res?.status,201);
    const {book}=await res!.json() as {book:Record<string,unknown>};
    assert.equal(book.name,input.name);
    assert.equal(book.currency,"PEN");
    assert.equal("permission" in book,false);
  }finally{sql.close();}
});
