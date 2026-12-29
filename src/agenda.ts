import { supplierDirectory } from "./supplier-directory.ts";
import type { Database } from "./database.ts";
import { readJsonObject } from "./http.ts";
import { authenticatedSessionHash, authenticatedUser } from "./identity/routes.ts";

const identifier = /^[\w-]{1,128}$/;
const validDate = (value: unknown): value is string => typeof value === "string" &&
  /^[1-9]\d{3}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0,10) === value;

const access = `SELECT b.currency, m.role FROM books b JOIN family_memberships m
  ON m.family_id=b.family_id AND m.revoked_at IS NULL
  WHERE b.family_id=? AND b.id=? AND b.archived_at IS NULL AND m.user_id=?`;
const editor = access + " AND m.role IN ('owner','administrator')";

// Each entry has a single category, so summarize in date-index order without
// sorting all IDs. Financing can have several result legs per event. Collapse
// these before counting movements. Only daily rows enter the final merge.
export const monthlyFlows = `WITH finance AS (
  SELECT e.effective_date AS date,e.id,
    SUM(CASE WHEN a.kind='income' THEN CASE p.side WHEN 'credit' THEN p.amount_minor ELSE -p.amount_minor END ELSE 0 END) AS income,
    SUM(CASE WHEN a.kind='expense' THEN CASE p.side WHEN 'debit' THEN p.amount_minor ELSE -p.amount_minor END ELSE 0 END) AS expense
  FROM finance_events e
  CROSS JOIN finance_postings p ON p.family_id=e.family_id AND p.book_id=e.book_id AND p.event_id=e.id
  CROSS JOIN ledger_accounts a ON a.family_id=p.family_id AND a.book_id=p.book_id AND a.id=p.account_id
  WHERE e.family_id=? AND e.book_id=? AND e.effective_date BETWEEN ? AND ?
    AND a.kind IN ('income','expense')
  GROUP BY e.effective_date,e.id
), daily AS (
  SELECT e.effective_date AS date,COUNT(*) AS movements,
    SUM(CASE WHEN a.kind='income' THEN CASE e.kind WHEN 'income' THEN e.amount_minor ELSE -e.amount_minor END ELSE 0 END) AS income,
    SUM(CASE WHEN a.kind='expense' THEN CASE e.kind WHEN 'expense' THEN e.amount_minor ELSE -e.amount_minor END ELSE 0 END) AS expense
  FROM journal_entries e
  CROSS JOIN ledger_accounts a ON a.family_id=e.family_id AND a.book_id=e.book_id AND a.id=e.category_account_id
  WHERE e.family_id=? AND e.book_id=? AND e.effective_date BETWEEN ? AND ?
    AND a.kind IN ('income','expense')
  GROUP BY e.effective_date
  UNION ALL
  SELECT date,COUNT(*),SUM(income),SUM(expense) FROM finance GROUP BY date
)
SELECT date,SUM(movements) AS movements,CAST(SUM(income) AS TEXT) AS incomeMinor,CAST(SUM(expense) AS TEXT) AS expenseMinor
FROM daily GROUP BY date ORDER BY date`;

// Read only the cash leg of each financing event. Principal never enters income
// or expenses. Group independently of installment allocations and category legs.
export const monthlyFinanceCash = `SELECT e.effective_date AS date,e.method,COUNT(*) AS movements,
  CAST(SUM(CASE p.side WHEN 'debit' THEN p.amount_minor ELSE 0 END) AS TEXT) AS incomingMinor,
  CAST(SUM(CASE p.side WHEN 'credit' THEN p.amount_minor ELSE 0 END) AS TEXT) AS outgoingMinor
  FROM finance_events e JOIN finance_postings p
    ON p.family_id=e.family_id AND p.book_id=e.book_id AND p.event_id=e.id AND p.account_id=e.cash_account_id
  WHERE e.family_id=? AND e.book_id=? AND e.effective_date BETWEEN ? AND ?
  GROUP BY e.effective_date,e.method ORDER BY e.effective_date,e.method`;

// Unpaid commitments are distinct from posted results. Keep at most one row per date.
export const monthlyDues = `WITH remaining AS MATERIALIZED (
  SELECT due_date,direction,amount_minor-paid_minor AS amount FROM obligation_status
  WHERE family_id=? AND book_id=? AND due_date BETWEEN ? AND ? AND cancelled_at IS NULL
)
SELECT due_date AS date,COUNT(*) AS count,
  CAST(SUM(CASE WHEN direction='payable' THEN amount ELSE 0 END) AS TEXT) AS payableMinor,
  CAST(SUM(CASE WHEN direction='receivable' THEN amount ELSE 0 END) AS TEXT) AS receivableMinor
FROM remaining WHERE amount>0 GROUP BY due_date ORDER BY due_date`;

