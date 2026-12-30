import { readCutNotes } from "./cash-notebook.ts";
import type { Database } from "./database.ts";
import { supervisorReport } from "./supervisor-report.ts";
import { authenticatedUser, authenticatedSessionHash } from "./identity/routes.ts";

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
  bookKind: string;
  timeZone: string;
  account: string;
  // 1 = manager, 0 = operational cashier, text = read-only grant ID.
  reportAccess: number | string;
  currency: string;
  date: string | null;
  attentions: number | null;
  attentionRevision: number | null;
  attentionAfterClose: number;
  freeSummary: string | null;
  changeNet: string | null;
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

interface AttendanceBatchRow {
  batch: number;
  rowCount: number;
  invalidRows: number;
  payloadBytes: number;
  payload: string;
}

const ATTENDANCE_BATCH_SIZE = 250;
const ATTENDANCE_BATCH_BYTE_LIMIT = 1_900_000;

interface FinanceMovementRow {
  id: string;
  date: string;
  recordedAt: number;
  currency: string;
  operation: "disbursement" | "payment";
  method: "cash" | "transfer" | "deposit";
  signedMinor: string;
  principalMinor: string;
  interestMinor: string;
  feeMinor: string;
  originalId: string;
  reversalOf: string | null;
  isReversed: number;
  isReversal: number;
}

// A stored credit can only accompany one cash payment. Reconstruct the
// actual means of payment using the original application for its reversal too.
// Never include a change ticket reference or a customer identifier.
function paymentDetail(entry:"entry"|"reversal") {
  return `CASE
    WHEN credit.delta_minor IS NULL THEN ${entry}.payment_lines
    WHEN -credit.delta_minor = ${entry}.amount_minor THEN
      json_array(json_object('method','credit_applied','amountMinor',-credit.delta_minor))
    ELSE json_array(json_object('method','cash','amountMinor',${entry}.amount_minor+credit.delta_minor),
      json_object('method','credit_applied','amountMinor',-credit.delta_minor)) END`;
}

export const attendanceReportSql = `SELECT entry.id AS id, entry.effective_date AS date,
    CAST(entry.amount_minor AS TEXT) AS amountMinor, entry.currency, entry.created_at AS recordedAt,
    entry.id AS originalId, 0 AS isReversal,
    EXISTS (SELECT 1 FROM journal_entries reversal WHERE reversal.family_id = entry.family_id
      AND reversal.book_id = entry.book_id AND reversal.reversal_of_entry_id = entry.id) AS isReversed,
    EXISTS(SELECT 1 FROM visit_resolutions r WHERE r.family_id=entry.family_id AND r.book_id=entry.book_id
      AND r.entry_id=entry.id AND r.action='discard') AS discarded,
    EXISTS(SELECT 1 FROM visit_adjustments v WHERE v.family_id=entry.family_id AND v.book_id=entry.book_id
      AND v.entry_id=entry.id AND v.operation='defer') AS deferred,
    ${paymentDetail("entry")} AS paymentsJson
  FROM journal_entries entry
  LEFT JOIN change_events credit ON credit.family_id=entry.family_id AND credit.book_id=entry.book_id
    AND credit.account_id=entry.cash_account_id AND credit.entry_id=entry.id AND credit.kind='apply'
  WHERE entry.family_id = ? AND entry.book_id = ? AND entry.cash_account_id = ?
    AND entry.attendance_record = 1 AND entry.reversal_of_entry_id IS NULL
    AND entry.effective_date BETWEEN ? AND ?
  UNION ALL
  SELECT reversal.id, reversal.effective_date AS date, CAST(reversal.amount_minor AS TEXT), reversal.currency,
    reversal.created_at, original.id AS originalId, 1 AS isReversal, 1 AS isReversed,
    0 AS discarded, 0 AS deferred, ${paymentDetail("reversal")}
  FROM journal_entries reversal JOIN journal_entries original
    ON original.family_id = reversal.family_id AND original.book_id = reversal.book_id
      AND original.id = reversal.reversal_of_entry_id
  LEFT JOIN change_events credit ON credit.family_id=original.family_id AND credit.book_id=original.book_id
    AND credit.account_id=original.cash_account_id AND credit.entry_id=original.id AND credit.kind='apply'
  WHERE reversal.family_id = ? AND reversal.book_id = ? AND original.cash_account_id = ?
    AND original.attendance_record = 1 AND reversal.reversal_of_entry_id IS NOT NULL
    AND reversal.effective_date BETWEEN ? AND ?
  ORDER BY date, recordedAt, id LIMIT 5001`;

