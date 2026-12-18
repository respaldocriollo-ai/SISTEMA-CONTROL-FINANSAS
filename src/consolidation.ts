import type { Database } from "./database.ts";
import { tokenHash } from "./identity/crypto.ts";
import { authenticatedUser } from "./identity/routes.ts";
import { readJsonObject } from "./http.ts";
import { currencyInfo } from "./currency.ts";
import { convertMinorUnits } from "./domain/currency-conversion.ts";

interface CurrencyTotal {
  currency: string;
  bookCount: number;
  incomeMinor: string;
  expenseMinor: string;
}

function validDay(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;
}

export async function consolidationRoute(request: Request, db: Database, headers: Headers) {
  const url = new URL(request.url);
  const history = /^\/api\/v1\/reports\/summary\/snapshots(?:\/([a-f0-9-]{36}))?$/.exec(url.pathname);
  if (url.pathname !== "/api/v1/reports/summary" && !history) return;
  const json = (value: unknown, status = 200) => Response.json(value, { status, headers });
  const error = (code: string, status: number) => json({ code, requestId: headers.get("x-request-id") }, status);
  const user = await authenticatedUser(request, db);
  if (!user) return error("AUTH_REQUIRED", 401);
  if (request.method !== "GET" && request.method !== "POST") return error("METHOD_NOT_ALLOWED", 405);
  if (request.method === "POST" && request.headers.get("origin") !== url.origin) return error("ORIGIN_REQUIRED", 403);
  const familyId = url.searchParams.get("familyId") ?? "";
  if (!/^[\w-]{1,128}$/.test(familyId)) return error("INVALID_INPUT", 400);
  if (history) {
    if (request.method !== "GET") return error("METHOD_NOT_ALLOWED", 405);
    const snapshotId = history[1];
    const scope = `FROM consolidation_snapshots s JOIN family_memberships m ON m.family_id = s.family_id
      JOIN users u ON u.id = s.actor_id
      WHERE s.family_id = ? AND m.user_id = ? AND m.revoked_at IS NULL`;
    if (snapshotId) {
      const snapshot = await db.prepare(`SELECT s.id, s.payload, s.created_at AS createdAt, u.username AS author
        ${scope} AND s.id = ?`).bind(familyId, user.id, snapshotId)
        .first<{id: string; payload: string; createdAt: number; author: string}>();
      if (!snapshot) return error("NOT_FOUND", 404);
      const { payload, ...metadata } = snapshot;
      return json({ ...JSON.parse(payload), snapshot: metadata });
    }
    const { results } = await db.prepare(`SELECT s.id, s.created_at AS createdAt, u.username AS author,
      json_extract(s.payload, '$.from') AS "from", json_extract(s.payload, '$.to') AS "to",
      json_extract(s.payload, '$.estimate.currency') AS currency
      ${scope} ORDER BY s.created_at DESC, s.id DESC LIMIT 20`).bind(familyId, user.id).all();
    return json({ snapshots: results });
  }
  const from = url.searchParams.get("from") ?? "";
  const to = url.searchParams.get("to") ?? "";
  if (!validDay(from) || !validDay(to) || from > to ||
      Date.parse(to) - Date.parse(from) > 366 * 86_400_000) return error("INVALID_INPUT", 400);
  const { results } = await db.prepare(`WITH permitted AS (
    SELECT b.id, b.family_id, b.currency
    FROM books b JOIN family_memberships m ON m.family_id = b.family_id
    WHERE b.family_id = ? AND m.user_id = ? AND m.revoked_at IS NULL
      AND b.archived_at IS NULL
  ), per_book AS (
    SELECT b.id, b.currency,
      COALESCE(SUM(CASE WHEN COALESCE(original.kind, e.kind) = 'income'
        THEN CASE WHEN original.id IS NULL THEN e.amount_minor ELSE -e.amount_minor END END),0) AS income,
      COALESCE(SUM(CASE WHEN COALESCE(original.kind, e.kind) = 'expense'
        THEN CASE WHEN original.id IS NULL THEN e.amount_minor ELSE -e.amount_minor END END),0) AS expense
    FROM permitted b LEFT JOIN journal_entries e ON e.family_id = b.family_id AND e.book_id = b.id
      AND e.effective_date BETWEEN ? AND ?
    LEFT JOIN journal_entries original ON original.family_id = e.family_id AND original.book_id = e.book_id
      AND original.id = e.reversal_of_entry_id
    GROUP BY b.id, b.currency
  )
  SELECT currency, COUNT(*) AS bookCount, CAST(SUM(income) AS TEXT) AS incomeMinor,
    CAST(SUM(expense) AS TEXT) AS expenseMinor FROM per_book GROUP BY currency ORDER BY currency`)
    .bind(familyId, user.id, from, to).all<CurrencyTotal>();
  if (!results.length) return error("NOT_FOUND", 404);
  const totals = results.map(row => ({
    ...row, netMinor: String(BigInt(row.incomeMinor) - BigInt(row.expenseMinor)),
  }));
  if (request.method === "GET") return json({ from, to, totals });

  const body = await readJsonObject(request, 24 * 1024);
  const target = body.currency;
  const quoteDate = body.quoteDate;
  const source = typeof body.source === "string" ? body.source.trim() : "";
  const rates = body.rates;
  if (typeof target !== "string" || !currencyInfo(target) || typeof quoteDate !== "string" ||
      !validDay(quoteDate) || quoteDate > new Date().toISOString().slice(0, 10) ||
      !source || source.length > 160 || !rates || typeof rates !== "object" || Array.isArray(rates)) {
    return error("INVALID_EXCHANGE_RATE", 422);
  }
  const quotes = rates as Record<string, unknown>;
  const missing = totals.filter(row => row.currency !== target && typeof quotes[row.currency] !== "string");
  if (missing.length) return json({ code: "MISSING_EXCHANGE_RATE", currencies: missing.map(row => row.currency),
    requestId: headers.get("x-request-id") }, 422);
  try {
    const converted = totals.map(row => {
      const rate = row.currency === target ? "1" : quotes[row.currency] as string;
      return {
        ...row, rate,
        convertedIncomeMinor: String(convertMinorUnits(BigInt(row.incomeMinor), row.currency, target, rate)),
        convertedExpenseMinor: String(convertMinorUnits(BigInt(row.expenseMinor), row.currency, target, rate)),
      };
    });
    const income = converted.reduce((sum, row) => sum + BigInt(row.convertedIncomeMinor), 0n);
    const expense = converted.reduce((sum, row) => sum + BigInt(row.convertedExpenseMinor), 0n);
    const report = { from, to, totals, converted, estimate: {
      currency: target, quoteDate, source, incomeMinor: String(income),
      expenseMinor: String(expense), netMinor: String(income - expense),
    } };
    const payload = JSON.stringify(report);
    const fingerprint = await tokenHash(payload);
    if (body.save !== true) return json({ ...report, fingerprint });
    if (body.fingerprint !== fingerprint) return error("CONSOLIDATION_CHANGED", 409);
    await db.prepare(`INSERT INTO consolidation_snapshots
      (family_id, id, actor_id, created_at, fingerprint, payload)
      SELECT m.family_id, ?, m.user_id, ?, ?, ? FROM family_memberships m
      WHERE m.family_id = ? AND m.user_id = ? AND m.revoked_at IS NULL
        AND m.role IN ('owner','administrator')
      ON CONFLICT(family_id, fingerprint) DO NOTHING`)
      .bind(crypto.randomUUID(), Date.now(), fingerprint, payload, familyId, user.id).run();
    const snapshot = await db.prepare(`SELECT s.id, s.created_at AS createdAt, u.username AS author
      FROM consolidation_snapshots s JOIN family_memberships m ON m.family_id = s.family_id
      JOIN users u ON u.id = s.actor_id
      WHERE s.family_id = ? AND s.fingerprint = ? AND m.user_id = ? AND m.revoked_at IS NULL
        AND m.role IN ('owner','administrator')`).bind(familyId, fingerprint, user.id)
      .first<{id: string; createdAt: number; author: string}>();
    return snapshot ? json({ ...report, snapshot }) : error("NOT_FOUND", 404);
  } catch (cause) {
    if (cause instanceof Error && ["INVALID_EXCHANGE_RATE", "UNSUPPORTED_CURRENCY"].includes(cause.message)) {
      return error(cause.message, 422);
    }
    throw cause;
  }
}
