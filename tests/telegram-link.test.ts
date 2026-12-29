import {test} from "node:test";
import assert from "node:assert/strict";
import {adapter,fixture} from "./planning-fixture.ts";
import worker from "../src/worker.ts";
import {tokenHash} from "../src/identity/crypto.ts";

const secret="synthetic_".repeat(4);
const config={TELEGRAM_ENABLED:"true",TELEGRAM_BOT_USERNAME:"FinansasTestBot",TELEGRAM_WEBHOOK_SECRET:secret};
const local="https://app.test";
const endpoint=local+"/api/v1/telegram/";
const header="x-telegram-bot-api-secret-token";

function message(token:string,update_id=123,chat=2555123123) {
  return {update_id,message:{
    chat:{id:chat,type:"private"},from:{id:chat,is_bot:false},message_id:update_id+1,
    text:"/start "+token,date:Math.floor(Date.now()/1000),
  }};
}

async function setup() {
  const {sql}=await fixture();
  const DB=adapter(sql);
  async function request(path:string,method:string,body:unknown,headers:Record<string,string>,env:Record<string,string>) {
    const response=await worker.fetch(new Request(endpoint+path,{method,
      headers:{"content-type":"application/json",...headers},body:JSON.stringify(body)}),{DB,...env});
    assert.equal(response.headers.get("cache-control"),"no-store");
    return {status:response.status,body:await response.json()};
  }
  const profile=(user="a",method="GET",body?:unknown,env:Record<string,string>=config,origin=local)=>
    request("link",method,body,{origin,cookie:"__Host-finansas_session="+user.repeat(64)},env);
  const webhook=(data:unknown,key=secret,env:Record<string,string>=config)=>
    request("webhook","POST",data,{[header]:key},env);
  const confirm=(id:string,code:string,user="a",origin=local)=>
    request("link/confirm","POST",{id,code},{origin,cookie:"__Host-finansas_session="+user.repeat(64)},config);
  async function start(user="a",language="es") {
    const result=await profile(user,"POST",{language});
    assert.equal(result.status,201);
    assert.equal(result.body.status,"pending");
    assert.match(result.body.url,/^https:\/\/t\.me\/FinansasTestBot\?start=[0-9a-f]{64}$/);
    const token=new URL(result.body.url).searchParams.get("start")!;
    return {id:result.body.id,token,expiresAt:result.body.expiresAt};
  }
  const state=(user="a")=>sql.prepare("SELECT * FROM telegram_links WHERE user_id=? AND revoked_at IS NULL").get(user);
  return {sql,DB,profile,webhook,confirm,start,state};
}

test("Telegram linking is opt-in, requires a live session, verifies origin and checks the webhook secret before parsing",async()=>{
  const {sql,profile,webhook}=await setup();
  try {
    assert.equal((await profile("x")).status,401);
    assert.equal((await profile("x","POST",{language:"es"})).status,401);
    assert.equal((await profile("a","POST",{language:"es"},config,"https://foreign.test")).status,403);
    assert.equal((await profile("a","POST",{language:"es",userId:"b"})).status,400);
    assert.equal((await profile("a","POST",{language:"xx"})).status,400);
    assert.equal((await profile("a","PUT",{})).status,405);
    for (const env of [{},{...config,TELEGRAM_ENABLED:"false"},{...config,TELEGRAM_WEBHOOK_SECRET:"short"},
        {...config,TELEGRAM_BOT_USERNAME:"host.test/attackBot"}]) {
      assert.deepEqual((await profile("a","GET",undefined,env)).body,{enabled:false,status:"unlinked"});
      assert.equal((await profile("a","POST",{language:"es"},env)).status,503);
      assert.equal((await webhook({},secret,env)).status,503);
    }
    const oversized={message:"x".repeat(9000)};
    assert.equal((await webhook(oversized,"x".repeat(secret.length))).status,403);
    assert.equal((await webhook(oversized)).status,413);
    assert.equal(sql.prepare("SELECT count(*) n FROM telegram_links").get()?.n,0);
    sql.exec("UPDATE sessions SET revoked_at=3 WHERE user_id='a'");
    assert.equal((await profile()).status,401);
  } finally {sql.close();}
});

