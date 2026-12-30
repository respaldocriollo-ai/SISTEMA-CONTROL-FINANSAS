import assert from "node:assert/strict";
import test from "node:test";
import {
  telegramActionAllowed, telegramStep, telegramSummaryReply, telegramPaymentsReply,
  type TelegramBook, type TelegramContext, type TelegramLink, type TelegramState,
} from "../src/integrations/telegram.ts";
import { paymentLines } from "../src/domain/payment-splits.ts";
import { currencyCatalog } from "../src/currency.ts";

// Sunday evening in Ecuador, Monday UTC. All fixtures are synthetic.
const now = Date.parse("2026-01-05T02:57:00Z");
const link:TelegramLink = {
  id:"link_43", userId:"actor", chatId:2_555_123_000, linkedAt:now-600_000, expiresAt:null,
  revokedAt:null, scopeVersion:1, language:"es",
};
const book:TelegramBook = {
  userId:link.userId, familyId:"family-a", id:"project-a", alias:"tienda", name:"Tienda central",
  role:"owner", timeZone:"America/Guayaquil", currency:"USD", archivedAt:null,
  grantId:null, canExpense:true, canReport:true,
  accounts:[
    {id:"cash-1",alias:"caja",kind:"cash",name:"Caja principal",archivedAt:null},
    {id:"supplies",alias:"papel",kind:"expense",name:"Papelería",archivedAt:null},
  ],
};
const ctx:TelegramContext = {now,link,webhookVerified:true,books:[book]};
const sample = "/gasto tienda caja papel 12,34 transferencia Compra de hojas";
function access(overrides:Partial<TelegramBook>):TelegramContext {
  return {...ctx,books:[{...book,...overrides}]};
}
function message(text:string,id=100,time=now) {
  return {update_id:id,message:{
    message_id:id+50, date:Math.floor(time/1000),text,
    chat:{id:link.chatId,type:"private"},from:{id:link.chatId,is_bot:false},
  }};
}
function step(text:string,current:TelegramState|null=null,id=100,context=ctx) {
  return telegramStep(context,current,message(text,id,context.now));
}
function draft(context=ctx) {
  const result=step(sample,null,100,context);
  assert.equal(result.code,"draft");
  assert.ok(result.state?.draft);
  return result.state;
}
function confirm(current:TelegramState,context=ctx) {
  return step("/confirmar 100",current,101,context);
}

test("Telegram only proposes an expense after confirmation, with the exact journal payment body",()=>{
  const result=step(sample);
  assert.equal(result.action,undefined);
  for (const item of ["Tienda central","Caja principal","Papelería","12,34 USD","Transferencia","Compra de hojas","/confirmar 100"])
    assert.ok(result.reply?.includes(item));
  const state=draft();
  const snapshot=structuredClone(state);
  const completed=confirm(state);
  assert.deepEqual(state,snapshot);
  assert.deepEqual(confirm(state),completed);
  assert.equal(completed.code,"proposal");
  assert.equal(completed.reply,undefined);
  assert.equal(completed.state?.draft,undefined);
  const action=completed.action;
  assert.ok(action?.kind==="expense");
  assert.equal(action.familyId,book.familyId);
  assert.equal(action.bookId,book.id);
  assert.equal(action.userId,link.userId);
  assert.equal(action.sourceUpdateId,100);
  assert.equal(action.confirmationUpdateId,101);
  assert.ok(telegramActionAllowed(ctx,action));
  assert.deepEqual(action.body,{
    kind:"expense",effectiveDate:"2026-01-04",currency:"USD",amountMinor:"1234",note:"Compra de hojas",
    cashAccountId:"cash-1",categoryAccountId:"supplies",
    payments:[{method:"transfer",accountId:"cash-1",amountMinor:"1234"}],
  });
  assert.deepEqual(paymentLines(action.body.payments,action.body.cashAccountId,action.body.amountMinor),
    [{method:"transfer",accountId:"cash-1",amountMinor:1234}]);
  assert.match(action.idempotencyKey,/^[\w-]{1,128}$/);
  assert.equal(step("/confirm 100",draft(),110).action?.idempotencyKey,action.idempotencyKey);
  assert.notEqual(step("/summary tienda today").action?.idempotencyKey,action.idempotencyKey);
});

