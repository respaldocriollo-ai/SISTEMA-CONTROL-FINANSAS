import {parseSupplies} from "./visit-supplies.ts";
import {stockAlerts} from "./stock-alerts.ts";
import {receptionPending} from "./reception-reviews.ts";
import {journalNotices} from "./journal-notices.ts";
import {reportSql} from "./category-report.ts";
import { paymentLines } from "./domain/payment-splits.ts";
import type { Database } from "./database.ts";
import { readJsonObject } from "./http.ts";
import { tokenHash } from "./identity/crypto.ts";
import { authenticatedUser, authenticatedSessionHash, authenticatedUserSql } from "./identity/routes.ts";

interface Book {
  kind?:string;
  timeZone: string;
  currency: string;
  archivedAt: string | null;
  role: string;
  grantId: string | null;
}

interface Entry {
  id: string;
  kind: string;
  effectiveDate: string;
  currency: string;
  amountMinor: string;
  note: string;
  supplierId?: string | null;
  supplierName?: string | null;
  recordedBy?: string | null;
  lateReason: string | null;
  cashAccountId: string;
  categoryAccountId: string;
  createdAt: number;
  paymentsJson?: string | null;
  reversalOfEntryId?: string | null;
  reversalReason?: string | null;
  reversedByEntryId?: string | null;
  importBatchId?: string | null;
  importRowNumber?: number | null;
  attendanceRecord?: number;
  requestHash?: string;
}

const entryFields = `journal_entries.id, journal_entries.kind, effective_date AS effectiveDate,
  journal_entries.currency, CAST(amount_minor AS TEXT) AS amountMinor, note, late_reason AS lateReason,
  cash_account_id AS cashAccountId, category_account_id AS categoryAccountId, journal_entries.created_at AS createdAt,
  payment_lines AS paymentsJson, reversal_of_entry_id AS reversalOfEntryId, reversal_reason AS reversalReason,
  attendance_record AS attendanceRecord,
  supplier_id AS supplierId, supplier_name AS supplierName,
  (SELECT reversal.id FROM journal_entries reversal WHERE reversal.family_id = journal_entries.family_id
    AND reversal.book_id = journal_entries.book_id AND reversal.reversal_of_entry_id = journal_entries.id LIMIT 1) AS reversedByEntryId`;
const idPattern = /^[a-zA-Z0-9_-]{1,128}$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

function receipt({ paymentsJson, ...entry }: Entry) {
  const payments = paymentsJson ? JSON.parse(paymentsJson) : null;
  return payments ? { ...entry, payments: payments.map((line: { accountId: string; method: string; amountMinor: number }) =>
    ({ ...line, amountMinor: String(line.amountMinor) })) } : entry;
}

