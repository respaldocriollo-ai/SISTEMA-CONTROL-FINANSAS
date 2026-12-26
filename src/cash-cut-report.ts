import type { Database } from "./database.ts";
import { authenticatedUser } from "./identity/routes.ts";

const id = /^[a-zA-Z0-9_-]{1,128}$/;

// Reuse only formatters, never dates, financial data or permissions.
const formatters = new Map<string, Intl.DateTimeFormat>();
function localDay(now: Date, timeZone: string) {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
    if (formatters.size >= 16) formatters.clear();
    formatters.set(timeZone, formatter);
  }
  const parts = formatter.formatToParts(now);
  return ["year", "month", "day"].map(type => parts.find(part => part.type === type)?.value).join("-");
}

function day(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;
}

interface CutRow {
  project: string;
  timeZone: string;
  account: string;
  currency: string;
  date: string | null;
  attentions: number | null;
  attentionRevision: number | null;
  attentionAfterClose: number;
  closureId: string | null;
  closedAt: number | null;
  incomplete: number | null;
  changed: number;
  opening: string | null;
  counted: string | null;
  cash: string | null;
  internal: string | null;
  transfer: string | null;
  deposit: string | null;
  creditCard: string | null;
  debitCard: string | null;
  legacyCard: string | null;
  other: string | null;
}

interface AttendanceRow {
  id: string;
  date: string;
  amountMinor: string;
  currency: string;
  recordedAt: number;
  isReversed: number;
  isReversal: number;
  originalId: string;
  paymentsJson: string;
}

export const attendanceReportSql = `SELECT entry.id, entry.effective_date AS date,
    CAST(entry.amount_minor AS TEXT) AS amountMinor, entry.currency, entry.created_at AS recordedAt,
    entry.id AS originalId, 0 AS isReversal,
    EXISTS (SELECT 1 FROM journal_entries reversal WHERE reversal.family_id = entry.family_id
      AND reversal.book_id = entry.book_id AND reversal.reversal_of_entry_id = entry.id) AS isReversed,
    entry.payment_lines AS paymentsJson
  FROM journal_entries entry
  WHERE entry.family_id = ? AND entry.book_id = ? AND entry.cash_account_id = ?
    AND entry.attendance_record = 1 AND entry.reversal_of_entry_id IS NULL
    AND entry.effective_date BETWEEN ? AND ?
  UNION ALL
  SELECT reversal.id, reversal.effective_date AS date, CAST(reversal.amount_minor AS TEXT), reversal.currency,
    reversal.created_at, original.id AS originalId, 1 AS isReversal, 1 AS isReversed,
    reversal.payment_lines
  FROM journal_entries reversal JOIN journal_entries original
    ON original.family_id = reversal.family_id AND original.book_id = reversal.book_id
      AND original.id = reversal.reversal_of_entry_id
  WHERE reversal.family_id = ? AND reversal.book_id = ? AND original.cash_account_id = ?
    AND original.attendance_record = 1 AND reversal.reversal_of_entry_id IS NOT NULL
    AND reversal.effective_date BETWEEN ? AND ?
  ORDER BY date, recordedAt, id LIMIT 5001`;

