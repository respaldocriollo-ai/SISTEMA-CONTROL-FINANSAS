import type {Database} from "./database.ts";
import {readJsonObject} from "./http.ts";
import {tokenHash} from "./identity/crypto.ts";
import {paymentLines} from "./domain/payment-splits.ts";
import {dateInZone,validDate} from "./cash-closures.ts";

// The shared scope CTE checks both accounts against today's active grant.
// Staff may correct only their own charges in that same grant. A different
// authorized operator can fulfill a pending service without seeing the note.
const receipts=`, receipts AS (
  SELECT j.id,j.effective_date day,j.created_at at,j.amount_minor amount,j.payment_lines lines,
    j.note,a.name category,a.grantId,j.actor_id author,
    EXISTS(SELECT 1 FROM invoice_match_current i WHERE i.family_id=j.family_id AND i.book_id=j.book_id
      AND i.entry_id=j.id AND i.state='matched') invoiced,
    EXISTS(SELECT 1 FROM journal_entries r WHERE r.family_id=j.family_id AND r.book_id=j.book_id
      AND r.reversal_of_entry_id=j.id) reversed,
    EXISTS(SELECT 1 FROM change_events c WHERE c.family_id=j.family_id AND c.book_id=j.book_id
      AND c.entry_id=j.id) OR EXISTS(SELECT 1 FROM obligation_payments o WHERE o.family_id=j.family_id
      AND o.book_id=j.book_id AND o.entry_id=j.id AND o.unlinked_reason IS NULL) linked,
    EXISTS(SELECT 1 FROM cash_closures c WHERE c.family_id=j.family_id AND c.book_id=j.book_id AND c.effective_date=j.effective_date)
    OR EXISTS(SELECT 1 FROM cash_account_closures c WHERE c.family_id=j.family_id AND c.book_id=j.book_id
      AND c.account_id=j.cash_account_id AND c.effective_date=j.effective_date)
    OR EXISTS(SELECT 1 FROM cashier_shift_closures c WHERE c.grant_id=j.cashier_grant_id AND c.effective_date=j.effective_date)
    OR EXISTS(SELECT 1 FROM reception_events c WHERE c.family_id=j.family_id AND c.book_id=j.book_id
      AND c.effective_date=j.effective_date AND c.action='close' AND j.cash_account_id IN (SELECT value FROM json_each(c.accounts))) closed
  FROM journal_entries j JOIN allowed a ON a.category=j.category_account_id
  WHERE j.family_id=? AND j.book_id=? AND j.cash_account_id=? AND j.effective_date=?
    AND j.attendance_record=1 AND j.reversal_of_entry_id IS NULL
    AND (a.grantId IS NULL OR (j.actor_id=? AND j.cashier_grant_id=a.grantId))
)`;

function normalizeLabel(text:string){
  return text.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().trim().replace(/\s+/g," ");
}

// Read-only search. Keep operator-entered references out of URLs and logs.
// A handover permits fulfillment in the same currently assigned drawer and
// category. Neither the original journal note nor the adjustment reason is shared.
export async function pendingVisits(req:Request,db:Database,headers:Headers,family:string,book:string,actor:string){
  const json=(data:unknown,status=200)=>Response.json(data,{headers,status});
  if(req.method!=="POST")return json({code:"METHOD_NOT_ALLOWED"},405);
  const {query="",before=null,afterId=""}=await readJsonObject(req);
  if(typeof query!=="string"||query.length>80||typeof afterId!=="string"||
    (before===null?afterId!=="":typeof before!=="number"||!Number.isSafeInteger(before)||!/^[\w-]{1,128}$/.test(afterId)))
    return json({code:"INVALID_INPUT"},422);
  const {results}=await db.prepare(`SELECT v.reference,v.lookup_label label,v.scheduled,v.recorded_at stamp,v.entry_id entryId,
      j.effective_date day,j.category_account_id categoryId,a.name category,c.id accountId,c.name account,
      j.payment_lines lines,CAST(j.amount_minor AS TEXT) amountMinor
    FROM open_visit_tickets v
    JOIN books b ON b.family_id=v.family_id AND b.id=v.book_id AND b.archived_at IS NULL
    JOIN journal_entries j ON j.family_id=v.family_id AND j.book_id=v.book_id AND j.id=v.entry_id
    JOIN ledger_accounts a ON a.family_id=v.family_id AND a.book_id=v.book_id AND a.id=j.category_account_id AND a.archived_at IS NULL
    JOIN ledger_accounts c ON c.family_id=v.family_id AND c.book_id=v.book_id AND c.id=j.cash_account_id AND c.archived_at IS NULL
    WHERE v.family_id=? AND v.book_id=? AND v.operation='defer'
      AND (v.recorded_at,v.entry_id)<(?,?)
      AND (EXISTS(SELECT 1 FROM family_memberships m WHERE m.family_id=v.family_id AND m.user_id=?
          AND m.revoked_at IS NULL AND m.role IN ('owner','administrator'))
        OR EXISTS(SELECT 1 FROM cashier_grants g WHERE g.family_id=v.family_id AND g.book_id=v.book_id AND g.user_id=?
          AND g.revoked_at IS NULL
          AND EXISTS(SELECT 1 FROM cashier_accounts ca WHERE ca.grant_id=g.id AND ca.account_id=c.id)
          AND EXISTS(SELECT 1 FROM cashier_accounts ca WHERE ca.grant_id=g.id AND ca.account_id=a.id)))
      AND NOT EXISTS(SELECT 1 FROM free_visits f WHERE f.family_id=v.family_id AND f.book_id=v.book_id
        AND f.prepaid_entry=v.entry_id AND f.cancelled_at IS NULL)
      AND instr(v.search_key,?)>0
    ORDER BY v.recorded_at DESC,v.entry_id DESC LIMIT 31`)
    .bind(family,book,typeof before==="number"?before:Number.MAX_SAFE_INTEGER,afterId,actor,actor,normalizeLabel(query)).all();
  return json({tickets:results.slice(0,30),more:results.length>30});
}

