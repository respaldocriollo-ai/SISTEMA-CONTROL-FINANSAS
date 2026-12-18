import { paymentLines } from "./domain/payment-splits.ts";
import type { Database } from "./database.ts";
import { readJsonObject } from "./http.ts";
import { tokenHash } from "./identity/crypto.ts";
import { authenticatedUser } from "./identity/routes.ts";

interface Book {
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
  lateReason: string | null;
  cashAccountId: string;
  categoryAccountId: string;
  createdAt: number;
  paymentsJson?: string | null;
}

const entryFields = `journal_entries.id, journal_entries.kind, effective_date AS effectiveDate,
  journal_entries.currency, CAST(amount_minor AS TEXT) AS amountMinor, note, late_reason AS lateReason,
  cash_account_id AS cashAccountId, category_account_id AS categoryAccountId, journal_entries.created_at AS createdAt, payment_lines AS paymentsJson`;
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

export async function journalRoute(request: Request, db: Database, headers: Headers): Promise<Response | undefined> {
  const url = new URL(request.url);
  const path = /^\/api\/v1\/books\/([a-zA-Z0-9_-]{1,128})\/(entries|accounts|summary|notifications)$/.exec(url.pathname);
  if (!path) return;
  const [, bookId, resource] = path;
  const json = (value: unknown, status = 200) => Response.json(value, { status, headers });
  const error = (code: string, status: number) => json({ code, requestId: headers.get("x-request-id") }, status);

  const user = await authenticatedUser(request, db);
  if (!user) return error("AUTH_REQUIRED", 401);
  const familyId = url.searchParams.get("familyId") ?? "";
  if (!idPattern.test(familyId)) return error("INVALID_INPUT", 400);

  const book = await db.prepare(`SELECT books.time_zone AS timeZone, books.currency, books.archived_at AS archivedAt,
    COALESCE(members.role, 'cashier') AS role, grant.id AS grantId
    FROM books LEFT JOIN family_memberships members ON members.family_id = books.family_id
      AND members.user_id = ? AND members.revoked_at IS NULL
    LEFT JOIN cashier_grants grant ON grant.family_id = books.family_id AND grant.book_id = books.id
      AND grant.user_id = ? AND grant.revoked_at IS NULL
    WHERE books.family_id = ? AND books.id = ? AND (members.user_id IS NOT NULL OR grant.id IS NOT NULL)`)
    .bind(user.id, user.id, familyId, bookId).first<Book>();
  if (!book) return error("NOT_FOUND", 404);

  if (request.method === "GET") {
    if (book.role === "cashier" && resource !== "accounts") return error("NOT_FOUND", 404);
    if (resource === "notifications") {
      if (!["owner", "administrator"].includes(book.role)) return error("NOT_FOUND", 404);
      const { results } = await db.prepare(`SELECT journal_notifications.entry_id AS entryId,
        journal_notifications.kind, journal_notifications.created_at AS createdAt, journal_entries.effective_date AS effectiveDate
        FROM journal_notifications JOIN journal_entries
          ON journal_notifications.family_id = journal_entries.family_id
          AND journal_notifications.book_id = journal_entries.book_id AND journal_notifications.entry_id = journal_entries.id
        WHERE journal_notifications.family_id = ? AND journal_notifications.book_id = ?
        ORDER BY journal_notifications.created_at DESC, journal_notifications.entry_id DESC LIMIT 10`)
        .bind(familyId, bookId).all();
      return json({ notifications: results });
    }
    if (resource === "accounts") {
      const after = url.searchParams.get("after") ?? "";
      if (after && !idPattern.test(after)) return error("INVALID_INPUT", 400);
      const { results } = await db.prepare(`SELECT id, name, kind FROM ledger_accounts
        WHERE family_id = ? AND book_id = ? AND archived_at IS NULL AND id > ?
          AND (? IS NULL OR EXISTS (SELECT 1 FROM cashier_accounts scope JOIN cashier_grants grant ON grant.id = scope.grant_id
            WHERE scope.grant_id = ? AND scope.account_id = ledger_accounts.id AND grant.revoked_at IS NULL))
        ORDER BY id LIMIT 101`).bind(familyId, bookId, after, book.role === "cashier" ? book.grantId : null,
        book.role === "cashier" ? book.grantId : null).all<{ id: string }>();
      return json({ accounts: results.slice(0, 100), nextCursor: results.length > 100 ? results[99].id : null });
    }

    const from = url.searchParams.get("from") ?? "";
    const to = url.searchParams.get("to") ?? "";
    if (!validDate(from) || !validDate(to) || from > to ||
        Date.parse(to) - Date.parse(from) > 366 * 86_400_000) return error("INVALID_DATE_RANGE", 400);

    if (resource === "summary") {
      const totals = await db.prepare(`SELECT
        CAST(COALESCE(SUM(CASE kind WHEN 'income' THEN amount_minor ELSE 0 END),0) AS TEXT) AS incomeMinor,
        CAST(COALESCE(SUM(CASE kind WHEN 'expense' THEN amount_minor ELSE 0 END),0) AS TEXT) AS expenseMinor
        FROM journal_entries WHERE family_id = ? AND book_id = ? AND effective_date BETWEEN ? AND ?`)
        .bind(familyId, bookId, from, to).first<{ incomeMinor: string; expenseMinor: string }>();
      const { incomeMinor = "0", expenseMinor = "0" } = totals ?? {};
      return json({ from, to, currency: book.currency, incomeMinor, expenseMinor,
        netMinor: String(BigInt(incomeMinor) - BigInt(expenseMinor)) });
    }

    const cursor = url.searchParams.get("after") ?? "";
    const [afterDate = "", afterId = ""] = cursor.split(":");
    if (cursor && (!validDate(afterDate) || !idPattern.test(afterId) || cursor !== afterDate + ":" + afterId)) {
      return error("INVALID_CURSOR", 400);
    }
    const { results } = await db.prepare(`SELECT ${entryFields} FROM journal_entries
      WHERE family_id = ? AND book_id = ? AND effective_date BETWEEN ? AND ?
      AND (effective_date, id) < (?, ?)
      ORDER BY effective_date DESC, id DESC LIMIT 51`)
      .bind(familyId, bookId, from, to, afterDate || "9999-12-31", afterId || "~").all<Entry>();
    const entries = results.slice(0, 50);
    const last = entries.at(-1);
    return json({ entries: entries.map(receipt), nextCursor: results.length > 50 && last ? last.effectiveDate + ":" + last.id : null });
  }

  if (request.method !== "POST" || resource !== "entries") return error("METHOD_NOT_ALLOWED", 405);
  if (request.headers.get("origin") !== url.origin) return error("ORIGIN_REQUIRED", 403);
  if (book.archivedAt || !["owner", "administrator", "cashier"].includes(book.role)) return error("NOT_FOUND", 404);

  const key = request.headers.get("idempotency-key") ?? "";
  if (!idPattern.test(key)) return error("IDEMPOTENCY_KEY_REQUIRED", 400);
  const body = await readJsonObject(request, 8192);
  const { kind, effectiveDate, currency, amountMinor, cashAccountId, categoryAccountId } = body;
  const note = typeof body.note === "string" ? body.note.trim() : "";
  const reason = typeof body.lateReason === "string" ? body.lateReason.trim() : "";
  if ((kind !== "income" && kind !== "expense") || currency !== book.currency ||
      typeof effectiveDate !== "string" || !validDate(effectiveDate) ||
      typeof amountMinor !== "string" || !/^[1-9]\d{0,12}$/.test(amountMinor) || BigInt(amountMinor) > 1_000_000_000_000n ||
      typeof cashAccountId !== "string" || !idPattern.test(cashAccountId) ||
      typeof categoryAccountId !== "string" || !idPattern.test(categoryAccountId) ||
      note.length > 500 || reason.length > 500) return error("INVALID_INPUT", 400);
  const split = paymentLines(body.payments, cashAccountId, amountMinor);
  if (!split) return error("INVALID_PAYMENT_SPLIT", 422);
  const encodedPayments = body.payments === undefined ? null : JSON.stringify(split);
  const fields = [kind, effectiveDate, currency, amountMinor, cashAccountId, categoryAccountId, note, reason];
  const hash = await tokenHash(JSON.stringify(encodedPayments ? [...fields, split] : fields));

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
  const entry = await db.prepare(`INSERT INTO journal_entries
    (family_id, book_id, id, actor_id, effective_date, created_at, currency, amount_minor, kind,
      cash_account_id, category_account_id, note, late_reason, idempotency_key, request_hash, payment_lines, cashier_grant_id)
    SELECT books.family_id, books.id, ?, ?, ?, ?, books.currency, ?, ?, cash.id, category.id, ?, ?, ?, ?, ?, ?
    FROM books
    JOIN ledger_accounts cash ON cash.family_id = books.family_id AND cash.book_id = books.id
    JOIN ledger_accounts category ON category.family_id = books.family_id AND category.book_id = books.id
    WHERE books.family_id = ? AND books.id = ? AND books.archived_at IS NULL AND books.currency = ?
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
    ON CONFLICT(family_id, book_id, actor_id, idempotency_key) DO NOTHING
    RETURNING id`)
    .bind(id, user.id, effectiveDate, createdAt, Number(amountMinor), kind, note, effectiveDate < today ? reason : null, key, hash, encodedPayments, book.role === "cashier" ? book.grantId : null,
      familyId, bookId, currency, user.id, user.id, book.grantId, cashAccountId, categoryAccountId, kind, JSON.stringify(split),
      book.role === "cashier" ? book.grantId : null, book.role === "cashier" ? book.grantId : null).first<{ id: string }>();

  if (entry) return json({ entry: receipt({ id, effectiveDate, createdAt, currency, amountMinor, kind,
    cashAccountId, categoryAccountId, note, lateReason: effectiveDate < today ? reason : null,
    paymentsJson: encodedPayments }) }, 201);
  const concurrent = await existing();
  return concurrent ? replay(concurrent) : error("INVALID_ACCOUNTS_OR_SCOPE", 422);
}
