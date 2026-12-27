import { paymentMethods } from "./domain/payment-splits.ts";
import type { Database } from "./database.ts";
import { readJsonObject } from "./http.ts";
import { tokenHash } from "./identity/crypto.ts";
import { authenticatedSessionHash, authenticatedUserSql } from "./identity/routes.ts";
import { currencyDigits as isoCurrencyDigits } from "./currency.ts";

const ids = /^[A-Za-z0-9_-]{1,128}$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const importWindowMs = 15 * 60_000;
const rowLimit = 100;
const activePreviewLimit = 10;

interface Book { timeZone: string; currency: string; }
interface LedgerAccount { id: string; name: string; kind: string; archivedAt: number | null; }
interface ImportRow {
  id: string;
  rowNumber: number;
  effectiveDate: string;
  kind: "income" | "expense";
  currency: string;
  amountMinor: string;
  cashAccountId: string;
  cashAccountName: string;
  categoryAccountId: string;
  categoryName: string;
  paymentMethod: typeof paymentMethods[number] | "unspecified";
  note: string;
  lateReason: string | null;
}

function validDate(value: string): boolean {
  if (!datePattern.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

function todayInZone(timeZone: string, now: Date): string {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(now).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function currencyDigits(currency: string): number {
  const digits = isoCurrencyDigits(currency);
  if (digits === undefined) throw new RangeError("UNSUPPORTED_CURRENCY");
  return digits;
}

function amountMinor(value: unknown, digits: number): string | null {
  if (typeof value !== "string") return null;
  const input = value.trim();
  const pattern = digits === 0 ? /^(?:0|[1-9]\d*)$/ : new RegExp(`^(?:0|[1-9]\\d*)(?:[.,]\\d{1,${digits}})?$`);
  if (!pattern.test(input)) return null;
  const [whole, fraction = ""] = input.replace(",", ".").split(".");
  const minor = BigInt(whole) * 10n ** BigInt(digits) + BigInt((fraction + "0".repeat(digits)).slice(0, digits) || "0");
  if (minor < 1n || minor > 1_000_000_000_000n) return null;
  return minor.toString();
}

function accountKey(value: string): string {
  return value.normalize("NFKC").trim().toLowerCase();
}

async function validateRows(input: unknown, book: Book, familyId: string, bookId: string, db: Database, now: Date) {
  if (!Array.isArray(input) || input.length < 1 || input.length > rowLimit) {
    return { rows: [] as ImportRow[], errors: [{ rowNumber: 0, field: "rows", code: "IMPORT_ROW_LIMIT" }] };
  }
  let digits: number;
  try { digits = currencyDigits(book.currency); } catch {
    return { rows: [] as ImportRow[], errors: [{ rowNumber: 0, field: "currency", code: "INVALID_BOOK_CURRENCY" }] };
  }
  const catalog = await db.prepare(`SELECT id, name, kind, archived_at AS archivedAt FROM ledger_accounts
    WHERE family_id = ? AND book_id = ? ORDER BY id LIMIT 501`).bind(familyId, bookId).all<LedgerAccount>();
  if (catalog.results.length > 500) {
    return { rows: [] as ImportRow[], errors: [{ rowNumber: 0, field: "catalog", code: "IMPORT_CATALOG_LIMIT" }] };
  }
  const active = catalog.results.filter(account => account.archivedAt === null);
  const matches = (name: string, kind: string) => active.filter(account => account.kind === kind && accountKey(account.name) === accountKey(name));
  let today: string;
  try { today = todayInZone(book.timeZone, now); } catch {
    return { rows: [] as ImportRow[], errors: [{ rowNumber: 0, field: "date", code: "INVALID_BOOK_TIME_ZONE" }] };
  }
  const rows: ImportRow[] = [];
  const errors: { rowNumber: number; field: string; code: string }[] = [];
  for (const [index, raw] of input.entries()) {
    const rowNumber = index + 1;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      errors.push({ rowNumber, field: "row", code: "INVALID_IMPORT_ROW" });
      continue;
    }
    const data = raw as Record<string, unknown>;
    const effectiveDate = typeof data.date === "string" ? data.date.trim() : "";
    const kind = data.kind === "income" || data.kind === "expense" ? data.kind : null;
    const currency = typeof data.currency === "string" ? data.currency.trim().toUpperCase() : "";
    const cashAccountName = typeof data.cash_account === "string" ? data.cash_account.trim() : "";
    const categoryName = typeof data.category === "string" ? data.category.trim() : "";
    const paymentMethod = typeof data.payment_method === "string" && [...paymentMethods, "unspecified"].includes(data.payment_method) ?
      data.payment_method as ImportRow["paymentMethod"] : null;
    const note = typeof data.note === "string" ? data.note.trim() : "";
    const lateReason = typeof data.late_reason === "string" ? data.late_reason.trim() : "";
    const amount = amountMinor(data.amount, digits);
    let rowHasError = false;
    const addError = (field: string, code: string) => { rowHasError = true; errors.push({ rowNumber, field, code }); };
    if (!validDate(effectiveDate)) addError("date", "INVALID_DATE");
    else if (effectiveDate > today) addError("date", "FUTURE_ENTRY");
    if (!kind) addError("kind", "INVALID_KIND");
    if (currency !== book.currency) addError("currency", "CURRENCY_MISMATCH");
    if (!amount) addError("amount", "INVALID_AMOUNT");
    if (!paymentMethod) addError("payment_method", "INVALID_PAYMENT_METHOD");
    if (!cashAccountName) addError("cash_account", "CASH_ACCOUNT_REQUIRED");
    if (!categoryName) addError("category", "CATEGORY_REQUIRED");
    if (note.length > 500) addError("note", "NOTE_TOO_LONG");
    if (lateReason.length > 500) addError("late_reason", "LATE_REASON_TOO_LONG");
    if (validDate(effectiveDate) && effectiveDate < today && lateReason.length < 3) addError("late_reason", "LATE_REASON_REQUIRED");
    const cashMatches = cashAccountName ? matches(cashAccountName, "cash") : [];
    if (cashAccountName && cashMatches.length !== 1) addError("cash_account", cashMatches.length ? "AMBIGUOUS_ACCOUNT" : "CASH_ACCOUNT_NOT_FOUND");
    const categoryMatches = categoryName && kind ? matches(categoryName, kind) : [];
    if (categoryName && kind && categoryMatches.length !== 1) addError("category", categoryMatches.length ? "AMBIGUOUS_CATEGORY" : "CATEGORY_NOT_FOUND");
    if (rowHasError || !kind || !amount || !paymentMethod) continue;
    const cashAccount = cashMatches[0];
    const category = categoryMatches[0];
    rows.push({ id: crypto.randomUUID(), rowNumber, effectiveDate, kind, currency,
      amountMinor: amount, cashAccountId: cashAccount.id, cashAccountName: cashAccount.name,
      categoryAccountId: category.id, categoryName: category.name, paymentMethod,
      note, lateReason: lateReason || null });
  }
  return { rows, errors };
}

async function legacyHash(rows: ImportRow[]): Promise<string> {
  return tokenHash(JSON.stringify(rows.map(({ id: _id, ...row }) => row)));
}

// Keep every occurrence, including identical sales. Only batch identity ignores
// order. The first saved preview controls display order, IDs and journal row numbers.
async function rowsHash(rows: ImportRow[]): Promise<string> {
  const keys = rows.map(({id: _id, rowNumber: _position, ...row}) => JSON.stringify(row));
  return tokenHash(JSON.stringify(["import-v2",keys.sort()]));
}

export async function historicalImportsRoute(request: Request, db: Database, headers: Headers): Promise<Response | undefined> {
  const url = new URL(request.url);
  const path = /^\/api\/v1\/books\/([A-Za-z0-9_-]{1,128})\/imports(?:\/(preview|[A-Za-z0-9_-]{1,128}\/commit))?$/.exec(url.pathname);
  if (!path) return;
  const [, bookId, action = "list"] = path;
  const familyId = url.searchParams.get("familyId") ?? "";
  const json = (value: unknown, status = 200) => Response.json(value, { status, headers });
  const error = (code: string, status: number) => json({ code, requestId: headers.get("x-request-id") }, status);
  if (!ids.test(familyId)) return error("INVALID_INPUT", 400);
  const session = await authenticatedSessionHash(request);
  if (!session) return error("AUTH_REQUIRED", 401);
  const currentActor = () => db.prepare(authenticatedUserSql).bind(session, Date.now()).first<{ id: string }>();
  const actor = await currentActor();
  if (!actor) return error("AUTH_REQUIRED", 401);
  const book = await db.prepare(`SELECT books.time_zone AS timeZone, books.currency,
      COALESCE(members.role, '') AS role, books.archived_at AS archivedAt
    FROM books LEFT JOIN family_memberships members ON members.family_id = books.family_id
      AND members.user_id = ? AND members.revoked_at IS NULL
    WHERE books.family_id = ? AND books.id = ?`)
    .bind(actor.id, familyId, bookId).first<Book & { role: string; archivedAt: number | null }>();
  if (!book || !["owner", "administrator"].includes(book.role)) return error("NOT_FOUND", 404);
  if (request.method === "GET" && action === "list") {
    const { results } = await db.prepare(`SELECT batch.id, created.username AS createdBy, applied.username AS appliedBy,
        row_count AS rowCount, status, created_at AS createdAt, expires_at AS expiresAt, applied_at AS appliedAt
      FROM journal_import_batches batch
      JOIN users created ON created.id = batch.created_by
      LEFT JOIN users applied ON applied.id = batch.applied_by
      WHERE batch.family_id = ? AND batch.book_id = ? ORDER BY batch.created_at DESC, batch.id DESC LIMIT 25`)
      .bind(familyId, bookId).all();
    return json({ imports: results });
  }
  if (book.archivedAt) return error("NOT_FOUND", 404);
  if (request.method !== "POST") return error("METHOD_NOT_ALLOWED", 405);
  if (request.headers.get("origin") !== url.origin) return error("ORIGIN_REQUIRED", 403);
  const body = await readJsonObject(request, 128 * 1024);
  const now = new Date();

  if (action === "preview") {
    const validation = await validateRows(body.rows, book, familyId, bookId, db, now);
    if (validation.errors.length) return json({ errors: validation.errors }, 422);
    const payloadJson = JSON.stringify(validation.rows);
    const [payloadHash, previousHash] = await Promise.all([rowsHash(validation.rows),legacyHash(validation.rows)]);
    await db.prepare(`DELETE FROM journal_import_batches WHERE family_id = ? AND book_id = ?
      AND status = 'preview' AND expires_at <= unixepoch() * 1000`).bind(familyId, bookId).run();
    // Read pending candidates and exact matches in the same snapshot. A pending
    // legacy batch may be confirmed while this request is comparing its rows.
    const {results: candidates} = await db.prepare(`SELECT id, row_count AS rowCount, status,
      payload_hash AS hash, payload_json AS payloadJson, expires_at AS expiresAt
      FROM journal_import_batches WHERE family_id = ? AND book_id = ? AND payload_hash IN (?, ?)
      UNION ALL
      SELECT id, row_count, status, payload_hash, payload_json, expires_at
      FROM journal_import_batches WHERE family_id = ? AND book_id = ? AND status = 'preview'
        AND row_count = ? AND expires_at > unixepoch('subsec')*1000 AND payload_hash NOT IN (?, ?)
      LIMIT 12`)
      .bind(familyId,bookId,payloadHash,previousHash,familyId,bookId,validation.rows.length,payloadHash,previousHash)
      .all<{ id:string; rowCount:number; status:string; hash:string; expiresAt:number; payloadJson:string }>();
    const prior = candidates.find(row=>row.status==="applied") ??
      candidates.find(row=>row.hash===payloadHash || row.hash===previousHash);
    if (prior?.status === "applied") return json({ alreadyApplied: true, batchId: prior.id, rowCount: prior.rowCount });
    if (prior && prior.expiresAt<=Date.now()) return error("IMPORT_PREVIEW_EXPIRED",409);
    if (!prior) {
      for (const candidate of candidates) {
        if (await rowsHash(JSON.parse(candidate.payloadJson))===payloadHash)
          return error("IMPORT_LEGACY_ORDER",409);
      }
    }
    if (prior) return json({ alreadyApplied: false, batchId: prior.id, rowCount: prior.rowCount,
      expiresAt: new Date(prior.expiresAt).toISOString(), rows: JSON.parse(prior.payloadJson) });
    const id = crypto.randomUUID();
    const createdAt = now.getTime();
    const expiresAt = createdAt + importWindowMs;
    const inserted = await db.prepare(`INSERT INTO journal_import_batches
      (id, family_id, book_id, created_by, payload_hash, payload_json, row_count, status, created_at, expires_at)
      SELECT ?, ?, ?, ?, ?, ?, ?, 'preview', ?, ? FROM books JOIN family_memberships member ON member.family_id = books.family_id
      WHERE books.family_id = ? AND books.id = ? AND books.archived_at IS NULL
        AND member.user_id = ? AND member.role IN ('owner','administrator') AND member.revoked_at IS NULL
        AND (SELECT COUNT(*) FROM journal_import_batches active WHERE active.family_id = ? AND active.book_id = ?
          AND active.status = 'preview' AND active.expires_at > ?) < ?
      ON CONFLICT(family_id, book_id, payload_hash) DO NOTHING`)
      .bind(id, familyId, bookId, actor.id, payloadHash, payloadJson, validation.rows.length, createdAt, expiresAt,
        familyId, bookId, actor.id, familyId, bookId, createdAt, activePreviewLimit).run();
    const batch: { id: string; rowCount: number; expiresAt: number; status: string; payloadJson: string } | null = inserted.meta.changes ?
      { id, rowCount: validation.rows.length, expiresAt, payloadJson, status: "preview" } :
      await db.prepare(`SELECT id, row_count AS rowCount, expires_at AS expiresAt, status, payload_json AS payloadJson FROM journal_import_batches
        WHERE family_id = ? AND book_id = ? AND payload_hash = ?`).bind(familyId, bookId, payloadHash)
        .first<{ id: string; rowCount: number; expiresAt: number; status: string; payloadJson: string }>();
    if (!batch) {
      const active = await db.prepare(`SELECT COUNT(*) AS count FROM journal_import_batches
        WHERE family_id = ? AND book_id = ? AND status = 'preview' AND expires_at > ?`)
        .bind(familyId, bookId, now.getTime()).first<{ count: number }>();
      if ((active?.count ?? 0) >= activePreviewLimit) return error("IMPORT_PREVIEW_LIMIT", 429);
      return error("NOT_FOUND", 404);
    }
    if (batch.status === "applied") return json({ alreadyApplied: true, batchId: batch.id, rowCount: batch.rowCount });
    return json({ alreadyApplied: false, batchId: batch.id, rowCount: batch.rowCount,
      expiresAt: new Date(batch.expiresAt).toISOString(), rows: inserted.meta.changes ? validation.rows : JSON.parse(batch.payloadJson) });
  }

  const commit = /^([A-Za-z0-9_-]{1,128})\/commit$/.exec(action);
  if (!commit) return error("METHOD_NOT_ALLOWED", 405);
  const batchId = commit[1];
  const validation = await validateRows(body.rows, book, familyId, bookId, db, now);
  if (validation.errors.length) return json({ errors: validation.errors }, 422);
  const canonical = await rowsHash(validation.rows);
  const batch = await db.prepare(`SELECT row_count AS rowCount, status, expires_at AS expiresAt, payload_hash AS payloadHash
    FROM journal_import_batches WHERE id = ? AND family_id = ? AND book_id = ?`)
    .bind(batchId, familyId, bookId).first<{ rowCount: number; status: string; expiresAt: number; payloadHash: string }>();
  if (!batch) return error("NOT_FOUND", 404);
  const payloadHash = batch.payloadHash;
  if ((payloadHash !== canonical && payloadHash !== await legacyHash(validation.rows)) || batch.rowCount !== validation.rows.length) return error("IMPORT_PREVIEW_MISMATCH", 409);
  if (batch.status === "applied") return json({ alreadyApplied: true, rowCount: batch.rowCount });
  if (batch.expiresAt <= now.getTime()) return error("IMPORT_PREVIEW_EXPIRED", 409);

  const statements = [db.prepare(`UPDATE journal_import_batches SET status = 'applying', applied_by = ?, applied_at = ?
    WHERE id = ? AND family_id = ? AND book_id = ? AND payload_hash = ? AND row_count = ?
      AND status = 'preview' AND expires_at > unixepoch('subsec') * 1000
      AND EXISTS (SELECT 1 FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ? AND s.user_id = ? AND s.revoked_at IS NULL AND u.disabled_at IS NULL
          AND s.expires_at > unixepoch('subsec') * 1000)
      AND EXISTS (SELECT 1 FROM books JOIN family_memberships member ON member.family_id = books.family_id
        WHERE books.family_id = journal_import_batches.family_id AND books.id = journal_import_batches.book_id
          AND books.archived_at IS NULL AND member.user_id = ?
          AND member.role IN ('owner','administrator') AND member.revoked_at IS NULL)`)
    .bind(actor.id, now.getTime(), batchId, familyId, bookId, payloadHash, validation.rows.length, session, actor.id, actor.id),
  db.prepare(`INSERT INTO journal_entries (family_id, book_id, id, actor_id, effective_date, created_at, currency,
      amount_minor, kind, cash_account_id, category_account_id, note, late_reason, idempotency_key, request_hash,
      payment_lines, cashier_grant_id, import_batch_id, import_row_number)
    SELECT batch.family_id, batch.book_id, json_extract(line.value, '$.id'), batch.applied_by,
      json_extract(line.value, '$.effectiveDate'), batch.applied_at, json_extract(line.value, '$.currency'),
      CAST(json_extract(line.value, '$.amountMinor') AS INTEGER), json_extract(line.value, '$.kind'),
      json_extract(line.value, '$.cashAccountId'), json_extract(line.value, '$.categoryAccountId'),
      json_extract(line.value, '$.note'), json_extract(line.value, '$.lateReason'),
      'imp_' || batch.id || '_' || json_extract(line.value, '$.rowNumber'),
      batch.payload_hash || ':' || json_extract(line.value, '$.rowNumber'),
      json_array(json_object('accountId', json_extract(line.value, '$.cashAccountId'),
        'method', json_extract(line.value, '$.paymentMethod'),
        'amountMinor', CAST(json_extract(line.value, '$.amountMinor') AS INTEGER))),
      NULL, batch.id, CAST(json_extract(line.value, '$.rowNumber') AS INTEGER)
    FROM journal_import_batches batch, json_each(batch.payload_json) line
    WHERE batch.id = ? AND batch.family_id = ? AND batch.book_id = ? AND batch.status = 'applying' AND batch.applied_by = ?`)
    .bind(batchId, familyId, bookId, actor.id),
  db.prepare(`UPDATE journal_import_batches SET status = 'applied', payload_json = NULL
    WHERE id = ? AND family_id = ? AND book_id = ? AND status = 'applying' AND applied_by = ?`)
    .bind(batchId, familyId, bookId, actor.id)];
  const results = await db.batch(statements);
  if (results[0].meta.changes !== 1) {
    if (!(await currentActor())) return error("AUTH_REQUIRED", 401);
    const current = await db.prepare(`SELECT status, row_count AS rowCount FROM journal_import_batches WHERE id = ?`)
      .bind(batchId).first<{ status: string; rowCount: number }>();
    if (current?.status === "applied") return json({ alreadyApplied: true, rowCount: current.rowCount });
    return error("IMPORT_PREVIEW_EXPIRED", 409);
  }
  return json({ alreadyApplied: false, importedCount: batch.rowCount, batchId }, 201);
}
