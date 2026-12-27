import type { Database } from "./database.ts";
import { readJsonObject } from "./http.ts";
import { authenticatedUser } from "./identity/routes.ts";

const identifier = /^[\w-]{1,128}$/;
const validDate = (value: unknown): value is string => typeof value==="string" &&
  /^[1-9]\d{3}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0,10)===value;

type ObligationRow = {
  payableMinor: string;
  receivableMinor: string;
  id: string | null;
  paymentsJson: string;
  detailsJson: string | null;
  contractId:string|null;
  contractName:string|null;
};

const writable = `JOIN family_memberships m ON m.family_id=b.family_id AND m.user_id=?
  AND m.revoked_at IS NULL AND m.role IN ('owner','administrator')
  WHERE b.family_id=? AND b.id=? AND b.currency=? AND b.archived_at IS NULL`;

// One snapshot for totals and page. Never aggregate across books or currencies.
export const listObligations = `WITH balances AS MATERIALIZED (
  SELECT id,direction,due_date,CASE WHEN cancelled_at IS NULL THEN amount_minor-paid_minor ELSE 0 END remaining,
    paid_minor,revision,cancelled_at,cancelled_reason
  FROM obligation_status s WHERE family_id=? AND book_id=?
    AND (? IS NULL OR EXISTS (SELECT 1 FROM finance_schedule_links l
      WHERE l.family_id=s.family_id AND l.book_id=s.book_id AND l.obligation_id=s.id AND l.contract_id=?))
), totals AS (
  SELECT CAST(COALESCE(SUM(CASE WHEN direction='payable' THEN remaining ELSE 0 END),0) AS TEXT) AS payableMinor,
         CAST(COALESCE(SUM(CASE WHEN direction='receivable' THEN remaining ELSE 0 END),0) AS TEXT) AS receivableMinor
  FROM balances
), page AS (
  SELECT * FROM balances WHERE (? IS NULL OR direction=?)
    AND CASE ? WHEN 'open' THEN remaining>0 WHEN 'closed' THEN remaining=0 ELSE 1 END
  ORDER BY due_date,id LIMIT 51 OFFSET ?
)
SELECT t.payableMinor,t.receivableMinor,c.id AS contractId,c.name AS contractName,o.id,o.kind,o.direction,o.counterparty,o.note,o.due_date AS dueDate,
  CAST(o.amount_minor AS TEXT) AS amountMinor,CAST(p.paid_minor AS TEXT) AS paidMinor,
  CAST(p.remaining AS TEXT) AS remainingMinor,p.cancelled_at AS cancelledAt,p.cancelled_reason AS cancelledReason,p.revision,
  CASE WHEN d.obligation_id IS NULL THEN NULL WHEN o.kind='loan' THEN
    json_object('principalMinor',CAST(d.principal_minor AS TEXT),'interestMinor',CAST(d.interest_minor AS TEXT),'feeMinor',CAST(d.fee_minor AS TEXT))
    ELSE json_object('statementMinor',CAST(d.statement_minor AS TEXT),'minimumMinor',CAST(d.minimum_minor AS TEXT)) END AS detailsJson,
  CASE WHEN o.kind IN ('loan','card') THEN
    (SELECT json_group_array(json_object('financeEventId',event_id,'effectiveDate',effective_date,
      'amountMinor',CAST(amount_minor AS TEXT),'principalMinor',CAST(principal_minor AS TEXT),
      'interestMinor',CAST(interest_minor AS TEXT),'feeMinor',CAST(fee_minor AS TEXT),
      'method',method,'reversalOf',reversal_of_event_id))
      FROM (SELECT * FROM finance_allocations WHERE family_id=o.family_id AND book_id=o.book_id
        AND obligation_id=o.id ORDER BY revision))
  ELSE (SELECT json_group_array(json_object('entryId',entry_id,'effectiveDate',effective_date,
      'amountMinor',CAST(amount_minor AS TEXT),'reversed',json(CASE WHEN reversal_id IS NULL THEN 'false' ELSE 'true' END),
      'unlinkedReason',unlinked_reason))
    FROM (SELECT * FROM obligation_payments WHERE family_id=o.family_id AND book_id=o.book_id
      AND obligation_id=o.id ORDER BY revision)) END AS paymentsJson
FROM totals t LEFT JOIN page p ON 1
LEFT JOIN obligations o ON o.family_id=? AND o.book_id=? AND o.id=p.id
LEFT JOIN finance_schedule_details d ON d.family_id=o.family_id AND d.book_id=o.book_id AND d.obligation_id=o.id
LEFT JOIN finance_schedule_links l ON l.family_id=o.family_id AND l.book_id=o.book_id AND l.obligation_id=o.id
LEFT JOIN finance_contracts c ON c.family_id=l.family_id AND c.book_id=l.book_id AND c.id=l.contract_id
ORDER BY p.due_date,p.id`;

