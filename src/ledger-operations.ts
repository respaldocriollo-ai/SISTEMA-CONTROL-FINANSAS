import type { Database } from "./database.ts";
import { readJsonObject } from "./http.ts";
import { tokenHash } from "./identity/crypto.ts";
import { authenticatedUser } from "./identity/routes.ts";

interface BookAccess {
  currency: string;
  timeZone: string;
  archivedAt: string | null;
  role: string;
}

interface TransferRow {
  id: string;
  effectiveDate: string;
  createdAt: number;
  currency: string;
  amountMinor: string;
  fromAccountId: string;
  fromAccount: string;
  toAccountId: string;
  toAccount: string;
  note: string;
  lateReason: string | null;
}

interface ReconciliationRow {
  id: string;
  accountId: string;
  accountName: string;
  periodStart: string;
  periodEnd: string;
  createdAt: number;
  currency: string;
  statementOpeningMinor: string;
  statementClosingMinor: string;
  ledgerNetMinor: string;
  varianceMinor: string;
  note: string;
  laterMovements: number;
}

const idPattern = /^[A-Za-z0-9_-]{1,128}$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const transferFields = `transfer.id, transfer.effective_date AS effectiveDate, transfer.created_at AS createdAt,
  transfer.currency, CAST(transfer.amount_minor AS TEXT) AS amountMinor,
  transfer.from_account_id AS fromAccountId, source.name AS fromAccount,
  transfer.to_account_id AS toAccountId, destination.name AS toAccount, transfer.note,
  transfer.late_reason AS lateReason`;
const reconciliationFields = `reconciliation.id, reconciliation.account_id AS accountId, account.name AS accountName,
  reconciliation.period_start AS periodStart, reconciliation.period_end AS periodEnd,
  reconciliation.created_at AS createdAt, reconciliation.currency,
  CAST(reconciliation.statement_opening_minor AS TEXT) AS statementOpeningMinor,
  CAST(reconciliation.statement_closing_minor AS TEXT) AS statementClosingMinor,
  CAST(reconciliation.ledger_net_minor AS TEXT) AS ledgerNetMinor,
  CAST(reconciliation.variance_minor AS TEXT) AS varianceMinor, reconciliation.note,
  (SELECT COUNT(*) FROM cash_lines_v2 later WHERE later.family_id = reconciliation.family_id
    AND later.book_id = reconciliation.book_id AND later.ledger_account_id = reconciliation.account_id
    AND later.effective_date BETWEEN reconciliation.period_start AND reconciliation.period_end
    AND later.created_at > reconciliation.created_at) AS laterMovements`;

function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !datePattern.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

function dateInZone(now: Date, timeZone: string): string {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en", { timeZone,
    year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now).map(part => [part.type, part.value]));
  return parts.year + "-" + parts.month + "-" + parts.day;
}

function validMinor(value: unknown, allowNegative = false): value is string {
  return typeof value === "string" && (allowNegative ? /^-?(?:0|[1-9]\d{0,12})$/ : /^(?:0|[1-9]\d{0,12})$/) &&
    BigInt(value) >= (allowNegative ? -1_000_000_000_000n : 0n) && BigInt(value) <= 1_000_000_000_000n;
}

