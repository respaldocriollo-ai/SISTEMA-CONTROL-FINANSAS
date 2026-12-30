import {personalDrawer} from "./telegram-drawer.ts";
import {detailLines,detailReply} from "./telegram-detail.ts";
import {keyboard} from "./telegram-keyboard.ts";
import {livePending, sendReceipt, TelegramRetry, type ReceiptTransport} from "./telegram-receipt.ts";
import {tokenHash} from "../identity/crypto.ts";
import type {Database} from "../database.ts";
import {journalSummary,postJournalEntry} from "../journal-routes.ts";
import {telegramPayments} from "./telegram-payments.ts";
import {telegramContext} from "./telegram-permissions.ts";
import {display,telegramActionAllowed,telegramPaymentsReply,telegramStep,telegramSummaryReply,type TelegramAction,type TelegramState} from "./telegram.ts";

function privateSender(update:Record<string,unknown>) {
  if(Object.keys(update).some(k=>k!=="update_id" && k!=="message")) return;
  const m=update.message as Record<string,unknown>|undefined;
  const chat=m?.chat as Record<string,unknown>|undefined;
  const from=m?.from as Record<string,unknown>|undefined;
  if (!m || chat?.type!=="private" || !from || chat.id!==from.id || from.is_bot!==false ||
      typeof chat.id!=="number" || !Number.isSafeInteger(chat.id) || chat.id<=0 ||
      typeof m.date!=="number" || !Number.isSafeInteger(m.date) || m.date<1 ||
      // Command recognition belongs to telegramStep. Ordinary private text
      // also needs a safe answer, without relaxing sender or forwarding checks.
      typeof m.text!=="string" || !m.text.trim() || m.text.length>1024 || m.text.trimStart().startsWith("/start") ||
      /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(m.text) ||
      Object.keys(m).some(k=>k.startsWith("forward_") || ["sender_chat","via_bot","edit_date",
        "business_connection_id","sender_business_bot","is_automatic_forward"].includes(k))) return;
  return chat.id;
}
// Redelivery must represent the same command, not merely reuse update_id.
// This is called only after privateSender and telegramStep validated the message.
function deliveryHash(update:Record<string,unknown>,chat:number) {
  const message=update.message as Record<string,unknown>;
  return tokenHash(JSON.stringify([chat,update.update_id,message.message_id,message.date,message.text]));
}
type Snapshot={revision:number;state:string;pending:string|null;expires:number};

export function navigation(spanish:boolean) {
  const commands=spanish?["Menú","Ayuda"]:["Menu","Help"];
  return {reply_markup:{keyboard:[commands.map(text=>({text}))],resize_keyboard:true,one_time_keyboard:false,is_persistent:true}};
}

function reply(chat_id:number,text:string,menu?:boolean) {
  return {...(menu===undefined?{}:navigation(menu)),method:"sendMessage",chat_id,text,protect_content:true,link_preview_options:{is_disabled:true}};
}

// Only called after validation of Telegram's webhook secret. A single CAS selects
// the transition winner. The journal key also survives a lost commit response.
export async function telegramCommand(db:Database,update:Record<string,unknown>,headers:Headers,transport?:ReceiptTransport) {
  const chat=privateSender(update);
  if(!chat) return;
  return transition(db,update,headers,chat,transport);
}