test("Telegram rejects unverified, forwarded, group, forged, edited, stale and malformed messages silently",()=>{
  const valid=message(sample);
  const m=valid.message;
  const state=draft();
  for (const bad of [null,[],{},false,"bot", {...valid,update_id:1.7},{...valid,update_id:Number.MAX_SAFE_INTEGER+1},
    {update_id:100,edited_message:m},{update_id:1,callback_query:{}},
    ...[{text:"/help\n/gasto"},{text:"/confirm\u202e 100"},{text:"x".repeat(1025)},{date:"0"},{message_id:-1},
      {chat:{...m.chat,type:"group"}},{chat:{...m.chat,id:888}},{from:{...m.from,id:888}},
      {from:{...m.from,is_bot:true}},{forward_origin:{}},{forward_date:m.date},{edit_date:m.date},
      {sender_chat:{}},{business_connection_id:"abc"},{via_bot:{}}].map(patch=>({...valid,message:{...m,...patch}})),
  ]) {
    assert.deepEqual(telegramStep(ctx,state,bad),{code:"ignored",state});
  }
  assert.deepEqual(telegramStep({...ctx,webhookVerified:false},state,message("/confirm 100",101)),{code:"ignored",state});
  for (const stamp of [now-300_000,now+1000]) {
    assert.deepEqual(telegramStep(ctx,null,message(sample,101,stamp)).code,"stale");
  }
  assert.equal(telegramStep({...ctx,link:{...link,linkedAt:now-1000}},null,message(sample,101,now-2000)).code,"stale");
});

test("Telegram retries, old confirmations, replacement and cancellation never queue a second action",()=>{
  const created=draft();
  assert.equal(step(sample,created).code,"duplicate");
  const replaced=step(sample.replace("12,34","2"),created,101).state;
  assert.ok(replaced?.draft);
  const wrong=step("/confirmar 100",replaced,102);
  assert.equal(wrong.action,undefined);
  const success=step("/confirm 101",wrong.state,103);
  assert.ok(success.action?.kind==="expense");
  assert.equal(success.action.body.amountMinor,"200");
  assert.equal(step("/confirm 101",success.state,103).code,"duplicate");
  assert.equal(step("/confirm 101",success.state,104).action,undefined);
  const old=message("/confirmar 101",105);
  old.message.message_id=150;
  assert.equal(telegramStep(ctx,replaced,old).code,"stale");
  const cancelled=step("/cancel",created,101);
  assert.equal(cancelled.code,"cancelled");
  assert.equal(step("/confirmar 100",cancelled.state,102).action,undefined);
  assert.equal(step("/gasto inexistente",created,101).state?.draft,undefined);
  assert.equal(step("/confirmar",created,101).action,undefined);
});

test("Telegram expiry, revocation, day rollover, grant removal and scope revision invalidate queued work",()=>{
  const created=draft();
  const pending=confirm(created).action!;
  const invalid:TelegramContext[] = [
    {...ctx,link:null}, {...ctx,link:{...link,id:"replacement"}},
    {...ctx,link:{...link,revokedAt:now}},{...ctx,link:{...link,expiresAt:now}},
    {...ctx,link:{...link,scopeVersion:2}},{...ctx,link:{...link,userId:"other"}},
    {...ctx,now:now+300_000}, {...ctx,books:[]},access({archivedAt:now}),access({canExpense:false}),
    access({currency:"MXN"}),access({role:"reader"}),access({familyId:"family-b"}),access({name:"Otro proyecto"}),
    access({accounts:book.accounts.slice(1)}),access({accounts:book.accounts.slice(0,1)}),
    access({accounts:book.accounts.map(a=>({...a,archivedAt:now}))}),
    access({accounts:book.accounts.map(a=>({...a,name:"Cambiado"}))}),
  ];
  for (const context of invalid) {
    const rejected=confirm(created,context);
    assert.equal(rejected.action,undefined);
    assert.equal(telegramActionAllowed(context,pending),false);
  }
  assert.ok(confirm(created,{...ctx,now:now+299_999}).action);
  const short={...ctx,link:{...link,expiresAt:now+15_000}};
  assert.equal(draft(short).draft?.expiresAt,now+15_000);
  const late={...ctx,now:Date.parse("2026-01-05T04:59:30Z")};
  const midnight={...late,now:late.now+30_000};
  assert.equal(confirm(draft(late),midnight).action,undefined);
  assert.equal(telegramStep(midnight,null,message(sample,100,late.now)).action,undefined);
  assert.equal(telegramStep(midnight,null,message(sample,100,late.now)).state?.draft,undefined);
});

