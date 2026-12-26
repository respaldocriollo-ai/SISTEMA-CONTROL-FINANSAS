import type { Database } from "./database.ts";
import { authenticatedUser } from "./identity/routes.ts";
import { readJsonObject } from "./http.ts";

interface Allocation {
  id: string;
  name: string;
  archivedAt: number | null;
  revision: number;
  limitMinor: string | null;
  spentMinor: string;
}

export const budgetQuery = `WITH expenses AS (
  SELECT e.category_account_id AS category_id,
    SUM(CASE WHEN e.reversal_of_entry_id IS NULL THEN e.amount_minor ELSE -e.amount_minor END) AS spent
  FROM journal_entries e
  WHERE e.family_id=? AND e.book_id=? AND e.effective_date BETWEEN ? AND ?
  GROUP BY e.category_account_id
)
SELECT a.id,a.name,a.archived_at AS archivedAt,
  COALESCE(b.revision,0) AS revision, CAST(b.limit_minor AS TEXT) AS limitMinor,
  CAST(COALESCE(e.spent,0) AS TEXT) AS spentMinor
FROM ledger_accounts a
LEFT JOIN expenses e ON a.id=e.category_id
LEFT JOIN monthly_budgets b ON b.family_id=a.family_id AND b.book_id=a.book_id
  AND b.category_id=a.id AND b.month=?
  AND b.revision=(SELECT MAX(v.revision) FROM monthly_budgets v
    WHERE v.family_id=a.family_id AND v.book_id=a.book_id AND v.month=b.month AND v.category_id=a.id)
WHERE a.family_id=? AND a.book_id=? AND a.kind='expense'
  AND (a.archived_at IS NULL OR e.category_id IS NOT NULL OR b.limit_minor IS NOT NULL)
ORDER BY a.name COLLATE NOCASE,a.id LIMIT 501`;

export async function budgetRoute(request: Request,db: Database,headers: Headers) {
  const url = new URL(request.url);
  const match = /^\/api\/v1\/books\/([\w-]{1,128})\/budgets$/.exec(url.pathname);
  if (!match) return;
  const json = (data: unknown,status=200)=>Response.json(data,{status,headers});
  const error = (code:string,status=400)=>json({code,requestId:headers.get("x-request-id")},status);
  const user = await authenticatedUser(request,db);
  if (!user) return error("AUTH_REQUIRED",401);
  const family = url.searchParams.get("familyId") ?? "";
  const month = url.searchParams.get("month") ?? "";
  if (!/^[\w-]{1,128}$/.test(family) || !/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)) return error("INVALID_INPUT");
  const book = match[1];
  const access = await db.prepare(`SELECT m.role,b.currency FROM books b JOIN family_memberships m
    ON m.family_id=b.family_id AND m.revoked_at IS NULL WHERE b.family_id=? AND b.id=?
    AND m.user_id=? AND b.archived_at IS NULL`).bind(family,book,user.id).first<{role:string;currency:string}>();
  if (!access) return error("NOT_FOUND",404);
  if (request.method==="GET") {
    const {results} = await db.prepare(budgetQuery)
      .bind(family,book,month+"-01",month+"-31",month,family,book).all<Allocation>();
    if (results.length > 500) return error("BUDGET_CATEGORY_LIMIT",422);
    return json({month,currency:access.currency,categories:results});
  }
  if (request.method!=="POST") return error("METHOD_NOT_ALLOWED",405);
  if (request.headers.get("origin")!==url.origin) return error("ORIGIN_REQUIRED",403);
  if (!["owner","administrator"].includes(access.role)) return error("NOT_FOUND",404);
  const {categoryId,revision,limitMinor,currency} = await readJsonObject(request);
  if (typeof categoryId!=="string" || !/^[\w-]{1,128}$/.test(categoryId) ||
      typeof revision!=="number" || !Number.isSafeInteger(revision) || revision<0 ||
      currency!==access.currency || (limitMinor===null ? revision===0 :
        typeof limitMinor!=="string" || !/^[1-9]\d{0,12}$/.test(limitMinor) || BigInt(limitMinor)>1000000000000n)) {
    return error("INVALID_INPUT");
  }
  const amount = limitMinor===null ? null : Number(limitMinor);
  const row = await db.prepare(`INSERT INTO monthly_budgets
    (family_id,book_id,month,category_id,revision,limit_minor,actor_id,recorded_at)
    SELECT a.family_id,a.book_id,?,a.id,?,?,?,?
    FROM ledger_accounts a JOIN books b ON a.family_id=b.family_id AND a.book_id=b.id
    JOIN family_memberships m ON m.family_id=a.family_id AND m.user_id=? AND m.revoked_at IS NULL
    WHERE a.family_id=? AND a.book_id=? AND a.id=? AND a.kind='expense'
      AND (a.archived_at IS NULL OR ? IS NULL) AND b.archived_at IS NULL AND b.currency=?
      AND m.role IN ('owner','administrator')
      AND COALESCE((SELECT MAX(revision) FROM monthly_budgets
        WHERE family_id=a.family_id AND book_id=a.book_id AND month=? AND category_id=a.id),0)=?
    ON CONFLICT DO NOTHING RETURNING revision`)
    .bind(month,revision+1,amount,user.id,Date.now(),user.id,family,book,categoryId,amount,currency,month,revision).first();
  return row ? json(row,201) : error("BUDGET_CONFLICT",409);
}