// One D1 snapshot including authorization. CASE is lazy in SQLite: denied
// requests never read note bodies or run the aggregate subqueries. Every user
// string is escaped by json_object. Money has already been cast to TEXT.
export const calendarSnapshot = `WITH actor AS (
  SELECT u.id FROM sessions s JOIN users u ON u.id=s.user_id AND u.disabled_at IS NULL
  WHERE s.token_hash=? AND s.revoked_at IS NULL AND s.expires_at>?
), allowed AS (
  SELECT b.currency FROM actor u JOIN family_memberships m ON m.user_id=u.id AND m.revoked_at IS NULL
  JOIN books b ON b.family_id=m.family_id AND b.archived_at IS NULL WHERE b.family_id=? AND b.id=?
), notes AS MATERIALIZED (
  SELECT id,effective_date AS date,kind,body,created_at AS createdAt,completed_at AS completedAt
  FROM financial_notes WHERE family_id=? AND book_id=? AND effective_date BETWEEN ? AND ?
  ORDER BY effective_date,created_at,id LIMIT 201
), pending AS MATERIALIZED (
  SELECT id,effective_date AS date,kind,body FROM financial_notes WHERE family_id=? AND book_id=?
    AND completed_at IS NULL AND kind IN ('reminder','due') ORDER BY effective_date,id LIMIT 11
)
SELECT CASE
  WHEN NOT EXISTS(SELECT 1 FROM actor) THEN 'AUTH_REQUIRED'
  WHEN ?=0 THEN 'INVALID_INPUT'
  WHEN NOT EXISTS(SELECT 1 FROM allowed) THEN 'NOT_FOUND'
  WHEN ? IS NULL THEN 'INVALID_MONTH'
  WHEN (SELECT COUNT(*) FROM notes)>200 THEN 'NOTES_LIMIT'
  ELSE json_object('month',?,'currency',(SELECT currency FROM allowed),
    'days',json((SELECT json_group_array(json_object('date',date,'movements',movements,
      'incomeMinor',incomeMinor,'expenseMinor',expenseMinor)) FROM (${monthlyFlows}))),
    'financeCash',json((SELECT json_group_array(json_object('date',date,'method',method,'movements',movements,
      'incomingMinor',incomingMinor,'outgoingMinor',outgoingMinor)) FROM (${monthlyFinanceCash}))),
    'dues',json((SELECT json_group_array(json_object('date',date,'count',count,
      'payableMinor',payableMinor,'receivableMinor',receivableMinor)) FROM (${monthlyDues}))),
    'notes',json((SELECT json_group_array(json_object('id',id,'date',date,'kind',kind,'body',body,
      'createdAt',createdAt,'completedAt',completedAt)) FROM (SELECT * FROM notes ORDER BY date,createdAt,id))),
    'pending',json((SELECT json_group_array(json_object('id',id,'date',date,'kind',kind,'body',body))
      FROM (SELECT * FROM pending ORDER BY date,id LIMIT 10))),
    'hasMore',json(CASE WHEN (SELECT COUNT(*) FROM pending)>10 THEN 'true' ELSE 'false' END)
  ) END AS payload`;

