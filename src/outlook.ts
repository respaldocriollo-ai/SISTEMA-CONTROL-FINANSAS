import type { Database } from "./database.ts";
import { authenticatedUser } from "./identity/routes.ts";

// Only cache immutable formatters. Do not retain account data or financial responses.
const dateFormats = new Map<string, Intl.DateTimeFormat>();
export function outlookRange(now: Date, timeZone: string, days: number) {
  let format = dateFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("sv-SE",{timeZone,year:"numeric",month:"2-digit",day:"2-digit"});
    if (dateFormats.size >= 32) dateFormats.clear();
    dateFormats.set(timeZone,format);
  }
  const today = format.format(now);
  // Add calendar days to a plain date, independent of daylight saving in the book's zone.
  const through = new Date(Date.parse(today)+days*86_400_000).toISOString().slice(0,10);
  return {today,through};
}

// One SQL snapshot. Aggregate postings by account and payments by obligation before combining totals.
// Positive reserved/archived balances are unavailable. Negative balances remain part of the exposure.
export const outlookQuery = `WITH components AS (
  -- Only the cash side is needed. Group before UNION to avoid sorting category postings.
  SELECT p.account_id,SUM(CASE e.kind WHEN 'income' THEN p.amount_minor ELSE -p.amount_minor END) AS amount,
    COUNT(*) AS postings
  FROM journal_entries e JOIN journal_payments p
    ON p.family_id=e.family_id AND p.book_id=e.book_id AND p.entry_id=e.id
  WHERE e.family_id=? AND e.book_id=? AND e.effective_date<=?
  GROUP BY p.account_id
  UNION ALL
  SELECT from_account_id,-SUM(amount_minor),COUNT(*) FROM journal_transfers
  WHERE family_id=? AND book_id=? AND effective_date<=? GROUP BY from_account_id
  UNION ALL
  SELECT to_account_id,SUM(amount_minor),COUNT(*) FROM journal_transfers
  WHERE family_id=? AND book_id=? AND effective_date<=? GROUP BY to_account_id
  UNION ALL
  SELECT p.account_id,SUM(CASE p.side WHEN 'debit' THEN p.amount_minor ELSE -p.amount_minor END),COUNT(*)
  FROM finance_events f JOIN finance_postings p ON p.family_id=f.family_id AND p.book_id=f.book_id
    AND p.event_id=f.id AND p.account_id=f.cash_account_id
  WHERE f.family_id=? AND f.book_id=? AND f.effective_date<=?
  GROUP BY p.account_id
), balances AS (
  SELECT account_id,SUM(amount) AS amount,SUM(postings) AS postings FROM components GROUP BY account_id
), cash AS (
  SELECT CAST(COALESCE(SUM(b.amount),0) AS TEXT) AS ledgerMinor,
    CAST(COALESCE(SUM(CASE WHEN b.amount>0 AND p.kind IS NOT NULL THEN b.amount ELSE 0 END),0) AS TEXT) AS reservedMinor,
    CAST(COALESCE(SUM(CASE WHEN b.amount>0 AND p.kind IS NULL AND a.archived_at IS NOT NULL
      THEN b.amount ELSE 0 END),0) AS TEXT) AS archivedMinor,
    COALESCE(SUM(b.postings),0) AS postingCount
  FROM balances b JOIN ledger_accounts a ON a.id=b.account_id
  LEFT JOIN account_plans p ON p.family_id=a.family_id AND p.book_id=a.book_id AND p.account_id=a.id
    AND p.revision=(SELECT MAX(v.revision) FROM account_plans v
      WHERE v.family_id=a.family_id AND v.book_id=a.book_id AND v.account_id=a.id)
  WHERE a.family_id=? AND a.book_id=? AND a.kind='cash'
), pending AS MATERIALIZED (
  SELECT o.direction,o.kind,o.due_date,o.amount_minor-COALESCE((
    -- Start from this obligation's links. Reversing this join scans the book for every due date.
    SELECT SUM(e.amount_minor) FROM obligation_events p
    CROSS JOIN journal_entries e ON e.family_id=p.family_id AND e.book_id=p.book_id AND e.id=p.entry_id
    WHERE p.family_id=o.family_id AND p.book_id=o.book_id AND p.obligation_id=o.id AND p.action='payment'
      AND e.effective_date<=?
      AND NOT EXISTS (SELECT 1 FROM journal_entries r WHERE r.family_id=p.family_id AND r.book_id=p.book_id
        AND r.reversal_of_entry_id=p.entry_id AND r.effective_date<=?)
      AND NOT EXISTS (SELECT 1 FROM obligation_events u WHERE u.family_id=p.family_id AND u.book_id=p.book_id
        AND u.obligation_id=p.obligation_id AND u.action='unlink' AND u.linked_revision=p.revision)
  ),0)-CASE WHEN o.kind IN ('loan','card') THEN COALESCE((
    SELECT SUM(a.amount_minor) FROM finance_allocations a
    WHERE a.family_id=o.family_id AND a.book_id=o.book_id AND a.obligation_id=o.id AND a.effective_date<=?
  ),0) ELSE 0 END AS remaining
  FROM obligations o
  WHERE o.family_id=? AND o.book_id=? AND o.due_date<=?
    AND NOT EXISTS (SELECT 1 FROM obligation_events c WHERE c.family_id=o.family_id AND c.book_id=o.book_id
      AND c.obligation_id=o.id AND c.action='cancel')
), directions(direction) AS (VALUES ('payable'),('receivable')),
due AS (
  SELECT d.direction,COUNT(p.remaining) AS count,
    CAST(SUM(CASE WHEN p.due_date<? THEN p.remaining ELSE 0 END) AS TEXT) AS overdueMinor,
    CAST(SUM(CASE WHEN p.due_date=? THEN p.remaining ELSE 0 END) AS TEXT) AS todayMinor,
    CAST(SUM(CASE WHEN p.due_date>? THEN p.remaining ELSE 0 END) AS TEXT) AS upcomingMinor,
    CAST(SUM(CASE WHEN p.kind='loan' THEN p.remaining ELSE 0 END) AS TEXT) AS loanMinor,
    CAST(SUM(CASE WHEN p.kind='card' THEN p.remaining ELSE 0 END) AS TEXT) AS cardMinor,
    CAST(COALESCE(SUM(p.remaining),0) AS TEXT) AS totalMinor
  FROM directions d LEFT JOIN pending p ON p.direction=d.direction AND p.remaining>0
  GROUP BY d.direction
)
SELECT cash.*,due.* FROM cash CROSS JOIN due`;