test("Telegram cashier grants, reader reports and aliases stay within the selected family, book and account",()=>{
  const cashier = access({role:"cashier",grantId:"shift-a"});
  const state=draft(cashier);
  const action=confirm(state,cashier).action;
  assert.ok(action?.kind==="expense");
  assert.equal(action.grantId,"shift-a");
  assert.equal(confirm(state,access({role:"cashier",grantId:"shift-b"})).action,undefined);
  assert.equal(step(sample,null,100,access({role:"cashier"})).code,"denied");
  assert.equal(step("/resumen tienda mes",null,100,cashier).code,"denied");
  const reader=access({role:"reader"});
  assert.equal(step(sample,null,100,reader).code,"denied");
  assert.equal(step("/cuentas tienda",null,100,reader).code,"denied");
  assert.equal(step("/resumen tienda semana",null,100,reader).action?.kind,"summary");
  assert.equal(step("/summary tienda today",null,100,access({canReport:false})).code,"denied");
  const hidden={...book,alias:"privado",id:"other",name:"Otro hogar",userId:"other"};
  const scoped={...ctx,books:[book,hidden,{...book,name:"Archivado",alias:"historico",archivedAt:now}]};
  assert.equal(step("/projects",null,100,scoped).reply,"tienda · Tienda central");
  assert.equal(step("/accounts tienda").reply,"caja · Caja principal");
  assert.equal(step("/rubros tienda").reply,"papel · Papelería");
  assert.equal(step(sample.replace("tienda","privado"),null,100,scoped).code,"denied");
  assert.equal(step(sample.replace("caja papel","papel caja")).code,"denied");
  assert.equal(step(sample,null,100,{...ctx,books:[book,{...book,familyId:"f2"}]}).code,"denied");
  assert.equal(step(sample,null,100,access({accounts:[...book.accounts,{...book.accounts[0],id:"second"}]})).code,"denied");
  const books=Array.from({length:13},(_,i)=>({...book,id:"project"+i,alias:"t"+i}));
  assert.match(step("/proyectos",null,100,{...ctx,books}).reply!,/Más · \/proyectos 2/);
  assert.equal(step("/proyectos 2",null,100,{...ctx,books}).reply,"t12 · Tienda central");
});

test("Telegram native money uses the entire catalog and never rounds or converts",()=>{
  for (const {code,digits} of currencyCatalog) {
    const context=access({currency:code});
    const value=digits ? "0."+"0".repeat(digits-1)+"1" : "1";
    const result=step(sample.replace("12,34",value),null,100,context);
    assert.equal(result.state?.draft?.body.amountMinor,"1",code);
    assert.equal(result.state?.draft?.body.currency,code);
    assert.equal(step(sample.replace("12,34","0."+"0".repeat(digits)+"1"),null,100,context).code,"invalid");
  }
  assert.equal(step(sample.replace("12,34","10000000000.00")).state?.draft?.body.amountMinor,"1000000000000");
  for (const text of ["10000000000.01","-0.10","+2","0","01,000","1.234,56","1e2","2 USD","0x10","Infinity","2/3"]) {
    assert.equal(step(sample.replace("12,34",text)).code,"invalid",text);
  }
  assert.equal(step(sample,null,100,access({currency:"ZZZ"})).code,"denied");
  assert.equal(step(sample.replace("Compra de hojas","a".repeat(501))).code,"invalid");
});

test("Telegram Spanish and English methods map to explicit payment codes",()=>{
  const pairs = [["efectivo","cash"],["transferencia","transfer"],["depósito","deposit"],
    ["crédito","credit_card"],["débito","debit_card"],["otro","other"]];
  const english={...ctx,link:{...link,language:"en" as const}};
  for (const [es,en] of pairs) {
    for (const token of [es,en]) {
      const result=step("/expense tienda caja papel 5.25 "+token,null,100,english);
      assert.equal(result.state?.draft?.body.payments[0].method,en);
      assert.match(result.reply!,/5\.25 USD/);
      assert.match(result.reply!,/\/confirm 100/);
    }
  }
  assert.equal(step(sample.replace("transferencia","card")).code,"invalid");
  assert.equal(step(sample.replace("transferencia","unspecified")).code,"invalid");
  assert.match(step("/help",null,100,english).reply!,/\/summary/);
  assert.match(step("/ayuda").reply!,/\/resumen/);
});

