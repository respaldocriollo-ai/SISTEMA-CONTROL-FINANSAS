import {parseSupplies} from "./visit-supplies.ts";
import {visitAdjustments} from "./visit-adjustments.ts";
import type {Database} from "./database.ts";
import {readJsonObject} from "./http.ts";

// Called after the session, date and cash account have been checked by cashActivityRoute.
// Recheck the current grant inside each mutation, including the income category.
export async function deskEvents(req:Request, db:Database, headers:Headers, mode:string,
    key:string[], actor:string, timeZone:string) {
  const [family,book,account,date]=key;
  const reply=(body:unknown,status=200)=>Response.json(body,{headers,status});
  const error=(code:string,status=422)=>reply({code},status);
  const scope=`WITH allowed AS (
    SELECT a.id AS category,a.name,CASE WHEN m.user_id IS NULL THEN g.id END AS grantId
    FROM ledger_accounts a JOIN books b ON b.family_id=a.family_id AND b.id=a.book_id
    JOIN ledger_accounts c ON c.family_id=b.family_id AND c.book_id=b.id AND c.id=? AND c.kind='cash' AND c.archived_at IS NULL
    LEFT JOIN family_memberships m ON m.family_id=b.family_id AND m.user_id=? AND m.revoked_at IS NULL AND m.role IN ('owner','administrator')
    LEFT JOIN cashier_grants g ON g.family_id=b.family_id AND g.book_id=b.id AND g.user_id=? AND g.revoked_at IS NULL
    WHERE a.family_id=? AND a.book_id=? AND a.kind='income' AND a.archived_at IS NULL AND b.archived_at IS NULL
    AND (m.user_id IS NOT NULL OR
       (EXISTS(SELECT 1 FROM cashier_accounts ca WHERE ca.grant_id=g.id AND ca.account_id=c.id)
        AND EXISTS(SELECT 1 FROM cashier_accounts ca WHERE ca.grant_id=g.id AND ca.account_id=a.id))))`;
  const args=[account,actor,actor,family,book];
  if(mode==="adjustments")return visitAdjustments(req,db,headers,key,actor,timeZone,scope,args);
  const where="family_id=? AND book_id=? AND account_id=?";
  if(!["visits","change"].includes(mode)) return error("INVALID_INPUT");
  if(req.method==="GET"){
    if(mode==="visits"){
      const {results}=await db.prepare(`${scope} SELECT id,category_name AS category,reason,reference,authorized_by AS authorizedBy,
        note,late_reason AS lateReason,created_at AS createdAt,cancelled_at AS cancelledAt,cancel_reason AS cancelReason,
        (SELECT username FROM users WHERE id=v.actor_id) AS recordedBy,
        CASE WHEN supplies_json IS NOT NULL AND EXISTS(SELECT 1 FROM allowed WHERE grantId IS NULL) THEN
          (SELECT json_group_array(json_object('sku',s.sku,'name',s.name,'unit',s.unit,'qty',s.quantity_milli,
            'cost',CAST((s.quantity_milli*s.unit_cost+500)/1000 AS TEXT))) FROM free_visit_supplies s
            WHERE s.family_id=v.family_id AND s.book_id=v.book_id AND s.visit_id=v.id) END AS materials
        FROM free_visits v WHERE ${where} AND effective_date=? AND category_id IN (SELECT category FROM allowed)
        AND (actor_id=? OR EXISTS(SELECT 1 FROM allowed WHERE grantId IS NULL))
        ORDER BY created_at DESC,id LIMIT 201`).bind(...args,...key,actor).all<{materials:string|null}>();
      const visits=results.slice(0,200).map(({materials,...row})=>materials?{...row,materials:JSON.parse(materials)}:row);
      return reply({visits,more:results.length>200});
    }
    const ref=new URL(req.url).searchParams.get("reference")??"";
    const {results}=await db.prepare(`${scope} SELECT reference,MIN(effective_date) AS since,
      CAST(SUM(delta_minor) AS TEXT) AS balance FROM change_events
      WHERE ${where} AND EXISTS(SELECT 1 FROM allowed) AND (?='' OR reference=?)
      GROUP BY reference HAVING SUM(delta_minor)>0 ORDER BY since,reference LIMIT 101`)
      .bind(...args,family,book,account,ref,ref).all();
    return reply({tickets:results.slice(0,100),more:results.length>100});
  }
  if(req.method!=="POST") return error("METHOD_NOT_ALLOWED",405);
  if(req.headers.get("origin")!==new URL(req.url).origin) return error("ORIGIN_REQUIRED",403);
  const id=req.headers.get("idempotency-key")??"";
  if(!/^[\w-]{8,128}$/.test(id))return error("IDEMPOTENCY_KEY_REQUIRED",400);
  const body=await readJsonObject(req,mode==="visits"?8192:4096);
  const now=Date.now();
  const today=new Intl.DateTimeFormat("sv-SE",{timeZone}).format(now);
  if(date>today) return error("FUTURE_ENTRY");
  if(mode==="change"){
    const {reference,amountMinor}=body;
    if(date!==today || typeof reference!=="string" || !/^[A-Z0-9_-]{3,32}$/.test(reference) ||
      typeof amountMinor!=="string" || !/^[1-9]\d{0,12}$/.test(amountMinor) || Number(amountMinor)>1e12)
      return error("INVALID_CHANGE");
    try{
      const row=await db.prepare(`${scope} INSERT INTO change_events
        SELECT ?,?,?,?, ?,?,'refund',?,NULL,?,grantId,? FROM allowed
        WHERE NOT EXISTS(SELECT 1 FROM change_events WHERE family_id=? AND book_id=? AND id=?)
        LIMIT 1 RETURNING id`).bind(...args,family,book,account,id,date,reference,-Number(amountMinor),actor,now,family,book,id).first();
      if(row)return reply(row,201);
      const retry=await db.prepare(`SELECT id FROM change_events WHERE ${where} AND effective_date=? AND id=? AND
        actor_id=? AND kind='refund' AND reference=? AND delta_minor=?`).bind(...key,id,actor,reference,-Number(amountMinor)).first();
      return retry?reply(retry,201):error("CHANGE_CONFLICT",409);
    } catch(e) {
      if(String(e).includes("CHANGE_CONFLICT"))return error("CHANGE_CONFLICT",409);
      throw e;
    }
  }
  if(body.cancelId!==undefined){
    const {cancelId,cancelReason}=body;
    if(typeof cancelId!=="string" || typeof cancelReason!=="string" || !cancelReason.trim() || cancelReason.length>240)
      return error("INVALID_INPUT");
    const row=await db.prepare(`${scope} UPDATE free_visits SET cancelled_at=?,cancelled_by=?,cancel_reason=?
      WHERE ${where} AND effective_date=? AND id=? AND cancelled_at IS NULL
      AND EXISTS(SELECT 1 FROM allowed WHERE grantId IS NULL) RETURNING id`)
      .bind(...args,now,actor,cancelReason.trim(),...key,cancelId).first();
    return row?reply(row):error("VISIT_CONFLICT",409);
  }
  const lines=parseSupplies(body.supplies);
  if(!lines)return error("INVALID_SUPPLIES");
  const supplies=lines.length?JSON.stringify(lines):null;
  function supplyConflict(e:unknown){
    return supplies!==null && /SUPPLY_|free_visit_supplies|INVENTORY_/.test(String(e));
  }
  const {categoryId,reason,reference="",authorizedBy="",note="",lateReason=""}=body;
  if(typeof reason!=="string" || !["control","staff","family","courtesy","authorized","prepaid"].includes(reason) ||
    typeof categoryId!=="string" || typeof reference!=="string" || reference.length>48 ||
    typeof authorizedBy!=="string" || authorizedBy.length>100 || typeof note!=="string" || note.length>500 ||
    typeof lateReason!=="string" || lateReason.length>240 || "amountMinor" in body || "payments" in body)
    return error("INVALID_INPUT");
  if(date<today && !lateReason.trim())return error("LATE_REASON_REQUIRED");
  // RP- is reserved for a specific prepaid service. Never treat an
  // unavailable code as a manual courtesy, even after a duplicate click.
  const ref=reference.trim().toUpperCase();
  if(ref.startsWith("RP-")){
    if(reason!=="prepaid"||!/^RP-[A-F0-9]{12}$/.test(ref))return error("INVALID_REFERENCE");
    const values=[ref,note.trim(),lateReason.trim(),actor];
    try{
      const row=await db.prepare(scope+` INSERT INTO free_visits
        (family_id,book_id,account_id,effective_date,id,category_id,category_name,reason,reference,authorized_by,
          note,late_reason,actor_id,created_at,prepaid_entry,supplies_json)
        SELECT j.family_id,j.book_id,j.cash_account_id,?,?,a.category,a.name,'prepaid',?,'',?,?,?,?,v.entry_id,?
        FROM open_visit_tickets v JOIN journal_entries j ON j.family_id=v.family_id AND j.book_id=v.book_id AND j.id=v.entry_id
        JOIN allowed a ON a.category=j.category_account_id
        WHERE v.family_id=? AND v.book_id=? AND j.cash_account_id=? AND v.reference=? AND v.operation='defer'
          AND j.effective_date<=? AND a.category=?
          AND NOT EXISTS (SELECT 1 FROM cash_closures c WHERE c.family_id=v.family_id AND c.book_id=v.book_id AND c.effective_date=?)
          AND NOT EXISTS (SELECT 1 FROM cashier_shift_closures c WHERE c.grant_id=a.grantId AND c.effective_date=?)
          AND NOT EXISTS (SELECT 1 FROM reception_events c WHERE c.family_id=v.family_id AND c.book_id=v.book_id
            AND c.effective_date=? AND c.action='close' AND j.cash_account_id IN (SELECT value FROM json_each(c.accounts)))
          AND NOT EXISTS (SELECT 1 FROM cash_account_closures c WHERE c.family_id=v.family_id AND c.book_id=v.book_id
            AND c.effective_date=? AND c.account_id=j.cash_account_id)
        ON CONFLICT DO NOTHING RETURNING id`)
        .bind(...args,date,id,...values,now,supplies,family,book,account,ref,date,categoryId,date,date,date,date).first();
      if(row)return reply(row,201);
    }catch(e){
      if(supplyConflict(e))return error("SUPPLY_CONFLICT",409);
      if(!String(e).includes("VISIT_PROTECTED"))throw e;
    }
    const retry=await db.prepare(scope+` SELECT id FROM free_visits WHERE ${where} AND effective_date=? AND id=?
      AND category_id=? AND category_id IN (SELECT category FROM allowed) AND reference=? AND note=? AND late_reason=?
      AND actor_id=? AND prepaid_entry IS NOT NULL AND cancelled_at IS NULL AND supplies_json IS ?`).bind(...args,...key,id,categoryId,...values,supplies).first();
    return retry?reply(retry,201):error("TICKET_UNAVAILABLE",409);
  }
  const values=[reason,reference.trim(),authorizedBy.trim(),note.trim(),lateReason.trim(),actor];
  try{
    const row=await db.prepare(`${scope} INSERT INTO free_visits
      (family_id,book_id,account_id,effective_date,id,category_id,category_name,reason,reference,authorized_by,
      note,late_reason,actor_id,created_at,supplies_json)
      SELECT ?,?,?,?,?,category,name,?,?,?,?,?,?,?,? FROM allowed a WHERE category=?
        AND NOT EXISTS(SELECT 1 FROM cash_closures WHERE family_id=? AND book_id=? AND effective_date=?)
        AND NOT EXISTS(SELECT 1 FROM cashier_shift_closures WHERE grant_id=a.grantId AND effective_date=?)
        AND NOT EXISTS(SELECT 1 FROM reception_events WHERE family_id=? AND book_id=? AND effective_date=?
          AND action='close' AND ? IN (SELECT value FROM json_each(accounts)))
        AND NOT EXISTS(SELECT 1 FROM cash_account_closures WHERE ${where} AND effective_date=?)
      ON CONFLICT(family_id,book_id,id) DO NOTHING RETURNING id`)
      .bind(...args,...key,id,...values,now,supplies,categoryId,family,book,date,date,family,book,date,account,...key).first();
    if(row)return reply(row,201);
  }catch(e){
    if(supplyConflict(e))return error("SUPPLY_CONFLICT",409);
    throw e;
  }
  const retry=await db.prepare(scope+` SELECT id FROM free_visits WHERE ${where} AND effective_date=? AND id=? AND category_id=?
    AND category_id IN (SELECT category FROM allowed) AND reason=? AND reference=? AND authorized_by=? AND note=?
    AND late_reason=? AND actor_id=? AND cancelled_at IS NULL AND supplies_json IS ?`)
    .bind(...args,...key,id,categoryId,...values,supplies).first();
  return retry?reply(retry,201):error("VISIT_CONFLICT",409);
}