export async function ledgerOperationsRoute(request: Request, db: Database, headers: Headers): Promise<Response | undefined> {
  const url = new URL(request.url);
  const transferPath = /^\/api\/v1\/books\/([A-Za-z0-9_-]{1,128})\/transfers$/.exec(url.pathname);
  const reconciliationPath = /^\/api\/v1\/books\/([A-Za-z0-9_-]{1,128})\/accounts\/([A-Za-z0-9_-]{1,128})\/reconciliations$/.exec(url.pathname);
  if (!transferPath && !reconciliationPath) return;

  const json = (value: unknown, status = 200) => Response.json(value, { status, headers });
  const error = (code: string, status: number) => json({ code, requestId: headers.get("x-request-id") }, status);
  const actor = await authenticatedUser(request, db);
  if (!actor) return error("AUTH_REQUIRED", 401);
  const familyId = url.searchParams.get("familyId") ?? "";
  if (!idPattern.test(familyId)) return error("INVALID_INPUT", 400);
  const bookId = transferPath?.[1] ?? reconciliationPath?.[1] ?? "";
  const access = await db.prepare(`SELECT books.currency, books.time_zone AS timeZone, books.archived_at AS archivedAt,
      COALESCE(member.role, 'cashier') AS role
    FROM books LEFT JOIN family_memberships member ON member.family_id = books.family_id
      AND member.user_id = ? AND member.revoked_at IS NULL
    LEFT JOIN cashier_grants grant ON grant.family_id = books.family_id AND grant.book_id = books.id
      AND grant.user_id = ? AND grant.revoked_at IS NULL
    WHERE books.family_id = ? AND books.id = ? AND (member.user_id IS NOT NULL OR grant.id IS NOT NULL)`)
    .bind(actor.id, actor.id, familyId, bookId).first<BookAccess>();
  if (!access) return error("NOT_FOUND", 404);
  if (access.archivedAt || !["owner", "administrator"].includes(access.role)) return error("NOT_FOUND", 404);

  if (transferPath) {
    if (request.method === "GET") {
      const from = url.searchParams.get("from") ?? "";
      const to = url.searchParams.get("to") ?? "";
      const cursor = url.searchParams.get("after") ?? "";
      const [afterDate = "", afterId = ""] = cursor.split(":");
      if (!validDate(from) || !validDate(to) || from > to || Date.parse(to) - Date.parse(from) > 366 * 86_400_000) {
        return error("INVALID_DATE_RANGE", 400);
      }
      if (cursor && (!validDate(afterDate) || !idPattern.test(afterId) || cursor !== afterDate + ":" + afterId)) {
        return error("INVALID_CURSOR", 400);
      }
      const { results } = await db.prepare(`SELECT ${transferFields}
        FROM journal_transfers transfer
        JOIN ledger_accounts source ON source.family_id = transfer.family_id AND source.book_id = transfer.book_id AND source.id = transfer.from_account_id
        JOIN ledger_accounts destination ON destination.family_id = transfer.family_id AND destination.book_id = transfer.book_id AND destination.id = transfer.to_account_id
        WHERE transfer.family_id = ? AND transfer.book_id = ? AND transfer.effective_date BETWEEN ? AND ?
          AND (transfer.effective_date, transfer.id) < (?, ?)
        ORDER BY transfer.effective_date DESC, transfer.id DESC LIMIT 51`)
        .bind(familyId, bookId, from, to, afterDate || "9999-12-31", afterId || "~").all<TransferRow>();
      const transfers = results.slice(0, 50);
      const last = transfers.at(-1);
      return json({ transfers, nextCursor: results.length > 50 && last ? last.effectiveDate + ":" + last.id : null });
    }
    if (request.method !== "POST") return error("METHOD_NOT_ALLOWED", 405);
    if (request.headers.get("origin") !== url.origin) return error("ORIGIN_REQUIRED", 403);

    const key = request.headers.get("idempotency-key") ?? "";
    if (!idPattern.test(key)) return error("IDEMPOTENCY_KEY_REQUIRED", 400);
    const body = await readJsonObject(request);
    const { effectiveDate, currency, amountMinor, fromAccountId, toAccountId } = body;
    const note = typeof body.note === "string" ? body.note.trim() : "";
    const lateReason = typeof body.lateReason === "string" ? body.lateReason.trim() : "";
    if (!validDate(effectiveDate) || currency !== access.currency || !validMinor(amountMinor) || amountMinor === "0" ||
        typeof fromAccountId !== "string" || !idPattern.test(fromAccountId) ||
        typeof toAccountId !== "string" || !idPattern.test(toAccountId) || fromAccountId === toAccountId ||
        note.length > 500 || lateReason.length > 500) return error("INVALID_INPUT", 400);
    const now = new Date();
    const today = dateInZone(now, access.timeZone);
    if (effectiveDate > today) return error("FUTURE_ENTRY", 422);
    if (effectiveDate < today && !lateReason) return error("LATE_REASON_REQUIRED", 422);
    const reason = effectiveDate < today ? lateReason : null;
    const data = [effectiveDate, currency, amountMinor, fromAccountId, toAccountId, note, reason];
    const hash = await tokenHash(JSON.stringify(data));
    const existing = async () => db.prepare(`SELECT ${transferFields}, request_hash AS requestHash
      FROM journal_transfers transfer
      JOIN ledger_accounts source ON source.family_id = transfer.family_id AND source.book_id = transfer.book_id AND source.id = transfer.from_account_id
      JOIN ledger_accounts destination ON destination.family_id = transfer.family_id AND destination.book_id = transfer.book_id AND destination.id = transfer.to_account_id
      WHERE transfer.family_id = ? AND transfer.book_id = ? AND transfer.actor_id = ? AND transfer.idempotency_key = ?`)
      .bind(familyId, bookId, actor.id, key).first<TransferRow & { requestHash: string }>();
    const replay = (row: TransferRow & { requestHash: string }) => {
      const { requestHash, ...transfer } = row;
      return requestHash === hash ? json({ transfer }, 201) : error("IDEMPOTENCY_CONFLICT", 409);
    };
    const prior = await existing();
    if (prior) return replay(prior);

    const id = crypto.randomUUID();
    const inserted = await db.prepare(`INSERT INTO journal_transfers
        (family_id, book_id, id, actor_id, effective_date, created_at, currency, amount_minor,
         from_account_id, to_account_id, note, late_reason, idempotency_key, request_hash)
      SELECT books.family_id, books.id, ?, ?, ?, ?, books.currency, ?, source.id, destination.id, ?, ?, ?, ?
      FROM books
      JOIN family_memberships member ON member.family_id = books.family_id AND member.user_id = ?
        AND member.role IN ('owner','administrator') AND member.revoked_at IS NULL
      JOIN ledger_accounts source ON source.family_id = books.family_id AND source.book_id = books.id
        AND source.id = ? AND source.kind = 'cash' AND source.archived_at IS NULL
      JOIN ledger_accounts destination ON destination.family_id = books.family_id AND destination.book_id = books.id
        AND destination.id = ? AND destination.kind = 'cash' AND destination.archived_at IS NULL
      WHERE books.family_id = ? AND books.id = ? AND books.archived_at IS NULL AND books.currency = ?
      ON CONFLICT(family_id, book_id, actor_id, idempotency_key) DO NOTHING
      RETURNING id`)
      .bind(id, actor.id, effectiveDate, now.getTime(), Number(amountMinor), note, reason, key, hash,
        actor.id, fromAccountId, toAccountId, familyId, bookId, currency).first<{ id: string }>();
    if (inserted) {
      const row = await db.prepare(`SELECT ${transferFields} FROM journal_transfers transfer
        JOIN ledger_accounts source ON source.family_id = transfer.family_id AND source.book_id = transfer.book_id AND source.id = transfer.from_account_id
        JOIN ledger_accounts destination ON destination.family_id = transfer.family_id AND destination.book_id = transfer.book_id AND destination.id = transfer.to_account_id
        WHERE transfer.family_id = ? AND transfer.book_id = ? AND transfer.id = ?`)
        .bind(familyId, bookId, id).first<TransferRow>();
      return row ? json({ transfer: row }, 201) : error("INTERNAL_ERROR", 500);
    }
    const concurrent = await existing();
    if (concurrent) return replay(concurrent);
    return error("INVALID_TRANSFER_ACCOUNTS_OR_SCOPE", 422);
  }

  const accountId = reconciliationPath?.[2] ?? "";
  if (request.method === "GET") {
    const { results } = await db.prepare(`SELECT ${reconciliationFields}
      FROM account_reconciliations reconciliation JOIN ledger_accounts account
        ON account.family_id = reconciliation.family_id AND account.book_id = reconciliation.book_id AND account.id = reconciliation.account_id
      WHERE reconciliation.family_id = ? AND reconciliation.book_id = ? AND reconciliation.account_id = ?
      ORDER BY reconciliation.period_end DESC, reconciliation.id DESC LIMIT 50`)
      .bind(familyId, bookId, accountId).all<ReconciliationRow>();
    return json({ reconciliations: results });
  }
  if (request.method !== "POST") return error("METHOD_NOT_ALLOWED", 405);
  if (request.headers.get("origin") !== url.origin) return error("ORIGIN_REQUIRED", 403);
  const key = request.headers.get("idempotency-key") ?? "";
  if (!idPattern.test(key)) return error("IDEMPOTENCY_KEY_REQUIRED", 400);
  const body = await readJsonObject(request);
  const { periodStart, periodEnd, statementOpeningMinor, statementClosingMinor } = body;
  const note = typeof body.note === "string" ? body.note.trim() : "";
  if (!validDate(periodStart) || !validDate(periodEnd) || periodStart > periodEnd ||
      Date.parse(periodEnd) - Date.parse(periodStart) > 366 * 86_400_000 ||
      !validMinor(statementOpeningMinor, true) || !validMinor(statementClosingMinor, true) || note.length > 500) {
    return error("INVALID_INPUT", 400);
  }
  if (periodEnd > dateInZone(new Date(), access.timeZone)) return error("FUTURE_RECONCILIATION", 422);

  const requestData = [accountId, periodStart, periodEnd, statementOpeningMinor, statementClosingMinor, note];
  const hash = await tokenHash(JSON.stringify(requestData));
  const existing = async () => db.prepare(`SELECT ${reconciliationFields}, request_hash AS requestHash
    FROM account_reconciliations reconciliation JOIN ledger_accounts account
      ON account.family_id = reconciliation.family_id AND account.book_id = reconciliation.book_id AND account.id = reconciliation.account_id
    WHERE reconciliation.family_id = ? AND reconciliation.book_id = ? AND reconciliation.actor_id = ? AND reconciliation.idempotency_key = ?`)
    .bind(familyId, bookId, actor.id, key).first<ReconciliationRow & { requestHash: string }>();
  const replay = (row: ReconciliationRow & { requestHash: string }) => {
    const { requestHash, ...reconciliation } = row;
    return requestHash === hash ? json({ reconciliation }, 201) : error("IDEMPOTENCY_CONFLICT", 409);
  };
  const prior = await existing();
  if (prior) return replay(prior);

  const id = crypto.randomUUID();
  const inserted = await db.prepare(`WITH movement AS (
      SELECT COALESCE(SUM(CASE posting.side WHEN 'debit' THEN posting.amount_minor ELSE -posting.amount_minor END), 0) AS ledger_net
      FROM cash_lines_v2 posting
      WHERE posting.family_id = ? AND posting.book_id = ? AND posting.ledger_account_id = ?
        AND posting.effective_date BETWEEN ? AND ?
    )
    INSERT INTO account_reconciliations
      (family_id, book_id, id, account_id, actor_id, period_start, period_end, created_at, currency,
       statement_opening_minor, statement_closing_minor, ledger_net_minor, variance_minor, note, idempotency_key, request_hash)
    SELECT books.family_id, books.id, ?, account.id, ?, ?, ?, ?, books.currency, ?, ?, movement.ledger_net,
      (? - ?) - movement.ledger_net, ?, ?, ?
    FROM books JOIN ledger_accounts account ON account.family_id = books.family_id AND account.book_id = books.id
      AND account.id = ? AND account.kind = 'cash' AND account.archived_at IS NULL
    JOIN family_memberships member ON member.family_id = books.family_id AND member.user_id = ?
      AND member.role IN ('owner','administrator') AND member.revoked_at IS NULL
    CROSS JOIN movement
    WHERE books.family_id = ? AND books.id = ? AND books.archived_at IS NULL
      AND movement.ledger_net BETWEEN -1000000000000 AND 1000000000000
      AND (? - ?) - movement.ledger_net BETWEEN -1000000000000 AND 1000000000000
    ON CONFLICT(family_id, book_id, actor_id, idempotency_key) DO NOTHING
    RETURNING id`)
    .bind(familyId, bookId, accountId, periodStart, periodEnd,
      id, actor.id, periodStart, periodEnd, Date.now(), Number(statementOpeningMinor), Number(statementClosingMinor),
      Number(statementClosingMinor), Number(statementOpeningMinor), note, key, hash, accountId, actor.id,
      familyId, bookId, Number(statementClosingMinor), Number(statementOpeningMinor)).first<{ id: string }>();
  if (inserted) {
    const row = await db.prepare(`SELECT ${reconciliationFields}
      FROM account_reconciliations reconciliation JOIN ledger_accounts account
        ON account.family_id = reconciliation.family_id AND account.book_id = reconciliation.book_id AND account.id = reconciliation.account_id
      WHERE reconciliation.family_id = ? AND reconciliation.book_id = ? AND reconciliation.id = ?`)
      .bind(familyId, bookId, id).first<ReconciliationRow>();
    return row ? json({ reconciliation: row }, 201) : error("INTERNAL_ERROR", 500);
  }
  const concurrent = await existing();
  if (concurrent) return replay(concurrent);
  return error("INVALID_RECONCILIATION_SCOPE_OR_BALANCE", 422);
}
