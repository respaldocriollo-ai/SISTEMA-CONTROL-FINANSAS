import type {Database} from "../database.ts";
import {journalSummary,postJournalEntry} from "../journal-routes.ts";
import {telegramPayments} from "./telegram-payments.ts";
import {telegramContext} from "./telegram-permissions.ts";
import {telegramActionAllowed,telegramPaymentsReply,telegramStep,telegramSummaryReply,type TelegramAction,type TelegramState} from "./telegram.ts";

function privateSender(update:Record<string,unknown>) {
  if(Object.keys(update).some(k=>k!=="update_id" && k!=="message")) return;
  const m=update.message as Record<string,unknown>|undefined;
  const chat=m?.chat as Record<string,unknown>|undefined;
  const from=m?.from as Record<string,unknown>|undefined;
  if (!m || chat?.type!=="private" || !from || chat.id!==from.id || from.is_bot!==false ||
      typeof chat.id!=="number" || !Number.isSafeInteger(chat.id) || chat.id<=0 ||
      typeof m.text!=="string" || !m.text.startsWith("/") || m.text.startsWith("/start ") ||
      Object.keys(m).some(k=>k.startsWith("forward_") || ["sender_chat","via_bot","edit_date",
        "business_connection_id","sender_business_bot","is_automatic_forward"].includes(k))) return;
  return chat.id;
}
type Snapshot={revision:number;state:string;pending:string|null;expires:number};

function reply(chat_id:number,text:string) {
  return {method:"sendMessage",chat_id,text,protect_content:true,link_preview_options:{is_disabled:true}};
}

// Only called after validation of Telegram's webhook secret. A single CAS selects
// the transition winner. The journal key also survives a lost commit response.
export async function telegramCommand(db:Database,update:Record<string,unknown>,headers:Headers) {
  const chat=privateSender(update);
  if(!chat) return;
  const now=Date.now();
  const context=await telegramContext(db,chat,now);
  const link=context?.link;
  if(!context || !link) return;
  const saved=await db.prepare(`SELECT revision,state_json state,pending_json pending,expires_at expires
    FROM telegram_state WHERE link_id=?`).bind(link.id).first<Snapshot>();
  const previous:TelegramState|null=saved && saved.expires>now ? JSON.parse(saved.state) : null;
  const step=telegramStep(context,previous,update);
  if(!step.state || ["ignored","busy","stale"].includes(step.code)) return;
  let action=step.action;
  let revision=saved?.revision??0;
  if (previous && saved?.pending) {
    // Replay only the original confirmation, not a later unrelated command.
    const pending:TelegramAction=JSON.parse(saved.pending);
    const event=pending.kind==="expense"?pending.confirmationUpdateId:pending.sourceUpdateId;
    if(event!==update.update_id) return reply(chat,link.language==="es"?
      "Procesando la operación anterior. Revisa el diario antes de volver a intentarlo.":
      "Previous request is processing. Check the journal before retrying.");
    action=pending;
  } else {
    if (step.code==="duplicate") return;
    // An expired state can be overwritten but an old request may never recreate
    // a state after its scope was revoked.
    const result=await db.prepare(`INSERT INTO telegram_state(link_id,revision,state_json,pending_json,expires_at)
      SELECT id,?,?,?,? FROM telegram_links WHERE id=? AND scope_version=? AND chat_id=?
        AND revoked_at IS NULL AND linked_at IS NOT NULL AND (expires_at IS NULL OR expires_at>?)
        AND COALESCE((SELECT revision FROM telegram_state WHERE link_id=?),0)=?
      ON CONFLICT(link_id) DO UPDATE SET revision=excluded.revision,state_json=excluded.state_json,
        pending_json=excluded.pending_json,expires_at=excluded.expires_at`)
      .bind(revision+1,JSON.stringify(step.state),action?JSON.stringify(action):null,now+300000,
        link.id,link.scopeVersion,chat,now,link.id,revision).run();
    if(!result.meta.changes) return;
    revision++;
  }
  if(!action) return step.reply ? reply(chat,step.reply) : undefined;
  const fresh=await telegramContext(db,chat,Date.now());
  let text:string|undefined;
  if(fresh && telegramActionAllowed(fresh,action)) {
    const {familyId,bookId,currency}=action;
    if(action.kind==="payments") {
      const result=await telegramPayments(db,action);
      const checked=await telegramContext(db,chat,Date.now());
      if(checked) text=telegramPaymentsReply(checked,action,result);
    } else if(action.kind==="summary") {
      const summary=await journalSummary(db,familyId,bookId,currency,action.from,action.to);
      const checked=await telegramContext(db,chat,Date.now());
      if (checked) text=telegramSummaryReply(checked,action,{...summary,familyId,bookId,idempotencyKey:action.idempotencyKey});
    } else {
      const book=fresh.books.find(b=>b.familyId===familyId && b.id===bookId)!;
      const posted=await postJournalEntry(db,headers,{id:link.userId},familyId,bookId,
        {...book,archivedAt:null},action.idempotencyKey,action.body,{...action,stateRevision:revision});
      if(posted.status===201) text=link.language==="es"?"Gasto registrado.":"Expense recorded.";
    }
  }
  const done=await db.prepare(`UPDATE telegram_state SET pending_json=NULL,revision=revision+1 WHERE link_id=? AND revision=?
    AND pending_json IS NOT NULL AND EXISTS(SELECT 1 FROM telegram_links WHERE id=? AND scope_version=? AND chat_id=?
      AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>?))`)
    .bind(link.id,revision,link.id,link.scopeVersion,chat,Date.now()).run();
  if(!done.meta.changes) return;
  return reply(chat,text??(link.language==="es"?"No se pudo confirmar la operación. Revisa el diario.":"Could not confirm the operation. Check the journal."));
}
