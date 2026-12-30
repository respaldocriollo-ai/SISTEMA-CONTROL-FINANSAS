import {guideTopic} from "./telegram-guides.ts";
import {datedInquiry,inquiry,type Direction,understand,words} from "./telegram-intent.ts";
import {selectedButton,shortcut,type MenuItem} from "./telegram-keyboard.ts";
import { currencyDigits } from "../currency.ts";
import { paymentLines, type paymentMethods } from "../domain/payment-splits.ts";

// No HTTP, ambient clock, database, credentials or side effects. Inputs other than update
// are supplied by a trusted adapter, never reconstructed from a message or callback.
type Language = "es" | "en";
type Method = Exclude<typeof paymentMethods[number], "card">;
type Alias = { id:string; alias:string; name:string; archivedAt:number|null };
export type TelegramBook = Alias & {
  familyId:string; userId:string; currency:string; timeZone:string;
  role:"owner"|"administrator"|"reader"|"cashier"; grantId:string|null;
  canIncome?:boolean; canShift?:boolean; canExpense:boolean; canReport:boolean;
  accounts:readonly (Alias & {kind:"cash"|"expense"|"income"})[];
};
export interface TelegramLink {
  id:string; userId:string; chatId:number; linkedAt:number; expiresAt:number|null;
  revokedAt:number|null; scopeVersion:number; language:Language;
}
export interface TelegramContext {
  now:number; webhookVerified:boolean; link:TelegramLink|null; books:readonly TelegramBook[];
}
type Identity = Pick<TelegramLink,"userId"|"chatId"|"scopeVersion"> & {linkId:string};
type Envelope = Identity & {
  familyId:string; bookId:string; project:string; currency:string; timeZone:string;
  issuedAt:number; expiresAt:number; sourceUpdateId:number; idempotencyKey:string;
};
type Posting = Envelope & {
  kind:"expense"|"income"; grantId:string|null; account:string; category:string;
  projectAlias:string;accountAlias:string;categoryAlias:string;confirmAccount:boolean;
  body:{
    kind:"expense"|"income"; attendanceRecord?:boolean; effectiveDate:string; currency:string; amountMinor:string; note:string;
    cashAccountId:string; categoryAccountId:string;
    payments:{method:Method;accountId:string;amountMinor:string}[];
  };
};
type Draft = Omit<Posting,"kind"> & {kind:"draft"};
export type TelegramAction =
  | (Posting & {confirmationUpdateId:number})
  | (Envelope & {kind:"drawer";grantId:string|null;date:string})
  | (Envelope & {kind:"payments";own?:boolean;grantId?:string|null;accountId:string;accountAlias:string;date:string})
  | (Envelope & {kind:"summary";from:string;to:string;detail?:"both"|"recorded"|"rank";direction?:Direction;detailPage?:number});
export interface TelegramState {
  identity:Identity;
  lastMessageId:number;
  recent:readonly {updateId:number;expiresAt:number}[];
  draft?:Draft;
  prompt?:{path:string;expiresAt:number;method?:string;amount?:string};
  menu?:MenuItem[];
}
export interface TelegramStep {
  state:TelegramState|null;
  code:"ignored"|"duplicate"|"stale"|"busy"|"help"|"denied"|"invalid"|"list"|"draft"|"expired"|"cancelled"|"proposal";
  reply?:string;
  buttons?:string[];
  choices?:{kind:string;index:number;name:string}[];
  action?:TelegramAction;
}

const ttl = 300_000;
const day = 86_400_000;
const key = /^[a-zA-Z0-9_-]{1,128}$/;
const alias = /^[a-z0-9_-]{1,32}$/;
const methods = new Map<string,Method>([
  ["efectivo","cash"],["cash","cash"],["transferencia","transfer"],["transfer","transfer"],
  ["deposito","deposit"],["depósito","deposit"],["deposit","deposit"],["credito","credit_card"],
  ["crédito","credit_card"],["credit_card","credit_card"],["debito","debit_card"],["débito","debit_card"],
  ["debit_card","debit_card"],["otro","other"],["other","other"],
]);
const labels = {
  es:{
    help:"/proyectos [página]",
    expenses:"/cuentas proyecto [página]\n/rubros proyecto [página]\n/gasto proyecto cuenta rubro importe método [nota]\nMétodos: efectivo, transferencia, depósito, crédito, débito, otro\n/confirmar número · /cancelar",
    payments:"/pagos proyecto cuenta hoy|AAAA-MM-DD",
    flowNet:"Flujo neto",paymentTitle:"Flujo por método",credit:"Entradas",debit:"Salidas",card:"Tarjeta sin tipo",unspecified:"Sin método",
    excluded:"Incluye financiación. Excluye traslados internos.",limit:"Demasiados movimientos. Consulta el informe en la web.",
    reports:"/resumen proyecto hoy|semana|mes\n/resumen proyecto AAAA-MM-DD AAAA-MM-DD",
    invalid:"Revisa el comando. Consulta /ayuda.", denied:"Operación no disponible para este acceso.",
    expired:"El borrador caducó o dejó de ser válido. Crea otro con /gasto.", cancelled:"Borrador descartado.",
    draft:"Gasto pendiente de confirmación", confirm:"/confirmar", cancel:"/cancelar",
    project:"Proyecto",account:"Caja",category:"Rubro",date:"Fecha",method:"Método",amount:"Salida de dinero",note:"Nota",
    review:"Comprueba la caja y el importe. Todavía no se ha registrado el gasto.",
    confirmBox:"Si gestionas varias cajas como asistente, incluye el alias de caja al confirmar.",
    wrongBox:"No se registró el gasto. Revisa la caja y copia la confirmación completa del borrador o usa /cancelar.",
    web:"Usa la web para cobros, atenciones y pagos mixtos. No incluyas datos personales.",
    mixed:"No se creó el borrador. El chat admite un solo método por gasto. Registra pagos mixtos en la web.",
    privateNote:"No se creó el borrador. Omite la nota o usa solo un concepto general sin datos personales ni de salud.",
    empty:"Sin opciones disponibles.", more:"Más", income:"Ingresos", expense:"Gastos", net:"Resultado",
    cash:"Efectivo", transfer:"Transferencia", deposit:"Depósito", credit_card:"Crédito", debit_card:"Débito", other:"Otro",
  },
  en:{
    help:"/projects [page]",
    expenses:"/accounts project [page]\n/categories project [page]\n/expense project account category amount method [note]\nMethods: cash, transfer, deposit, credit_card, debit_card, other\n/confirm number · /cancel",
    payments:"/payments project account today|YYYY-MM-DD",
    flowNet:"Net flow",paymentTitle:"Cash flow by method",credit:"Inflows",debit:"Outflows",card:"Card (unspecified)",unspecified:"No method",
    excluded:"Includes financing. Excludes internal transfers.",limit:"Too many transactions. Check the report on the web.",
    reports:"/summary project today|week|month\n/summary project YYYY-MM-DD YYYY-MM-DD",
    invalid:"Check the command. See /help.", denied:"Operation unavailable for this access.",
    expired:"Draft expired or no longer valid. Create another with /expense.", cancelled:"Draft discarded.",
    draft:"Expense awaiting confirmation", confirm:"/confirm", cancel:"/cancel",
    project:"Project",account:"Cash account",category:"Category",date:"Date",method:"Method",amount:"Money out",note:"Note",
    review:"Check the cash account and amount. No expense has been recorded yet.",
    confirmBox:"Cashiers handling multiple accounts must include the cash account alias when confirming.",
    wrongBox:"No expense recorded. Check the account and copy the full confirmation from the draft or use /cancel.",
    web:"Use the web app for collections, appointments and split payments. Leave out personal details.",
    mixed:"No draft created. Chat supports one payment method per expense. Use the web app for split payments.",
    privateNote:"No draft created. Omit the note or use a general description without personal or health details.",
    empty:"No options available.", more:"More", income:"Income", expense:"Expenses", net:"Net",
    cash:"Cash", transfer:"Transfer", deposit:"Deposit", credit_card:"Credit card", debit_card:"Debit card", other:"Other",
  },
};