// Keep each D1 result cell small and parse one JSON array per 250 attendance rows
// in the Worker. Valid attendance lines are normalized by paymentLines() to at
// most 10 entries; the SQL guard keeps malformed legacy rows from making a batch
// unbounded or silently truncating their payment detail.
export const attendanceReportBatchesSql = `WITH source AS (${attendanceReportSql}),
  sequenced AS (
    SELECT ROW_NUMBER() OVER (ORDER BY date, recordedAt, id) AS ordinal, * FROM source
  ), safe_rows AS (
    SELECT ordinal,
      CASE WHEN length(id) <= 128 AND length(originalId) <= 128 AND length(currency) <= 16
        AND length(date) = 10 AND length(amountMinor) <= 13 AND length(paymentsJson) <= 4096
        AND json_array_length(paymentsJson) BETWEEN 1 AND 10 THEN 0 ELSE 1 END AS invalid,
      CASE WHEN length(id) <= 128 AND length(originalId) <= 128 AND length(currency) <= 16
        AND length(date) = 10 AND length(amountMinor) <= 13 AND length(paymentsJson) <= 4096
        AND json_array_length(paymentsJson) BETWEEN 1 AND 10 THEN json_object(
          'id', id, 'date', date, 'amountMinor', amountMinor,
          'isDiscarded', json(CASE WHEN discarded=1 THEN 'true' ELSE 'false' END),
          'isDeferred', json(CASE WHEN deferred=1 THEN 'true' ELSE 'false' END),
          'signedMinor', CASE WHEN isReversal = 1 THEN '-' || amountMinor ELSE amountMinor END,
          'currency', currency, 'recordedAt', recordedAt, 'originalId', originalId,
          'isReversed', json(CASE WHEN isReversed = 1 THEN 'true' ELSE 'false' END),
          'isReversal', json(CASE WHEN isReversal = 1 THEN 'true' ELSE 'false' END),
          'payments', json((SELECT json_group_array(json_object(
              'method', json_extract(line.value, '$.method'),
              'amountMinor', CAST(json_extract(line.value, '$.amountMinor') AS TEXT),
              'signedMinor', CASE WHEN sequenced.isReversal = 1
                THEN '-' || CAST(json_extract(line.value, '$.amountMinor') AS TEXT)
                ELSE CAST(json_extract(line.value, '$.amountMinor') AS TEXT) END
            ) ORDER BY CAST(line.key AS INTEGER))
            FROM json_each(sequenced.paymentsJson) line))
        ) ELSE '{}' END AS recordJson
    FROM sequenced
  )
  SELECT CAST((ordinal - 1) / ${ATTENDANCE_BATCH_SIZE} AS INTEGER) AS batch,
    COUNT(*) AS rowCount, SUM(invalid) AS invalidRows,
    length(json_group_array(json(recordJson) ORDER BY ordinal)) AS payloadBytes,
    json_group_array(json(recordJson) ORDER BY ordinal) AS payload
  FROM safe_rows GROUP BY batch ORDER BY batch`;