export async function cashCutReportRoute(request: Request, db: Database, headers: Headers) {
  const url = new URL(request.url);
  const match = /^\/api\/v1\/books\/([a-zA-Z0-9_-]{1,128})\/cash-cut-report$/.exec(url.pathname);
  if (!match) return;
  const json = (value: unknown, status = 200) => Response.json(value, { status, headers });
  const error = (code: string, status: number) => json({ code, requestId: headers.get("x-request-id") }, status);
  if (request.method !== "GET") return error("METHOD_NOT_ALLOWED", 405);
  const actor = await authenticatedUser(request, db);
  if (!actor) return error("AUTH_REQUIRED", 401);
  const [familyId, accountId, from, to] = ["familyId", "accountId", "from", "to"].map(key => url.searchParams.get(key) ?? "");
  if (!id.test(familyId) || !id.test(accountId) || !day(from) || !day(to) || from > to ||
      Date.parse(to) - Date.parse(from) >= 366 * 86_400_000) return error("INVALID_INPUT", 400);
  const { results } = await db.prepare(`WITH permitted AS (
    SELECT b.family_id, b.id AS book_id, b.name AS project, b.currency, b.time_zone AS timeZone, a.id AS account_id, a.name AS account
    FROM books b JOIN ledger_accounts a ON a.family_id = b.family_id AND a.book_id = b.id
    WHERE b.family_id = ? AND b.id = ? AND a.id = ? AND a.kind = 'cash'
      AND b.archived_at IS NULL AND a.archived_at IS NULL
      AND (EXISTS (SELECT 1 FROM family_memberships m WHERE m.family_id = b.family_id
        AND m.user_id = ? AND m.revoked_at IS NULL AND m.role IN ('owner','administrator'))
      OR EXISTS (SELECT 1 FROM cashier_grants g JOIN cashier_accounts s
        ON s.grant_id = g.id AND s.family_id = g.family_id AND s.book_id = g.book_id
        WHERE g.family_id = b.family_id AND g.book_id = b.id AND g.user_id = ?
          AND g.revoked_at IS NULL AND s.account_id = a.id))
  ), days AS (
    SELECT c.effective_date FROM cash_account_closures c JOIN permitted USING(family_id,book_id,account_id)
      WHERE c.effective_date BETWEEN ? AND ?
    UNION
    SELECT a.effective_date FROM cash_activity a JOIN permitted USING(family_id,book_id,account_id)
      WHERE a.effective_date BETWEEN ? AND ?
    UNION
    SELECT e.effective_date FROM journal_entries e JOIN permitted p
      ON p.family_id = e.family_id AND p.book_id = e.book_id AND p.account_id = e.cash_account_id
      WHERE e.attendance_record = 1 AND e.reversal_of_entry_id IS NULL AND e.effective_date BETWEEN ? AND ?
    UNION
    SELECT reversal.effective_date FROM journal_entries reversal JOIN journal_entries original
      ON original.family_id = reversal.family_id AND original.book_id = reversal.book_id
        AND original.id = reversal.reversal_of_entry_id JOIN permitted p
      ON p.family_id = original.family_id AND p.book_id = original.book_id AND p.account_id = original.cash_account_id
      WHERE original.attendance_record = 1 AND reversal.effective_date BETWEEN ? AND ?
  )
  SELECT p.project, p.account, p.timeZone, COALESCE(c.currency,p.currency) AS currency, d.effective_date AS date,
    a.attention_count AS attentions, a.revision AS attentionRevision,
    CASE WHEN c.id IS NOT NULL AND a.recorded_at > c.closed_at THEN 1 ELSE 0 END AS attentionAfterClose,
    c.id AS closureId, c.closed_at AS closedAt, c.unspecified_count AS incomplete,
    CAST(c.opening_cash_minor AS TEXT) AS opening, CAST(c.counted_cash_minor AS TEXT) AS counted,
    CAST(c.cash_net_minor AS TEXT) AS cash, CAST(c.internal_cash_net_minor AS TEXT) AS internal,
    CAST(c.transfer_net_minor AS TEXT) AS transfer, CAST(c.deposit_net_minor AS TEXT) AS deposit,
    CAST(c.credit_card_net_minor AS TEXT) AS creditCard, CAST(c.debit_card_net_minor AS TEXT) AS debitCard,
    CAST(c.card_net_minor AS TEXT) AS legacyCard, CAST(c.other_net_minor AS TEXT) AS other,
    CASE WHEN c.id IS NOT NULL AND (EXISTS (
      SELECT 1 FROM journal_entries e
      WHERE e.family_id = p.family_id AND e.book_id = p.book_id AND e.effective_date = d.effective_date
        AND e.created_at >= c.closed_at AND EXISTS (
          SELECT 1 FROM journal_payments j WHERE j.family_id = e.family_id AND j.book_id = e.book_id
            AND j.entry_id = e.id AND j.account_id = p.account_id)
    ) OR EXISTS (
      SELECT 1 FROM journal_transfers t WHERE t.family_id = p.family_id AND t.book_id = p.book_id
        AND t.effective_date = d.effective_date AND t.created_at >= c.closed_at AND t.from_account_id = p.account_id
    ) OR EXISTS (
      SELECT 1 FROM journal_transfers t WHERE t.family_id = p.family_id AND t.book_id = p.book_id
        AND t.effective_date = d.effective_date AND t.created_at >= c.closed_at AND t.to_account_id = p.account_id
    )) THEN 1 ELSE 0 END AS changed
  FROM permitted p LEFT JOIN days d ON 1 = 1 LEFT JOIN cash_account_closures c
    ON c.family_id = p.family_id AND c.book_id = p.book_id AND c.account_id = p.account_id
      AND c.effective_date = d.effective_date
  LEFT JOIN cash_activity a ON a.family_id = p.family_id AND a.book_id = p.book_id
    AND a.account_id = p.account_id AND a.effective_date = d.effective_date AND a.revision = (
      SELECT MAX(history.revision) FROM cash_activity history WHERE history.family_id = p.family_id
        AND history.book_id = p.book_id AND history.account_id = p.account_id
        AND history.effective_date = d.effective_date)
    ORDER BY d.effective_date`).bind(familyId, match[1], accountId, actor.id, actor.id,
    from, to, from, to, from, to, from, to).all<CutRow>();
  const first = results[0];
  if (!first) return error("NOT_FOUND", 404);
  const days = results.filter(row => row.date !== null).map(({project: _project, account: _account, timeZone: _timeZone, ...row}) => {
    const expected = row.closureId ? BigInt(row.opening!) + BigInt(row.cash!) + BigInt(row.internal!) : null;
    return {
      ...row,
      expected: expected === null ? null : String(expected),
      difference: expected === null ? null : String(BigInt(row.counted!) - expected),
    };
  });
  const { results: attendanceRows } = await db.prepare(attendanceReportSql)
    .bind(familyId, match[1], accountId, from, to, familyId, match[1], accountId, from, to).all<AttendanceRow>();
  if (attendanceRows.length > 5000) return error("ATTENDANCE_REPORT_LIMIT", 422);
  const attendances = attendanceRows.map(({ paymentsJson, isReversed, isReversal, amountMinor, ...entry }) => {
    const reversed = isReversed === 1;
    const reversal = isReversal === 1;
    const sign = reversal ? "-" : "";
    const payments = JSON.parse(paymentsJson) as { method: string; amountMinor: number }[];
    return { ...entry, isReversed: reversed, isReversal: reversal,
      amountMinor, signedMinor: sign + amountMinor,
      payments: payments.map(payment => ({ method: payment.method, amountMinor: String(payment.amountMinor),
        signedMinor: sign + String(payment.amountMinor) })) };
  });
  const now = new Date();
  const today = localDay(now, first.timeZone);
  return json({ project: first.project, account: first.account, timeZone: first.timeZone,
    from, to, today, days, attendances, generatedAt: now.toISOString() });
}