test("private start, independent web proof, replay protection and safe revocation even when disabled",async()=>{
  const {sql,profile,webhook,confirm,start,state}=await setup();
  try {
    const {id,token,expiresAt}=await start();
    const before=state()!;
    assert.equal(before.challenge_hash,await tokenHash(token));
    assert.equal(expiresAt-Number(before.created_at),300000);
    assert.equal(JSON.stringify(before).includes(token),false);
    assert.deepEqual((await profile()).body,{id,status:"pending",enabled:true,language:"es",expiresAt});
    assert.equal((await profile("a","POST",{language:"es"})).status,409);
    assert.equal((await confirm(id,"00000000")).status,422);
    const update=message(token);
    const replies=await Promise.all([webhook(update),webhook(update)]);
    const answer=replies.find(r=>r.body.method==="sendMessage")!.body;
    assert.equal(replies.filter(r=>r.body.ok===true).length,1);
    assert.equal(answer.chat_id,update.message.chat.id);
    assert.equal(answer.protect_content,true);
    const code=answer.text.match(/\b\d{8}\b/)[0];
    assert.equal(state()?.challenge_hash,null);
    assert.notEqual(state()?.code_hash,code);
    assert.equal(state()?.linked_at,null);
    assert.deepEqual((await webhook(message(token,124,444))).body,{ok:true});
    assert.equal((await confirm(id,code,"b")).status,422);
    assert.equal((await confirm(id,code,"a","https://other.test")).status,403);
    assert.equal((await profile("b","DELETE",{id})).status,404);
    assert.equal((await confirm(id,"1234567")).status,400);
    assert.equal(state()?.attempts,0);
    const linked=await confirm(id,code);
    assert.equal(linked.status,200);
    assert.deepEqual(linked.body,{enabled:true,status:"linked",id,language:"es",linkedAt:state()?.linked_at});
    assert.deepEqual(await confirm(id,code),linked);
    assert.deepEqual(await profile(),linked);
    assert.equal(state()?.code_hash,null);
    assert.equal(state()?.scope_version,1);
    assert.equal((await profile("a","DELETE",{id},config,"https://other.test")).status,403);
    assert.equal((await profile("a","DELETE",{id},{})).status,200);
    assert.equal((await profile("a","DELETE",{id},{})).status,200);
    assert.equal(state(),undefined);
    const old=sql.prepare("SELECT * FROM telegram_links WHERE id=?").get(id)!;
    assert.ok(old.revoked_at);
    assert.equal(old.chat_id,null);
    assert.equal(old.scope_version,2);
    assert.equal((await confirm(id,code)).status,422);
    const next=await start();
    assert.notEqual(next.id,id);
    await profile("a","DELETE",{id});
    assert.equal(state()?.id,next.id);
    assert.equal(sql.prepare("SELECT count(*) n FROM journal_entries").get()?.n,0);
  } finally {sql.close();}
});

test("malformed, forwarded, edited, group, bot and stale messages cannot capture the pending link",async()=>{
  const {sql,start,webhook,state}=await setup();
  try {
    const {token}=await start();
    const valid=message(token);
    const m=valid.message;
    for (const patch of [
      {chat:{...m.chat,type:"group"}},{from:{...m.from,id:5}},{from:{...m.from,is_bot:true}},
      {forward_origin:{}},{forward_from:{}},{sender_chat:{}},{via_bot:{}},{edit_date:1},{business_connection_id:"test"},
      {message_id:0},{date:m.date-300},{date:m.date+10},{text:"/start "+token+" extra"},{text:"/help"},
    ]) assert.deepEqual((await webhook({...valid,message:{...m,...patch}})).body,{ok:true});
    for (const invalid of [{update_id:0,message:m},{...valid,edited_message:m},{edited_message:m},{}])
      assert.deepEqual((await webhook(invalid)).body,{ok:true});
    assert.equal(state()?.chat_id,null);
    assert.equal(state()?.challenge_hash,await tokenHash(token));
    sql.exec("UPDATE users SET disabled_at=1 WHERE id='a'");
    assert.deepEqual((await webhook(valid)).body,{ok:true});
    assert.equal(state()?.chat_id,null);
  } finally {sql.close();}
});

test("a private chat cannot bind two profiles even on simultaneous outstanding challenges",async()=>{
  const {sql,start,webhook,confirm,state}=await setup();
  try {
    const a=await start("a","en"),b=await start("b");
    const first=await webhook(message(a.token,551));
    assert.match(first.body.text,/Link code/);
    assert.deepEqual((await webhook(message(b.token,551))).body,{ok:true});
    const second=await webhook(message(b.token,552));
    const results=await Promise.all([confirm(a.id,first.body.text.match(/\d{8}/)[0]),
      confirm(b.id,second.body.text.match(/\d{8}/)[0],"b")]);
    assert.deepEqual(results.map(r=>r.status).sort(),[200,422]);
    assert.equal([state(),state("b")].filter(row=>row?.linked_at).length,1);
  } finally {sql.close();}
});

test("challenge expiration, chat throttling, five failed attempts and five starts per quarter hour",async t=>{
  t.mock.timers.enable({apis:["Date"],now:Date.now()});
  const {sql,start,profile,webhook,confirm,state}=await setup();
  try {
    sql.exec("UPDATE sessions SET expires_at=9000000000000");
    const first=await start();
    const code=(await webhook(message(first.token))).body.text.match(/\d{8}/)[0];
    t.mock.timers.tick(300000);
    assert.equal((await confirm(first.id,code)).status,422);
    assert.equal((await profile()).body.status,"unlinked");
    const second=await start();
    for (let i=0;i<10;i++) await webhook(message("a".repeat(64),i+1));
    assert.deepEqual((await webhook(message(second.token,211))).body,{ok:true});
    assert.equal(state()?.chat_id,null);
    t.mock.timers.tick(60000);
    const proof=(await webhook(message(second.token,212))).body.text.match(/\d{8}/)[0];
    const wrong=proof==="00000000"?"00000001":"00000000";
    for (let i=1;i<=5;i++) assert.equal((await confirm(second.id,wrong)).status,i===5?429:422);
    assert.equal(state(),undefined);
    assert.equal((await confirm(second.id,proof)).status,422);
    for (let i=0;i<3;i++) {
      const fresh=await start();
      await profile("a","DELETE",{id:fresh.id});
      assert.deepEqual((await webhook(message(fresh.token,300+i))).body,{ok:true});
    }
    assert.equal((await profile("a","POST",{language:"es"})).status,429);
    t.mock.timers.tick(900000);
    assert.ok((await start()).id);
  } finally {sql.close();}
});