function validDate(value: string): boolean {
  if (!datePattern.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

export const journalPath = /^\/api\/v1\/books\/([a-zA-Z0-9_-]{1,128})\/(entries|accounts|summary|report|notifications|sync)(?:\/([a-zA-Z0-9_-]{1,128})\/(reverse))?$/;

export async function journalRoute(request: Request, db: Database, headers: Headers): Promise<Response | undefined> {
  const url = new URL(request.url);
  const path = journalPath.exec(url.pathname);
  if (!path) return;
  const [, bookId, resource, targetEntryId, action] = path;
  const json = (value: unknown, status = 200) => Response.json(value, { status, headers });
  const error = (code: string, status: number) => json({ code, requestId: headers.get("x-request-id") }, status);

  if(resource==="report" && request.method==="GET" && !action){
    const session=await authenticatedSessionHash(request);
    if(!session) return error("AUTH_REQUIRED",401);
    const family=url.searchParams.get("familyId")??"";
    const from=url.searchParams.get("from")??"",to=url.searchParams.get("to")??"";
    const validFamily=idPattern.test(family);
    const validRange=validDate(from) && validDate(to) && from<=to && Date.parse(to)-Date.parse(from)<=366*86_400_000;
    // Empty indexed range for malformed dates preserves 401/404 precedence
    // without expanding transactions for a request that will be rejected.
    const range=validRange?[from,to]:["1","0"];
    const {results}=await db.prepare(reportSql)
      .bind(session,Date.now(),validFamily?family:null,bookId,...range,...range)
      .all<{part:number;n:number;authenticated:number|null;currency:string|null;incomeMinor:string;expenseMinor:string;payload:string}>();
    const [totals,...groups]=results;
    if(!totals?.authenticated) return error("AUTH_REQUIRED",401);
    if(!validFamily) return error("INVALID_INPUT",400);
    if(!totals.currency) return error("NOT_FOUND",404);
    if(!validRange) return error("INVALID_DATE_RANGE",400);
    if(totals.n>1000) return error("REPORT_CATEGORY_LIMIT",422);
    if(groups.reduce((n,g)=>n+g.n,0)>1000) return error("REPORT_ENTRY_LIMIT",422);
    const {incomeMinor,expenseMinor}=totals;
    const meta=JSON.stringify({from,to,currency:totals.currency,incomeMinor,expenseMinor,
      netMinor:String(BigInt(incomeMinor)-BigInt(expenseMinor))});
    const transactions=groups.map(g=>g.payload.slice(1,-1)).join(",");
    headers.set("content-type","application/json");
    return new Response(meta.slice(0,-1)+',"categories":'+totals.payload+',"transactions":['+transactions+']}',{headers});
  }
  // Read-only summaries require a family membership. Resolve it in the
  // session lookup, preserving the distinction between 401 and hidden books.
  if (resource==="summary" && request.method==="GET" && !action) {
    const session=await authenticatedSessionHash(request);
    if(!session) return error("AUTH_REQUIRED",401);
    const family=url.searchParams.get("familyId") ?? "";
    const access=await db.prepare(`WITH actor AS (${authenticatedUserSql})
      SELECT books.currency,books.kind,m.role FROM actor
      LEFT JOIN family_memberships m ON m.user_id=actor.id AND m.family_id=? AND m.revoked_at IS NULL
      LEFT JOIN books ON books.family_id=m.family_id AND books.id=?`)
      .bind(session,Date.now(),family,bookId).first<{currency:string|null;kind:string;role:string}>();
    if(!access) return error("AUTH_REQUIRED",401);
    if(!idPattern.test(family)) return error("INVALID_INPUT",400);
    if(!access.currency) return error("NOT_FOUND",404);
    const from=url.searchParams.get("from") ?? "", to=url.searchParams.get("to") ?? "";
    if(!validDate(from) || !validDate(to) || from>to || Date.parse(to)-Date.parse(from)>366*86_400_000)
      return error("INVALID_DATE_RANGE",400);
    const summary=await journalSummary(db,family,bookId,access.currency,from,to);
    if(access.kind!=="project"||!["owner","administrator"].includes(access.role))return json(summary);
    const fees=await db.prepare(`WITH movements AS (
      SELECT cash_id,earned amount,CASE WHEN day BETWEEN ? AND ? THEN earned ELSE 0 END period
        FROM fee_active_items WHERE family_id=? AND book_id=?
      UNION ALL SELECT e.cash_id,CASE WHEN r.id IS NULL THEN -e.amount ELSE 0 END,
        CASE WHEN r.effective_date BETWEEN ? AND ? THEN e.amount ELSE 0 END -
        CASE WHEN e.to_day BETWEEN ? AND ? THEN e.amount ELSE 0 END
        FROM fee_events e LEFT JOIN journal_entries r ON r.family_id=e.family_id AND r.book_id=e.book_id AND r.reversal_of_entry_id=e.payment_id
        WHERE e.family_id=? AND e.book_id=? AND e.payment_id IS NOT NULL
    ), by_cash AS (SELECT cash_id,sum(amount) balance,sum(period) movement FROM movements GROUP BY cash_id)
    SELECT CAST(sum(max(balance,0)) AS TEXT) due,CAST(sum(max(-balance,0)) AS TEXT) advance,CAST(sum(movement) AS TEXT) delta FROM by_cash`)
      .bind(from,to,family,bookId,from,to,from,to,family,bookId).first<{due:string;advance:string;delta:string}>();
    return fees?.due?json({...summary,fees:{due:fees.due,advance:fees.advance,adjusted:String(BigInt(summary.netMinor)-BigInt(fees.delta))}}):json(summary);
  }
  const user = await authenticatedUser(request, db);
  if (!user) return error("AUTH_REQUIRED", 401);
  const familyId = url.searchParams.get("familyId") ?? "";
  if (!idPattern.test(familyId)) return error("INVALID_INPUT", 400);

  const book = await db.prepare(`SELECT books.time_zone AS timeZone, books.currency, books.kind, books.archived_at AS archivedAt,
    COALESCE(members.role, 'cashier') AS role, grant.id AS grantId
    FROM books LEFT JOIN family_memberships members ON members.family_id = books.family_id
      AND members.user_id = ? AND members.revoked_at IS NULL
    LEFT JOIN cashier_grants grant ON grant.family_id = books.family_id AND grant.book_id = books.id
      AND grant.user_id = ? AND grant.revoked_at IS NULL
    WHERE books.family_id = ? AND books.id = ? AND (members.user_id IS NOT NULL OR grant.id IS NOT NULL)`)
    .bind(user.id, user.id, familyId, bookId).first<Book>();
  if (!book) return error("NOT_FOUND", 404);

  // Journal rows are append-only. A reversal creates a row as well. Probe the
  // indexed date window before asking for a full dashboard refresh.
  if(resource==="sync"){
    if(action||request.method!=="GET")return error("METHOD_NOT_ALLOWED",405);
    if(book.archivedAt)return error("NOT_FOUND",404);
    const from=url.searchParams.get("from")??"",to=url.searchParams.get("to")??"";
    const cash=url.searchParams.get("cash");
    if(!validDate(from)||!validDate(to)||from>to||Date.parse(to)-Date.parse(from)>30*86400000||
      (cash!==null&&(!idPattern.test(cash)||from!==to)))return error("INVALID_INPUT",400);
    if(book.role!=="cashier"&&cash===null){
      // An older shift may be reviewed today. Use the indexed project
      // sequence for managers, even outside the journal's 30-day window.
      const manager=book.role==="owner"||book.role==="administrator";
      const revision=await db.prepare(`SELECT count(*) + ${manager?`COALESCE((SELECT seq FROM reception_events
          WHERE family_id=? AND book_id=? ORDER BY seq DESC LIMIT 1),0) + COALESCE((SELECT rowid FROM visit_adjustments
          WHERE family_id=? AND book_id=? ORDER BY recorded_at DESC,rowid DESC LIMIT 1),0) + COALESCE((SELECT rowid FROM visit_resolutions
          WHERE family_id=? AND book_id=? ORDER BY recorded_at DESC,rowid DESC LIMIT 1),0) + COALESCE((SELECT max(rowid) FROM fee_events WHERE family_id=? AND book_id=?),0)
          + COALESCE((SELECT max(coalesce(cancelled_at,created_at)) FROM free_visits WHERE family_id=? AND book_id=?),0)
          + COALESCE((SELECT max(updated_at) FROM inventory_items WHERE family_id=? AND book_id=?),0)`:"0"} AS n FROM journal_entries j
        WHERE j.family_id=? AND j.book_id=? AND j.effective_date BETWEEN ? AND ?
        AND EXISTS(SELECT 1 FROM family_memberships WHERE family_id=? AND user_id=? AND revoked_at IS NULL)`)
        .bind(...(manager?[familyId,bookId,familyId,bookId,familyId,bookId,familyId,bookId,familyId,bookId,familyId,bookId]:[]),familyId,bookId,from,to,familyId,user.id).first<{n:number}>();
      return json({revision:revision?.n});
    }
    // Only the acting user's receipts. Do not reveal another cashier's
    // transactions, notes, balances or superseded permissions.
    const staff=book.role==="cashier";
    const scope=staff?`j.cashier_grant_id=? AND EXISTS(
      SELECT 1 FROM cashier_grants g JOIN cashier_accounts a ON a.grant_id=g.id
      JOIN cashier_accounts c ON c.grant_id=g.id WHERE g.id=j.cashier_grant_id
      AND g.user_id=j.actor_id AND g.revoked_at IS NULL AND a.account_id=j.cash_account_id
      AND c.account_id=j.category_account_id)`:
      "EXISTS(SELECT 1 FROM family_memberships m WHERE m.family_id=j.family_id AND m.user_id=j.actor_id AND m.revoked_at IS NULL)";
    const visits=url.searchParams.get("visits")==="1"&&book.kind==="project"&&(staff||book.role==="owner"||book.role==="administrator");
    const free=visits?`UNION ALL SELECT * FROM (
      SELECT 'free:'||v.id AS id,v.effective_date AS day,v.created_at AS at,'free' AS kind,
        v.account_id AS cash,v.category_id AS category,'0' AS amount,v.cancelled_at IS NOT NULL AS reversed
      FROM free_visits v WHERE v.family_id=? AND v.book_id=? AND v.actor_id=? AND v.effective_date BETWEEN ? AND ?
        AND ${staff?`EXISTS(SELECT 1 FROM cashier_grants g JOIN cashier_accounts a ON a.grant_id=g.id
          JOIN cashier_accounts c ON c.grant_id=g.id WHERE g.id=? AND g.family_id=v.family_id AND g.book_id=v.book_id
          AND g.user_id=v.actor_id AND g.revoked_at IS NULL AND v.created_at>=g.created_at
          AND a.account_id=v.account_id AND c.account_id=v.category_id)`:
          `EXISTS(SELECT 1 FROM family_memberships m WHERE m.family_id=v.family_id AND m.user_id=v.actor_id
            AND m.role IN ('owner','administrator') AND m.revoked_at IS NULL)`}
        ${cash===null?"":"AND v.account_id=?"} ORDER BY v.created_at DESC,v.id DESC LIMIT 10)`:"";
    const args=[familyId,bookId,user.id,from,to,...(staff?[book.grantId]:[]),...(cash?[cash]:[])];
    const {results}=await db.prepare(`SELECT * FROM (SELECT j.id,j.effective_date AS day,j.created_at AS at,j.kind,
      j.cash_account_id AS cash,j.category_account_id AS category,CAST(j.amount_minor AS TEXT) AS amount,
      EXISTS(SELECT 1 FROM journal_entries r WHERE r.family_id=j.family_id AND r.book_id=j.book_id AND r.reversal_of_entry_id=j.id) AS reversed
      FROM journal_entries j WHERE j.family_id=? AND j.book_id=? AND j.actor_id=?
      AND j.effective_date BETWEEN ? AND ? AND j.reversal_of_entry_id IS NULL
      AND ${scope} ${cash===null?"":"AND j.cash_account_id=?"}
      ORDER BY j.created_at DESC,j.id DESC LIMIT 10) ${free} ORDER BY at DESC,id DESC LIMIT 10`)
      .bind(...args,...(visits?args:[])).all();
    return json({receipts:results});
  }

  if (action === "reverse") {
    if (request.method !== "POST") return error("METHOD_NOT_ALLOWED", 405);
    if (request.headers.get("origin") !== url.origin) return error("ORIGIN_REQUIRED", 403);
    if (!["owner", "administrator"].includes(book.role)) return error("NOT_FOUND", 404);
    if (book.archivedAt) return error("NOT_FOUND", 404);
    const key = request.headers.get("idempotency-key") ?? "";
    if (!idPattern.test(key)) return error("IDEMPOTENCY_KEY_REQUIRED", 400);
    const body = await readJsonObject(request);
    const effectiveDate = body.effectiveDate;
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    if (typeof effectiveDate !== "string" || !validDate(effectiveDate) || reason.length < 3 || reason.length > 500) {
      return error("INVALID_INPUT", 400);
    }
    const original = await db.prepare(`SELECT ${entryFields} FROM journal_entries
      WHERE family_id = ? AND book_id = ? AND id = ?`)
      .bind(familyId, bookId, targetEntryId).first<Entry>();
    if (!original || original.reversalOfEntryId) return error("NOT_FOUND", 404);
    const data = [original.id, effectiveDate, reason];
    const hash = await tokenHash(JSON.stringify(data));
    const existing = async () => db.prepare(`SELECT ${entryFields}, request_hash AS requestHash FROM journal_entries
      WHERE family_id = ? AND book_id = ? AND actor_id = ? AND idempotency_key = ?`)
      .bind(familyId, bookId, user.id, key).first<Entry & { requestHash: string }>();
    const replay = (row: Entry & { requestHash: string }) => {
      const { requestHash, ...entry } = row;
      return requestHash === hash ? json({ entry: receipt(entry) }, 201) : error("IDEMPOTENCY_CONFLICT", 409);
    };
    const prior = await existing();
    if (prior) return replay(prior);

    const now = new Date();
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en", { timeZone: book.timeZone,
      year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now).map(part => [part.type, part.value]));
    const today = parts.year + "-" + parts.month + "-" + parts.day;
    if (effectiveDate > today) return error("FUTURE_ENTRY", 422);
    const alreadyReversed = await db.prepare(`SELECT 1 AS found FROM journal_entries
      WHERE family_id = ? AND book_id = ? AND reversal_of_entry_id = ? LIMIT 1`)
      .bind(familyId, bookId, original.id).first();
    if (alreadyReversed) return error("ENTRY_ALREADY_REVERSED", 409);

    const id = crypto.randomUUID();
    let inserted;
    try { inserted = await db.prepare(`INSERT INTO journal_entries
      (family_id, book_id, id, actor_id, effective_date, created_at, currency, amount_minor, kind,
       cash_account_id, category_account_id, note, late_reason, idempotency_key, request_hash,
       payment_lines, cashier_grant_id, reversal_of_entry_id, reversal_reason, attendance_record, supplier_id, supplier_name)
      SELECT original.family_id, original.book_id, ?, ?, ?, ?, original.currency, original.amount_minor,
        CASE original.kind WHEN 'income' THEN 'expense' ELSE 'income' END,
        original.cash_account_id, original.category_account_id, ?, ?, ?, ?, original.payment_lines, NULL, original.id, ?, 0, original.supplier_id, original.supplier_name
      FROM journal_entries original
      JOIN books ON books.family_id = original.family_id AND books.id = original.book_id AND books.archived_at IS NULL
      JOIN family_memberships member ON member.family_id = books.family_id AND member.user_id = ?
        AND member.role IN ('owner','administrator') AND member.revoked_at IS NULL
      WHERE original.family_id = ? AND original.book_id = ? AND original.id = ?
        AND original.reversal_of_entry_id IS NULL AND books.currency = original.currency
        AND NOT EXISTS (SELECT 1 FROM journal_entries reversal
          WHERE reversal.family_id = original.family_id AND reversal.book_id = original.book_id
            AND reversal.reversal_of_entry_id = original.id)
      ON CONFLICT DO NOTHING RETURNING id`)
      .bind(id, user.id, effectiveDate, now.getTime(), `Reverso de ${original.id}`, effectiveDate < today ? reason : null,
        key, hash, reason, user.id, familyId, bookId, original.id).first<{ id: string }>();
    } catch(e) {
      if (String(e).includes("VISIT_PROTECTED"))return error("VISIT_PROTECTED",409);
      if (/INVENTORY_|CHANGE_CONFLICT/.test(String(e))) return error("LINKED_BALANCE_CONFLICT",409);
      throw e;
    }
    if (inserted) {
      const reversal = await db.prepare(`SELECT ${entryFields} FROM journal_entries WHERE family_id = ? AND book_id = ? AND id = ?`)
        .bind(familyId, bookId, id).first<Entry>();
      return reversal ? json({ entry: receipt(reversal) }, 201) : error("INTERNAL_ERROR", 500);
    }
    const concurrent = await existing();
    if (concurrent) return replay(concurrent);
    return error("ENTRY_ALREADY_REVERSED", 409);
  }

  if (request.method === "GET") {
    if (book.role === "cashier" && resource !== "accounts") return error("NOT_FOUND", 404);
    if (resource === "notifications") {
      if (!["owner", "administrator"].includes(book.role)) return error("NOT_FOUND", 404);
      const [notifications,pending,stockAlert]=await Promise.all([
        journalNotices(db,familyId,bookId,user.id),receptionPending(db,familyId,bookId,user.id,true),
        book.kind==="project"&&!book.archivedAt?stockAlerts(db,familyId,bookId):undefined
      ]);
      return json({notifications,drawerReview:pending[0]??null,stockAlert});
    }
    if (resource === "accounts") {
      const after = url.searchParams.get("after") ?? "";
      const includeArchived = url.searchParams.get("includeArchived") === "true";
      if (after && !idPattern.test(after)) return error("INVALID_INPUT", 400);
      if (includeArchived && !["owner", "administrator"].includes(book.role)) return error("NOT_FOUND", 404);
      const { results } = await db.prepare(`SELECT id, name, kind, archived_at AS archivedAt FROM ledger_accounts
        WHERE family_id = ? AND book_id = ? AND (? OR archived_at IS NULL) AND id > ?
          AND (? IS NULL OR EXISTS (SELECT 1 FROM cashier_accounts scope JOIN cashier_grants grant ON grant.id = scope.grant_id
            WHERE scope.grant_id = ? AND scope.account_id = ledger_accounts.id AND grant.revoked_at IS NULL))
        ORDER BY id LIMIT 101`).bind(familyId, bookId, Number(includeArchived), after, book.role === "cashier" ? book.grantId : null,
        book.role === "cashier" ? book.grantId : null).all<{ id: string }>();
      return json({ accounts: results.slice(0, 100), nextCursor: results.length > 100 ? results[99].id : null });
    }

    const from = url.searchParams.get("from") ?? "";
    const to = url.searchParams.get("to") ?? "";
    if (!validDate(from) || !validDate(to) || from > to ||
        Date.parse(to) - Date.parse(from) > 366 * 86_400_000) return error("INVALID_DATE_RANGE", 400);

    const cursor = url.searchParams.get("after") ?? "";
    const [afterDate = "", afterId = ""] = cursor.split(":");
    if (cursor && (!validDate(afterDate) || !idPattern.test(afterId) || cursor !== afterDate + ":" + afterId)) {
      return error("INVALID_CURSOR", 400);
    }
    // Only the family managers can identify the author. Never expose an actor ID
    // or a separate user directory to the reader or the cashier.
    const author = ["owner", "administrator"].includes(book.role)
      ? ", (SELECT username FROM users WHERE id = journal_entries.actor_id) AS recordedBy" : "";
    const { results } = await db.prepare(`SELECT ${entryFields}${author} FROM journal_entries
      WHERE family_id = ? AND book_id = ? AND effective_date BETWEEN ? AND ?
      AND (effective_date, id) < (?, ?)
      ORDER BY effective_date DESC, id DESC LIMIT 51`)
      .bind(familyId, bookId, from, to, afterDate || "9999-12-31", afterId || "~").all<Entry>();
    const entries = results.slice(0, 50);
    const last = entries.at(-1);
    return json({ entries: entries.map(receipt), nextCursor: results.length > 50 && last ? last.effectiveDate + ":" + last.id : null });
  }

  if (request.method !== "POST" || resource !== "entries" || targetEntryId) return error("METHOD_NOT_ALLOWED", 405);
  if (request.headers.get("origin") !== url.origin) return error("ORIGIN_REQUIRED", 403);
  if (book.archivedAt || !["owner", "administrator", "cashier"].includes(book.role)) return error("NOT_FOUND", 404);

  const key = request.headers.get("idempotency-key") ?? "";
  if (!idPattern.test(key)) return error("IDEMPOTENCY_KEY_REQUIRED", 400);
  const body = await readJsonObject(request, 8192);
  return postJournalEntry(db,headers,user,familyId,bookId,book,key,body);
}

