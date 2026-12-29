import type { Database } from "./database.ts";
import { readJsonObject } from "./http.ts";
import { authenticatedUser, authenticatedSessionHash } from "./identity/routes.ts";

interface CashClosure {
  id: string;
  date: string;
  closedAt: number;
  closedBy: string;
  closedByUsername: string | null;
  currency: string;
  openingCashMinor: string;
  countedCashMinor: string;
  cashNetMinor: string;
  internalCashNetMinor: string;
  transferNetMinor: string;
  cardNetMinor: string;
  depositNetMinor: string;
  creditCardNetMinor: string;
  debitCardNetMinor: string;
  otherNetMinor: string;
  unspecifiedCount: number;
  lateReason: string | null;
  note: string;
}

const fields = `id, effective_date AS date, closed_at AS closedAt, closed_by AS closedBy, currency,
  CAST(opening_cash_minor AS TEXT) AS openingCashMinor, CAST(counted_cash_minor AS TEXT) AS countedCashMinor,
  CAST(cash_net_minor AS TEXT) AS cashNetMinor, CAST(transfer_net_minor AS TEXT) AS transferNetMinor,
  CAST(card_net_minor AS TEXT) AS cardNetMinor, CAST(deposit_net_minor AS TEXT) AS depositNetMinor,
  CAST(credit_card_net_minor AS TEXT) AS creditCardNetMinor,
  CAST(debit_card_net_minor AS TEXT) AS debitCardNetMinor,
  CAST(other_net_minor AS TEXT) AS otherNetMinor,
  unspecified_count AS unspecifiedCount, late_reason AS lateReason, note`;

function closureTotals(closure: CashClosure) {
  const expected = BigInt(closure.openingCashMinor) + BigInt(closure.cashNetMinor) + BigInt(closure.internalCashNetMinor);
  return { ...closure, expectedCashMinor: String(expected),
    differenceMinor: String(BigInt(closure.countedCashMinor) - expected),
    isComplete: closure.unspecifiedCount === 0 };
}

export function dateInZone(now: Date, timeZone: string): string {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en", { timeZone,
    year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now).map(part => [part.type, part.value]));
  return parts.year + "-" + parts.month + "-" + parts.day;
}

export function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

export function validAmount(value: unknown): value is string {
  return typeof value === "string" && /^(?:0|[1-9]\d{0,12})$/.test(value) &&
    BigInt(value) <= 1_000_000_000_000n;
}

