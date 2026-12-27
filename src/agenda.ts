import type { Database } from "./database.ts";
import { readJsonObject } from "./http.ts";
import { authenticatedUser } from "./identity/routes.ts";

const identifier = /^[\w-]{1,128}$/;
const validDate = (value: unknown): value is string => typeof value === "string" &&
  /^[1-9]\d{3}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0,10) === value;

const access = `SELECT b.currency, m.role FROM books b JOIN family_memberships m
  ON m.family_id=b.family_id AND m.revoked_at IS NULL
  WHERE b.family_id=? AND b.id=? AND b.archived_at IS NULL AND m.user_id=?`;
const editor = access + " AND m.role IN ('owner','administrator')";

export const monthlyFlows = `SELECT effective_date AS date,
  COUNT(DISTINCT source_kind||':'||source_id) AS movements,
  CAST(SUM(CASE WHEN account_kind='income' THEN signed_minor ELSE 0 END) AS TEXT) AS incomeMinor,
  CAST(SUM(CASE WHEN account_kind='expense' THEN signed_minor ELSE 0 END) AS TEXT) AS expenseMinor
  FROM result_lines_v2
  WHERE family_id=? AND book_id=? AND effective_date BETWEEN ? AND ?
  GROUP BY effective_date ORDER BY effective_date`;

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

export async function agendaRoute(request: Request, db: Database, headers: Headers) {
  const url = new URL(request.url);
  const match = /^\/api\/v1\/books\/([\w-]{1,128})\/(calendar|notes|suppliers)(?:\/([\w-]{1,128}))?$/.exec(url.pathname);
  if (!match) return;
  const [, book, resource, id] = match;
  const json = (data: unknown, status = 200) => Response.json(data,{headers,status});
  const error = (code: string, status = 400) => json({code, requestId:headers.get("x-request-id")},status);
  const actor = await authenticatedUser(request,db);
  if (!actor) return error("AUTH_REQUIRED",401);
  const family = url.searchParams.get("familyId") ?? "";
  if (!identifier.test(family)) return error("INVALID_INPUT");
  const scope = [family,book,actor.id];
  const canRead = request.method === "GET";
  const permission = await db.prepare(canRead ? access : editor).bind(...scope).first<{currency:string;role:string}>();
  if (!permission) return error("NOT_FOUND",404);
  if (canRead && resource === "calendar" && !id) {
    const month = url.searchParams.get("month");
    if (!month || !validDate(month+"-01")) return error("INVALID_MONTH");
    const bounds = [family,book,month+"-01",month+"-31"];
    const {results:days} = await db.prepare(monthlyFlows).bind(...bounds).all();
    const {results:financeCash} = await db.prepare(monthlyFinanceCash).bind(...bounds).all();
    const {results:notes} = await db.prepare(`SELECT id,effective_date AS date,kind,body,created_at AS createdAt,
      completed_at AS completedAt FROM financial_notes
      WHERE family_id=? AND book_id=? AND effective_date BETWEEN ? AND ?
      ORDER BY effective_date,created_at,id LIMIT 201`).bind(...bounds).all();
    if (notes.length>200) return error("NOTES_LIMIT",422);
    const {results:pending} = await db.prepare(`SELECT id,effective_date AS date,kind,body
      FROM financial_notes WHERE family_id=? AND book_id=? AND completed_at IS NULL
      AND kind IN ('reminder','due') ORDER BY effective_date,id LIMIT 11`).bind(family,book).all();
    const {results:dues}=await db.prepare(monthlyDues).bind(...bounds).all();
    return json({month,currency:permission.currency,days,financeCash,dues,notes,pending:pending.slice(0,10),hasMore:pending.length>10});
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