type LinkedPosting = {linkId:string;scopeVersion:number;stateRevision:number;expiresAt:number;chatId:number};

// Internal callers supply an authenticated actor, never a synthetic web session.
// The channel guard is evaluated in the same SQLite statement as the posting.
export async function postJournalEntry(db:Database,headers:Headers,user:{id:string},familyId:string,
  bookId:string,book:Book,key:string,body:Record<string,unknown>,telegram?:LinkedPosting) {
  const json = (value: unknown, status = 200) => Response.json(value, { status, headers });
  const error = (code: string, status: number) => json({ code, requestId: headers.get("x-request-id") }, status);
  if (telegram && (body.supplierId || body.lateReason || !Array.isArray(body.payments) ||
      (body.kind==="income" ? body.note!=="" || body.payments.some(line=>line?.accountId!==body.cashAccountId || line.method==="card")
       : body.kind!=="expense" || body.attendanceRecord || body.payments.length!==1) || !idPattern.test(key))) return error("INVALID_INPUT",400);
  const { kind, effectiveDate, currency, amountMinor, cashAccountId, categoryAccountId } = body;
  const supplierId = body.supplierId ?? null;
  if (supplierId !== null && (typeof supplierId !== "string" || !idPattern.test(supplierId) ||
      kind !== "expense" || book.role === "cashier")) return error("INVALID_SUPPLIER",422);
  const attendanceRecord = body.attendanceRecord === true;
  const note = typeof body.note === "string" ? body.note.trim() : "";
  const reason = typeof body.lateReason === "string" ? body.lateReason.trim() : "";
  if (body.attendanceRecord !== undefined && typeof body.attendanceRecord !== "boolean" ||
      (kind !== "income" && kind !== "expense") || currency !== book.currency ||
      typeof effectiveDate !== "string" || !validDate(effectiveDate) ||
      typeof amountMinor !== "string" || !/^[1-9]\d{0,12}$/.test(amountMinor) || BigInt(amountMinor) > 1_000_000_000_000n ||
      typeof cashAccountId !== "string" || !idPattern.test(cashAccountId) ||
      typeof categoryAccountId !== "string" || !idPattern.test(categoryAccountId) ||
      note.length > 500 || reason.length > 500) return error("INVALID_INPUT", 400);
  const split = paymentLines(body.payments, cashAccountId, amountMinor);
  if (!split) return error("INVALID_PAYMENT_SPLIT", 422);
  if (attendanceRecord && (kind !== "income" || body.payments === undefined ||
      split.some(line => line.accountId !== cashAccountId || line.method === "unspecified" || line.method === "card"))) {
    return error("INVALID_ATTENDANCE_PAYMENT_SPLIT", 422);
  }
  const encodedPayments = body.payments === undefined ? null : JSON.stringify(split);
  // Optional effects share the journal's idempotency key and transaction.
  const {purchaseItemId, purchaseQuantity, change} = body;
  const supplies=parseSupplies(body.supplies);
  if (!supplies || (supplies.length && (telegram || !attendanceRecord))) return error("INVALID_SUPPLIES",422);
  let purchase: {item:string; milli:number}[]|undefined;
  let ticket: {reference:string; delta:number}|undefined;
  if (purchaseItemId !== undefined || purchaseQuantity !== undefined || body.additionalItems!==undefined) {
    const extra=body.additionalItems===undefined?[]:body.additionalItems;
    if (telegram || kind!=="expense" || book.role==="cashier" || !Array.isArray(extra) || extra.length>19)
      return error("INVALID_PURCHASE",422);
    purchase=[];
    for(const row of [{item:purchaseItemId,quantity:purchaseQuantity},...extra]){
      const units = typeof row?.quantity==="string" && /^(\d{1,10})(?:[.,](\d{1,3}))?$/.exec(row.quantity);
      if (!units || typeof row.item!=="string" || !idPattern.test(row.item) || purchase.some(x=>x.item===row.item))
        return error("INVALID_PURCHASE",422);
      const milli=Number(units[1])*1000+Number((units[2]??"").padEnd(3,"0"));
      if(milli<1 || milli>1e12) return error("INVALID_PURCHASE",422);
      purchase.push({item:row.item,milli});
    }
  }
  if (change!==undefined) {
    const {reference,deltaMinor}=(change??{}) as Record<string,unknown>;
    if (telegram || kind!=="income" || split.length!==1 || split[0].method!=="cash" ||
        typeof reference!=="string" || !/^[A-Z0-9_-]{3,32}$/.test(reference) ||
        typeof deltaMinor!=="string" || !/^-?[1-9]\d{0,12}$/.test(deltaMinor) ||
        Number(deltaMinor)<-Number(amountMinor) || Number(deltaMinor)+Number(amountMinor)>1e12)
      return error("INVALID_CHANGE",422);
    ticket={reference,delta:Number(deltaMinor)};
  }
  const fields = [kind, effectiveDate, currency, amountMinor, cashAccountId, categoryAccountId, note, reason, ...(supplierId ? [supplierId] : [])];
  if(purchase || ticket) fields.push(JSON.stringify(purchase??ticket));
  if(supplies.length) fields.push(JSON.stringify(supplies));
  const hash = await tokenHash(JSON.stringify(encodedPayments
    ? [...fields, split, ...(attendanceRecord ? [true] : [])]
    : attendanceRecord ? [...fields, true] : fields));

  const existing = async () => db.prepare(`SELECT ${entryFields}, request_hash AS requestHash FROM journal_entries
    WHERE family_id = ? AND book_id = ? AND actor_id = ? AND idempotency_key = ?`)
    .bind(familyId, bookId, user.id, key).first<Entry & { requestHash: string }>();

  const replay = (original: Entry & { requestHash: string }) => {
    const { requestHash, ...entry } = original;
    return requestHash === hash ? json({ entry: receipt(entry) }, 201) : error("IDEMPOTENCY_CONFLICT", 409);
  };
  const prior = await existing();
  if (prior) return replay(prior);

  const now = new Date();
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en", { timeZone: book.timeZone,
    year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now).map(part => [part.type, part.value]));
  const today = parts.year + "-" + parts.month + "-" + parts.day;
  if (effectiveDate > today) return error("FUTURE_ENTRY", 422);
  if (effectiveDate < today && !reason) return error("LATE_REASON_REQUIRED", 422);

  const id = crypto.randomUUID();
  const createdAt = now.getTime();
  const insertEntry = db.prepare(`INSERT INTO journal_entries
    (family_id, book_id, id, actor_id, effective_date, created_at, currency, amount_minor, kind,
      cash_account_id, category_account_id, note, late_reason, idempotency_key, request_hash,
      payment_lines, cashier_grant_id, attendance_record, supplier_id, supplier_name)
    SELECT books.family_id, books.id, ?, ?, ?, ?, books.currency, ?, ?, cash.id, category.id, ?, ?, ?, ?, ?, ?, ?, supplier.id, supplier.name
    FROM books
    LEFT JOIN suppliers supplier ON supplier.family_id=books.family_id AND supplier.book_id=books.id
      AND supplier.id=? AND supplier.archived_at IS NULL
    JOIN ledger_accounts cash ON cash.family_id = books.family_id AND cash.book_id = books.id
    JOIN ledger_accounts category ON category.family_id = books.family_id AND category.book_id = books.id
    WHERE (? IS NULL OR supplier.id IS NOT NULL)
      AND books.family_id = ? AND books.id = ? AND books.archived_at IS NULL AND books.currency = ?
      AND (EXISTS (SELECT 1 FROM family_memberships members WHERE members.family_id = books.family_id
        AND members.user_id = ? AND members.role IN ('owner', 'administrator') AND members.revoked_at IS NULL)
        OR EXISTS (SELECT 1 FROM cashier_grants grant
          JOIN cashier_accounts allowed_cash ON allowed_cash.grant_id = grant.id AND allowed_cash.account_id = cash.id
          JOIN cashier_accounts allowed_category ON allowed_category.grant_id = grant.id AND allowed_category.account_id = category.id
          WHERE grant.family_id = books.family_id AND grant.book_id = books.id AND grant.user_id = ?
          AND grant.id = ? AND grant.revoked_at IS NULL))
      AND cash.id = ? AND cash.kind = 'cash' AND cash.archived_at IS NULL
      AND category.id = ? AND category.kind = ? AND category.archived_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM json_each(?) line
        WHERE NOT EXISTS (SELECT 1 FROM ledger_accounts account
          WHERE account.family_id = books.family_id AND account.book_id = books.id
          AND account.id = json_extract(line.value, '$.accountId') AND account.kind = 'cash' AND account.archived_at IS NULL
          AND (? IS NULL OR EXISTS (SELECT 1 FROM cashier_accounts scope
            WHERE scope.grant_id = ? AND scope.account_id = account.id))))
      ${telegram ? `AND EXISTS (
        SELECT 1 FROM telegram_links t JOIN users u ON u.id=t.user_id AND u.disabled_at IS NULL
        JOIN telegram_state s ON s.link_id=t.id AND s.revision=? AND s.pending_json IS NOT NULL
        JOIN telegram_book_permissions p ON p.link_id=t.id AND p.family_id=books.family_id AND p.book_id=books.id
        WHERE t.id=? AND t.user_id=? AND t.chat_id=? AND t.scope_version=? AND t.revoked_at IS NULL
          AND t.linked_at IS NOT NULL AND (t.expires_at IS NULL OR t.expires_at>unixepoch('subsec')*1000)
          AND ? > unixepoch('subsec')*1000 AND p.${kind==="income"?"income":"expense"}=1 AND p.grant_id IS ? AND p.role=?
          AND json_extract(s.pending_json,'$.idempotencyKey')=?
          AND json_extract(s.pending_json,'$.kind')='${kind==="income"?"income":"expense"}'
          AND (p.role='cashier' OR EXISTS(SELECT 1 FROM family_memberships m WHERE m.family_id=p.family_id
            AND m.user_id=t.user_id AND m.role=p.role AND m.revoked_at IS NULL))
      )` : ""}
    ON CONFLICT(family_id, book_id, actor_id, idempotency_key) DO NOTHING
    RETURNING id, supplier_name AS supplierName`)
    .bind(id, user.id, effectiveDate, createdAt, Number(amountMinor), kind, note, effectiveDate < today ? reason : null, key, hash, encodedPayments, book.role === "cashier" ? book.grantId : null, Number(attendanceRecord), supplierId, supplierId,
      familyId, bookId, currency, user.id, user.id, book.grantId, cashAccountId, categoryAccountId, kind, JSON.stringify(split),
      book.role === "cashier" ? book.grantId : null, book.role === "cashier" ? book.grantId : null,
      ...(telegram?[telegram.stateRevision,telegram.linkId,user.id,telegram.chatId,telegram.scopeVersion,
        telegram.expiresAt,book.grantId,book.role,key]:[]));
  if (purchase || ticket || supplies.length) {
    const batch=[insertEntry];
    if (purchase || ticket) {
      // The second statement only sees an entry if this particular insert won.
      const effect = purchase ? db.prepare(`INSERT INTO purchase_receipts
        SELECT e.family_id,e.book_id,e.id,json_extract(line.value,'$.item'),json_extract(line.value,'$.milli')
        FROM journal_entries e CROSS JOIN json_each(?) line WHERE e.family_id=? AND e.book_id=? AND e.id=?`)
        .bind(JSON.stringify(purchase),familyId,bookId,id) :
        db.prepare(`INSERT INTO change_events SELECT family_id,book_id,cash_account_id,id,effective_date,?,?,?,
          id,actor_id,cashier_grant_id,created_at FROM journal_entries WHERE family_id=? AND book_id=? AND id=?`)
          .bind(ticket!.reference,ticket!.delta>0?"hold":"apply",ticket!.delta,familyId,bookId,id);
      batch.push(effect);
    }
    // Invalid references must fail the entire batch, never omit a requested line.
    if (supplies.length) batch.push(db.prepare(`INSERT INTO service_supplies
      SELECT e.family_id,e.book_id,e.id,json_extract(line.value,'$.itemId'),json_extract(line.value,'$.quantityMilli'),
        json_extract(line.value,'$.version'),p.unit_cost,i.name,i.sku,i.unit
      FROM journal_entries e CROSS JOIN json_each(?) line
      LEFT JOIN inventory_items i ON i.family_id=e.family_id AND i.book_id=e.book_id AND i.id=json_extract(line.value,'$.itemId')
      LEFT JOIN service_prices p ON p.family_id=i.family_id AND p.book_id=i.book_id AND p.item_id=i.id
        AND p.version=json_extract(line.value,'$.version')
      WHERE e.family_id=? AND e.book_id=? AND e.id=?`).bind(JSON.stringify(supplies),familyId,bookId,id));
    try { await db.batch(batch); }
    catch(e) {
      if (/CHANGE_CONFLICT|UNIQUE constraint failed: change_events/.test(String(e))) return error("CHANGE_CONFLICT",409);
      if (supplies.length && /SUPPLY_|service_supplies|INVENTORY_|FOREIGN KEY/.test(String(e))) return error("SUPPLY_CONFLICT",409);
      if (/INVENTORY_|FOREIGN KEY/.test(String(e))) return error("INVALID_PURCHASE",422);
      throw e;
    }
    const saved=await existing();
    return saved ? replay(saved) : error("INVALID_ACCOUNTS_OR_SCOPE",422);
  }
  const entry = await insertEntry.first<{id:string;supplierName:string|null}>();
  if (entry) return json({ entry: receipt({ id, effectiveDate, createdAt, currency, amountMinor, kind,
    cashAccountId, categoryAccountId, note, supplierId, supplierName: entry.supplierName, lateReason: effectiveDate < today ? reason : null,
    paymentsJson: encodedPayments, attendanceRecord: Number(attendanceRecord),
    reversalOfEntryId: null, reversalReason: null, reversedByEntryId: null }) }, 201);
  const concurrent = await existing();
  return concurrent ? replay(concurrent) : error("INVALID_ACCOUNTS_OR_SCOPE", 422);
}

export async function journalSummary(db:Database,familyId:string,bookId:string,currency:string,from:string,to:string) {
  const totals = await db.prepare(`SELECT
      CAST(COALESCE(SUM(CASE WHEN account_kind='income' THEN signed_minor ELSE 0 END),0) AS TEXT) AS incomeMinor,
      CAST(COALESCE(SUM(CASE WHEN account_kind='expense' THEN signed_minor ELSE 0 END),0) AS TEXT) AS expenseMinor
    FROM result_lines_v2 WHERE family_id=? AND book_id=? AND effective_date BETWEEN ? AND ?`)
    .bind(familyId,bookId,from,to).first<{incomeMinor:string;expenseMinor:string}>();
  const {incomeMinor="0",expenseMinor="0"} = totals ?? {};
  return {from,to,currency,incomeMinor,expenseMinor,netMinor:String(BigInt(incomeMinor)-BigInt(expenseMinor))};
}