export async function agendaRoute(request: Request, db: Database, headers: Headers) {
  const url = new URL(request.url);
  const match = /^\/api\/v1\/books\/([\w-]{1,128})\/(calendar|notes|suppliers|supplier-directory)(?:\/([\w-]{1,128}))?$/.exec(url.pathname);
  if (!match) return;
  const [, book, resource, id] = match;
  const json = (data: unknown, status = 200) => Response.json(data,{headers,status});
  const error = (code: string, status = 400) => json({code, requestId:headers.get("x-request-id")},status);
  const family = url.searchParams.get("familyId") ?? "";
  if (request.method==="GET" && resource==="calendar" && !id) {
    const hash=await authenticatedSessionHash(request);
    if (!hash) return error("AUTH_REQUIRED",401);
    const input=url.searchParams.get("month");
    const month=input && validDate(input+"-01") ? input : null;
    const validFamily=identifier.test(family);
    const pair=[validFamily?family:"",book];
    const bounds=[...pair,month+"-01",month+"-31"];
    const row=await db.prepare(calendarSnapshot).bind(hash,Date.now(),...pair,...bounds,...pair,
      Number(validFamily),month,month,...bounds,...bounds,...bounds,...bounds).first<{payload:string}>();
    if(!row) return error("INTERNAL_ERROR",500);
    const {payload}=row;
    if(payload==="AUTH_REQUIRED") return error(payload,401);
    if(payload==="NOT_FOUND") return error(payload,404);
    if(payload==="NOTES_LIMIT") return error(payload,422);
    if(payload==="INVALID_MONTH" || payload==="INVALID_INPUT") return error(payload);
    if(!payload.startsWith("{")) return error("INTERNAL_ERROR",500);
    const responseHeaders=new Headers(headers);
    responseHeaders.set("content-type","application/json");
    return new Response(payload,{headers:responseHeaders});
  }
  const actor = await authenticatedUser(request,db);
  if (!actor) return error("AUTH_REQUIRED",401);
  if (!identifier.test(family)) return error("INVALID_INPUT");
  const scope = [family,book,actor.id];
  const canRead = request.method === "GET";
  const permission = await db.prepare(canRead ? access : editor).bind(...scope).first<{currency:string;role:string}>();
  if (!permission) return error("NOT_FOUND",404);
  if (resource === "supplier-directory") {
    if (!["owner","administrator"].includes(permission.role)) return error("NOT_FOUND",404);
    return supplierDirectory(request,db,headers,family,book,actor.id,permission.currency,id);
  }
  if (canRead && resource === "suppliers" && !id) {
    const {results:suppliers} = await db.prepare(`SELECT id,name,revision,archived_at AS archivedAt FROM suppliers
      WHERE family_id=? AND book_id=? ORDER BY name_key,id`).bind(family,book).all();
    return json({suppliers});
  }
  if (resource === "calendar" || request.method !== (id ? "PATCH" : "POST")) return error("METHOD_NOT_ALLOWED",405);
  if (request.headers.get("origin") !== url.origin) return error("ORIGIN_REQUIRED",403);
  const input = await readJsonObject(request,4096);
  const now = Date.now();
  if (resource === "notes") {
    if (id) {
      if (input.completed !== true) return error("INVALID_INPUT");
      const row = await db.prepare(`UPDATE financial_notes
        SET completed_at=COALESCE(completed_at,?),completed_by=COALESCE(completed_by,?)
        WHERE family_id=? AND book_id=? AND id=? AND kind IN ('due','reminder') AND EXISTS (${editor})
        RETURNING id,completed_at AS completedAt`).bind(now,actor.id,family,book,id,...scope).first();
      return row ? json(row) : error("NOT_FOUND",404);
    }
    const {date,kind} = input;
    const body = typeof input.body === "string" ? input.body.trim() : "";
    const key = request.headers.get("idempotency-key") ?? "";
    if (!validDate(date) || !body || body.length>500 || !identifier.test(key) ||
        (kind!=="note" && kind!=="due" && kind!=="reminder")) return error("INVALID_INPUT");
    const month = date.slice(0,7);
    const row = await db.prepare(`INSERT INTO financial_notes
      (family_id,book_id,id,effective_date,kind,body,created_at,actor_id)
      SELECT ?,?,?,?,?,?,?,? WHERE EXISTS (${editor}) AND
      (SELECT COUNT(*) FROM financial_notes WHERE family_id=? AND book_id=? AND effective_date BETWEEN ? AND ?) < 200
      ON CONFLICT DO NOTHING RETURNING id`)
      .bind(family,book,key,date,kind,body,now,actor.id,...scope,family,book,month+"-01",month+"-31").first();
    if (row) return json(row,201);
    const previous = await db.prepare(`SELECT id FROM financial_notes WHERE family_id=? AND book_id=? AND id=?
      AND effective_date=? AND kind=? AND body=? AND actor_id=?`).bind(family,book,key,date,kind,body,actor.id).first();
    return previous ? json(previous,201) : error("NOTE_CONFLICT_OR_LIMIT",409);
  }
  const name = typeof input.name === "string" ? input.name.trim().normalize("NFC").replace(/\s+/g," ") : "";
  const nameKey = name.toLowerCase();
  if (name.length>120 || (!name && (!id || input.name !== undefined))) return error("INVALID_INPUT");
  if (!id) {
    const row = await db.prepare(`INSERT INTO suppliers (family_id,book_id,id,name,name_key,updated_at,actor_id)
      SELECT ?,?,?,?,?,?,? WHERE EXISTS (${editor}) AND
      (SELECT COUNT(*) FROM suppliers WHERE family_id=? AND book_id=?) < 500
      ON CONFLICT DO NOTHING RETURNING id,name,revision`)
      .bind(family,book,crypto.randomUUID(),name,nameKey,now,actor.id,...scope,family,book).first();
    return row ? json(row,201) : error("SUPPLIER_CONFLICT_OR_LIMIT",409);
  }
  const {revision,archived} = input;
  if (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision<1 ||
      (name ? archived !== undefined : typeof archived !== "boolean")) return error("INVALID_INPUT");
  const row = await db.prepare(`UPDATE OR IGNORE suppliers SET
    name=COALESCE(?,name),name_key=COALESCE(?,name_key),
    archived_at=CASE WHEN ? THEN archived_at ELSE ? END,
    revision=revision+1, updated_at=?, actor_id=?
    WHERE family_id=? AND book_id=? AND id=? AND revision=? AND EXISTS (${editor})
    RETURNING id,name,archived_at AS archivedAt,revision`)
    .bind(name||null,nameKey||null,Number(Boolean(name)),archived ? now : null,now,actor.id,family,book,id,revision,...scope).first();
  return row ? json(row) : error("SUPPLIER_CONFLICT",409);
}