test("Telegram summaries use the book calendar, reconcile totals and never include details or PDF links",()=>{
  for (const [period,from] of [["hoy","2026-01-04"],["today","2026-01-04"],["semana","2025-12-29"],
    ["week","2025-12-29"],["mes","2026-01-01"],["month","2026-01-01"]]) {
    const action=step("/resumen tienda "+period).action;
    assert.ok(action?.kind==="summary");
    assert.equal(action.from,from);
    assert.equal(action.to,"2026-01-04");
  }
  assert.equal(step("/summary tienda 2024-01-01 2024-12-31").action?.kind,"summary");
  for (const range of ["2024-01-01 2025-01-01","2025-02-29 2025-03-01","2026-01-03 2026-01-01",
    "2026-01-01 2026-01-05","2026-01-01","today extra","2025-11-01 2026-01-01 pdf"]) {
    assert.equal(step("/summary tienda "+range).code,"invalid");
  }
  const result=step("/summary tienda 2024-02-29 2024-03-01");
  const request=result.action;
  assert.ok(request?.kind==="summary");
  assert.equal(step("/summary tienda 2024-02-29 2024-03-01",result.state).code,"duplicate");
  const answer={familyId:book.familyId,bookId:book.id,idempotencyKey:request.idempotencyKey,from:request.from,to:request.to,
    currency:"USD",incomeMinor:"1000000000000000001",expenseMinor:"1000000000000000011",netMinor:"-10",details:"private"};
  const text=telegramSummaryReply(ctx,request,answer);
  assert.equal(text,"Tienda central\n2024-02-29 – 2024-03-01\nIngresos · 10000000000000000,01 USD\nGastos · 10000000000000000,11 USD\nResultado · -0,10 USD\nAviso · Los gastos superan los ingresos del período.");
  for (const patch of [{bookId:"other"},{familyId:"another"},{idempotencyKey:"different"},{currency:"PEN"},
    {from:"2024-02-28"},{to:"2024-03-02"},{incomeMinor:"bad"},{netMinor:"-11"}]) {
    assert.equal(telegramSummaryReply(ctx,request,{...answer,...patch}),undefined);
  }
  assert.equal(telegramSummaryReply(access({role:"cashier",grantId:"s"}),request,answer),undefined);
  assert.equal(telegramSummaryReply({...ctx,now:now+300_000},request,answer),undefined);
  assert.equal(telegramSummaryReply({...ctx,link:{...link,revokedAt:now}},request,answer),undefined);
});

test("Telegram keeps replay protection bounded without dropping unexpired receipts",()=>{
  let state:TelegramState|null=null;
  for (let i=1;i<=128;i++) state=step("/help",state,i).state;
  assert.equal(state?.recent.length,128);
  assert.equal(step("/summary tienda today",state,129).code,"busy");
  assert.equal(step("/summary tienda today",state,1).code,"duplicate");
  const fresh=step("/summary tienda today",state,129,{...ctx,now:now+300_000});
  assert.equal(fresh.state?.recent.length,1);
  assert.equal(fresh.action?.kind,"summary");
});

test("Telegram guidance advertises only commands enabled for this profile in both languages",()=>{
  for(const language of ["es","en"] as const) {
    const help=(context:TelegramContext)=>step("/help",null,100,{...context,link:{...link,language}}).reply!;
    const expense=language==="es"?"/gasto":"/expense";
    const summary=language==="es"?"/resumen":"/summary";
    const cashier=help(access({role:"cashier",grantId:"active"}));
    assert.ok(cashier.includes(expense) && !cashier.includes(summary));
    const reader=help(access({role:"reader"}));
    assert.ok(reader.includes(summary) && !reader.includes(expense));
    const disabled=help(access({canExpense:false,canReport:false}));
    assert.ok(!disabled.includes(expense) && !disabled.includes(summary));
    assert.ok(help(ctx).includes(expense) && help(ctx).includes(summary));
  }
});