async function transition(db:Database,update:Record<string,unknown>,headers:Headers,chat:number,transport?:ReceiptTransport,
  retry?:{id:string;scopeVersion:number}):Promise<ReturnType<typeof reply>|undefined>{
  const now=Date.now();
  const context=await telegramContext(db,chat,now,(update.message as {date:number}).date);
  const link=context?.link;
  if(!context || !link || (retry && (link.id!==retry.id || link.scopeVersion!==retry.scopeVersion))) return;
  const saved=await db.prepare(`SELECT revision,state_json state,pending_json pending,expires_at expires
    FROM telegram_state WHERE link_id=?`).bind(link.id).first<Snapshot>();
  const previous:TelegramState|null=saved && saved.expires>now ? JSON.parse(saved.state) : null;
  const step=telegramStep(context,previous,update);
  if(!step.state || ["ignored","busy","stale"].includes(step.code)) return;
  const es=link.language==="es";
  const markup=keyboard(step,es);
  let action=step.action;
  let revision=saved?.revision??0;
  // The state keeps the confirmation ID for deduplication. It can outlive the
  // draft that authorized the expense, especially for a late confirmation.
  // Only a newer valid command may retire an expired action, via the same CAS.
  const pending:TelegramAction & {deliveryHash?:string;retryAt?:number}|null=
    previous && saved?.pending ? JSON.parse(saved.pending) : null;
  if (pending && pending.expiresAt>now) {
    // Replay only the original confirmation, not a later unrelated command.
    const event="confirmationUpdateId" in pending?pending.confirmationUpdateId:pending.sourceUpdateId;
    if(event!==update.update_id) return reply(chat,link.language==="es"?
      "Procesando la operación anterior. Revisa el diario antes de volver a intentarlo.":
      "Previous request is processing. Check the journal before retrying.");
    if(step.code!=="duplicate" || pending.deliveryHash!==await deliveryHash(update,chat)) return;
    if(pending.retryAt && pending.retryAt>now)throw new TelegramRetry(Math.ceil((pending.retryAt-now)/1000));
    action=pending;
  } else {
    if (step.code==="duplicate") return;
    // An expired state can be overwritten but an old request may never recreate
    // a state after its scope was revoked.
    const nextPending=action?JSON.stringify({...action,deliveryHash:await deliveryHash(update,chat)}):null;
    const result=await db.prepare(`INSERT INTO telegram_state(link_id,revision,state_json,pending_json,expires_at)
      SELECT id,?,?,?,? FROM telegram_links WHERE id=? AND scope_version=? AND chat_id=?
        AND revoked_at IS NULL AND linked_at IS NOT NULL AND (expires_at IS NULL OR expires_at>unixepoch('subsec')*1000)
        AND EXISTS(SELECT 1 FROM users u WHERE u.id=telegram_links.user_id AND u.disabled_at IS NULL)
        AND COALESCE((SELECT revision FROM telegram_state WHERE link_id=?),0)=?
      ON CONFLICT(link_id) DO UPDATE SET revision=excluded.revision,state_json=excluded.state_json,
        pending_json=excluded.pending_json,expires_at=excluded.expires_at`)
      .bind(revision+1,JSON.stringify(step.state),nextPending,now+300000,
        link.id,link.scopeVersion,chat,link.id,revision).run();
    // Re-evaluate an overlapping delivery at most once, never on a new binding
    // or after a change of permissions. Older messages remain stale.
    if(!result.meta.changes)return retry?undefined:transition(db,update,headers,chat,transport,link);
    revision++;
  }
  if(!action) {
    if(!step.reply)return;
    return {...reply(chat,step.reply),reply_markup:markup};
  }
  const fresh=await telegramContext(db,chat,Date.now());
  let text:string|undefined;
  let more=false;
  if(fresh && telegramActionAllowed(fresh,action)) {
    const {familyId,bookId,currency}=action;
    if(action.kind==="drawer"){
      const result=await personalDrawer(db,action,es,s=>display(s,currency,link.language));
      const checked=await telegramContext(db,chat,Date.now());
      if(checked && telegramActionAllowed(checked,action))text=result;
    } else if(action.kind==="payments") {
      const result=await telegramPayments(db,action);
      const checked=await telegramContext(db,chat,Date.now());
      if(checked) text=telegramPaymentsReply(checked,action,result);
    } else if(action.kind==="summary" && action.detail) {
      const rows=await detailLines(db,action);
      more=!!rows && rows.length>(action.detailPage!+1)*8;
      const checked=await telegramContext(db,chat,Date.now());
      if(checked && telegramActionAllowed(checked,action))text=detailReply(action,rows,es,s=>display(s,currency,link.language));
    } else if(action.kind==="summary") {
      const summary=await journalSummary(db,familyId,bookId,currency,action.from,action.to);
      const checked=await telegramContext(db,chat,Date.now());
      if (checked) text=telegramSummaryReply(checked,action,{...summary,familyId,bookId,idempotencyKey:action.idempotencyKey});
    } else {
      const book=fresh.books.find(b=>b.familyId===familyId && b.id===bookId)!;
      const posted=await postJournalEntry(db,headers,{id:link.userId},familyId,bookId,
        {...book,archivedAt:null},action.idempotencyKey,action.body,{...action,stateRevision:revision});
      if(posted.status===201) text=action.kind==="income"
        ? (link.language==="es"?"Ingreso registrado.":"Income recorded.")
        : (link.language==="es"?"Gasto registrado.":"Expense recorded.");
    }
  }
  const external=!!transport && action.kind==="expense" && !!text;
  if(transport && external && text){
    await sendReceipt(db,transport,link,revision,action.expiresAt,text);
    revision++;
  }
  const done=await db.prepare(`UPDATE telegram_state SET pending_json=NULL,revision=revision+1 WHERE ${livePending}`)
    .bind(link.id,revision,action.expiresAt,link.id,link.scopeVersion,chat).run();
  if(!done.meta.changes || external) return;
  if(text && (action.kind==="drawer" || (action.kind==="payments" && action.own))){
    const menu=navigation(es).reply_markup;
    menu.keyboard.unshift([{text:es?"Guía de caja":"Drawer guide"},{text:es?"Mi turno":"My shift"}]);
    return {...reply(chat,text),reply_markup:menu};
  }
  if(text && action.kind==="summary"){
    const options=step.state.menu;
    if(options?.length){
      const menu=navigation(es).reply_markup;
      if(!action.detail){
        menu.keyboard.unshift(...options.map(({label})=>[{text:label}]));
        const income=options[0].command.startsWith("/detalle ");
        text+=es?"\nVer desglose muestra "+(income?"ingresos":"gastos")+" por fecha, rubro e importe.":
          "\nView breakdown shows "+(income?"income":"expenses")+" by date, category and amount.";
        if(income && action.from===action.to)text+=es?" Incluye aparte los ingresos anteriores registrados ese día.":" Older entries recorded that day appear separately.";
      }else if(more && options[1])menu.keyboard.unshift([{text:options[1].label}]);
      return {...reply(chat,text),reply_markup:menu};
    }
  }
  if(text && (action.kind==="income" || action.kind==="expense")){
    return {...reply(chat,text),reply_markup:markup};
  }
  return reply(chat,text??(link.language==="es"?"No se pudo confirmar la operación. Revisa el diario.":"Could not confirm the operation. Check the journal."),es);
}