export const listCandidates = `SELECT e.id,e.note,e.effective_date AS effectiveDate,
  CAST(e.amount_minor AS TEXT) AS amountMinor,a.name AS categoryName
FROM obligation_status o
JOIN journal_entries e ON e.family_id=o.family_id AND e.book_id=o.book_id
JOIN ledger_accounts a ON a.family_id=e.family_id AND a.book_id=e.book_id AND a.id=e.category_account_id
WHERE o.family_id=? AND o.book_id=? AND o.id=? AND e.effective_date=?
  AND o.cancelled_at IS NULL AND o.kind IN ('invoice','other')
  AND e.kind=CASE o.direction WHEN 'payable' THEN 'expense' ELSE 'income' END
  AND e.amount_minor<=o.amount_minor-o.paid_minor AND e.reversal_of_entry_id IS NULL
  AND NOT EXISTS (SELECT 1 FROM journal_entries r WHERE r.family_id=e.family_id
    AND r.book_id=e.book_id AND r.reversal_of_entry_id=e.id)
  AND NOT EXISTS (SELECT 1 FROM obligation_payments p WHERE p.family_id=e.family_id
    AND p.book_id=e.book_id AND p.entry_id=e.id AND p.unlinked_reason IS NULL)
  AND NOT EXISTS (SELECT 1 FROM invoice_match_current im WHERE im.family_id=e.family_id
    AND im.book_id=e.book_id AND im.entry_id=e.id AND im.state='matched')
ORDER BY e.id DESC LIMIT 51 OFFSET ?`;

function breakdown(kind:string,amount:string,raw:unknown) {
  if (raw===undefined) return [null,null,null,null,null];
  if (!raw || typeof raw!=="object" || Array.isArray(raw)) return null;
  const keys = kind==="loan" ? ["principalMinor","interestMinor","feeMinor"] :
    kind==="card" ? ["statementMinor","minimumMinor"] : [];
  if (!keys.length || Object.keys(raw).length!==keys.length) return null;
  const values = keys.map(k=>(raw as Record<string,unknown>)[k]);
  if (values.some(v=>typeof v!=="string" || !/^(0|[1-9]\d{0,12})$/.test(v) || Number(v)>1e12)) return null;
  // All values and their sum remain below 2^53.
  const [a,b,c] = values.map(Number);
  const total=Number(amount);
  if (kind==="loan") return a+b+c===total ? [a,b,c,null,null] : null;
  return b<=total && total<=a ? [null,null,null,a,b] : null;
}