test("Payment breakdown requires both privileges on the same project and a single active cash alias",()=>{
  const command="/pagos tienda caja hoy";
  assert.match(step("/ayuda").reply!,/\/pagos/);
  for(const context of [
    access({canReport:false}),access({canExpense:false}),access({role:"reader"}),access({role:"cashier"}),
    {...ctx,books:[{...book,canExpense:false},{...book,id:"other",alias:"otro",canReport:false}]},
  ]){
    assert.doesNotMatch(step("/ayuda",null,100,context).reply!,/\/pagos/);
    assert.equal(step(command,null,100,context).action,undefined);
  }
  for(const accounts of [[{...book.accounts[0],archivedAt:now}], [...book.accounts,{...book.accounts[0],id:"other"}]]){
    assert.equal(step(command,null,100,access({accounts})).action,undefined);
  }
  for(const suffix of ["caja","papel hoy","caja 2025-02-29","caja 2026-01-05","caja hoy hoy","caja semana"]){
    assert.equal(step("/pagos tienda "+suffix).action,undefined);
  }
  const pending=draft();
  const result=step(command,pending,101);
  assert.deepEqual(result.state?.draft,pending.draft);
  const action=result.action;
  assert.ok(action?.kind==="payments");
  assert.equal(action.date,"2026-01-04");
  assert.doesNotMatch(JSON.stringify(action),/principal|central|Compra/);
  const answer={...action,overflow:false,lines:[{method:"transfer",inMinor:"10",outMinor:"150"}],note:"PRIVATE"};
  const text=telegramPaymentsReply(ctx,action,answer)!;
  assert.match(text,/Transferencia · Entradas: 0,10 USD · Salidas: 1,50 USD/);
  assert.match(text,/Flujo neto · -1,40 USD/);
  assert.doesNotMatch(text,/PRIVATE|principal|central/);
  for(const change of [{accountId:"other"},{familyId:"other"},{bookId:"other"},{date:"2026-01-03"},
    {currency:"MXN"},{idempotencyKey:"x"},{lines:answer.lines.concat(answer.lines)},
    ...[{method:"PRIVATE"},{inMinor:"-1"},{outMinor:1}].map(item=>({lines:[{...answer.lines[0],...item}]}))]){
    assert.equal(telegramPaymentsReply(ctx,action,{...answer,...change}),undefined);
  }
  for(const context of [access({canReport:false}),access({canExpense:false}),access({accounts:[]}),
    {...ctx,link:{...link,scopeVersion:2}},{...ctx,link:{...link,revokedAt:now}}]){
    assert.equal(telegramPaymentsReply(context,action,answer),undefined);
  }
});

test("Payment breakdown supports English and native precision without floating point",()=>{
  for(const [currency,value] of [["JPY","12345"],["USD","123.45"],["KWD","12.345"],["CLF","1.2345"]]){
    const context:TelegramContext={...access({currency,role:"administrator"}),link:{...link,language:"en"}};
    const action=step("/payments tienda caja 2024-02-29",null,100,context).action;
    assert.ok(action?.kind==="payments");
    assert.equal(action.date,"2024-02-29");
    const answer={...action,overflow:false,lines:[{method:"credit_card",inMinor:"12345",outMinor:"0"}]};
    assert.ok(telegramPaymentsReply(context,action,answer)?.includes("Credit card · Inflows: "+value+" "+currency));
    assert.match(telegramPaymentsReply(context,action,{...answer,overflow:true})!,/^Too many transactions/);
  }
});

test("cashiers with several desks must confirm the exact desk and see an itemized preview in their language",()=>{
  const accounts=[...book.accounts,{...book.accounts[0],id:"cash-2",name:"Caja principal",alias:"c2"}];
  for(const language of ["es","en"] as const){
    const context={...access({accounts,role:"cashier",grantId:"cashiers",canReport:false}),link:{...link,language}};
    const cmd=language==="es"?"/confirmar":"/confirm";
    const help=step("/help",null,10,context).reply!;
    assert.doesNotMatch(help,/\/(?:pagos|payments|resumen|summary)/);
    assert.match(help,/alias/);
    const preview=step("/gasto tienda c2 papel 90,05 débito",null,100,context);
    assert.equal(preview.code,"draft");
    for(const field of language==="es"?
      ["Proyecto · tienda · Tienda central","Caja · c2 · Caja principal","Rubro · papel · Papelería",
       "Fecha · 2026-01-04","Salida de dinero · 90,05 USD","Método · Débito","/confirmar 100 c2"]:
      ["Project · tienda · Tienda central","Cash account · c2 · Caja principal","Category · papel · Papelería",
       "Date · 2026-01-04","Money out · 90.05 USD","Method · Debit card","/confirm 100 c2"]){
      assert.ok(preview.reply?.includes(field),field);
    }
    let state=preview.state;
    for(const [index,alias] of [""," caja"," other"," c2 extra"].entries()){
      const blocked=step(cmd+" 100"+alias,state,101+index,context);
      assert.equal(blocked.code,"invalid");
      assert.equal(blocked.action,undefined);
      assert.deepEqual(blocked.state?.draft,preview.state?.draft);
      state=blocked.state;
    }
    const result=step(cmd+" 100 c2",state,105,context);
    assert.ok(result.action?.kind==="expense");
    assert.equal(result.action.body.cashAccountId,"cash-2");
    assert.deepEqual(result.action.body.payments,[{method:"debit_card",amountMinor:"9005",accountId:"cash-2"}]);
    assert.equal(step(cmd+" 100 c2",result.state,106,context).action,undefined);
  }
});

