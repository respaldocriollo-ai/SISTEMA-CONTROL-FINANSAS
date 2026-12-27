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
  supplierId?: string | null;
  supplierName?: string | null;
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

export async function journalRoute(request: Request, db: Database, headers: Headers): Promise<Response | undefined> {
  const url = new URL(request.url);
  const path = /^\/api\/v1\/books\/([a-zA-Z0-9_-]{1,128})\/(entries|accounts|summary|report|notifications)(?:\/([a-zA-Z0-9_-]{1,128})\/(reverse))?$/.exec(url.pathname);
  if (!path) return;
  const [, bookId, resource, targetEntryId, action] = path;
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
    const inserted = await db.prepare(`INSERT INTO journal_entries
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
      const { results } = await db.prepare(`WITH journal AS (
        SELECT n.entry_id AS entryId,n.kind,n.created_at AS createdAt,j.effective_date AS effectiveDate,
          j.late_reason AS reason,NULL AS contractName
        FROM journal_notifications n JOIN journal_entries j
          ON n.family_id=j.family_id AND n.book_id=j.book_id AND n.entry_id=j.id
        WHERE n.family_id=? AND n.book_id=?
        ORDER BY n.created_at DESC,n.entry_id DESC LIMIT 10
      ), finance AS (
        SELECT 'finance:'||f.id AS entryId,
          CASE WHEN f.reversal_of_event_id IS NULL THEN 'late_finance'
            WHEN f.effective_date<f.local_today THEN 'late_finance_reversal' ELSE 'finance_reversal' END AS kind,
          f.recorded_at AS createdAt,f.effective_date AS effectiveDate,f.reason AS reason,c.name AS contractName
        FROM finance_events f JOIN finance_contracts c
          ON c.family_id=f.family_id AND c.book_id=f.book_id AND c.id=f.contract_id
        WHERE f.family_id=? AND f.book_id=? AND (f.effective_date<f.local_today OR f.reversal_of_event_id IS NOT NULL)
        ORDER BY f.recorded_at DESC,f.id DESC LIMIT 10
      ) SELECT * FROM journal UNION ALL SELECT * FROM finance
        ORDER BY createdAt DESC,entryId DESC LIMIT 10`)
        .bind(familyId,bookId,familyId,bookId).all();
      return json({ notifications: results });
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

    if (resource === "summary") {
      return json(await journalSummary(db,familyId,bookId,book.currency,from,to));
    }

    if (resource === "report") {
      const { results: categoryRows } = await db.prepare(`WITH movements AS (
          SELECT ledger_account_id AS category_id,account_kind AS kind,signed_minor
          FROM result_lines_v2
          WHERE family_id=? AND book_id=? AND effective_date BETWEEN ? AND ?
        )
        SELECT account.id AS accountId, account.name, account.kind,
          CAST(COALESCE(SUM(CASE WHEN movements.kind = 'income' THEN movements.signed_minor ELSE 0 END), 0) AS TEXT) AS incomeMinor,
          CAST(COALESCE(SUM(CASE WHEN movements.kind = 'expense' THEN movements.signed_minor ELSE 0 END), 0) AS TEXT) AS expenseMinor,
          CAST(COUNT(*) AS TEXT) AS entryCount
        FROM movements JOIN ledger_accounts account ON account.family_id = ? AND account.book_id = ?
          AND account.id = movements.category_id
        GROUP BY account.id, account.name, account.kind
        ORDER BY account.name COLLATE NOCASE, account.id LIMIT 1001`)
        .bind(familyId, bookId, from, to, familyId, bookId)
        .all<{ accountId: string; name: string; kind: string; incomeMinor: string; expenseMinor: string; entryCount: string }>();
      if (categoryRows.length > 1000) return error("REPORT_CATEGORY_LIMIT", 422);
      const categories = categoryRows.map(category => ({ ...category,
        netMinor: String(BigInt(category.incomeMinor) - BigInt(category.expenseMinor)) }));
      const incomeMinor = categories.reduce((total, category) => total + BigInt(category.incomeMinor), 0n).toString();
      const expenseMinor = categories.reduce((total, category) => total + BigInt(category.expenseMinor), 0n).toString();
      const { results: transactionRows } = await db.prepare(`SELECT entry.id AS id, entry.effective_date AS effectiveDate,
          CASE WHEN original.id IS NULL THEN entry.kind ELSE original.kind END AS kind,
          CAST(entry.amount_minor AS TEXT) AS amountMinor,
          CAST(CASE WHEN original.id IS NULL THEN entry.amount_minor ELSE -entry.amount_minor END AS TEXT) AS signedMinor,
          entry.supplier_id AS supplierId, entry.supplier_name AS supplierName,
          entry.note, entry.late_reason AS lateReason, entry.created_at AS createdAt,
          entry.reversal_of_entry_id AS reversalOfEntryId, entry.reversal_reason AS reversalReason,
          entry.import_batch_id AS importBatchId, entry.import_row_number AS importRowNumber,
          CASE WHEN original.id IS NULL THEN entry.attendance_record ELSE original.attendance_record END AS attendanceRecord,
          (SELECT reversal.id FROM journal_entries reversal WHERE reversal.family_id = entry.family_id
            AND reversal.book_id = entry.book_id AND reversal.reversal_of_entry_id = entry.id LIMIT 1) AS reversedByEntryId,
          category.name AS categoryName, entry.payment_lines AS paymentsJson, NULL AS financeOperation
        FROM journal_entries entry LEFT JOIN journal_entries original
          ON original.family_id = entry.family_id AND original.book_id = entry.book_id
          AND original.id = entry.reversal_of_entry_id
        JOIN ledger_accounts category ON category.family_id = entry.family_id AND category.book_id = entry.book_id
          AND category.id = entry.category_account_id
        WHERE entry.family_id = ? AND entry.book_id = ? AND entry.effective_date BETWEEN ? AND ?
        UNION ALL
        SELECT 'finance:'||f.id||':'||p.ordinal, f.effective_date, a.kind,
          CAST(p.amount_minor AS TEXT),
          CAST(CASE WHEN (p.side='debit')=(a.kind='expense') THEN p.amount_minor ELSE -p.amount_minor END AS TEXT),
          NULL,NULL,c.name,CASE WHEN f.reversal_of_event_id IS NULL THEN f.reason END,f.recorded_at,
          'finance:'||f.reversal_of_event_id||':'||p.ordinal,CASE WHEN f.reversal_of_event_id IS NOT NULL THEN f.reason END,
          NULL,NULL,NULL,'finance:'||r.id||':'||p.ordinal,a.name,
          json_array(json_object('method',COALESCE(f.method,'own_card_accrual'),'amountMinor',CAST(p.amount_minor AS TEXT))),
          f.operation
        FROM finance_events f JOIN finance_postings p ON p.family_id=f.family_id AND p.book_id=f.book_id AND p.event_id=f.id
        JOIN ledger_accounts a ON a.family_id=p.family_id AND a.book_id=p.book_id AND a.id=p.account_id
          AND a.kind IN ('income','expense')
        JOIN finance_contracts c ON c.family_id=f.family_id AND c.book_id=f.book_id AND c.id=f.contract_id
        LEFT JOIN finance_events r ON r.family_id=f.family_id AND r.book_id=f.book_id AND r.reversal_of_event_id=f.id
        WHERE f.family_id=? AND f.book_id=? AND f.effective_date BETWEEN ? AND ?
        ORDER BY effectiveDate,createdAt,id LIMIT 1001`)
        .bind(familyId, bookId, from, to, familyId,bookId,from,to).all<{
          id: string; effectiveDate: string; kind: string; amountMinor: string; signedMinor: string; note: string;
          lateReason: string | null; createdAt: number; reversalOfEntryId: string | null; reversalReason: string | null;
          importBatchId: string | null; importRowNumber: number | null;
          reversedByEntryId: string | null; categoryName: string; paymentsJson: string | null;
        }>();
      if (transactionRows.length > 1000) return error("REPORT_ENTRY_LIMIT", 422);
      const transactions = transactionRows.map(({ paymentsJson, createdAt, ...entry }) => {
        const paymentLines = paymentsJson ? JSON.parse(paymentsJson) as { method: string; amountMinor: number }[] :
          [{ method: "unspecified", amountMinor: Number(entry.amountMinor) }];
        const isReversal = Boolean(entry.reversalOfEntryId);
        return { ...entry, createdAt: new Date(createdAt).toISOString(),
          isReversal, isReversed: Boolean(entry.reversedByEntryId),
          payments: paymentLines.map(line => {
            const amountMinor = String(line.amountMinor);
            return { method: line.method, amountMinor,
              signedMinor: entry.signedMinor.startsWith("-") ? "-" + amountMinor : amountMinor };
          }) };
      });
      return json({ from, to, currency: book.currency, incomeMinor, expenseMinor,
        netMinor: String(BigInt(incomeMinor) - BigInt(expenseMinor)), categories, transactions });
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

  if (request.method !== "POST" || resource !== "entries" || targetEntryId) return error("METHOD_NOT_ALLOWED", 405);
  if (request.headers.get("origin") !== url.origin) return error("ORIGIN_REQUIRED", 403);
  if (book.archivedAt || !["owner", "administrator", "cashier"].includes(book.role)) return error("NOT_FOUND", 404);

  const key = request.headers.get("idempotency-key") ?? "";
  if (!idPattern.test(key)) return error("IDEMPOTENCY_KEY_REQUIRED", 400);
  const body = await readJsonObject(request, 8192);
  return postJournalEntry(db,headers,user,familyId,bookId,book,key,body);
}

type LinkedExpense = {linkId:string;scopeVersion:number;stateRevision:number;expiresAt:number;chatId:number};

// Internal callers supply an authenticated actor, never a synthetic web session.
// The channel guard is evaluated in the same SQLite statement as the posting.
export async function postJournalEntry(db:Database,headers:Headers,user:{id:string},familyId:string,
  bookId:string,book:Book,key:string,body:Record<string,unknown>,telegram?:LinkedExpense) {
  const json = (value: unknown, status = 200) => Response.json(value, { status, headers });
  const error = (code: string, status: number) => json({ code, requestId: headers.get("x-request-id") }, status);
  if (telegram && (body.kind!=="expense" || body.attendanceRecord || body.supplierId || body.lateReason ||
      !Array.isArray(body.payments) || body.payments.length!==1 || !idPattern.test(key))) return error("INVALID_INPUT",400);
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
  const fields = [kind, effectiveDate, currency, amountMinor, cashAccountId, categoryAccountId, note, reason, ...(supplierId ? [supplierId] : [])];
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
  const entry = await db.prepare(`INSERT INTO journal_entries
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
          AND ? > unixepoch('subsec')*1000 AND p.expense=1 AND p.grant_id IS ? AND p.role=?
          AND json_extract(s.pending_json,'$.idempotencyKey')=?
          AND (p.role='cashier' OR EXISTS(SELECT 1 FROM family_memberships m WHERE m.family_id=p.family_id
            AND m.user_id=t.user_id AND m.role=p.role AND m.revoked_at IS NULL))
      )` : ""}
    ON CONFLICT(family_id, book_id, actor_id, idempotency_key) DO NOTHING
    RETURNING id, supplier_name AS supplierName`)
    .bind(id, user.id, effectiveDate, createdAt, Number(amountMinor), kind, note, effectiveDate < today ? reason : null, key, hash, encodedPayments, book.role === "cashier" ? book.grantId : null, Number(attendanceRecord), supplierId, supplierId,
      familyId, bookId, currency, user.id, user.id, book.grantId, cashAccountId, categoryAccountId, kind, JSON.stringify(split),
      book.role === "cashier" ? book.grantId : null, book.role === "cashier" ? book.grantId : null,
      ...(telegram?[telegram.stateRevision,telegram.linkId,user.id,telegram.chatId,telegram.scopeVersion,
        telegram.expiresAt,book.grantId,book.role,key]:[])).first<{ id: string; supplierName: string | null }>();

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
