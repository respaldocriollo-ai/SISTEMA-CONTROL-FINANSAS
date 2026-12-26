import type { Database } from "./database.ts";
import { authenticatedUser } from "./identity/routes.ts";

interface CurrencyTotal {
  currency: string;
  bookCount: number;
  incomeMinor: string;
  expenseMinor: string;
  largestIncome: string;
  sourceName: string;
  negativeSources: number;
}

function validDay(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;
}

export const consolidationSummarySql = `WITH permitted AS (
  SELECT b.id, b.family_id, b.currency, b.name
  FROM books b JOIN family_memberships m ON m.family_id = b.family_id
  WHERE b.family_id = ? AND m.user_id = ? AND m.revoked_at IS NULL
    AND b.archived_at IS NULL
), per_book AS (
  SELECT b.id, b.currency, b.name,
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
-- SQLite takes the bare name from the single MAX row. Ties cannot reach
-- the 80% alert threshold when all income subtotals are nonnegative.
SELECT currency, name AS sourceName, CAST(MAX(income) AS TEXT) AS largestIncome,
  SUM(income < 0) AS negativeSources, COUNT(*) AS bookCount, CAST(SUM(income) AS TEXT) AS incomeMinor,
  CAST(SUM(expense) AS TEXT) AS expenseMinor FROM per_book GROUP BY currency ORDER BY currency`;

export async function consolidationRoute(request: Request, db: Database, headers: Headers) {
  const url = new URL(request.url);
  const history = /^\/api\/v1\/reports\/summary\/snapshots(?:\/[a-f0-9-]{36})?$/.test(url.pathname);
  if (url.pathname !== "/api/v1/reports/summary" && !history) return;
  const json = (value: unknown, status = 200) => Response.json(value, { status, headers });
  const error = (code: string, status: number) => json({ code, requestId: headers.get("x-request-id") }, status);
  const user = await authenticatedUser(request, db);
  if (!user) return error("AUTH_REQUIRED", 401);
  if (url.pathname === "/api/v1/reports/summary" && request.method === "POST") {
    return error("CURRENCY_CONVERSION_DISABLED", 410);
  }
  if (request.method !== "GET") return error("METHOD_NOT_ALLOWED", 405);
  if (history) return error("CURRENCY_CONVERSION_DISABLED", 410);

  const familyId = url.searchParams.get("familyId") ?? "";
  if (!/^[\w-]{1,128}$/.test(familyId)) return error("INVALID_INPUT", 400);
  const from = url.searchParams.get("from") ?? "";
  const to = url.searchParams.get("to") ?? "";
  if (!validDay(from) || !validDay(to) || from > to ||
      Date.parse(to) - Date.parse(from) > 366 * 86_400_000) return error("INVALID_INPUT", 400);
  const { results } = await db.prepare(consolidationSummarySql)
    .bind(familyId, user.id, from, to).all<CurrencyTotal>();
  if (!results.length) return error("NOT_FOUND", 404);
  const concentration = results.flatMap(row => {
    const income = BigInt(row.incomeMinor);
    if (row.bookCount < 2 || row.negativeSources || income <= 0n ||
        BigInt(row.largestIncome) * 100n < income * 80n) return [];
    return [{currency: row.currency, source: row.sourceName, incomeMinor: row.largestIncome}];
  });
  const totals = results.map(({sourceName, largestIncome, negativeSources, ...row}) => ({
    ...row, netMinor: String(BigInt(row.incomeMinor) - BigInt(row.expenseMinor)),
  }));
  return json(url.searchParams.get("monitor") === "1" ? { from, to, totals, concentration } : { from, to, totals });
}
