// node --test tests/telegram-http-retry.test.ts
import assert from "node:assert/strict";
import {test} from "node:test";
import {createServer} from "node:http";
import {once} from "node:events";
import {randomBytes} from "node:crypto";
import {fixture,adapter} from "./planning-fixture.ts";
import worker from "../src/worker.ts";
import {telegramContext} from "../src/integrations/telegram-permissions.ts";
import type {ReceiptTransport} from "../src/integrations/telegram-receipt.ts";

test("loopback HTTP retries an interrupted receipt, 429 and 503 without duplicating the entry",async()=>{
  const {sql}=await fixture();
  const DB=adapter(sql);
  const secret=randomBytes(32).toString("hex");
  const chat=77;
  const now=Date.now();
  const sent=Math.floor(now/1000);
  const statuses=[0,429,503,200,429];
  const payloads:unknown[]=[];
  let origin="";
  const transport:ReceiptTransport={
    async send(message,signal){
      const response=await fetch(origin+"/api/sendMessage",{method:"POST",redirect:"error",signal,
        body:JSON.stringify(message),headers:{"content-type":"application/json"}});
      const body=await response.json();
      return {ok:body.ok,status:response.status,retryAfter:body.parameters?.retry_after};
    }
  };
  const server=createServer(async(req,res)=>{
    try{
      let body="";
      for await (const part of req)body+=part;
      if(req.url==="/api/sendMessage"){
        payloads.push(JSON.parse(body));
        const status=statuses.shift();
        if(!status){res.destroy();return;}
        res.writeHead(status,{"content-type":"application/json"});
        res.end(JSON.stringify(status===200?{ok:true}:{ok:false,parameters:status===429?{retry_after:1}:undefined}));
        return;
      }
      assert.equal(req.url,"/api/v1/telegram/webhook");
      const response=await worker.fetch(new Request(origin+req.url,{method:"POST",body,headers:{
        "content-type":"application/json","x-telegram-bot-api-secret-token":String(req.headers["x-telegram-bot-api-secret-token"])}}),
        {DB,TELEGRAM_ENABLED:"true",TELEGRAM_COMMANDS_ENABLED:"true",TELEGRAM_BOT_USERNAME:"SyntheticBot",
          TELEGRAM_WEBHOOK_SECRET:secret,telegramReceiptTransport:transport});
      response.headers.forEach((value,name)=>res.setHeader(name,value));
      res.writeHead(response.status);
      res.end(await response.text());
    }catch{res.destroy();}
  });
  try{
    sql.prepare(`INSERT INTO telegram_links(id,user_id,language,chat_id,created_at,challenge_expires_at,start_update_id,linked_at)
      VALUES('local','a','es',?,?,?,1,?)`).run(chat,now-5000,now+295000,now-2000);
    sql.prepare(`INSERT INTO telegram_book_permissions(link_id,user_id,family_id,book_id,alias,role,grant_id,expense,report,updated_at) VALUES
      ('local','a','home','one','tienda','owner',NULL,1,0,?)`).run(now-1000);
    const ctx=await telegramContext(DB,chat,now);
    assert.ok(ctx);
    const [cash,expense]=ctx.books[0].accounts;
    const draft="/gasto tienda "+cash.alias+" "+expense.alias+" 8,75 efectivo papel";
    server.listen(0,"127.0.0.1");
    await once(server,"listening");
    const address=server.address();
    assert.ok(address && typeof address==="object");
    origin="http://127.0.0.1:"+address.port;
    async function hook(id:number,text:string){
      const response=await fetch(origin+"/api/v1/telegram/webhook",{method:"POST",redirect:"error",
        signal:AbortSignal.timeout(8000),headers:{"content-type":"application/json","x-telegram-bot-api-secret-token":secret},
        body:JSON.stringify({update_id:id,message:{message_id:id,text,date:sent,chat:{id:chat,type:"private"},from:{id:chat,is_bot:false}}})});
      assert.equal(response.headers.get("cache-control"),"no-store");
      return {status:response.status,retry:response.headers.get("retry-after"),body:await response.json()};
    }
    const ledger=()=>sql.prepare("SELECT COUNT(*) n,SUM(amount_minor) cents FROM journal_entries").get();
    const retry=()=>hook(11,"/confirmar 10");
    // Move only the synthetic lease clock, without changing payloads, IDs or deadlines.
    const ready=()=>sql.exec("UPDATE telegram_state SET pending_json=json_set(pending_json,'$.retryAt',0) WHERE link_id='local'");
    assert.match((await hook(10,draft)).body.text,/confirmar 10/);
    for(const [index,expected] of ["2","1","2"].entries()){
      const failed=await retry();
      assert.equal(failed.status,503);
      assert.equal(failed.retry,expected);
      assert.equal(failed.body.code,"TELEGRAM_RECEIPT_RETRY");
      assert.equal((await retry()).status,503);
      assert.equal((await hook(11,"/cancelar")).status,200);
      assert.equal(payloads.length,index+1);
      assert.equal(ledger()?.n,1);
      assert.equal(ledger()?.cents,875);
      ready();
    }
    const responses=await Promise.all([retry(),retry(),retry()]);
    assert.ok(responses.some(r=>r.status===200 && r.body.ok));
    assert.deepEqual((await retry()).body,{ok:true});
    assert.equal(payloads.length,4);
    assert.equal(ledger()?.n,1);
    assert.equal(sql.prepare("SELECT pending_json FROM telegram_state").get()?.pending_json,null);

    // An already saved expense remains, but revocation cancels delivery.
    assert.match((await hook(12,draft)).body.text,/confirmar 12/);
    assert.equal((await hook(13,"/confirmar 12")).status,503);
    ready();
    sql.exec("UPDATE telegram_book_permissions SET expense=0 WHERE link_id='local'");
    await hook(13,"/confirmar 12");
    assert.equal(ledger()?.n,2);
    assert.equal(payloads.length,5);
    for(const body of payloads)assert.deepEqual(body,{chat_id:chat,text:"Gasto registrado.",protect_content:true});
  }finally{
    server.closeAllConnections();
    server.close();
    sql.close();
  }
});