test("a draft cannot silently follow an alias reassignment or newly ambiguous cashier scope",()=>{
  const cashier=access({role:"cashier",grantId:"g"});
  const saved=draft(cashier);
  for(const change of [
    {alias:"other"},
    {accounts:book.accounts.map(x=>x.kind==="cash"?{...x,alias:"other"}:x)},
    {accounts:book.accounts.map(x=>x.kind==="expense"?{...x,alias:"other"}:x)},
    {accounts:[...book.accounts,{...book.accounts[0],id:"other",alias:"second"}]},
    {accounts:[...book.accounts,{...book.accounts[1],id:"other"}]},
  ]){
    const next=access({role:"cashier",grantId:"g",...change});
    assert.equal(confirm(saved,next).action,undefined);
  }
  const result=confirm(saved,cashier);
  assert.ok(result.action?.kind==="expense");
});

test("ambiguous split methods and sensitive note patterns leave no draft, command echo or original memo",()=>{
  const old=draft();
  for(const tail of ["mixto efectivo=5 transferencia=10","efectivo 5 transferencia 10","efectivo + crédito",
    "efectivo y depósito","cash 7.50 debit_card 7.50","cash+transfer","cash split","transfer 5 + 10",
    "efectivo paciente DEMO","cash patient Sample","cash someone@example.invalid","otro 0000-0000-0000",
    "transferencia cédula DEMO","cash https://example.invalid"]){
    const result=step("/gasto tienda caja papel 15 "+tail,old,101);
    assert.equal(result.code,"invalid");
    assert.equal(result.state?.draft,undefined);
    assert.equal(result.action,undefined);
    assert.ok(!JSON.stringify(result).includes(tail));
    assert.ok(!JSON.stringify(result).includes("Compra de hojas"));
    assert.equal(step("/confirmar 100",result.state,102).action,undefined);
  }
  assert.equal(step("/gasto tienda caja papel 15 efectivo Compra de 5 carpetas").code,"draft");
});

test("short phrases require an unambiguous scope and never post directly",()=>{
  const entry=step("Gasté 4,50 en Papelería con efectivo");
  assert.equal(entry.state?.draft?.body.amountMinor,"450");
  assert.equal(entry.action,undefined);
  assert.equal(step("Spent 5 on papel by cash").code,"draft");
  assert.equal(step("Gasté 5 en papel con tarjeta").state?.draft,undefined);
  assert.equal(step("Cuánto gasté este mes?").action?.kind,"summary");
  assert.equal(step("Gasté 5 en papel con efectivo",null,102,{...ctx,books:[book,{...book,id:"b",alias:"b"}]}).state?.draft,undefined);
  assert.equal(step("How much did I spend today?",null,104,access({role:"cashier",grantId:"g"})).action,undefined);
});

test("new menus page through allowed aliases and keep reader and cashier roles separate",()=>{
  const accounts:TelegramBook["accounts"]=[book.accounts[0],...Array.from({length:14},(_,i)=>({
    id:"income"+i,kind:"income" as const,name:"Service "+i,alias:"i"+i,archivedAt:null}))];
  const enabled=access({canIncome:true,canShift:true,accounts});
  const first=step("/atencion tienda caja",null,100,enabled);
  const next=first.buttons?.find(t=>t.startsWith("/mas "));
  assert.ok(next);
  assert.doesNotMatch(first.reply!,/Service 13/);
  assert.match(step(next,null,101,enabled).reply!,/Service 13/);
  const denied=access({canIncome:true,canShift:true,role:"reader",accounts});
  assert.equal(step(next,null,102,denied).code,"denied");
  assert.equal(step("/turno tienda caja",null,103,denied).action,undefined);
  const english={...enabled,link:{...link,language:"en" as const}};
  const draft=step("Visit Service 13 at Caja principal for 4 cash",null,104,english);
  assert.equal(draft.state?.draft?.body.attendanceRecord,true);
  assert.ok(draft.buttons?.includes("/confirm 104"));
  assert.equal(step("/confirm 104",draft.state,105,denied).action,undefined);
  assert.equal(step("/visit tienda caja i1 30 cash 15 transfer 14",null,106,english).state?.draft,undefined);
  assert.equal(step("/income tienda caja i1 30 cash note",null,107,english).state?.draft,undefined);
  assert.equal(step("/income tienda caja i1 30 cash",null,108,english).state?.draft?.body.attendanceRecord,false);
});

