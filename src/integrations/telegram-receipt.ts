import type {Database} from "../database.ts";

// Optional dependency for controlled delivery. No URL, credentials or network
// client in the Worker. Only generic expense acknowledgements may use it.
export interface ReceiptTransport {
  send(message:{chat_id:number;text:string;protect_content:true},signal:AbortSignal):
    Promise<{status:number;ok:boolean;retryAfter?:number}>;
}

export class TelegramRetry extends Error {
  readonly seconds:number;
  constructor(seconds:number) {super("TELEGRAM_RECEIPT_RETRY");this.seconds=seconds;}
}

export const livePending=`link_id=? AND revision=?
  AND pending_json IS NOT NULL AND expires_at>unixepoch('subsec')*1000
  AND ?>unixepoch('subsec')*1000
  AND EXISTS(SELECT 1 FROM telegram_links t JOIN users u ON u.id=t.user_id AND u.disabled_at IS NULL
    WHERE t.id=? AND t.scope_version=? AND t.chat_id=? AND t.revoked_at IS NULL
    AND (t.expires_at IS NULL OR t.expires_at>unixepoch('subsec')*1000))`;

export async function sendReceipt(db:Database,transport:ReceiptTransport,link:{id:string;scopeVersion:number;chatId:number},
  revision:number,expires:number,text:string) {
  const {id,scopeVersion,chatId}=link;
  const lease=await db.prepare(`UPDATE telegram_state SET revision=revision+1,
      pending_json=json_set(pending_json,'$.retryAt',CAST(unixepoch('subsec')*1000 AS INTEGER)+10000)
    WHERE ${livePending}
      AND COALESCE(json_extract(pending_json,'$.retryAt'),0)<=unixepoch('subsec')*1000`)
    .bind(id,revision,expires,id,scopeVersion,chatId).run();
  if(!lease.meta.changes)throw new TelegramRetry(2);
  const signal=AbortSignal.timeout(4000);
  let result;
  try {
    result=await transport.send({chat_id:chatId,text,protect_content:true},signal);
  }catch{
    // Uncertain outcome. Never include provider errors or payloads in logs.
  }
  if(result?.status===200 && result.ok===true)return;
  const after=result?.retryAfter;
  const delay=typeof after==="number" && Number.isSafeInteger(after) && after>0
    ? Math.min(300,after) : 2;
  const postponed=await db.prepare(`UPDATE telegram_state SET revision=revision+1,
      pending_json=json_set(pending_json,'$.retryAt',CAST(unixepoch('subsec')*1000 AS INTEGER)+?)
    WHERE ${livePending}`).bind(delay*1000,id,revision+1,expires,id,scopeVersion,chatId).run();
  if(postponed.meta.changes)throw new TelegramRetry(delay);
}
