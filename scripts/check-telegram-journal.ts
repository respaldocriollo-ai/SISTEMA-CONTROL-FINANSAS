import assert from "node:assert/strict";
import {telegramStep,telegramActionAllowed,telegramSummaryReply,type TelegramContext} from "../src/integrations/telegram.ts";

// Synthetic adapter contract, deliberately limited to the disposable local Worker.
export async function checkTelegramJournal(origin:string,cookie:string) {
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d{1,5}$/);
  const now=Date.now();
  const link={id:crypto.randomUUID(),scopeVersion:1,userId:"synthetic-owner",chatId:100099,language:"es" as const,
    linkedAt:now-10000,revokedAt:null,expiresAt:null};
  const ctx:TelegramContext={link,webhookVerified:true,now,books:[{
    id:"synthetic-home",alias:"casa",name:"Hogar de pruebas",familyId:"synthetic-family",userId:link.userId,
    currency:"USD",timeZone:"America/Guayaquil",archivedAt:null,role:"owner",grantId:null,
    canExpense:true,canReport:true,accounts:[
      {id:"test-cash",alias:"caja",name:"Efectivo",kind:"cash",archivedAt:null},
      {id:"test-expense",alias:"gastos",name:"Gastos",kind:"expense",archivedAt:null},
    ],
  }]};
  const message=(text:string,n:number)=>({update_id:n,message:{message_id:n,date:Math.floor(now/1000),
    text,chat:{id:link.chatId,type:"private"},from:{id:link.chatId,is_bot:false}}});
  const base=origin+"/api/v1/books/synthetic-home/";
  const date=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Guayaquil"}).format(now);
  const summary=async()=>{
    const response=await fetch(base+"summary?familyId=synthetic-family&from="+date+"&to="+date,{headers:{cookie},redirect:"error"});
    assert.equal(response.status,200);
    return response.json();
  };
  const before=await summary();
  const draft=telegramStep(ctx,null,message("/gasto casa caja gastos 7,35 transferencia Prueba local",100));
  assert.equal(draft.code,"draft");
  assert.equal(draft.action,undefined);
  assert.deepEqual(await summary(),before);
  const step=telegramStep(ctx,draft.state,message("/confirmar 100",101));
  const proposal=step.action;
  assert.ok(proposal && proposal.kind==="expense" && telegramActionAllowed(ctx,proposal));
  assert.ok(!telegramActionAllowed({...ctx,link:{...link,revokedAt:now}},proposal));
  const post=()=>fetch(base+"entries?familyId=synthetic-family",{method:"POST",redirect:"error",
    headers:{cookie,origin,"content-type":"application/json","idempotency-key":proposal.idempotencyKey},
    body:JSON.stringify(proposal.body)});
  const first=await post();
  assert.equal(first.status,201);
  const again=await post();
  assert.ok(again.ok);
  assert.equal((await first.json()).entry.id,(await again.json()).entry.id);
  const answer=await summary();
  assert.equal(BigInt(answer.expenseMinor)-BigInt(before.expenseMinor),735n);
  const query=telegramStep(ctx,step.state,message("/resumen casa hoy",102)).action;
  assert.ok(query && query.kind==="summary");
  const reply=telegramSummaryReply(ctx,query,{...answer,idempotencyKey:query.idempotencyKey,bookId:query.bookId,familyId:query.familyId});
  assert.ok(reply?.includes("USD"));
  console.log("Synthetic Telegram confirmation, journal replay, revocation and daily summary verified.");
}