test("ordinary text guides the linked user without choosing a project, posting or revealing unauthorized options",()=>{
  const another={...book,id:"two",alias:"local",name:"Local"};
  const multiple={...ctx,books:[book,another,{...another,id:"other",alias:"hidden",name:"Hidden",canReport:false}]};
  for(const text of ["Resumen de gastos","¿Cuánto gastamos hoy?","Quiero un resumen de todo"]){
    const result=step(text,null,101,multiple);
    assert.equal(result.action,undefined);
    assert.deepEqual(result.buttons,["/resumen tienda","/resumen local","/cancelar"]);
    assert.doesNotMatch(result.reply!,/Hidden/);
  }
  const cashier=access({role:"cashier",canReport:false,canShift:true,grantId:"g"});
  const denied=step("resumen de gastos",null,101,cashier);
  assert.equal(denied.action,undefined);
  assert.ok(denied.buttons?.includes("/turno"));
  assert.doesNotMatch(JSON.stringify(denied.buttons),/resumen|pagos/);
  const english={...ctx,link:{...link,language:"en" as const}};
  assert.match(step("Hello",null,102,english).reply!,/Hello/);
  assert.deepEqual(step("Expense summary",null,103,english).buttons,["/summary tienda today","/summary tienda week","/summary tienda month","/summary tienda yesterday","/summary tienda lastweek","/summary tienda lastmonth"]);
  const pending=draft();
  for(const text of ["Hola","sí","confirma el gasto","Quiero un resumen"]){
    const answer=step(text,pending,101);
    assert.equal(answer.action,undefined);
    assert.deepEqual(answer.state?.draft,pending.draft);
  }
  const selecting=step("/gasto tienda caja papel");
  const help=step("Hola",selecting.state,101);
  assert.deepEqual(help.state?.prompt,selecting.state?.prompt);
  assert.equal(step("5 efectivo",help.state,102).code,"draft");
});

test("natural requests distinguish recording from asking, with no unconfirmed posting",()=>{
  const enabled=access({canIncome:true,canShift:true});
  for(const [verb,phrases] of Object.entries({
    gasto:["Estoy haciendo una compra","Anótame un egreso de 40 dólares","Pagué la luz","Hoy compré materiales","Quisiera que registres mis gastos","I bought supplies"],
    ingreso:["Te cuento, estoy haciendo una venta","Hoy vendí unas cosas","Acabo de recibir un ingreso","Me pagaron en efectivo","I made a sale"],
    atencion:["Atendí a alguien","Hay que anotar una consulta","Registramos una atención","Record a visit"],
    turno:["¿Cuántas atenciones llevo?","Necesito cuadrar mi caja","Revisemos mi turno"],
    pagos:["¿Cómo se distribuyen los cobros por método de pago?","Ver formas de pago"]
  })){
    for(const phrase of phrases){
      const result=step(phrase,null,101,enabled);
      assert.ok(result.buttons?.includes("/"+verb+" tienda"),phrase);
      assert.equal(result.action,undefined);
      assert.equal(result.state?.draft,undefined);
    }
  }
  for(const phrase of ["Hola!","no registres la venta","quiero anotar una venta y una compra","sí","confirmar","Confirmar · 100","no entiendo"]){
    const result=step(phrase,draft(),101,enabled);
    assert.equal(result.code,"help",phrase);
    assert.ok(result.buttons?.includes("/gasto") && result.buttons.includes("/ingreso"));
    assert.equal(result.action,undefined);
  }
});

test("varied summary requests use local civil dates and ask about uncertain periods",()=>{
  for(const [phrase,start,end] of [
    ["¿Cómo nos fue hoy?","2026-01-04","2026-01-04"],
    ["Me puedes decir CUÁNTO HE GASTADO esta semana por favor","2025-12-29","2026-01-04"],
    ["Dame el balance del mes pasado","2025-12-01","2025-12-31"],
    ["¿Y ayer?","2026-01-03","2026-01-03"],
    ["¿Cuánto vendimos la semana pasada?","2025-12-22","2025-12-28"],
    ["Quiero ver lo que entró y salió este mes","2026-01-01","2026-01-04"],
    ["Show me last month's expenses","2025-12-01","2025-12-31"]
  ]){
    const {action}=step(phrase);
    assert.ok(action?.kind==="summary",phrase);
    assert.equal(action.from,start,phrase);
    assert.equal(action.to,end,phrase);
  }
  for(const phrase of ["Quiero ver mis gastos","Lo gastado desde ayer","Resumen de hoy y ayer","Cuánto ingresó hace 2 semanas"]){
    const result=step(phrase);
    assert.equal(result.action,undefined,phrase);
    assert.ok(result.buttons?.includes("/resumen tienda hoy"),phrase);
  }
});