interface OutlookRow {
  ledgerMinor: string;
  reservedMinor: string;
  archivedMinor: string;
  postingCount: number;
  direction: "payable" | "receivable";
  count: number;
  overdueMinor: string;
  todayMinor: string;
  upcomingMinor: string;
  loanMinor: string;
  cardMinor: string;
  totalMinor: string;
}

export function outlookParams(family:string,book:string,today:string,through:string) {
  const asOf=[family,book,today];
  return [...asOf,...asOf,...asOf,...asOf,family,book,today,today,today,family,book,through,today,today,today];
}

export async function outlookRoute(request: Request,db: Database,headers: Headers) {
  const url = new URL(request.url);
  const match = /^\/api\/v1\/books\/([\w-]{1,128})\/outlook$/.exec(url.pathname);
  if (!match) return;
  const error = (code:string,status:number)=>Response.json({code,requestId:headers.get("x-request-id")},{status,headers});
  const user = await authenticatedUser(request,db);
  if (!user) return error("AUTH_REQUIRED",401);
  if (request.method!=="GET") return error("METHOD_NOT_ALLOWED",405);
  const family = url.searchParams.get("familyId") ?? "";
  const window = url.searchParams.get("days") ?? "30";
  if (!/^[\w-]{1,128}$/.test(family) || !["7","30","90"].includes(window)) return error("INVALID_INPUT",400);
  const book = match[1];
  const access = await db.prepare(`SELECT b.currency,b.time_zone AS timeZone FROM books b
    JOIN family_memberships m ON m.family_id=b.family_id AND m.revoked_at IS NULL
    WHERE b.family_id=? AND b.id=? AND m.user_id=? AND b.archived_at IS NULL`)
    .bind(family,book,user.id).first<{currency:string;timeZone:string}>();
  if (!access) return error("NOT_FOUND",404);
  const days = Number(window);
  const {today,through} = outlookRange(new Date(),access.timeZone,days);
  const {results} = await db.prepare(outlookQuery)
    .bind(...outlookParams(family,book,today,through)).all<OutlookRow>();
  const {ledgerMinor,reservedMinor,archivedMinor,postingCount} = results[0];
  const groups = Object.fromEntries(results.map(({direction,count,overdueMinor,todayMinor,upcomingMinor,loanMinor,cardMinor,totalMinor})=>
    [direction,{count,overdueMinor,todayMinor,upcomingMinor,loanMinor,cardMinor,totalMinor}]));
  const available = BigInt(ledgerMinor)-BigInt(reservedMinor)-BigInt(archivedMinor);
  return Response.json({currency:access.currency,today,through,days,ledgerMinor,reservedMinor,archivedMinor,postingCount,
    availableMinor:String(available),afterPaymentsMinor:String(available-BigInt(groups.payable.totalMinor)),
    payable:groups.payable,receivable:groups.receivable},{headers});
}