export async function cashClosuresRoute(request: Request, db: Database, headers: Headers): Promise<Response | undefined> {
  const url = new URL(request.url);
  const match = /^\/api\/v1\/books\/([a-zA-Z0-9_-]{1,128})\/cash-closure$/.exec(url.pathname);
  if (!match) return;
  const bookId = match[1];
  const json = (value: unknown, status = 200) => Response.json(value, { status, headers });
  const error = (code: string, status: number) => json({ code, requestId: headers.get("x-request-id") }, status);
  const familyId = url.searchParams.get("familyId") ?? "";
  const shifts=url.searchParams.get("shifts");
  if(shifts!==null){
    // Authorize and read the page in one snapshot. The LEFT JOIN preserves the
    // distinction between an empty page, a missing session and a denied scope.
    const token=await authenticatedSessionHash(request);
    if(!token) return error("AUTH_REQUIRED",401);
    const date=url.searchParams.get("date")??"";
    const offset=url.searchParams.get("offset")??"0";
    const validFamily=/^[a-zA-Z0-9_-]{1,128}$/.test(familyId);
    const valid=request.method==="GET" && validFamily && validDate(date) && shifts==="1" &&
      !url.searchParams.has("shiftId") && !url.searchParams.has("accountId") &&
      ["shifts","offset","familyId","date"].every(k=>url.searchParams.getAll(k).length<=1) &&
      /^(0|[1-9]\d{0,8})$/.test(offset);
    const {results}=await db.prepare(`WITH actor AS MATERIALIZED (
      SELECT u.id FROM sessions s JOIN users u ON u.id=s.user_id
      WHERE s.token_hash=? AND s.revoked_at IS NULL AND s.expires_at>unixepoch('subsec')*1000 AND u.disabled_at IS NULL
    ), scope AS MATERIALIZED (
      SELECT b.family_id,b.id FROM actor JOIN family_memberships m ON m.user_id=actor.id
        JOIN books b ON b.family_id=m.family_id
      WHERE b.family_id=? AND b.id=? AND b.archived_at IS NULL AND m.revoked_at IS NULL AND m.role IN ('owner','administrator')
    ), page AS MATERIALIZED (
      SELECT s.id,s.effective_date AS date,u.username AS closedByUsername,s.closed_at AS closedAt,
        s.late_reason IS NOT NULL AS late
      FROM scope CROSS JOIN cashier_shift_closures s JOIN users u ON u.id=s.closed_by
      WHERE s.family_id=scope.family_id AND s.book_id=scope.id AND s.effective_date=?
      ORDER BY s.closed_at DESC,s.id DESC LIMIT 21 OFFSET ?
    ) SELECT scope.id AS authorized,page.* FROM actor LEFT JOIN scope ON 1 LEFT JOIN page ON 1
      ORDER BY page.closedAt DESC,page.id DESC`).bind(token,validFamily?familyId:"",bookId,valid?date:"",valid?Number(offset):0)
      .all<{authorized:string|null;id:string|null;late:number}>();
    if(!results.length) return error("AUTH_REQUIRED",401);
    if(!validFamily) return error("INVALID_INPUT",400);
    if(!results[0].authorized) return error("NOT_FOUND",404);
    if(request.method!=="GET") return error("METHOD_NOT_ALLOWED",405);
    if(!valid) return error("INVALID_INPUT",400);
    return json({date,shifts:results.slice(0,20).filter(s=>s.id!==null)
      .map(({authorized:_,...row})=>({...row,late:Boolean(row.late)})),
      nextOffset:results.length>20?Number(offset)+20:null});
  }
  const user = await authenticatedUser(request, db);
  if (!user) return error("AUTH_REQUIRED", 401);
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(familyId)) return error("INVALID_INPUT", 400);

  const book = await db.prepare(`SELECT books.time_zone AS timeZone,
    CASE WHEN member.role IN ('owner','administrator') THEN NULL ELSE grant.id END AS grantId
    FROM books LEFT JOIN family_memberships member ON member.family_id = books.family_id AND member.user_id = ?
      AND member.revoked_at IS NULL
    LEFT JOIN cashier_grants grant ON grant.family_id = books.family_id AND grant.book_id = books.id
      AND grant.user_id = ? AND grant.revoked_at IS NULL
    WHERE books.family_id = ? AND books.id = ? AND books.archived_at IS NULL
      AND (member.role IN ('owner','administrator') OR grant.id IS NOT NULL)`)
    .bind(user.id, user.id, familyId, bookId).first<{ timeZone: string; grantId: string | null }>();
  if (!book) return error("NOT_FOUND", 404);
  const accountId = url.searchParams.get("accountId");
  if (accountId !== null && !/^[a-zA-Z0-9_-]{1,128}$/.test(accountId)) return error("INVALID_INPUT", 400);
  const shiftId = url.searchParams.get("shiftId");
  if (["accountId","shiftId","shifts","date","offset","familyId"].some(k=>url.searchParams.getAll(k).length>1) ||
      url.searchParams.has("offset")) return error("INVALID_INPUT",400);
  const managerScope = `EXISTS (SELECT 1 FROM books b JOIN family_memberships m ON m.family_id=b.family_id
    WHERE b.family_id=? AND b.id=? AND b.archived_at IS NULL AND m.user_id=? AND m.revoked_at IS NULL
      AND m.role IN ('owner','administrator'))`;
  const managerArgs = [familyId,bookId,user.id];
  const manager = book.grantId===null;
  let grantId = book.grantId;
  if (shiftId!==null) {
    if (!manager) return error("NOT_FOUND",404);
    if (request.method!=="GET") return error("METHOD_NOT_ALLOWED",405);
    const date = url.searchParams.get("date");
    if (!validDate(date) || accountId!==null) return error("INVALID_INPUT",400);
    if (!shiftId || !/^[\w-]{1,128}$/.test(shiftId)) return error("INVALID_INPUT",400);
    const shift=await db.prepare(`SELECT grant_id FROM cashier_shift_closures
      WHERE id=? AND family_id=? AND book_id=? AND effective_date=? AND ${managerScope}`)
      .bind(shiftId,familyId,bookId,date,...managerArgs).first<{grant_id:string}>();
    if (!shift) return error("CASH_CLOSURE_NOT_FOUND",404);
    grantId=shift.grant_id;
  }
  const historicalAccount=manager && request.method==="GET";
  const accountScope = `EXISTS (SELECT 1 FROM ledger_accounts a
    WHERE a.family_id = ? AND a.book_id = ? AND a.id = ? AND a.kind = 'cash'
      ${historicalAccount ? "" : "AND a.archived_at IS NULL"} AND (? IS NULL OR EXISTS (
        SELECT 1 FROM cashier_accounts s WHERE s.family_id = a.family_id AND s.book_id = a.book_id
          AND s.account_id = a.id AND s.grant_id = ?)))`;
  const accountArgs = [familyId, bookId, accountId, book.grantId, book.grantId];
  if (accountId && !(await db.prepare(`SELECT 1 AS allowed WHERE ${accountScope}`).bind(...accountArgs).first())) {
    return error("NOT_FOUND", 404);
  }
  const table = accountId ? "cash_account_closures" : grantId ? "cashier_shift_closures" : "cash_closures";
  const keyFields = accountId ? "family_id, book_id, account_id, effective_date" : grantId ? "grant_id, effective_date" : "family_id, book_id, effective_date";
  const resultFields = fields + (manager ?
    ", (SELECT u.username FROM users u WHERE u.id=closed_by) AS closedByUsername" :
    ", NULL AS closedByUsername") + (accountId
    ? ", account_id AS accountId, CAST(internal_cash_net_minor AS TEXT) AS internalCashNetMinor"
    : ", '0' AS internalCashNetMinor");
  const accountOrGrant = accountId ?? grantId;
  const canRead = manager ? managerScope : `EXISTS (SELECT 1 FROM cashier_grants g JOIN books b
    ON b.family_id=g.family_id AND b.id=g.book_id AND b.archived_at IS NULL
    WHERE g.family_id=? AND g.book_id=? AND g.user_id=? AND g.id=? AND g.revoked_at IS NULL)`;
  const get = (date: string) => db.prepare(`SELECT ${resultFields} FROM ${table}
    WHERE family_id = ? AND book_id = ? AND effective_date = ? ${accountId ? "AND account_id = ?" : grantId ? "AND grant_id = ?" : ""}
      AND ${canRead} ${accountId ? "AND " + accountScope : ""}`)
    .bind(familyId, bookId, date, ...(accountOrGrant ? [accountOrGrant] : []),
      ...managerArgs, ...(manager ? [] : [grantId]), ...(accountId ? accountArgs : [])).first<CashClosure>();
  const lateEntries = async (closure: CashClosure) => {
    if (accountId) {
      const result = await db.prepare(`SELECT (
        SELECT COUNT(*) FROM journal_entries entry WHERE entry.family_id = ? AND entry.book_id = ?
          AND entry.effective_date = ? AND entry.created_at >= ? AND EXISTS (
            SELECT 1 FROM journal_payments p WHERE p.family_id = entry.family_id AND p.book_id = entry.book_id
              AND p.entry_id = entry.id AND p.account_id = ?)
      ) + (
        SELECT COUNT(*) FROM journal_transfers WHERE family_id = ? AND book_id = ? AND effective_date = ?
          AND created_at >= ? AND (from_account_id = ? OR to_account_id = ?)
      ) + (
        SELECT COUNT(*) FROM finance_events WHERE family_id = ? AND book_id = ? AND effective_date = ?
          AND recorded_at >= ? AND cash_account_id = ?
      ) + (SELECT COUNT(*) FROM change_events WHERE family_id=? AND book_id=? AND effective_date=?
        AND created_at>=? AND account_id=? AND kind='refund') AS count`).bind(familyId, bookId, closure.date, closure.closedAt, accountId,
        familyId, bookId, closure.date, closure.closedAt, accountId, accountId,
        familyId, bookId, closure.date, closure.closedAt, accountId,
        familyId, bookId, closure.date, closure.closedAt, accountId).first<{count: number}>();
      return result?.count ?? 0;
    }
    const financeLate = grantId ? `+ (SELECT COUNT(*) FROM finance_events event
      WHERE event.family_id = ? AND event.book_id = ? AND event.effective_date = ? AND event.recorded_at >= ?
        AND event.cash_account_id IS NOT NULL AND EXISTS (SELECT 1 FROM cashier_accounts scope WHERE scope.family_id = event.family_id
          AND scope.book_id = event.book_id AND scope.account_id = event.cash_account_id AND scope.grant_id = ?))` :
      `+ (SELECT COUNT(*) FROM finance_events WHERE family_id = ? AND book_id = ? AND effective_date = ? AND recorded_at >= ?
        AND cash_account_id IS NOT NULL)`;
    const result = await db.prepare(`SELECT (
      SELECT COUNT(*) FROM journal_entries
      WHERE family_id = ? AND book_id = ? AND effective_date = ? AND created_at > ?
      AND (? IS NULL OR cashier_grant_id = ?)) ${financeLate} + (SELECT COUNT(*) FROM change_events WHERE family_id=? AND book_id=?
        AND effective_date=? AND created_at>=? AND kind='refund' AND (? IS NULL OR grant_id=?)) AS count`)
      .bind(familyId, bookId, closure.date, closure.closedAt, grantId, grantId,
        familyId, bookId, closure.date, closure.closedAt, ...(grantId ? [grantId] : []),familyId,bookId,closure.date,closure.closedAt,grantId,grantId).first<{ count: number }>();
    return result?.count ?? 0;
  };

  if (request.method === "GET") {
    const date = url.searchParams.get("date");
    if (!validDate(date)) return error("INVALID_INPUT", 400);
    const closure = await get(date);
    return closure ? json({ closure: { ...closureTotals(closure), laterEntries: await lateEntries(closure) } }) : error("CASH_CLOSURE_NOT_FOUND", 404);
  }
  if (request.method !== "POST") return error("METHOD_NOT_ALLOWED", 405);
  if (request.headers.get("origin") !== url.origin) return error("ORIGIN_REQUIRED", 403);

  const { date, openingCashMinor, countedCashMinor, note: rawNote, lateReason: rawReason } = await readJsonObject(request);
  const note = typeof rawNote === "string" ? rawNote.trim() : "";
  const reason = typeof rawReason === "string" ? rawReason.trim() : "";
  if (!validDate(date) || !validAmount(openingCashMinor) || !validAmount(countedCashMinor) ||
      note.length > 500 || reason.length > 500) return error("INVALID_INPUT", 400);

  const now = new Date();
  const today = dateInZone(now, book.timeZone);
  if (date > today) return error("FUTURE_ENTRY", 422);
  if (date < today && !reason) return error("LATE_REASON_REQUIRED", 422);
  const lateReason = date < today ? reason : null;

  const cashTransfers = `COALESCE((SELECT SUM(CASE WHEN to_account_id = ? THEN amount_minor ELSE -amount_minor END)
    FROM journal_transfers WHERE family_id = books.family_id AND book_id = books.id AND effective_date = ?
      AND (from_account_id = ? OR to_account_id = ?)), 0)`;
  const financeScope = accountId ? "AND event.cash_account_id = ?" : book.grantId
    ? `AND EXISTS (SELECT 1 FROM cashier_accounts scope WHERE scope.family_id = event.family_id
        AND scope.book_id = event.book_id AND scope.account_id = event.cash_account_id AND scope.grant_id = ?)` : "";
  const financeArgs = accountId ? [accountId] : book.grantId ? [book.grantId] : [];
  const row = await db.prepare(`WITH payments AS (
    SELECT payment.method, CASE entry.kind WHEN 'income' THEN payment.amount_minor ELSE -payment.amount_minor END AS net
    FROM journal_entries entry JOIN journal_payments payment ON payment.family_id = entry.family_id
      AND payment.book_id = entry.book_id AND payment.entry_id = entry.id
    WHERE entry.family_id = ? AND entry.book_id = ? AND entry.effective_date = ?
      ${accountId ? "AND payment.account_id = ?" : "AND (? IS NULL OR entry.cashier_grant_id = ?)"}
    UNION ALL
    SELECT event.method, CASE posting.side WHEN 'debit' THEN posting.amount_minor ELSE -posting.amount_minor END AS net
    FROM finance_events event JOIN finance_postings posting ON posting.family_id = event.family_id
      AND posting.book_id = event.book_id AND posting.event_id = event.id
      AND posting.account_id = event.cash_account_id AND posting.contract_id IS NULL
    WHERE event.family_id = ? AND event.book_id = ? AND event.effective_date = ? AND event.cash_account_id IS NOT NULL
      ${financeScope}
    UNION ALL
    SELECT 'cash', delta_minor FROM change_events WHERE family_id=? AND book_id=? AND effective_date=?
      ${accountId ? "AND account_id=?" : "AND (? IS NULL OR grant_id=?)"}
  )
  INSERT INTO ${table} (family_id, book_id, effective_date, id, closed_by, closed_at, currency,
    opening_cash_minor, counted_cash_minor, cash_net_minor, transfer_net_minor, card_net_minor, deposit_net_minor, credit_card_net_minor, debit_card_net_minor, other_net_minor,
    unspecified_count, late_reason, note ${accountId ? ", account_id, internal_cash_net_minor" : book.grantId ? ", grant_id" : ""})
  SELECT books.family_id, books.id, ?, ?, access.user_id, ?, books.currency, ?, ?,
    COALESCE((SELECT SUM(net) FROM payments WHERE method = 'cash'),0),
    COALESCE((SELECT SUM(net) FROM payments WHERE method = 'transfer'),0),
    COALESCE((SELECT SUM(net) FROM payments WHERE method = 'card'),0),
    COALESCE((SELECT SUM(net) FROM payments WHERE method = 'deposit'),0),
    COALESCE((SELECT SUM(net) FROM payments WHERE method = 'credit_card'),0),
    COALESCE((SELECT SUM(net) FROM payments WHERE method = 'debit_card'),0),
    COALESCE((SELECT SUM(net) FROM payments WHERE method = 'other'),0),
    (SELECT COUNT(*) FROM payments WHERE method = 'unspecified'), ?, ? ${accountId ? ", ?, " + cashTransfers : book.grantId ? ", access.id" : ""}
  FROM books JOIN ${book.grantId ? "cashier_grants" : "family_memberships"} access ON access.family_id = books.family_id
  WHERE books.family_id = ? AND books.id = ? AND books.archived_at IS NULL AND access.user_id = ?
    AND access.revoked_at IS NULL ${book.grantId ? "AND access.id = ? AND access.book_id = books.id" : "AND access.role IN ('owner','administrator')"}
    ${accountId ? "AND " + accountScope : ""}
  ON CONFLICT(${keyFields}) DO NOTHING RETURNING ${resultFields}`)
    .bind(familyId, bookId, date, ...(accountId ? [accountId] : [book.grantId, book.grantId]),
      familyId, bookId, date, ...financeArgs, familyId,bookId,date,...(accountId?[accountId]:[book.grantId,book.grantId]), date, crypto.randomUUID(), now.getTime(), Number(openingCashMinor),
      Number(countedCashMinor), lateReason, note, ...(accountId ? [accountId, accountId, date, accountId, accountId] : []),
      familyId, bookId, user.id, ...(book.grantId ? [book.grantId] : []), ...(accountId ? accountArgs : [])).first<CashClosure>();
  if (row) return json({ closure: { ...closureTotals(row), laterEntries: 0 } }, 201);
  const previous = await get(date);
  if (!previous) return error("NOT_FOUND", 404);
  if (previous.closedBy === user.id && previous.openingCashMinor === openingCashMinor &&
      previous.countedCashMinor === countedCashMinor && previous.note === note && previous.lateReason === lateReason) {
    return json({ closure: { ...closureTotals(previous), laterEntries: await lateEntries(previous) } }, 201);
  }
  return error("CASH_CLOSURE_EXISTS", 409);
}