test("physical drawer questions point to reception and never create a financial action",()=>{
  for(const text of ["¿Dónde puedo abrir la caja?", "Quiero entregar dinero","Apertura de caja"]){
    const result=step(text);
    assert.match(result.reply??"",/Registros → Recepción/);
    assert.equal(result.action,undefined);
  }
});

test("daily income recognizes the named workspace, scopes and local day and never creates an entry",()=>{
  const first={...book,canIncome:true,alias:"hogar",name:"Mi hogar"};
  const many={...ctx,books:[first,{...first,alias:"otra",id:"other",name:"Otra tienda"}]};
  for(const phrase of ["¿De qué eran esos 140 en mi hogar?","Ingresos del día de hoy en hogar","De la cuenta de hogar","¿Qué ingresos registraron ayer en mi hogar?"]){
    const action=step(phrase,null,101,many).action;
    assert.ok(action?.kind==="summary",phrase);
    assert.equal(action.bookId,first.id);
    assert.equal(action.from,phrase.includes("ayer")?"2026-01-03":"2026-01-04");
    assert.equal(action.detail,phrase.includes("registraron")?"recorded":"both");
    assert.equal(telegramActionAllowed(many,action),true);
    assert.equal(telegramActionAllowed(access({canIncome:false}),action),false);
    assert.equal(telegramActionAllowed({...many,books:[{...first,role:"cashier",grantId:"g"}]},action),false);
    assert.equal(telegramActionAllowed({...many,books:[{...first,canReport:false}]},action),false);
  }
  assert.equal(step("De qué eran los ingresos de hoy",null,101,many).code,"list");
  assert.equal(step("Ingresos de hoy de la cuenta desconocida",null,101,{...many,books:[first]}).code,"list");
  assert.equal(step("Ingresos de hoy y ayer",null,101,many).action,undefined);
  assert.equal(step("Registrar ingreso",null,101,many).code,"list");
  assert.equal(step("/registrados hoy hogar",null,101,{...many,books:[{...first,role:"reader"}]}).code,"denied");
});

test("cashier questions select practical guidance or personal reports without posting",()=>{
  const staff=access({role:"cashier",grantId:"desk",canReport:false,canIncome:true,canShift:true});
  const cases=[
    ["¿Con cuánto abro la caja?",/40/],["Abrir caja",/lo de ayer/],["cerrar la caja",/Sincroniza/],
    ["¿Cómo recibo el turno?",/Recibir turno/],["¿Cómo anoto un gasto general?",/cuenta general/],
    ["¿Qué hago si no tengo suelto?",/Cambio y saldo/],["¿Cómo registro una cortesía?",/Sin costo/],
    ["Ya cobré en efectivo y ahora quiere transferencia",/Corregir/],["¿Por qué no cuadra la caja?",/fondo/],
    ["Pago mixto",/35 efectivo/],["Conté 325,50 y dejo 40",/285,50 USD/],["Conté 20 y dejo 40",/no puede superar/],
    ["¿Cómo descargo el PDF?",/Recepción/],["Se fue la luz",/sincroniza/],["¿Cuánto cobré ayer?",/otras fechas/],
    ["¿Cuántas atenciones llevo?",/Mi turno/],["¿Cómo veo mis entregas?",/recepción/]
  ] as const;
  for(const [phrase,answer] of cases){
    const r=step(phrase,null,100,staff);
    assert.match(r.reply!,answer,phrase);
    assert.equal(r.action,undefined,phrase);
    assert.equal(r.state?.draft,undefined);
    assert.doesNotMatch(JSON.stringify(r.buttons),/resumen|detalle|egresos|pagos/);
  }
  assert.equal(step("/recepcion tienda",null,100,staff).action?.kind,"drawer");
  assert.equal(step("/recepcion tienda",null,100,access({canShift:false})).code,"denied");
});

test("retrieving a single recorded day by date never defaults to a different day or posts",()=>{
  const owner=access({canIncome:true});
  for(const day of ["20/12/2025","2025-12-20","20 de diciembre de 2025"]){
    const r=step("Ingresos registrados el "+day+" en tienda",null,100,owner);
    assert.ok(r.action?.kind==="summary");
    assert.equal(r.action.detail,"recorded");
    assert.equal(r.action.from,"2025-12-20");
    assert.equal(r.action.to,r.action.from);
  }
  for(const date of ["31/02/2025","02/11/2030","01/02/2025 al 15/03/2025","ayer y 20/12/2025"]){
    assert.equal(step("Ingresos registrados el "+date,null,100,owner).action,undefined);
  }
  assert.equal(step("Gastos del 20/12/2025",null,100,access({role:"cashier",grantId:"g",canShift:true})).action,undefined);
});