function active({now,link}:TelegramContext): TelegramLink|null {
  return link && link.revokedAt===null && /^[\w-]{1,64}$/.test(link.id) && key.test(link.userId)
    && Number.isSafeInteger(link.chatId) && link.chatId>0
    && Number.isSafeInteger(link.scopeVersion) && link.scopeVersion>=0
    && Number.isSafeInteger(now) && now>0 && now<=8_640_000_000_000_000
    && Number.isSafeInteger(link.linkedAt) && link.linkedAt<=now
    && (link.expiresAt===null || (Number.isSafeInteger(link.expiresAt) && link.expiresAt>now))
    && (link.language==="es" || link.language==="en") ? link : null;
}

function same(identity:Identity,link:TelegramLink) {
  return identity.linkId===link.id && identity.chatId===link.chatId &&
    identity.userId===link.userId && identity.scopeVersion===link.scopeVersion;
}

function record(input:unknown):input is Record<string,unknown> {
  return !!input && typeof input==="object" && !Array.isArray(input);
}

function positive(value:unknown):value is number {
  return typeof value==="number" && Number.isSafeInteger(value) && value>0;
}

function privateText(update:unknown,link:TelegramLink) {
  if (!record(update) || !positive(update.update_id) || !record(update.message)) return;
  const m = update.message;
  if (!record(m.chat) || m.chat.type!=="private" || m.chat.id!==link.chatId ||
      !record(m.from) || m.from.id!==link.chatId || m.from.is_bot!==false ||
      !positive(m.message_id) || !positive(m.date) || typeof m.text!=="string" || m.text.length>1024 ||
      /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(m.text) ||
      ["forward_origin","forward_date","sender_chat","via_bot","edit_date","business_connection_id"].some(k=>k in m)) return;
  return {id:update.update_id,messageId:m.message_id,sentAt:m.date*1000,text:m.text.trim()};
}

function visible(item:Alias) {
  return item.archivedAt===null && key.test(item.id) && alias.test(item.alias) &&
    typeof item.name==="string" && item.name.length>0 && item.name.length<=160 &&
    !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(item.name);
}
function writer(book:TelegramBook) {
  return (book.role==="cashier" ? !!book.grantId && key.test(book.grantId)
    : book.role==="owner" || book.role==="administrator");
}
function expenseAllowed(book:TelegramBook) { return book.canExpense===true && writer(book); }
function incomeAllowed(book:TelegramBook) { return book.canIncome===true && writer(book); }
function shiftAllowed(book:TelegramBook) { return book.canShift===true && writer(book); }
function reportAllowed(book:TelegramBook) {
  return book.canReport===true && ["owner","administrator","reader"].includes(book.role);
}
// Account discovery and reporting are separate opt-ins. Never broaden either one.
function paymentsAllowed(book:TelegramBook) {
  return expenseAllowed(book) && reportAllowed(book);
}
function detailAllowed(book:TelegramBook,direction:Direction|undefined) {
  return reportAllowed(book) && (direction==="income"?incomeAllowed(book):direction==="expense"&&expenseAllowed(book));
}
function projects(ctx:TelegramContext,link:TelegramLink) {
  return ctx.books.filter(book=>book.userId===link.userId && visible(book) && key.test(book.familyId)
    && currencyDigits(book.currency)!==undefined && (expenseAllowed(book) || reportAllowed(book) || incomeAllowed(book) || shiftAllowed(book)));
}
function unique<T>(items:readonly T[],test:(item:T)=>boolean) {
  const matches = items.filter(test);
  return matches.length===1 ? matches[0] : undefined;
}

function civilDate(book:TelegramBook,time:number) {
  try {
    return new Intl.DateTimeFormat("sv-SE",{timeZone:book.timeZone,year:"numeric",month:"2-digit",day:"2-digit"}).format(time);
  } catch { return ""; }
}
function validDate(date:string) {
  return /^[1-9]\d{3}-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0,10)===date;
}
function range(args:string[],today:string) {
  if (args.length===1) {
    const period = args[0].toLowerCase();
    if (period==="hoy" || period==="today") return {from:today,to:today};
    const date=(ms:number)=>new Date(ms).toISOString().slice(0,10);
    if(period==="ayer" || period==="yesterday"){
      const yesterday=date(Date.parse(today)-day);
      return {from:yesterday,to:yesterday};
    }
    if(period==="lastmonth"){
      const last=date(Date.parse(today.slice(0,8)+"01")-day);
      return {from:last.slice(0,8)+"01",to:last};
    }
    if(period==="lastweek"){
      const end=Date.parse(today)-((new Date(today).getUTCDay()+6)%7+1)*day;
      return {from:date(end-6*day),to:date(end)};
    }
    if (period==="mes" || period==="month") return {from:today.slice(0,8)+"01",to:today};
    if (period==="semana" || period==="week") {
      const start = Date.parse(today)-(new Date(today).getUTCDay()+6)%7*day;
      return {from:new Date(start).toISOString().slice(0,10),to:today};
    }
  }
  const [from,to] = args;
  if (args.length===2 && validDate(from) && validDate(to) && from<=to && to<=today &&
      Date.parse(to)-Date.parse(from)<366*day) return {from,to};
}
function parseAmount(text:string,currency:string) {
  const match = /^(\d{1,13})(?:[.,](\d{1,4}))?$/.exec(text);
  const digits = currencyDigits(currency);
  if (!match || digits===undefined || (match[2]?.length ?? 0)>digits) return;
  const n = BigInt(match[1]+(match[2] ?? "").padEnd(digits,"0"));
  if (n>0n && n<=1_000_000_000_000n) return String(n);
}
function multipleCashDesks(book:TelegramBook) {
  return book.role==="cashier" && book.accounts.filter(a=>a.kind==="cash" && visible(a)).length>1;
}

// The journal's Telegram entry point allows one payment. Never silently
// interpret a second payment as a free-text expense note.
function mixedPayment(method:string,note:string) {
  if(/^(?:mixt[oa]|mixed|split)$/.test(method) || /[+=/:]/.test(method))return true;
  if(!note)return false;
  const words=note.toLowerCase().split(/[^\p{L}_]+/u).filter(Boolean);
  if(words.some(token=>["mixto","mixta","split","mixed"].includes(token)))return true;
  const hasMethod=words.some(token=>methods.has(token) || token==="tarjeta" || token==="card");
  return /^[+=/:]/.test(note) || /^\d+[.,]?\d* *[+/]/.test(note) ||
    (hasMethod && (/\d|[+=/]/.test(note) || words.length===1 || /^(?:y|and|más|plus) /i.test(note)));
}

// A guardrail, not a general detector of sensitive data. Rejections never echo
// the note or keep it in the draft or idempotency receipt.
function unsafeNote(note:string) {
  return /@|https?:\/\/|(?:\d[ .()-]*){8}|\b(?:paciente|pacientes|patient|patients|diagn[oó]stico|diagnosis|c[eé]dula|pasaporte|passport|historia cl[ií]nica|medical record|contrase[nñ]a|password|cvv)\b/i.test(note);
}

export function display(text:string,currency:string,language:Language) {
  const digits = currencyDigits(currency)!;
  const raw = text.replace(/^-/,"").padStart(digits+1,"0");
  const fraction = digits ? (language==="es" ? "," : ".")+raw.slice(-digits) : "";
  return (text.startsWith("-") ? "-" : "")+(digits ? raw.slice(0,-digits) : raw)+fraction+" "+currency;
}
function actionKey(link:TelegramLink,source:number,kind:TelegramAction["kind"]) {
  return "tg_"+link.id+"_"+source+"_"+kind;
}