test("a web session revoked in flight cannot issue, approve or remove a Telegram link",async()=>{
  for(const stage of ["issue","approve","remove"]){
    const {sql,DB,profile,webhook,confirm,start,state}=await setup();
    try{
      const pending=stage!=="issue"?await start():null;
      const code=pending?(await webhook(message(pending.token))).body.text.match(/\d{8}/)[0]:"";
      if(stage==="remove")assert.equal((await confirm(pending!.id,code)).status,200);
      const before=state();
      let changed=false;
      const prepare=DB.prepare.bind(DB);
      DB.prepare=query=>{
        if(!changed && /^(UPDATE|INSERT)/.test(query)){
          sql.exec("UPDATE sessions SET revoked_at=5 WHERE user_id='a'");
          changed=true;
        }
        return prepare(query);
      };
      const response=stage==="issue"?await profile("a","POST",{language:"es"}):
        stage==="approve"?await confirm(pending!.id,code):await profile("a","DELETE",{id:pending!.id});
      assert.ok(changed);
      assert.equal(response.status,401);
      assert.equal(response.body.code,"AUTH_REQUIRED");
      assert.deepEqual(state(),before);
    }finally{sql.close();}
  }
});

test("private /start offers safe navigation without binding, disclosing data or consuming a challenge",async()=>{
  const {sql,webhook,state,start}=await setup();
  try{
    const {token}=await start();
    const enabled={...config,TELEGRAM_COMMANDS_ENABLED:"true"};
    const data=message(token);
    data.message.text="/start";
    assert.deepEqual((await webhook(data)).body,{ok:true});
    const before=state();
    const menu=(await webhook(data,secret,enabled)).body;
    assert.match(menu.text,/Mi Telegram/);
    assert.equal(menu.protect_content,true);
    assert.deepEqual(menu.reply_markup.keyboard,[[{text:"Menú"},{text:"Ayuda"}]]);
    assert.deepEqual(state(),before);
    Object.assign(data.message.from,{language_code:"en"});
    assert.match((await webhook(data,secret,enabled)).body.text,/My Telegram/);
    for(const patch of [{chat:{...data.message.chat,type:"group"}},{forward_date:1},{date:1},{text:"/start invalid"}]){
      assert.deepEqual((await webhook({...data,message:{...data.message,...patch}},secret,enabled)).body,{ok:true});
    }
    assert.match((await webhook(message(token,124),secret,enabled)).body.text,/\d{8}/);
  }finally{sql.close();}
});

test("a busy private chat explains the switch without disclosing or transferring either profile",async()=>{
  const {sql,profile,webhook,start,state,confirm}=await setup();
  try{
    const original=await start("a");
    const first=await webhook(message(original.token,610));
    const pin=first.body.text.match(/\b\d{8}\b/)[0];
    assert.equal((await confirm(original.id,pin)).status,200);
    const other=await start("b");
    const linked=state(),pending=state("b");
    const attempt=message(other.token,611);
    const warning=(await webhook(attempt)).body;
    assert.equal(warning.method,"sendMessage");
    assert.equal(warning.chat_id,attempt.message.chat.id);
    assert.equal(warning.protect_content,true);
    assert.match(warning.text,/Desvincular Telegram/);
    assert.doesNotMatch(warning.text,/\d{8}|https?:|@/);
    for(const value of [original.id,original.token,other.id,other.token])assert.ok(!warning.text.includes(value));
    const english=message(other.token,612);
    Object.assign(english.message.from,{language_code:"en"});
    assert.match((await webhook(english)).body.text,/Unlink Telegram/);
    assert.deepEqual(state(),linked);
    assert.deepEqual(state("b"),pending);
    assert.equal((await profile("b","DELETE",{id:original.id})).status,404);
    assert.deepEqual((await webhook(message("b".repeat(64),613))).body,{ok:true});
    assert.equal((await profile("b","DELETE",{id:other.id})).status,200);
    assert.equal((await profile("a","DELETE",{id:original.id})).status,200);
    assert.equal((await profile("a")).body.status,"unlinked");
    const fresh=await start("b");
    const code=(await webhook(message(fresh.token,614))).body.text.match(/\b\d{8}\b/)[0];
    assert.equal((await confirm(fresh.id,code,"b")).status,200);
    assert.equal(state("b")?.chat_id,linked?.chat_id);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM telegram_book_permissions WHERE link_id=?").get(fresh.id)?.n,0);
    assert.equal(state(),undefined);
    assert.deepEqual((await webhook(message(other.token,615))).body,{ok:true});
  }finally{sql.close();}
});
