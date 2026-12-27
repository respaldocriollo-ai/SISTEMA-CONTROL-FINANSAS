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
  canExpense:boolean; canReport:boolean;
  accounts:readonly (Alias & {kind:"cash"|"expense"})[];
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
type Expense = Envelope & {
  kind:"expense"; grantId:string|null; account:string; category:string;
  projectAlias:string;accountAlias:string;categoryAlias:string;confirmAccount:boolean;
  body:{
    kind:"expense"; effectiveDate:string; currency:string; amountMinor:string; note:string;
    cashAccountId:string; categoryAccountId:string;
    payments:[{method:Method;accountId:string;amountMinor:string}];
  };
};
type Draft = Omit<Expense,"kind"> & {kind:"draft"};
export type TelegramAction =
  | (Expense & {confirmationUpdateId:number})
  | (Envelope & {kind:"payments";accountId:string;accountAlias:string;date:string})
  | (Envelope & {kind:"summary";from:string;to:string});
export interface TelegramState {
  identity:Identity;
  lastMessageId:number;
  recent:readonly {updateId:number;expiresAt:number}[];
  draft?:Draft;
}
export interface TelegramStep {
  state:TelegramState|null;
  code:"ignored"|"duplicate"|"stale"|"busy"|"help"|"denied"|"invalid"|"list"|"draft"|"expired"|"cancelled"|"proposal";
  reply?:string;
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
function expenseAllowed(book:TelegramBook) {
  return book.canExpense===true && (book.role==="cashier" ? !!book.grantId && key.test(book.grantId)
    : book.role==="owner" || book.role==="administrator");
}
function reportAllowed(book:TelegramBook) {
  return book.canReport===true && ["owner","administrator","reader"].includes(book.role);
}
// Account discovery and reporting are separate opt-ins. Never broaden either one.
function paymentsAllowed(book:TelegramBook) {
  return expenseAllowed(book) && reportAllowed(book);
}
function projects(ctx:TelegramContext,link:TelegramLink) {
  return ctx.books.filter(book=>book.userId===link.userId && visible(book) && key.test(book.familyId)
    && currencyDigits(book.currency)!==undefined && (expenseAllowed(book) || reportAllowed(book)));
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

function display(text:string,currency:string,language:Language) {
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
  if (action.kind==="summary") return reportAllowed(book) && !!range([action.from,action.to],today);
  if (action.kind==="payments") {
    const account=unique(book.accounts,a=>a.kind==="cash" && visible(a) && a.alias===action.accountAlias);
    return ctx.webhookVerified && paymentsAllowed(book) && validDate(action.date) && action.date<=today &&
      !!account && account.id===action.accountId;
  }
  const entry = action.body;
  const permitted = (kind:"cash"|"expense",id:string,name:string,selected:string)=>{
    const item=unique(book.accounts,a=>a.kind===kind && visible(a) && a.alias===selected);
    return item?.id===id && item.name===name;
  };
  return expenseAllowed(book) && book.grantId===action.grantId && entry.effectiveDate===today &&
    entry.currency===book.currency && entry.kind==="expense" && entry.cashAccountId!==entry.categoryAccountId &&
    book.alias===action.projectAlias && multipleCashDesks(book)===action.confirmAccount &&
    permitted("cash",entry.cashAccountId,action.account,action.accountAlias) &&
    permitted("expense",entry.categoryAccountId,action.category,action.categoryAlias) &&
    entry.payments.length===1 && !!paymentLines(entry.payments,entry.cashAccountId,entry.amountMinor);
}

/** Only authenticated, server-side summary results associated with this exact query are accepted. */
export function telegramSummaryReply(ctx:TelegramContext,action:TelegramAction,answer:unknown):string|undefined {
  if (action.kind!=="summary" || !telegramActionAllowed(ctx,action) || !record(answer) ||
      answer.idempotencyKey!==action.idempotencyKey || answer.bookId!==action.bookId ||
      answer.familyId!==action.familyId || answer.currency!==action.currency ||
      answer.from!==action.from || answer.to!==action.to) return;
  const {incomeMinor,expenseMinor,netMinor} = answer;
  const minor = (v:unknown):v is string=>typeof v==="string" && /^-?\d{1,30}$/.test(v);
  if (!minor(incomeMinor) || !minor(expenseMinor) || !minor(netMinor) ||
      BigInt(incomeMinor)-BigInt(expenseMinor)!==BigInt(netMinor)) return;
  const lang = ctx.link!.language, w = labels[lang];
  const amount = (s:string)=>display(s,action.currency,lang);
  return [action.project,action.from+" – "+action.to,w.income+" · "+amount(incomeMinor),
    w.expense+" · "+amount(expenseMinor),w.net+" · "+amount(netMinor)].join("\n");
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
  const rows=[w.paymentTitle+" · "+action.project+" / "+action.accountAlias,action.date,w.excluded];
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
    rows.push(w[method]+" · "+w.credit+": "+amount(plus)+" · "+w.debit+": "+amount(minus));
  }
  rows.push(w.credit+" · "+amount(incoming),w.debit+" · "+amount(outgoing),w.flowNet+" · "+amount(incoming-outgoing));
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
  const [verb,...args] = input.text.split(/ +/);
  const command = verb.toLowerCase();
  const reject = (code:"invalid"|"denied"|"expired"):TelegramStep=>({state,code,reply:w[code]});
  const proposal = (action:TelegramAction):TelegramStep=>({state,code:"proposal",action});

  if (["/ayuda","/help","/start"].includes(command)) {
    const visibleBooks=projects(ctx,link);
    const help=[w.help];
    if (visibleBooks.some(expenseAllowed)) {
      help.push(w.expenses,w.web);
      if(visibleBooks.some(b=>expenseAllowed(b) && multipleCashDesks(b)))help.push(w.confirmBox);
    }
    if (visibleBooks.some(reportAllowed)) help.push(w.reports);
    if (visibleBooks.some(paymentsAllowed)) help.push(w.payments);
    if(!visibleBooks.length) help.push(w.empty);
    return {state,code:"help",reply:help.join("\n")};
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
    const action = {...draft,kind:"expense" as const,confirmationUpdateId:input.id};
    if (input.sentAt<draft.issuedAt || !telegramActionAllowed(ctx,action)){
      delete state.draft;
      return reject("expired");
    }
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

  const books = projects(ctx,link);
  if (["/proyectos","/projects"].includes(command)) {
    if (args.length>1) return reject("invalid");
    return list(books,args[0],command);
  }
  const expense = command==="/gasto" || command==="/expense";
  const report = command==="/resumen" || command==="/summary";
  const payments = command==="/pagos" || command==="/payments";
  const cash = command==="/cuentas" || command==="/accounts";
  const categories = command==="/rubros" || command==="/categories";
  if (expense) delete state.draft;
  if (!(expense || report || payments || cash || categories) || !args.length) return reject("invalid");
  const book = unique(books,b=>b.alias===args[0].toLowerCase());
  if (!book || !(payments ? paymentsAllowed(book) : report ? reportAllowed(book) : expenseAllowed(book))) return reject("denied");
  if (cash || categories) {
    if (args.length>2) return reject("invalid");
    return list(book.accounts.filter(a=>visible(a) && a.kind===(cash ? "cash" : "expense")),
      args[1],command+" "+book.alias);
  }

  const today = civilDate(book,ctx.now);
  if (!validDate(today)) return reject("denied");
  const base = {...identity,familyId:book.familyId,bookId:book.id,currency:book.currency,project:book.name,
    timeZone:book.timeZone,sourceUpdateId:input.id,issuedAt:input.sentAt,expiresAt,
    idempotencyKey:actionKey(link,input.id,payments ? "payments" : report ? "summary" : "expense")};
  if (payments) {
    if(args.length!==3) return reject("invalid");
    const date=["hoy","today"].includes(args[2].toLowerCase())?today:args[2];
    if(!validDate(date) || date>today) return reject("invalid");
    const account=unique(book.accounts,a=>visible(a) && a.kind==="cash" && a.alias===args[1].toLowerCase());
    if(!account) return reject("denied");
    return proposal({...base,kind:"payments",project:book.alias,accountId:account.id,accountAlias:account.alias,date});
  }
  if (report) {
    const period = range(args.slice(1),today);
    return period ? proposal({...base,kind:"summary",...period}) : reject("invalid");
  }
  if (args.length<5 || civilDate(book,input.sentAt)!==today) return reject("invalid");
  const account = unique(book.accounts,a=>visible(a) && a.kind==="cash" && a.alias===args[1].toLowerCase());
  const category = unique(book.accounts,a=>visible(a) && a.kind==="expense" && a.alias===args[2].toLowerCase());
  if (!account || !category || account.id===category.id) return reject("denied");
  const amountMinor = parseAmount(args[3],book.currency);
  const methodToken=args[4].toLowerCase();
  const method = methods.get(methodToken);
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
    w.confirm+" "+input.id+(confirmAccount?" "+account.alias:""),w.cancel].filter(Boolean).join("\n");
  return {state,code:"draft",reply};
}