export async function obligationsRoute(request: Request,db: Database,headers: Headers) {
  const url = new URL(request.url);
  const match = /^\/api\/v1\/books\/([\w-]{1,128})\/obligations(?:\/([\w-]{1,128})\/(candidates|payments|unlink|cancel))?$/.exec(url.pathname);
  if (!match) return;
  const [,book,obligation,operation] = match;
  const json = (data:unknown,status=200)=>Response.json(data,{status,headers});
  const error = (code:string,status=400)=>json({code,requestId:headers.get("x-request-id")},status);
  const user = await authenticatedUser(request,db);
  if (!user) return error("AUTH_REQUIRED",401);
  const params = url.searchParams;
  const family = params.get("familyId") ?? "";
  if (!identifier.test(family)) return error("INVALID_INPUT");
  const access = await db.prepare(`SELECT m.role,b.currency FROM books b
    JOIN family_memberships m ON m.family_id=b.family_id AND m.revoked_at IS NULL
    WHERE b.family_id=? AND b.id=? AND m.user_id=? AND b.archived_at IS NULL`)
    .bind(family,book,user.id).first<{role:string;currency:string}>();
  if (!access) return error("NOT_FOUND",404);
  const {currency,role} = access;
  if (request.method==="GET") {
    const raw = params.get("offset") ?? "0";
    if (!/^(0|[1-9]\d{0,8})$/.test(raw)) return error("INVALID_INPUT");
    const offset = Number(raw);
    if (operation==="candidates") {
      if (!["owner","administrator"].includes(role)) return error("NOT_FOUND",404);
      const date = params.get("date");
      if (!validDate(date)) return error("INVALID_INPUT");
      const {results} = await db.prepare(listCandidates).bind(family,book,obligation,date,offset).all();
      return json({currency,entries:results.slice(0,50),nextOffset:results.length>50 ? offset+50 : null});
    }
    if (operation) return error("METHOD_NOT_ALLOWED",405);
    const selectedContract = params.get("contractId");
    if (selectedContract!==null && !identifier.test(selectedContract)) return error("INVALID_INPUT");
    const direction = params.get("direction");
    const state = params.get("state");
    if ((direction!==null && !["payable","receivable"].includes(direction)) ||
        (state!==null && !["open","closed"].includes(state))) return error("INVALID_INPUT");
    const {results} = await db.prepare(listObligations)
      .bind(family,book,selectedContract,selectedContract,direction,direction,state,offset,family,book).all<ObligationRow>();
    const {payableMinor,receivableMinor} = results[0];
    const obligations = results.slice(0,50).filter(row=>row.id)
      .map(({paymentsJson,detailsJson,contractId,contractName,payableMinor,receivableMinor,...row})=>({...row,
        ...(contractId ? {contractId,contractName} : {}),
        ...(detailsJson ? {breakdown:JSON.parse(detailsJson)} : {}),payments:JSON.parse(paymentsJson)}));
    return json({currency,payableMinor,receivableMinor,obligations,nextOffset:results.length>50 ? offset+50 : null});
  }

  if (request.method!=="POST" || operation==="candidates") return error("METHOD_NOT_ALLOWED",405);
  if (request.headers.get("origin")!==url.origin) return error("ORIGIN_REQUIRED",403);
  if (!["owner","administrator"].includes(role)) return error("NOT_FOUND",404);
  const body = await readJsonObject(request,4096);
  if (body.currency!==currency) return error("INVALID_INPUT");
  if (!operation) {
    const key = request.headers.get("idempotency-key") ?? "";
    if (!identifier.test(key)) return error("IDEMPOTENCY_KEY_REQUIRED");
    const {direction,kind,amountMinor,dueDate} = body;
    const counterparty = typeof body.counterparty==="string" ? body.counterparty.trim() : "";
    const note = typeof body.note==="string" ? body.note.trim() : "";
    if ((direction!=="payable" && direction!=="receivable") || typeof kind!=="string" ||
        !["invoice","loan","card","other"].includes(kind) || (kind==="card" && direction!=="payable") ||
        !counterparty || counterparty.length>100 || /[\x00-\x1f\x7f]/.test(counterparty) ||
        note.length>500 || (body.note!==undefined && typeof body.note!=="string") || note.includes("\0") ||
        typeof amountMinor!=="string" || !/^[1-9]\d{0,12}$/.test(amountMinor) || BigInt(amountMinor)>1000000000000n ||
        !validDate(dueDate)) return error("INVALID_INPUT");
    const contract=body.contractId;
    if (contract!==undefined && (typeof contract!=="string" || !identifier.test(contract) ||
        !["loan","card"].includes(kind))) return error("INVALID_INPUT");
    const parts=breakdown(kind,amountMinor,body.breakdown);
    if (!parts) return error("INVALID_FINANCE_SCHEDULE");
    const id=crypto.randomUUID();
    const insert = db.prepare(`INSERT INTO obligations
      (family_id,book_id,id,direction,kind,counterparty,amount_minor,due_date,note,actor_id,recorded_at,idempotency_key)
      SELECT b.family_id,b.id,?,?,?,?,?,?,?,?,?,? FROM books b ${writable}
      ON CONFLICT DO NOTHING`)
      .bind(id,direction,kind,counterparty,Number(amountMinor),dueDate,note,user.id,Date.now(),key,
        user.id,family,book,currency);
    // A replay has a fresh id that was never inserted. Never attach new details to an earlier forecast.
    const writes=[insert];
    if (body.breakdown!==undefined) writes.push(
      db.prepare(`INSERT INTO finance_schedule_details
        SELECT family_id,book_id,id,?,?,?,?,? FROM obligations WHERE family_id=? AND book_id=? AND id=?`)
        .bind(...parts,family,book,id)
    );
    if (contract) writes.push(db.prepare(`INSERT INTO finance_schedule_links
      SELECT family_id,book_id,id,? FROM obligations WHERE family_id=? AND book_id=? AND id=?`)
      .bind(contract,family,book,id));
    let created;
    try {
      created=writes.length===1 ? await insert.run() : (await db.batch(writes))[0];
    } catch (cause) {
      if (cause instanceof Error && cause.message.includes("FINANCE_LINK_CONFLICT"))
        return error("FINANCE_LINK_CONFLICT",409);
      throw cause;
    }
    if (created.meta.changes===1) return json({id},201);
    const replay = await db.prepare(`SELECT o.id FROM obligations o
      LEFT JOIN finance_schedule_details d ON d.family_id=o.family_id AND d.book_id=o.book_id AND d.obligation_id=o.id
      LEFT JOIN finance_schedule_links l ON l.family_id=o.family_id AND l.book_id=o.book_id AND l.obligation_id=o.id
      WHERE o.family_id=? AND o.book_id=? AND actor_id=? AND l.contract_id IS ?
      AND idempotency_key=? AND direction=? AND kind=? AND counterparty=? AND amount_minor=? AND due_date=? AND note=?
      AND principal_minor IS ? AND interest_minor IS ? AND fee_minor IS ? AND statement_minor IS ? AND minimum_minor IS ?`)
      .bind(family,book,user.id,contract??null,key,direction,kind,counterparty,Number(amountMinor),dueDate,note,...parts).first();
    return replay ? json(replay,201) : error("IDEMPOTENCY_CONFLICT",409);
  }

  const {revision} = body;
  const entry = operation==="cancel" ? null : body.entryId;
  const reason = operation==="payments" ? null : typeof body.reason==="string" ? body.reason.trim() : "";
  if (typeof revision!=="number" || !Number.isSafeInteger(revision) || revision<1 || revision===Number.MAX_SAFE_INTEGER ||
      (operation!=="cancel" && (typeof entry!=="string" || !identifier.test(entry))) ||
      (reason!==null && (!reason || reason.length>500 || reason.includes("\0")))) return error("INVALID_INPUT");
  const entryId = typeof entry==="string" ? entry : null;
  // The trigger validates revision, outstanding amount, direction and unique assignment in the same write.
  try {
    const event = await db.prepare(`INSERT INTO obligation_events
      (family_id,book_id,obligation_id,revision,action,entry_id,linked_revision,reason,actor_id,recorded_at)
      SELECT b.family_id,b.id,?,?,?,?,
        CASE WHEN ?='unlink' THEN (SELECT p.revision FROM obligation_payments p WHERE p.family_id=b.family_id
          AND p.book_id=b.id AND p.obligation_id=? AND p.entry_id=? AND p.unlinked_reason IS NULL) END,
        ?,?,? FROM books b ${writable} RETURNING revision`)
      .bind(obligation,revision+1,operation==="payments" ? "payment" : operation,entryId,
        operation,obligation,entryId,reason,user.id,Date.now(),user.id,family,book,currency).first();
    return event ? json(event,201) : error("NOT_FOUND",404);
  } catch (cause) {
    if (cause instanceof Error && cause.message.includes("OBLIGATION_CONFLICT")) return error("OBLIGATION_CONFLICT",409);
    throw cause;
  }
}