// Call again before consuming an action from a durable outbox. No decision here
// replaces the permission check in the same transaction as the journal write.
export function telegramActionAllowed(ctx:TelegramContext,action:TelegramAction):boolean {
  const link = active(ctx);
  if (!link || !same(action,link) || action.expiresAt<=ctx.now || action.issuedAt>ctx.now ||
      action.issuedAt<link.linkedAt || action.expiresAt>action.issuedAt+ttl ||
      action.idempotencyKey!==actionKey(link,action.sourceUpdateId,action.kind)) return false;
  const book = unique(projects(ctx,link),b=>b.familyId===action.familyId && b.id===action.bookId);
  if (!book || book.currency!==action.currency || (action.kind==="payments"?book.alias:book.name)!==action.project || book.timeZone!==action.timeZone) return false;
  const today = civilDate(book,ctx.now);
  if (!validDate(today)) return false;
  if (action.kind==="drawer")return shiftAllowed(book) && book.grantId===action.grantId && today===action.date;
  if (action.kind==="summary") return reportAllowed(book) && !!range([action.from,action.to],today) &&
    (action.detail===undefined || (detailAllowed(book,action.direction) &&
      (action.detail==="both" || action.detail==="rank" || (action.detail==="recorded" && action.from===action.to)) &&
      Number.isInteger(action.detailPage) && action.detailPage!>=0 && action.detailPage!<125));
  if (action.kind==="payments") {
    const account=unique(book.accounts,a=>a.kind==="cash" && visible(a) && a.alias===action.accountAlias);
    return ctx.webhookVerified && (action.own ? shiftAllowed(book) && book.grantId===action.grantId && action.date===today : paymentsAllowed(book)) && validDate(action.date) && action.date<=today &&
      !!account && account.id===action.accountId;
  }
  const entry = action.body;
  const permitted = (kind:"cash"|"expense"|"income",id:string,name:string,selected:string)=>{
    const item=unique(book.accounts,a=>a.kind===kind && visible(a) && a.alias===selected);
    return item?.id===id && item.name===name;
  };
  return (action.kind==="income" ? incomeAllowed(book) : expenseAllowed(book)) && book.grantId===action.grantId && entry.effectiveDate===today &&
    entry.currency===book.currency && entry.kind===action.kind && entry.cashAccountId!==entry.categoryAccountId &&
    book.alias===action.projectAlias && multipleCashDesks(book)===action.confirmAccount &&
    permitted("cash",entry.cashAccountId,action.account,action.accountAlias) &&
    permitted(entry.kind,entry.categoryAccountId,action.category,action.categoryAlias) &&
    (entry.kind==="income" ? entry.note==="" && entry.payments.every(p=>p.accountId===entry.cashAccountId && [...methods.values()].includes(p.method)) :
      entry.payments.length===1 && !entry.attendanceRecord) && !!paymentLines(entry.payments,entry.cashAccountId,entry.amountMinor);
}

/** Only authenticated, server-side summary results associated with this exact query are accepted. */
export function telegramSummaryReply(ctx:TelegramContext,action:TelegramAction,answer:unknown):string|undefined {
  if (action.kind!=="summary" || action.detail || !telegramActionAllowed(ctx,action) || !record(answer) ||
      answer.idempotencyKey!==action.idempotencyKey || answer.bookId!==action.bookId ||
      answer.familyId!==action.familyId || answer.currency!==action.currency ||
      answer.from!==action.from || answer.to!==action.to) return;
  const {incomeMinor,expenseMinor,netMinor} = answer;
  const minor = (v:unknown):v is string=>typeof v==="string" && /^-?\d{1,30}$/.test(v);
  if (!minor(incomeMinor) || !minor(expenseMinor) || !minor(netMinor) ||
      BigInt(incomeMinor)-BigInt(expenseMinor)!==BigInt(netMinor)) return;
  const lang = ctx.link!.language, w = labels[lang];
  const amount = (s:string)=>display(s,action.currency,lang);
  const warning=BigInt(netMinor)<0n ? (lang==="es"?"Aviso · Los gastos superan los ingresos del período.":"Warning · Expenses exceed income for this period.") : "";
  return [action.project,action.from+" – "+action.to,w.income+" · "+amount(incomeMinor),
    w.expense+" · "+amount(expenseMinor),w.net+" · "+amount(netMinor),warning].filter(Boolean).join("\n");
}

const paymentLabels=["cash","transfer","deposit","credit_card","debit_card","card","other","unspecified"] as const;
export function telegramPaymentsReply(ctx:TelegramContext,action:TelegramAction,answer:unknown):string|undefined {
  if (action.kind!=="payments" || !telegramActionAllowed(ctx,action) || !record(answer) ||
      answer.accountId!==action.accountId || answer.bookId!==action.bookId || answer.familyId!==action.familyId ||
      answer.currency!==action.currency || answer.date!==action.date || answer.idempotencyKey!==action.idempotencyKey ||
      !Array.isArray(answer.lines) || answer.lines.length>paymentLabels.length) return;
  const lang=ctx.link!.language,w=labels[lang];
  if (answer.overflow===true) return w.limit;
  if (answer.overflow!==false) return;
  if (action.own && (!Number.isSafeInteger(answer.visits) || answer.own!==true)) return;
  const desk=action.own ? ctx.books.find(b=>b.id===action.bookId && b.familyId===action.familyId)?.accounts.find(a=>a.id===action.accountId)?.name : "";
  const rows=action.own ? [action.project+" / "+action.accountAlias+" · "+desk,action.date,
    (lang==="es"?"Mis atenciones vigentes · ":"My active visits · ")+answer.visits,
    lang==="es"?"Solo mis registros vigentes. Sin apertura, financiación ni traslados.":"Only my active entries. Excludes opening, financing and transfers."] : [w.paymentTitle+" · "+action.project+" / "+action.accountAlias,action.date,w.excluded];
  if(action.own && typeof answer.latestMinor==="string" && /^-?\d{1,13}$/.test(answer.latestMinor)){
    rows.push((lang==="es"?"Último movimiento vigente en esta caja":"Last active movement in this account")+" · "+display(answer.latestMinor,action.currency,lang));
  }
  const seen=new Set<string>();
  let incoming=0n,outgoing=0n;
  const amount=(n:bigint)=>display(String(n),action.currency,lang);
  for(const line of answer.lines){
    if(!record(line) || typeof line.method!=="string" || seen.has(line.method) ||
        typeof line.inMinor!=="string" || !/^\d{1,18}$/.test(line.inMinor) ||
        typeof line.outMinor!=="string" || !/^\d{1,18}$/.test(line.outMinor)) return;
    const method=paymentLabels.find(key=>key===line.method);
    if(!method) return;
    seen.add(method);
    const plus=BigInt(line.inMinor),minus=BigInt(line.outMinor);
    incoming+=plus;
    outgoing+=minus;
    if(action.own && method==="cash") rows.push((lang==="es"?"Cambio en efectivo":"Cash change")+" · "+amount(plus-minus));
    if(method==="unspecified") rows.push(lang==="es"?"Aviso · Hay movimientos sin método.":"Warning · Missing payment method.");
    rows.push(w[method]+" · "+w.credit+": "+amount(plus)+" · "+w.debit+": "+amount(minus));
  }
  if(action.own && !seen.has("cash"))rows.push((lang==="es"?"Cambio en efectivo":"Cash change")+" · "+amount(0n));
  rows.push(w.credit+" · "+amount(incoming),w.debit+" · "+amount(outgoing),w.flowNet+" · "+amount(incoming-outgoing));
  if(action.own)rows.push(lang==="es"?"Solo tus registros. Para ver el cajón completo, abre Recepción.":"Only your entries. See Reception for shared cash.");
  return rows.join("\n");
}