// Only finance entries posted to this permitted cash account are returned. Contract
// names, counterparties, reasons and external references stay out of cash reports.
export const financeReportSql = `SELECT event.id, event.effective_date AS date, event.recorded_at AS recordedAt,
    event.currency, event.operation, event.method, event.reversal_of_event_id AS reversalOf,
    COALESCE(event.reversal_of_event_id, event.id) AS originalId,
    CAST(CASE posting.side WHEN 'debit' THEN posting.amount_minor ELSE -posting.amount_minor END AS TEXT) AS signedMinor,
    CAST(CASE posting.side WHEN 'debit' THEN event.principal_minor ELSE -event.principal_minor END AS TEXT) AS principalMinor,
    CAST(CASE posting.side WHEN 'debit' THEN event.interest_minor ELSE -event.interest_minor END AS TEXT) AS interestMinor,
    CAST(CASE posting.side WHEN 'debit' THEN event.fee_minor ELSE -event.fee_minor END AS TEXT) AS feeMinor,
    EXISTS (SELECT 1 FROM finance_events reversal WHERE reversal.family_id = event.family_id
      AND reversal.book_id = event.book_id AND reversal.reversal_of_event_id = event.id) AS isReversed,
    event.reversal_of_event_id IS NOT NULL AS isReversal
  FROM finance_events event JOIN finance_postings posting ON posting.family_id = event.family_id
    AND posting.book_id = event.book_id AND posting.event_id = event.id
    AND posting.account_id = event.cash_account_id AND posting.contract_id IS NULL
  WHERE event.family_id = ? AND event.book_id = ? AND event.cash_account_id = ?
    AND event.effective_date BETWEEN ? AND ?
  ORDER BY event.effective_date, event.recorded_at, event.id LIMIT 5001`;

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
  if (["familyId","accountId","from","to"].some(key=>url.searchParams.getAll(key).length!==1)) return error("INVALID_INPUT", 400);
  if (!id.test(familyId) || !id.test(accountId) || !day(from) || !day(to) || from > to ||
      Date.parse(to) - Date.parse(from) >= 366 * 86_400_000) return error("INVALID_INPUT", 400);
  const { results } = await db.prepare(`WITH permitted AS MATERIALIZED (
    SELECT b.family_id, b.id AS book_id, b.name AS project, b.kind AS bookKind, b.currency, b.time_zone AS timeZone, a.id AS account_id, a.name AS account,
      COALESCE(sg.grant_id, EXISTS (SELECT 1 FROM family_memberships manager WHERE manager.family_id = b.family_id
        AND manager.user_id = actor.user_id AND manager.revoked_at IS NULL AND manager.role IN ('owner','administrator'))) AS reportAccess
    FROM books b JOIN ledger_accounts a ON a.family_id = b.family_id AND a.book_id = b.id
    CROSS JOIN (SELECT ? AS user_id) actor
    LEFT JOIN active_supervisor_accounts sg ON sg.family_id=b.family_id AND sg.book_id=b.id
      AND sg.account_id=a.id AND sg.user_id=actor.user_id
    WHERE b.family_id = ? AND b.id = ? AND a.id = ? AND a.kind = 'cash'
      AND b.archived_at IS NULL AND a.archived_at IS NULL
      AND (sg.grant_id IS NOT NULL OR EXISTS (SELECT 1 FROM family_memberships m WHERE m.family_id = b.family_id
        AND m.user_id = ? AND m.revoked_at IS NULL AND m.role IN ('owner','administrator'))
      OR EXISTS (SELECT 1 FROM cashier_grants g JOIN cashier_accounts s
        ON s.grant_id = g.id AND s.family_id = g.family_id AND s.book_id = g.book_id
        WHERE g.family_id = b.family_id AND g.book_id = b.id AND g.user_id = ?
          AND g.revoked_at IS NULL AND s.account_id = a.id))
  ), visits AS MATERIALIZED (
    -- Daily totals stay independent of the optional, permission-scoped export detail.
    SELECT v.effective_date, MAX(COALESCE(v.cancelled_at, v.created_at)) AS updated,
      COUNT(*) FILTER (WHERE v.cancelled_at IS NULL) AS active,
      json_object(
        'control', COUNT(*) FILTER (WHERE v.cancelled_at IS NULL AND v.reason='control'),
        'staff', COUNT(*) FILTER (WHERE v.cancelled_at IS NULL AND v.reason='staff'),
        'family', COUNT(*) FILTER (WHERE v.cancelled_at IS NULL AND v.reason='family'),
        'courtesy', COUNT(*) FILTER (WHERE v.cancelled_at IS NULL AND v.reason='courtesy'),
        'authorized', COUNT(*) FILTER (WHERE v.cancelled_at IS NULL AND v.reason='authorized'),
        'prepaid', COUNT(*) FILTER (WHERE v.cancelled_at IS NULL AND v.reason='prepaid')
      ) AS summary
    FROM permitted p CROSS JOIN free_visits v
      ON v.family_id=p.family_id AND v.book_id=p.book_id AND v.account_id=p.account_id
      WHERE v.effective_date BETWEEN ? AND ? GROUP BY v.effective_date
  ), change_by_day AS MATERIALIZED (
    SELECT e.effective_date, MAX(e.created_at) AS updated,
      CAST(SUM(e.delta_minor) FILTER (WHERE e.created_at < c.closed_at) AS TEXT) AS changeNet
    FROM permitted p CROSS JOIN change_events e
      ON e.family_id=p.family_id AND e.book_id=p.book_id AND e.account_id=p.account_id
    LEFT JOIN cash_account_closures c ON c.family_id=e.family_id AND c.book_id=e.book_id
      AND c.account_id=e.account_id AND c.effective_date=e.effective_date
    WHERE e.effective_date BETWEEN ? AND ? GROUP BY e.effective_date
  ), desk_days AS (
    -- Keep each compound under D1's five-term limit. The outer UNION
    -- deduplicates dates even if a visit, a credit and a close coincide.
    SELECT effective_date FROM visits WHERE active > 0
    UNION ALL
    SELECT effective_date FROM change_by_day
    UNION ALL
    SELECT c.effective_date FROM cash_account_closures c JOIN permitted USING(family_id,book_id,account_id)
      WHERE c.effective_date BETWEEN ? AND ?
  ), days AS (
    SELECT effective_date FROM desk_days
    UNION
    SELECT a.effective_date FROM cash_activity a JOIN permitted USING(family_id,book_id,account_id)
      WHERE a.effective_date BETWEEN ? AND ?
    UNION
    -- Start with the authorized account. Otherwise SQLite can scan attendance
    -- and reversal indexes for every family before filtering the requested days.
    SELECT e.effective_date FROM permitted p CROSS JOIN journal_entries e
      ON p.family_id = e.family_id AND p.book_id = e.book_id AND p.account_id = e.cash_account_id
      WHERE e.attendance_record = 1 AND e.reversal_of_entry_id IS NULL AND e.effective_date BETWEEN ? AND ?
    UNION
    SELECT reversal.effective_date FROM permitted p CROSS JOIN journal_entries reversal
      ON reversal.family_id = p.family_id AND reversal.book_id = p.book_id
      CROSS JOIN journal_entries original
      ON original.family_id = reversal.family_id AND original.book_id = reversal.book_id
        AND original.id = reversal.reversal_of_entry_id AND p.account_id = original.cash_account_id
      WHERE original.attendance_record = 1 AND reversal.reversal_of_entry_id IS NOT NULL
        AND reversal.effective_date BETWEEN ? AND ?
    UNION
    SELECT event.effective_date FROM permitted p CROSS JOIN finance_events event
      ON p.family_id = event.family_id AND p.book_id = event.book_id AND p.account_id = event.cash_account_id
      WHERE event.effective_date BETWEEN ? AND ?
  )
  SELECT p.project, p.bookKind, p.account, p.timeZone, p.reportAccess, COALESCE(c.currency,p.currency) AS currency, d.effective_date AS date,
    a.attention_count AS attentions, a.revision AS attentionRevision,
    CASE WHEN c.id IS NOT NULL AND (a.recorded_at > c.closed_at OR v.updated >= c.closed_at) THEN 1 ELSE 0 END AS attentionAfterClose,
    c.id AS closureId, c.closed_at AS closedAt, c.unspecified_count AS incomplete,
    CAST(c.opening_cash_minor AS TEXT) AS opening, CAST(c.counted_cash_minor AS TEXT) AS counted,
    CAST(c.cash_net_minor AS TEXT) AS cash, CAST(c.internal_cash_net_minor AS TEXT) AS internal,
    CAST(c.transfer_net_minor AS TEXT) AS transfer, CAST(c.deposit_net_minor AS TEXT) AS deposit,
    CAST(c.credit_card_net_minor AS TEXT) AS creditCard, CAST(c.debit_card_net_minor AS TEXT) AS debitCard,
    CAST(c.card_net_minor AS TEXT) AS legacyCard, CAST(c.other_net_minor AS TEXT) AS other,
    CASE WHEN c.id IS NOT NULL AND (x.updated >= c.closed_at OR EXISTS (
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
    ) OR EXISTS (
      SELECT 1 FROM finance_events event WHERE event.family_id = p.family_id AND event.book_id = p.book_id
        AND event.cash_account_id = p.account_id AND event.effective_date = d.effective_date
        AND event.recorded_at >= c.closed_at
    )) THEN 1 ELSE 0 END AS changed,
    CASE WHEN v.active > 0 THEN v.summary END AS freeSummary, x.changeNet
  FROM permitted p LEFT JOIN days d ON 1 = 1 LEFT JOIN cash_account_closures c
    ON c.family_id = p.family_id AND c.book_id = p.book_id AND c.account_id = p.account_id
      AND c.effective_date = d.effective_date
  LEFT JOIN visits v ON v.effective_date = d.effective_date
  LEFT JOIN change_by_day x ON x.effective_date = d.effective_date
  LEFT JOIN cash_activity a ON a.family_id = p.family_id AND a.book_id = p.book_id
    AND a.account_id = p.account_id AND a.effective_date = d.effective_date AND a.revision = (
      SELECT MAX(history.revision) FROM cash_activity history WHERE history.family_id = p.family_id
        AND history.book_id = p.book_id AND history.account_id = p.account_id
        AND history.effective_date = d.effective_date)
    ORDER BY d.effective_date`).bind(actor.id, familyId, match[1], accountId, actor.id, actor.id,
    from, to, from, to, from, to, from, to, from, to, from, to, from, to).all<CutRow>();
  const first = results[0];
  if (!first) return error("NOT_FOUND", 404);
  const days = results.filter(row => row.date !== null).map(({project: _project, bookKind: _kind, account: _account,
    timeZone: _timeZone, reportAccess: _access, freeSummary, ...row}) => {
    const expected = row.closureId ? BigInt(row.opening!) + BigInt(row.cash!) + BigInt(row.internal!) : null;
    return {
      ...row,
      ...(freeSummary ? {freeVisits: JSON.parse(freeSummary)} : {}),
      expected: expected === null ? null : String(expected),
      difference: expected === null ? null : String(BigInt(row.counted!) - expected),
    };
  });
  const { results: attendanceBatches } = await db.prepare(attendanceReportBatchesSql)
    .bind(familyId, match[1], accountId, from, to, familyId, match[1], accountId, from, to).all<AttendanceBatchRow>();
  const attendanceCount = attendanceBatches.reduce((count, batch) => count + batch.rowCount, 0);
  if (attendanceCount > 5000) return error("ATTENDANCE_REPORT_LIMIT", 422);
  if (attendanceBatches.some((batch, index) => batch.batch !== index || batch.rowCount < 1 ||
      batch.rowCount > ATTENDANCE_BATCH_SIZE || batch.invalidRows > 0 || batch.payload.length < 2 ||
      !batch.payload.startsWith("[") || !batch.payload.endsWith("]"))) {
    return error("ATTENDANCE_DATA_INVALID", 500);
  }
  if (attendanceBatches.some(batch => batch.payloadBytes > ATTENDANCE_BATCH_BYTE_LIMIT)) {
    return error("ATTENDANCE_REPORT_BATCH_TOO_LARGE", 500);
  }
  const attendanceJson = "[" + attendanceBatches.map(batch => batch.payload.slice(1, -1)).join(",") + "]";
  const { results: financeRows } = await db.prepare(financeReportSql)
    .bind(familyId, match[1], accountId, from, to).all<FinanceMovementRow>();
  if (financeRows.length > 5000) return error("FINANCE_REPORT_LIMIT", 422);
  if (financeRows.some(event => BigInt(event.signedMinor) !== BigInt(event.principalMinor) +
      BigInt(event.interestMinor) + BigInt(event.feeMinor))) return error("FINANCE_TOTAL_MISMATCH", 500);
  const isManager = first.reportAccess === 1;
  let supervision;
  if(typeof first.reportAccess==="string"){
    const session=await authenticatedSessionHash(request);
    if(!session)return error("AUTH_REQUIRED",401);
    supervision=await supervisorReport(db,{session,grantId:first.reportAccess,userId:actor.id,
      familyId,bookId:match[1],accountId,from,to,currency:first.currency});
    if(!supervision)return error("NOT_FOUND",404);
    if("overflow" in supervision)return error("SHIFT_REPORT_LIMIT",422);
  }
  const financeMovements = financeRows.map(({ reversalOf: _reversal, isReversed, isReversal, ...event }) => {
    const common = { id: event.id, date: event.date, recordedAt: event.recordedAt, currency: event.currency,
      operation: event.operation, method: event.method, signedMinor: event.signedMinor, originalId: event.originalId,
      isReversed: isReversed === 1, isReversal: isReversal === 1 };
    return isManager ? { ...common, principalMinor: event.principalMinor,
      interestMinor: event.interestMinor, feeMinor: event.feeMinor } : common;
  });
  let visitNotes;
  if(url.searchParams.get("includeNotes")==="1" && first.bookKind==="project" && !supervision){
    const session=await authenticatedSessionHash(request);
    if(!session)return error("AUTH_REQUIRED",401);
    visitNotes=await readCutNotes(db,session,actor.id,familyId,match[1],accountId,from,to);
    if(!visitNotes)return error("NOT_FOUND",404);
    if(visitNotes.length>5000)return error("ATTENDANCE_REPORT_LIMIT",422);
    headers.set("cache-control","private, no-store");
  }
  const now = new Date();
  const today = localDay(now, first.timeZone);
  const prefix = JSON.stringify({ project: first.project, account: first.account, timeZone: first.timeZone,
    from, to, today, days, supervision });
  const suffix = JSON.stringify({ financeMovements, visitNotes, generatedAt: now.toISOString() });
  headers.set("content-type", "application/json");
  return new Response(prefix.slice(0, -1) + ',"attendances":' + attendanceJson + "," + suffix.slice(1), { headers });
}