export async function visitAdjustments(req:Request,db:Database,headers:Headers,key:string[],actor:string,
    zone:string,scope:string,args:string[]){
  const [family,book,account,date]=key;
  const json=(value:unknown,status=200)=>Response.json(value,{status,headers});
  const error=(code:string,status=409)=>json({code},status);
  const today=dateInZone(new Date(),zone);
  const base=[...args,...key,actor];
  if(req.method==="GET"){
    const ref=(new URL(req.url).searchParams.get("reference")??"").trim().toUpperCase();
    if(ref&&!/^RP-[A-F0-9]{12}$/.test(ref))return error("INVALID_REFERENCE",422);
    if(ref){
      const ticket=await db.prepare(scope+`
        SELECT v.reference,v.scheduled,j.effective_date day,j.category_account_id categoryId,a.name category,
          CAST(j.amount_minor AS TEXT) amountMinor
        FROM open_visit_tickets v JOIN journal_entries j ON j.family_id=v.family_id AND j.book_id=v.book_id AND j.id=v.entry_id
        JOIN allowed a ON a.category=j.category_account_id
        WHERE v.family_id=? AND v.book_id=? AND j.cash_account_id=? AND v.reference=? AND v.operation='defer'
        AND NOT EXISTS (SELECT 1 FROM free_visits f WHERE f.family_id=v.family_id AND f.book_id=v.book_id
          AND f.prepaid_entry=v.entry_id AND f.cancelled_at IS NULL)`).bind(...args,family,book,account,ref).first();
      return ticket?json({ticket}):error("TICKET_UNAVAILABLE",404);
    }
    const {results}=await db.prepare(scope+receipts+`
      SELECT r.id,r.at,CAST(r.amount AS TEXT) amountMinor,r.lines,r.category,r.note,r.closed,r.linked,r.invoiced,r.reversed,
        v.operation,v.reason,v.reference,v.scheduled,v.lookup_label label,v.billed,v.recorded_at changedAt,u.username changedBy,
        d.effective_date discardedOn,d.reason discardReason,p.effective_date refundedOn,p.reason refundReason,
        CASE WHEN r.grantId IS NULL THEN p.evidence END refundEvidence,
        EXISTS(SELECT 1 FROM free_visits f WHERE f.family_id=v.family_id AND f.book_id=v.book_id AND
          f.prepaid_entry=v.entry_id AND f.cancelled_at IS NULL) used
      FROM receipts r LEFT JOIN visit_adjustments v ON v.family_id=? AND v.book_id=? AND v.entry_id=r.id
      LEFT JOIN visit_resolutions d ON d.family_id=v.family_id AND d.book_id=v.book_id AND d.entry_id=v.entry_id AND d.action='discard'
      LEFT JOIN visit_resolutions p ON p.family_id=v.family_id AND p.book_id=v.book_id AND p.entry_id=v.entry_id AND p.action='refund'
      LEFT JOIN users u ON u.id=v.actor_id ORDER BY r.at DESC,r.id DESC LIMIT 201`)
      .bind(...base,family,book).all<{lines:string}>();
    return json({today,more:results.length>200,charges:results.slice(0,200).map(({lines,...row})=>({...row,payments:JSON.parse(lines)}))});
  }
  if(req.method!=="POST")return error("METHOD_NOT_ALLOWED",405);
  if(req.headers.get("origin")!==new URL(req.url).origin)return error("ORIGIN_REQUIRED",403);
  const requestKey=req.headers.get("idempotency-key")??"";
  if(!/^[\w-]{8,128}$/.test(requestKey))return error("IDEMPOTENCY_KEY_REQUIRED",400);
  const body=await readJsonObject(req,4096);
  const {entryId,operation,billed,scheduled=null,payments}=body;
  const label=typeof body.label==="string"?body.label.trim():"";
  if(operation==="defer"?(label.length<2||label.length>80||!normalizeLabel(label)):body.label!==undefined)
    return error("INVALID_INPUT",422);
  const reason=typeof body.reason==="string"?body.reason.trim():"";
  if(operation==="discard"||operation==="refund_ticket"){
    if(typeof entryId!=="string"||!/^[\w-]{1,128}$/.test(entryId)||reason.length<3||reason.length>240||
      typeof body.evidence!=="string"||body.evidence.length>120||body.confirmed!==true||
      (operation==="refund_ticket"&&body.evidence.trim().length<3)||date>today||
      (operation==="discard"&&date!==today)||payments!==undefined)return error("INVALID_INPUT",422);
    const action=operation==="discard"?"discard":"refund",evidence=body.evidence.trim();
    const hash=await tokenHash(JSON.stringify([operation,account,date,entryId,reason,evidence]));
    const existing=async()=>db.prepare(scope+` SELECT r.fingerprint FROM visit_resolutions r
      JOIN journal_entries j ON j.family_id=r.family_id AND j.book_id=r.book_id AND j.id=r.entry_id
      JOIN allowed a ON a.category=j.category_account_id AND a.grantId IS NULL
      WHERE r.family_id=? AND r.book_id=? AND j.cash_account_id=? AND r.actor_id=? AND r.request_key=?`)
      .bind(...args,family,book,account,actor,requestKey).first<{fingerprint:string}>();
    const replay=(row:{fingerprint:string})=>row.fingerprint===hash?json({operation},201):error("IDEMPOTENCY_CONFLICT");
    const prior=await existing();
    if(prior)return replay(prior);
    // The charge may be from a closed day. Only the actual refund day is
    // checked for posting. Dismissal has no journal effect.
    try{
      const saved=await db.prepare(scope+` INSERT INTO visit_resolutions
        (family_id,book_id,entry_id,action,effective_date,recorded_at,actor_id,reason,evidence,reversal_id,late,request_key,fingerprint)
        SELECT v.family_id,v.book_id,v.entry_id,?,?,?,?,?,?,?,?,?,?
        FROM visit_adjustments v JOIN journal_entries j ON j.family_id=v.family_id AND j.book_id=v.book_id AND j.id=v.entry_id
        JOIN allowed a ON a.category=j.category_account_id AND a.grantId IS NULL
        WHERE v.family_id=? AND v.book_id=? AND j.cash_account_id=? AND v.entry_id=? AND v.operation='defer'
          AND NOT EXISTS (SELECT 1 FROM visit_resolutions r WHERE r.family_id=j.family_id AND r.book_id=j.book_id
            AND r.entry_id=j.id AND r.action=?)
          AND (?='discard' OR (
            NOT EXISTS(SELECT 1 FROM change_events c WHERE c.family_id=j.family_id AND c.book_id=j.book_id AND c.entry_id=j.id)
            AND NOT EXISTS (SELECT 1 FROM obligation_payments o WHERE o.family_id=j.family_id AND o.book_id=j.book_id
              AND o.entry_id=j.id AND o.unlinked_reason IS NULL)
            AND NOT EXISTS (SELECT 1 FROM cash_closures c WHERE c.family_id=j.family_id AND c.book_id=j.book_id AND c.effective_date=?)
            AND NOT EXISTS (SELECT 1 FROM cash_account_closures c WHERE c.family_id=j.family_id AND c.book_id=j.book_id
              AND c.account_id=j.cash_account_id AND c.effective_date=?)
            AND NOT EXISTS (SELECT 1 FROM cashier_shift_closures c WHERE c.grant_id=j.cashier_grant_id AND c.effective_date=?)
            AND NOT EXISTS (SELECT 1 FROM reception_events c WHERE c.family_id=j.family_id AND c.book_id=j.book_id
              AND c.effective_date=? AND c.action='close' AND j.cash_account_id IN (SELECT value FROM json_each(c.accounts)))
          )) RETURNING entry_id`).bind(...args,action,date,Date.now(),actor,reason,evidence,
          action==="refund"?crypto.randomUUID():null,Number(date<today),requestKey,hash,
          family,book,account,entryId,action,action,date,date,date,date).first();
      if(saved)return json({operation},201);
    }catch(e){
      if(!/VISIT_PROTECTED|UNIQUE constraint failed: visit_resolutions/.test(String(e)))throw e;
    }
    const retry=await existing();
    return retry?replay(retry):error("RESOLUTION_UNAVAILABLE");
  }
  if(typeof entryId!=="string"||!/^[\w-]{1,128}$/.test(entryId)||typeof billed!=="boolean"||
      (operation!=="method"&&operation!=="refund"&&operation!=="defer")||reason.length<3||reason.length>240||
      (scheduled!==null&&(operation!=="defer"||!validDate(scheduled)||scheduled<date))||
      (operation==="method")!==(payments!==undefined))return error("INVALID_INPUT",422);
  if(billed&&operation!=="defer")return error("VISIT_PROTECTED");
  const fingerprint=await tokenHash(JSON.stringify([account,date,entryId,operation,billed,reason,scheduled,payments,label]));
  const existing=async()=>db.prepare(scope+` SELECT v.fingerprint,v.reference FROM visit_adjustments v
    JOIN journal_entries j ON j.family_id=v.family_id AND j.book_id=v.book_id AND j.id=v.entry_id
    JOIN allowed a ON a.category=j.category_account_id
    WHERE v.family_id=? AND v.book_id=? AND j.cash_account_id=? AND v.actor_id=? AND v.request_key=?
    AND (a.grantId IS NULL OR a.grantId=v.grant_id)`)
    .bind(...args,family,book,account,actor,requestKey).first<{fingerprint:string;reference:string|null}>();
  const replay=(row:{fingerprint:string;reference:string|null})=>row.fingerprint===fingerprint?
    json({operation,reference:row.reference},201):error("IDEMPOTENCY_CONFLICT");
  const prior=await existing();
  if(prior)return replay(prior);
  if(date!==today)return error("VISIT_CLOSED");
  const original=await db.prepare(scope+receipts+" SELECT * FROM receipts WHERE id=?")
    .bind(...base,entryId).first<{amount:number;lines:string;closed:number;invoiced:number;linked:number;reversed:number}>();
  if(!original)return error("NOT_FOUND",404);
  if(original.reversed)return error("VISIT_CONFLICT");
  if(original.closed)return error("VISIT_CLOSED");
  if(original.invoiced&&!billed)return error("VISIT_PROTECTED");
  if(original.linked&&operation!=="defer")return error("LINKED_BALANCE_CONFLICT");
  let lines=null;
  if(operation==="method"){
    const parsed=paymentLines(payments,account,String(original.amount));
    if(!parsed||parsed.some(p=>p.accountId!==account||p.method==="card"||p.method==="unspecified"))
      return error("INVALID_INPUT",422);
    const signature=(list:typeof parsed)=>list.map(p=>p.method+":"+p.amountMinor).sort().join("|");
    if(signature(parsed)===signature(JSON.parse(original.lines)))return error("SAME_PAYMENT",422);
    lines=JSON.stringify(parsed);
  }
  const reference=operation==="defer"?"RP-"+crypto.randomUUID().replaceAll("-","").slice(0,12).toUpperCase():null;
  try{
    const saved=await db.prepare(scope+receipts+` INSERT INTO visit_adjustments
      (family_id,book_id,entry_id,actor_id,grant_id,operation,reason,billed,recorded_at,request_key,fingerprint,
       reversal_id,replacement_id,new_lines,reference,scheduled,lookup_label,search_key)
      SELECT ?,?,r.id,?,r.grantId,?,?,?,?,?,?,?,?,?,?,?,?,? FROM receipts r WHERE r.id=? AND NOT r.reversed AND NOT r.closed
        AND (NOT r.invoiced OR ?=1) AND (NOT r.linked OR ?='defer')
        AND NOT EXISTS (SELECT 1 FROM visit_adjustments v WHERE v.family_id=? AND v.book_id=? AND v.entry_id=r.id)
      RETURNING entry_id`).bind(...base,family,book,actor,operation,reason,Number(billed),Date.now(),requestKey,fingerprint,
        operation==="defer"?null:crypto.randomUUID(),operation==="method"?crypto.randomUUID():null,lines,reference,scheduled,
        label||null,reference?normalizeLabel(label+" "+reference):null,entryId,Number(billed),operation,family,book).first();
    if(saved)return json({operation,reference},201);
  }catch(e){
    if(String(e).includes("VISIT_PROTECTED"))return error("VISIT_PROTECTED");
    if(!/UNIQUE constraint failed: visit_adjustments/.test(String(e)))throw e;
  }
  const retry=await existing();
  return retry?replay(retry):error("VISIT_CONFLICT");
}