/** A deterministic transition for a single linked chat. Persist state and the proposal atomically. */
export function telegramStep(ctx:TelegramContext,previous:TelegramState|null,update:unknown):TelegramStep {
  if (ctx.webhookVerified!==true) return {state:previous,code:"ignored"};
  const link = active(ctx);
  if (!link) return {state:null,code:"ignored"};
  const input = privateText(update,link);
  if (!input) return {state:previous,code:"ignored"};

  const identity = {linkId:link.id,userId:link.userId,chatId:link.chatId,scopeVersion:link.scopeVersion};
  const current = previous && previous.identity.linkId===link.id && previous.identity.userId===link.userId &&
    previous.identity.chatId===link.chatId ? previous : null;
  const recent = current?.recent.filter(row=>row.expiresAt>ctx.now) ?? [];
  const state:TelegramState = {identity,lastMessageId:current?.lastMessageId ?? 0,recent};
  if (current?.draft && same(current.draft,link) && current.draft.expiresAt>ctx.now) state.draft = current.draft;
  if (recent.some(row=>row.updateId===input.id)) return {state,code:"duplicate"};
  if (input.sentAt<link.linkedAt || input.sentAt>ctx.now || input.sentAt+ttl<=ctx.now ||
      input.messageId<=state.lastMessageId) return {state,code:"stale"};
  if (recent.length>=128) return {state,code:"busy"};
  const expiresAt = Math.min(input.sentAt+ttl,link.expiresAt ?? Infinity);
  state.lastMessageId = input.messageId;
  state.recent = [...recent,{updateId:input.id,expiresAt}];

  const lang = link.language;
  const w = labels[lang];
  const es=lang==="es";
  const books = projects(ctx,link);
  const prompt=current?.identity.scopeVersion===link.scopeVersion && current.prompt && current.prompt.expiresAt>ctx.now ? current.prompt : undefined;
  const selected=current && same(current.identity,link) && !/^(?:hola|menú|menu|ayuda|help|hello)$/i.test(input.text) ? selectedButton(current.menu,input.text) : undefined;
  const raw=shortcut(input.text)??selected??input.text;
  const pay=words(raw).replace(/^(?:con |por |en |by |with )/,"").replace(/^tarjeta (?:de )?/,"");
  const methodNames=es?["Efectivo","Transferencia","Depósito","Crédito","Débito","Otro"]:["Cash","Transfer","Deposit","Credit card","Debit card","Other"];
  const chosen=methodNames.find(name=>words(name)===pay);
  const mixed=pay==="pago mixto" || pay==="split payment";
  const methodTokenInput=chosen?.toLowerCase().replace(" ","_");
  const simpleAmount=/^(?:(?:son|fueron|por|total) +)?(\d{1,13}(?:[.,]\d{1,4})?)$/i.exec(raw)?.[1];
  if(prompt && !raw.startsWith("/") && ((chosen && !prompt.amount) || mixed || (simpleAmount && !prompt.method))){
    const [kind,space,desk,item]=prompt.path.split(" ");
    const income=!["/gasto","/expense"].includes(kind);
    const b=unique(books,b=>b.alias===space && (income?incomeAllowed(b):expenseAllowed(b)));
    if(!b || !b.accounts.some(a=>visible(a) && a.alias===desk && a.kind==="cash") ||
      !b.accounts.some(a=>visible(a) && a.alias===item && a.kind===(income?"income":"expense")) || (mixed && !income))
      return {state,code:"denied",reply:w.denied};
    if(simpleAmount){
      const valid=parseAmount(simpleAmount,b.currency);
      state.prompt={path:prompt.path,expiresAt:prompt.expiresAt,amount:valid?simpleAmount:undefined};
      return {state,code:"list",buttons:[...methodNames,w.cancel],reply:valid?
        display(valid,b.currency,lang)+(es?" · Elige el método de pago.":" · Choose the payment method."):
        (es?"Escribe un importe válido mayor que cero.":"Enter a valid positive amount.")};
    }
    state.prompt={path:prompt.path,expiresAt:prompt.expiresAt,method:methodTokenInput};
    return {state,code:"list",buttons:[w.cancel],reply:mixed?
      (es?"Escribe total y partes. Ejemplo 35 efectivo 15 transferencia 20.":"Enter the total and parts. Example 35 cash 15 transfer 20."):
      chosen+" · "+b.currency+"\n"+(es?"¿Cuánto? Escribe solo el importe, por ejemplo 30 o 30,50.":"How much? Enter just the amount, e.g. 30 or 30.50.")};
  }
  const amountInput=prompt?.amount && methodTokenInput ? prompt.amount+" "+methodTokenInput :
    simpleAmount && prompt?.method ? simpleAmount+" "+prompt.method : raw;
  const text=prompt && /^\d/.test(amountInput) ? prompt.path+" "+amountInput : raw;
  const page=/^\/(?:mas|more) ([1-9]\d?) (\/(?:recepcion|drawer|detalle|registrados|egresos|anotados|ranking|principales|ingreso|income|visit|atenci[oó]n|expense|gasto|pagos|payments|summary|resumen|turno|shift)(?: [a-z0-9_-]{1,32}){0,2})$/.exec(text);
  const [verb,...args] = (page?.[2]??text).split(/ +/);
  let command = verb.toLowerCase();
  const reject = (code:"invalid"|"denied"|"expired"):TelegramStep=>{
    if(prompt && code==="invalid" && /^\d/.test(raw)){
      state.prompt=prompt;
      return {state,code,buttons:[w.cancel],reply:es?"Revisa el importe y el método. Usa un valor mayor que cero y vuelve a intentarlo.":"Check amount and method. Try a positive amount."};
    }
    return {state,code,reply:w[code]};
  };
  const details={
    "/detalle":["income","both"],"/registrados":["income","recorded"],"/ranking":["income","rank"],
    "/egresos":["expense","both"],"/anotados":["expense","recorded"],"/principales":["expense","rank"]
  } as const;
  const proposal = (action:TelegramAction):TelegramStep=>{
    if(action.kind==="summary"){
      const book=books.find(b=>b.familyId===action.familyId && b.id===action.bookId);
      if(book){
        const menu:MenuItem[]=[];
        const add=(name:string,verb:string,more=false)=>{
          const path=[verb,action.from,book.alias,action.to].join(" ");
          menu.push({name,label:name,command:more?path+" "+(action.detailPage!+1):path});
        };
        const hasIncome=detailAllowed(book,"income"),hasExpense=detailAllowed(book,"expense");
        if(action.detail){
          const verb=Object.keys(details).find(v=>{
            const [d,m]=details[v as keyof typeof details];
            return d===action.direction && m===action.detail;
          })!;
          add(es?"Ver desglose":"View breakdown",verb);
          add(action.direction==="expense"?(es?"Ver más gastos":"More expenses"):(es?"Ver más ingresos":"More income"),verb,true);
        }else{
          if(hasIncome||hasExpense)add(es?"Ver desglose":"View breakdown",hasIncome?"/detalle":"/egresos");
          if(hasExpense&&hasIncome)add(es?"Desglosar gastos":"Expense breakdown","/egresos");
        }
        if(menu.length)state.menu=menu;
      }
    }
    return {state,code:"proposal",action};
  };

  const quick=/^(?:gast[eé]|spent) (\d+(?:[.,]\d+)?) (?:en|on) (.{1,70}) (?:con|en|by) ([\p{L}_]+)$/iu.exec(text);
  // A single named category and desk must match in exactly one authorized space.
  // Never treat an unrecognized category or patient name as a journal note.
  const collection=/^(atenci[oó]n|ingreso|visit|income) (.{1,70}?) (?:en|at) (.{1,70}?) (?:por|for) (\d+(?:[.,]\d+)?) ([\p{L}_]+)$/iu.exec(text);
  if(collection){
    delete state.draft;
    const [,type,label,desk,amount,method]=collection;
    const matches=books.filter(incomeAllowed).map(b=>{
      const match=(kind:"cash"|"income",name:string)=>unique(b.accounts,a=>visible(a) && a.kind===kind &&
        [a.alias,a.name.toLowerCase()].includes(name.toLowerCase()));
      return {b,cash:match("cash",desk),category:match("income",label)};
    }).filter(item=>item.cash && item.category);
    const [selected]=matches;
    if(matches.length!==1 || !selected.cash || !selected.category || !methods.has(method.toLowerCase()))
      return {state,code:"invalid",reply:es?"Vuelve al menú y elige Registrar atención o Registrar venta o ingreso. No escribas datos personales.":"Choose account and category with /visit or /income. Avoid personal data."};
    command=/^(visit|atenci[oó]n)$/i.test(type)?(es?"/atencion":"/visit"):(es?"/ingreso":"/income");
    args.splice(0,args.length,selected.b.alias,selected.cash.alias,selected.category.alias,amount,method);
  }
  const natural=!text.startsWith("/") && !collection && !quick;
  const {intent,period}=natural ? understand(text) : {intent:"unknown" as const,period:undefined};
  if(natural){
    const phrase=words(text);
    const drawer=books;
    const mine=/\b(ya (?:abri|cerre)|mis (?:aperturas|cierres|entregas|fondos)|con cuanto (?:abri|cerre)|cuanto (?:deje|entregue)|mi (?:apertura|cierre|recepcion)|mi historial de caja|my drawer|my handovers)\b/.test(phrase);
    if(mine && books.some(shiftAllowed) && !/\b(ayer|semana|mes|yesterday|month|week)\b/.test(phrase)){
      const spaces=books.filter(shiftAllowed);
      const choices=spaces.slice(0,12).map((b,i)=>({kind:es?"Espacio":"Workspace",index:i+1,name:b.name}));
      return {state,code:"list",choices,reply:es?"Elige el espacio para consultar tus movimientos de recepción de hoy.":"Choose a workspace for your drawer events today.",
        buttons:[...spaces.slice(0,12).map(b=>"/recepcion "+b.alias),...(spaces.length>12?["/mas 1 /recepcion"]:[]),w.cancel]};
    }
    if(/^(?:(?:ver|mostrar|show) )?(?:graficas?|graficos?|charts?)$/.test(phrase)){
      const buttons:string[]=[];
      for(const direction of ["expense","income"] as const){
        if(!books.some(b=>detailAllowed(b,direction)))continue;
        const topic=direction==="expense"?(es?"Gastos":"Expenses"):(es?"Ingresos":"Income");
        for(const period of es?["este mes","esta semana","hoy"]:["this month","this week","today"])
          buttons.push(topic+(es?" por rubro ":" by category ")+period);
      }
      if(buttons.length)return {state,code:"list",buttons,reply:es?
        "📊 Elige qué comparar. Verás los importes por rubro en este chat. Para explorar los movimientos abre Menú → Gráficas en Finansas.":
        "📊 Choose a comparison. See totals by category in this chat. Explore entries under Menu → Charts in Finansas."};
      return {state,code:"denied",buttons:[es?"/ayuda":"/help"],reply:es?
        "No tienes gráficas habilitadas en este chat. Revisa los permisos de Mi Telegram.":
        "Charts are not enabled in this chat. Check My Telegram permissions."};
    }
    const guide=guideTopic(phrase,es);
    const menu=/^(?:guia de caja|guia de recepcion|caja|recepcion|ayuda de caja|drawer guide|reception|cash desk)$/.test(phrase);
    const math=/^(?:conte|contado|tengo|counted) (\d+(?:[.,]\d{1,4})?) (?:y |and )?(?:dejo|dejar|quiero dejar|leave) (\d+(?:[.,]\d{1,4})?)$/i.exec(text.normalize("NFD").replace(/\p{M}/gu,""));
    if(drawer.length && (guide||menu||math)){
      const drawerGuide=menu||math||/\b(caja|efectivo|cambio|turno|fondo|cierre|dinero|entrega|suelto|recepcion|drawer|cash|float|waived|control|cortesia|sin costo|gratis|mixto|reprogramar|free visit|visit codes|split payment|handoff)\b/.test(phrase);
      if(guide&&!drawerGuide)return {state,code:"list",reply:guide,buttons:[es?"/ayuda":"/help"]};
      const buttons=es?["Abrir caja","Cerrar caja","Entregar dinero","Recibir turno"]:["Open drawer","Close drawer","Hand over cash","Take over shift"];
      if(!drawer.some(writer))buttons.length=0;
      if(books.some(shiftAllowed))buttons.unshift(es?"/turno":"/shift",es?"/recepcion":"/drawer");
      if(books.some(incomeAllowed))buttons.push(es?"/atencion":"/visit",...(es?["Sin costo","Pago mixto","Cambio pendiente","Reprogramar"]:["Free visit","Split payment","Change owed","Reschedule"]));
      if(books.some(expenseAllowed))buttons.push(es?"Gasto general":"General expense",es?"/gasto":"/expense");
      if(math){
        const currencies=new Set(drawer.map(b=>b.currency));
        const currency=drawer[0].currency;
        const value=(v:string)=>/^0+(?:[.,]0+)?$/.test(v)?"0":parseAmount(v,currency);
        const count=value(math[1]),keep=value(math[2]);
        if(currencies.size!==1 || !count || !keep || BigInt(count)<BigInt(keep))return {state,code:"invalid",buttons,
          reply:es?"Revisa la moneda y los importes. El fondo no puede superar lo contado.":"Check currency and amounts. The float cannot exceed the count."};
        return {state,code:"list",buttons,reply:(es?"Para entregar · ":"To hand over · ")+display(String(BigInt(count)-BigInt(keep)),currency,lang)+
          (es?"\nSolo cálculo. Confirma el cierre en Registros → Recepción.":"\nCalculation only. Confirm closing under Records → Reception.")};
      }
      return {state,code:"list",buttons,reply:guide??(es?
        "Guía de caja · Elige una tarea. Mi turno muestra tus movimientos. Las aperturas, entregas y cierres se confirman en Finansas.":
        "Drawer guide · Choose a task. My shift shows your own entries. Confirm opening, handovers and closing in Finansas.")};
    }
  }
  const greeting=intent==="menu";
  const wantsReport=intent==="summary";
  const guide=natural && intent==="help";
  if(natural && prompt && ["unknown","help","menu"].includes(intent))state.prompt=prompt;
  const dated=natural?datedInquiry(text):undefined;
  if(dated===null || (dated && !validDate(dated.period)))return {state,code:"invalid",buttons:[es?"/ayuda":"/help"],
    reply:es?"Prueba una sola fecha válida. Por ejemplo, «Ingresos registrados el 20/12/2025».":"Use a single date, for example “Income recorded 2025-12-20”."};
  const question=dated??(natural ? inquiry(text) : undefined);
  const namedBook=(s:string)=>{
    const candidates=books.filter(b=>reportAllowed(b) && [b.alias,b.name].some(label=>{
      const name=words(label);
      return !!name && (" "+s+" ").includes(" "+name+" ");
    }));
    if(candidates.length===1)return candidates[0];
    if(!/\b(cuenta|espacio|proyecto|caja|workspace|account|project|register)\b/.test(s))return unique(books,reportAllowed);
  };
  const last=current && same(current.identity,link)?current.menu?.find(m=>m.label===(es?"Ver desglose":"View breakdown"))?.command.split(" "):undefined;
  const followUp=natural&&last&&period&&/^(?:y |para |what about )?(?:hoy|ayer|esta semana|este mes|la semana pasada|semana pasada|el mes pasado|mes pasado|today|yesterday|this week|this month|last week|last month)$/.test(words(text));
  if(natural && !books.some(reportAllowed) && books.some(shiftAllowed) &&
      (wantsReport||question||intent==="shift"||intent==="payments"||/\b(cuanto cobre|cuanto llevo en efectivo|cuanto me pagaron|cuanto he cobrado|cuantas hice)\b/.test(words(text)))){
    if((period && period!=="today") || (question && question.period!=="today") ||
       /\b(ayer|semana|mes|antes|yesterday|week|month)\b/.test(words(text)))
      return {state,code:"list",buttons:[es?"/turno":"/shift"],reply:es?
        "Mi turno solo muestra tus registros de hoy. Para otras fechas abre Reportes de cortes por caja en Finansas.":
        "My shift only shows your entries today. For other dates open cash close reports in Finansas."};
    return {state,code:"list",buttons:[es?"/turno":"/shift",es?"Guía de caja":"Drawer guide"],reply:es?
      "Mi turno muestra solo tus cobros, gastos y atenciones de hoy por caja. Para el saldo físico revisa Recepción.":
      "My shift shows your own receipts, expenses and visits today by account. Check Reception for physical cash."};
  }
  if(natural && !books.some(reportAllowed) && question){
    return {state,code:"denied",buttons:[es?"/ayuda":"/help"],reply:es?
      "Tu acceso no permite este detalle. Revisa las opciones en Mi Telegram.":"This detail is not available. Check My Telegram."};
  }
  if(followUp){
    command=last[0];
    if(period!=="today"&&period!=="yesterday"){
      if(command==="/registrados")command="/detalle";
      if(command==="/anotados")command="/egresos";
    }
    args.splice(0,args.length,period!,last[2]);
  }else if(question && books.some(reportAllowed)){
    const typed=words(text);
    const contextual=!dated && last && !/\b(hoy|ayer|semana|mes|week|month|today|yesterday|cuenta|espacio|proyecto)\b/.test(typed) &&
      /^(?:y |el |ver |dame |muestrame )?(?:desglose|detalle|los gastos|los ingresos|por rubro|de que eran|de donde salieron)\b/.test(typed);
    const b=namedBook(typed)??(contextual?unique(books,b=>b.alias===last[2]):undefined);
    const canDetail=(item:TelegramBook)=>detailAllowed(item,question.direction);
    if(!books.some(canDetail) || (b&&!canDetail(b)))return {state,code:"denied",
      reply:es?"El detalle no está habilitado para este acceso. Consulta el diario en Finansas o revisa Mi Telegram.":
        "Details unavailable. Check the Finansas journal or My Telegram."};
    command=question.direction==="income"?(question.view==="recorded"?"/registrados":question.view==="rank"?"/ranking":"/detalle"):
      question.view==="recorded"?"/anotados":question.view==="rank"?"/principales":"/egresos";
    if(contextual && b?.alias===last[2])args.splice(0,args.length,last[1],last[2],last[3]);
    else args.splice(0,args.length,question.period,...b?[b.alias]:[]);
  } else if(wantsReport && books.some(reportAllowed)){
    const b=namedBook(words(text));
    command=es?"/resumen":"/summary";
    args.length=0;
    if(b){
      args.push(b.alias);
      if(period)args.push(period);
    }
  } else if(natural){
    const options={
      income:["/ingreso","/income"],visit:["/atencion","/visit"],expense:["/gasto","/expense"],
      shift:["/turno","/shift"],payments:["/pagos","/payments"],projects:["/proyectos","/projects"]
    };
    if(Object.hasOwn(options,intent)){
      command=options[intent as keyof typeof options][es?0:1];
      args.length=0;
    }
  }
  if(quick){
    delete state.draft;
    const b=unique(books,expenseAllowed);
    const cash=b && unique(b.accounts,a=>a.kind==="cash" && visible(a));
    const category=b && unique(b.accounts,a=>a.kind==="expense" && visible(a) &&
      [a.alias,a.name.toLowerCase()].includes(quick[2].toLowerCase()));
    if(!b || !cash || !category || !methods.has(quick[3].toLowerCase()))
      return {state,code:"invalid",reply:es?"Vuelve al menú y selecciona Registrar compra o gasto. Distingue crédito y débito.":"Use /expense to choose workspace, account, category and method. Specify credit or debit."};
    command=es?"/gasto":"/expense";
    args.splice(0,args.length,b.alias,cash.alias,category.alias,quick[1],quick[3]);
  }
  const conversational=natural && !command.startsWith("/");
  if (conversational || ["/ayuda","/help","/start"].includes(command)) {
    const help=[w.help];
    if (books.some(expenseAllowed)) {
      help.push(w.expenses,es?"Gasto rápido · Gasté 5 en Taxi con efectivo":"Quick expense · Spent 5 on Taxi by cash");
      if(!books.some(incomeAllowed)) help.push(w.web);
      if(books.some(b=>expenseAllowed(b) && multipleCashDesks(b)))help.push(w.confirmBox);
    }
    if (books.some(reportAllowed)) help.push(w.reports);
    if (books.some(paymentsAllowed)) help.push(w.payments);
    const buttons=[es?"/proyectos":"/projects"];
    if(books.some(expenseAllowed)) buttons.push(es?"/gasto":"/expense");
    if(books.some(incomeAllowed)){
      buttons.push(es?"/atencion":"/visit",es?"/ingreso":"/income");
      help.push(es?"/atencion cuenta una visita. /ingreso solo registra el cobro. Sin datos personales.":"/visit counts one visit. /income records only the collection. No personal details.");
    }
    if(books.some(shiftAllowed)){
      buttons.push(es?"/turno":"/shift",es?"/recepcion":"/drawer",es?"Guía de caja":"Drawer guide");
      help.push(es?"/turno · Mis registros de hoy por caja":"/shift · My entries today by account");
    }
    if(books.some(reportAllowed))buttons.push(es?"/resumen":"/summary");
    if(books.some(b=>detailAllowed(b,"income")||detailAllowed(b,"expense")))buttons.push(es?"📊 Gráficas":"📊 Charts");
    if(!books.some(shiftAllowed)&&books.some(writer))buttons.push(es?"Guía de caja":"Drawer guide");
    if(books.some(b=>detailAllowed(b,"income")))buttons.push("/detalle","/registrados");
    if(books.some(b=>detailAllowed(b,"expense")))buttons.push("/egresos");
    if(books.some(paymentsAllowed))buttons.push(es?"/pagos":"/payments");
    if(!books.length) help.push(es?"Guarda los permisos del espacio en Mi Telegram.":"Save workspace permissions in My Telegram.");
    if(conversational){
      const message=wantsReport
        ? (es?"Tu acceso actual no permite consultar resúmenes.":"Summary access is not enabled for this chat.")
        : greeting ? (es?"¡Hola! ¿Qué quieres hacer?":"Hello! What would you like to do?")
        : guide ? (es?"Elige una tarea. Te guiaré paso a paso.":"Choose a task. I’ll guide you step by step.")
        : intent==="ambiguous" ? (es?"¿Qué quieres registrar primero?":"What would you like to record first?")
        : (es?"Necesito un poco más de información. Elige una opción o toca ayuda.":"I need a little more information. Choose an option or tap Help.");
      const next=books.length
        ? (es?"Toca una opción o cuéntame qué necesitas.":"Tap an option or tell me what you need.")
        : (es?"En Finansas abre Mi Telegram, elige el espacio y guarda los permisos disponibles.":"Open My Telegram in Finansas, choose the workspace and save available permissions.");
      const examples=guide?[
        ...(books.some(expenseAllowed)?[es?"«Hice una compra» para registrar un gasto.":"“I bought something” records an expense."]:[]),
        ...(books.some(incomeAllowed)?[es?"«Hice una venta» para un cobro. «Atendí a alguien» también cuenta una atención.":"“I made a sale” for income. “Record visit” also counts a visit."]:[]),
        ...(books.some(reportAllowed)?[es?"«¿Cuánto gasté esta semana?» para ver el resumen.":"“How much did I spend this week?” for a summary."]:[]),
        ...(books.some(b=>detailAllowed(b,"income"))?[es?"«Ingresos de hoy» por rubro. «Registrados hoy» incluye los anotados con fecha anterior.":"“Today's income” by category. “Recorded today” includes backdated entries."]:[]),
        ...(books.some(shiftAllowed)?[es?"«Mi turno» para ver tus registros de hoy.":"“My shift” to see today’s entries."]:[]),
        es?"No envíes datos personales ni claves.":"Never send personal details or passwords."
      ]:[];
      buttons.push(es?"/ayuda":"/help");
      if(state.draft || prompt)buttons.push(w.cancel);
      return {state,code:"help",buttons,reply:[message,...examples,...(greeting||wantsReport||!books.length?[next]:[])].join("\n")};
    }
    buttons.push(w.cancel);
    return {state,code:"help",buttons,reply:help.join("\n")};
  }
  if (["/cancelar","/cancel"].includes(command)) {
    if (args.length) return reject("invalid");
    delete state.draft;
    return {state,code:"cancelled",reply:w.cancelled};
  }
  if (["/confirmar","/confirm"].includes(command)) {
    if (!args.length || args.length>2) return reject("invalid");
    const draft = state.draft;
    if (!draft || args[0]!==String(draft.sourceUpdateId)) return reject("expired");
    const action = {...draft,kind:draft.body.kind,confirmationUpdateId:input.id};
    if (input.sentAt<draft.issuedAt || !telegramActionAllowed(ctx,action)){
      delete state.draft;
      return reject("expired");
    }
    if(action.kind==="income" && draft.confirmAccount && args[1]?.toLowerCase()!==draft.accountAlias) return reject("invalid");
    if((draft.confirmAccount || args.length===2) && args[1]?.toLowerCase()!==draft.accountAlias)
      return {state,code:"invalid",reply:w.wrongBox};
    delete state.draft;
    return proposal(action);
  }

  function list(rows:readonly Alias[],page:string|undefined,prefix:string):TelegramStep {
    if (page!==undefined && !/^[1-9]\d{0,5}$/.test(page)) return reject("invalid");
    const offset = (Number(page ?? 1)-1)*12;
    const lines = rows.slice(offset,offset+12).map(row=>row.alias+" · "+row.name);
    if (rows.length>offset+12) lines.push(w.more+" · "+prefix+" "+(offset/12+2));
    return {state,code:"list",reply:lines.join("\n") || w.empty};
  }

  if (["/proyectos","/projects"].includes(command)) {
    if (args.length>1) return reject("invalid");
    return list(books,args[0],command);
  }
  if(Object.hasOwn(details,command)){
    const [direction,mode]=details[command as keyof typeof details];
    const canDetail=(item:TelegramBook)=>detailAllowed(item,direction);
    const [day="today",space,end,pageNumber="0"]=args;
    if(args.length>4 || !/^\d{1,3}$/.test(pageNumber) || Number(pageNumber)>=125 ||
       (!end && !validDate(day) && !["today","yesterday","hoy","ayer","week","month","lastweek","lastmonth"].includes(day)))return reject("invalid");
    if(!space){
      const rows=books.filter(canDetail);
      const offset=Number(page?.[1]??0)*12;
      const options=rows.slice(offset,offset+12);
      if(!options.length)return reject("denied");
      const path=command+" "+day;
      const choices=options.map((b,i)=>({kind:es?"Espacio":"Workspace",index:offset+i+1,name:b.name}));
      return {state,code:"list",choices,reply:es?"Elige un espacio. El detalle incluye todas sus cuentas.":"Choose a workspace. Details include all its accounts.",
        buttons:[...options.map(b=>path+" "+b.alias),...(rows.length>offset+12?[(es?"/mas ":"/more ")+(offset/12+1)+" "+path]:[]),w.cancel]};
    }
    const b=unique(books,item=>item.alias===space && canDetail(item));
    if(!b)return reject("denied");
    const today=civilDate(b,ctx.now);
    if(!validDate(today))return reject("denied");
    const dates=range(end?[day,end]:validDate(day)?[day,day]:[day],today);
    if(!dates || (mode==="recorded" && dates.from!==dates.to))return reject("invalid");
    return proposal({...identity,kind:"summary",direction,detail:mode,...dates,detailPage:Number(pageNumber),
      familyId:b.familyId,bookId:b.id,currency:b.currency,project:b.name,timeZone:b.timeZone,sourceUpdateId:input.id,
      issuedAt:input.sentAt,expiresAt,idempotencyKey:actionKey(link,input.id,"summary")});
  }
  const expense = command==="/gasto" || command==="/expense";
  const report = command==="/resumen" || command==="/summary";
  const drawer=command==="/recepcion" || command==="/drawer";
  const own=command==="/turno" || command==="/shift";
  const payments = own || command==="/pagos" || command==="/payments";
  const visit=["/atencion","/atención","/visit"].includes(command);
  const income=visit || command==="/ingreso" || command==="/income";
  const cash = command==="/cuentas" || command==="/accounts";
  const categories = command==="/rubros" || command==="/categories";
  if (expense || income) delete state.draft;
  if (!(expense || income || report || payments || cash || categories || drawer)) return reject("invalid");
  const allowed=own||drawer?shiftAllowed:payments?paymentsAllowed:report?reportAllowed:income?incomeAllowed:expenseAllowed;
  const path=[command,...args.slice(0,3)].join(" ");
  const reviewButtons=(confirm:string)=>input.text.startsWith("/") ? [chooseAmount,confirm,w.cancel] :
    [es?"Revisa el detalle. Para guardar, toca Confirmar.":"Review the details. Tap Confirm to save."];
  const chooseAmount=es?"Vuelve a pulsar la selección para cambiar el importe.":"Tap the selection again to change the amount.";
  function choices(rows:readonly Alias[],label:string):TelegramStep {
    const offset=Number(page?.[1]??0)*12;
    const options=rows.slice(offset,offset+12);
    if(!options.length)return {state,code:"denied",reply:args.length ? label+" · "+w.empty+" "+
      (es?"Revisa la configuración del espacio en Finansas.":"Check workspace settings in Finansas.") :
      w.denied+" "+(es?"Revisa los permisos en Mi Telegram.":"Check permissions in My Telegram.")};
    const hint=rows.length>offset+12 ? (es?"/mas ":"/more ")+(offset/12+1)+" "+path:"";
    const kind=!args.length?(es?"Espacio":"Workspace"):label;
    const choices=options.map((a,index)=>({kind,index:offset+index+1,name:a.name}));
    const task=drawer?(es?"Mi recepción de hoy":"My drawer today"):expense?(es?"Compra o gasto":"Purchase or expense"):visit?(es?"Atención":"Visit"):
      income?(es?"Venta o ingreso":"Sale or income"):own?(es?"Mi turno":"My shift"):payments?w.paymentTitle:(es?"Resumen":"Summary");
    return {state,code:"list",choices,reply:[task+" · "+label,...choices.map(a=>a.index+" · "+a.name)].join("\n"),
      buttons:[...options.map(a=>path+" "+a.alias),...(hint?[hint]:[]),w.cancel]};
  }
  if(!args.length)return choices(books.filter(allowed),report ?
    (es?"¿De qué espacio quieres el resumen?":"Which workspace should I summarize?"):w.project);
  const book = unique(books,b=>b.alias===args[0].toLowerCase());
  if (!book || !allowed(book)) return reject("denied");
  if(drawer){
    const date=civilDate(book,ctx.now);
    if(args.length!==1 || !validDate(date))return reject("invalid");
    return proposal({...identity,kind:"drawer",date,grantId:book.grantId,project:book.name,familyId:book.familyId,bookId:book.id,
      currency:book.currency,timeZone:book.timeZone,issuedAt:input.sentAt,expiresAt,sourceUpdateId:input.id,
      idempotencyKey:actionKey(link,input.id,"drawer")});
  }
  if(report && args.length===1)return {state,code:"list",reply:book.name+" · "+(es?"Elige el período. El resumen incluye ingresos, gastos y resultado.":"Choose a period for income, expenses and net result."),
    buttons:(es?["hoy","semana","mes","ayer","lastweek","lastmonth"]:["today","week","month","yesterday","lastweek","lastmonth"]).map(p=>path+" "+p)};
  if((payments || expense || income) && args.length===1)
    return choices(book.accounts.filter(a=>visible(a)&&a.kind==="cash"),w.account);
  if((expense || income) && args.length===2){
    if(!unique(book.accounts,a=>visible(a)&&a.kind==="cash"&&a.alias===args[1]))return reject("denied");
    return choices(book.accounts.filter(a=>visible(a)&&a.kind===(income?"income":"expense")),w.category);
  }
  if (cash || categories) {
    if (args.length>2) return reject("invalid");
    return list(book.accounts.filter(a=>visible(a) && a.kind===(cash ? "cash" : "expense")),
      args[1],command+" "+book.alias);
  }

  const today = civilDate(book,ctx.now);
  if (!validDate(today)) return reject("denied");
  const base = {...identity,familyId:book.familyId,bookId:book.id,currency:book.currency,project:book.name,
    timeZone:book.timeZone,sourceUpdateId:input.id,issuedAt:input.sentAt,expiresAt,
    idempotencyKey:actionKey(link,input.id,payments ? "payments" : report ? "summary" : income ? "income" : "expense")};
  if (payments) {
    if(args.length===2 && !own)return {state,code:"list",reply:w.date,buttons:[path+(es?" hoy":" today"),w.cancel]};
    if(args.length===2)args.push("today");
    if(args.length!==3) return reject("invalid");
    const date=["hoy","today"].includes(args[2].toLowerCase())?today:args[2];
    if(!validDate(date) || date>today) return reject("invalid");
    const account=unique(book.accounts,a=>visible(a) && a.kind==="cash" && a.alias===args[1].toLowerCase());
    if(!account) return reject("denied");
    return proposal({...base,kind:"payments",...(own?{own:true,grantId:book.grantId}:{}),project:book.alias,accountId:account.id,accountAlias:account.alias,date});
  }
  if (report) {
    const period = range(args.slice(1),today);
    return period ? proposal({...base,kind:"summary",...period}) : reject("invalid");
  }
  if (civilDate(book,input.sentAt)!==today) return reject("invalid");
  const account = unique(book.accounts,a=>visible(a) && a.kind==="cash" && a.alias===args[1].toLowerCase());
  const category = unique(book.accounts,a=>visible(a) && a.kind===(income?"income":"expense") && a.alias===args[2]?.toLowerCase());
  if (!account || !category || account.id===category.id) return reject("denied");
  if(args.length===3){
    state.prompt={path,expiresAt};
    return {state,code:"list",buttons:[...methodNames,...(income?[es?"Pago mixto":"Split payment"]:[]),w.cancel],reply:[book.name,account.name,category.name,book.currency,
      es?"Toca el método y después escribe el importe. También puedes escribir 35 efectivo. Sin datos personales.":"Tap the method and then enter the amount. Or type 35 cash. No personal details.",
      income?(es?"Mixto · 35 efectivo 15 transferencia 20":"Split · 35 cash 15 transfer 20"):""].filter(Boolean).join("\n")};
  }
  if(args.length<5)return reject("invalid");
  const amountMinor = parseAmount(args[3],book.currency);
  const methodToken=args[4].toLowerCase();
  const method = methods.get(methodToken);
  if(income){
    const lines:Posting["body"]["payments"]=[];
    if(!amountMinor || !method || args.length>16)return reject("invalid");
    if(args.length===5)lines.push({accountId:account.id,amountMinor,method});
    else for(let i=4;i<args.length;i+=2){
      const part=parseAmount(args[i+1]??"",book.currency),way=methods.get(args[i].toLowerCase());
      if(!part || !way)return reject("invalid");
      lines.push({accountId:account.id,amountMinor:part,method:way});
    }
    if(!paymentLines(lines,account.id,amountMinor))
      {
        if(prompt && /^\d/.test(raw))state.prompt=prompt;
        return {state,code:"invalid",reply:es?"Revisa la suma y evita métodos repetidos. Intenta de nuevo.":"Check total and duplicate methods. Try again."};
      }
    const confirmAccount=multipleCashDesks(book);
    state.draft={...base,kind:"draft",account:account.name,category:category.name,grantId:book.grantId,
      projectAlias:book.alias,accountAlias:account.alias,categoryAlias:category.alias,confirmAccount,
      body:{kind:"income",attendanceRecord:visit,effectiveDate:today,currency:book.currency,amountMinor,note:"",
        cashAccountId:account.id,categoryAccountId:category.id,payments:lines}};
    const confirm=w.confirm+" "+input.id+(confirmAccount?" "+account.alias:"");
    return {state,code:"draft",buttons:[confirm,path,w.cancel],
      reply:[visit?(es?"Una atención":"One visit"):w.income,book.name,account.alias+" · "+account.name,category.name,today,
        ...lines.map(l=>w[l.method]+" · "+display(l.amountMinor,book.currency,lang)),
        "Total · "+display(amountMinor,book.currency,lang),...reviewButtons(confirm)].join("\n")};
  }
  const note = args.slice(5).join(" ");
  if (mixedPayment(methodToken,note))return {state,code:"invalid",reply:w.mixed};
  if (!amountMinor || !method || note.length>500) return reject("invalid");
  if (unsafeNote(note))return {state,code:"invalid",reply:w.privateNote};
  const confirmAccount=multipleCashDesks(book);
  state.draft = {...base,kind:"draft",account:account.name,category:category.name,grantId:book.grantId,
    projectAlias:book.alias,accountAlias:account.alias,categoryAlias:category.alias,confirmAccount,
    body:{kind:"expense",effectiveDate:today,currency:book.currency,amountMinor,note,cashAccountId:account.id,
      categoryAccountId:category.id,payments:[{method,accountId:account.id,amountMinor}]}};
  const reply = [w.draft,w.project+" · "+book.alias+" · "+book.name,
    w.account+" · "+account.alias+" · "+account.name,w.category+" · "+category.alias+" · "+category.name,
    w.date+" · "+today,w.amount+" · "+display(amountMinor,book.currency,lang),w.method+" · "+w[method],
    note ? w.note+" · «"+note+"»" : "",w.review,
    ...reviewButtons(w.confirm+" "+input.id+(confirmAccount?" "+account.alias:""))].filter(Boolean).join("\n");
  return {state,code:"draft",reply,buttons:[w.confirm+" "+input.id+(confirmAccount?" "+account.alias:""),path,w.cancel]};
}
