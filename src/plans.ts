import type { Database } from "./database.ts";
import { authenticatedUser } from "./identity/routes.ts";
import { readJsonObject } from "./http.ts";

type Plan = {
  kind: "saving" | "investment";
  name: string;
  targetMinor: string;
  dueDate: string | null;
  valueMinor: string | null;
  valuedOn: string | null;
};

type Account = {
  accountId: string;
  name: string;
  archivedAt: number | null;
  balanceMinor: string;
  revision: number;
  planName: string | null;
  kind: Plan["kind"] | null;
  targetMinor: string | null;
  dueDate: string | null;
  valueMinor: string | null;
  valuedOn: string | null;
};

const id = /^[\w-]{1,128}$/;
function date(value: unknown): value is string {
  return typeof value==="string" && /^[1-9]\d{3}-\d\d-\d\d$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value;
}
function minor(value: unknown): value is string {
  return typeof value==="string" && /^(?:0|[1-9]\d{0,12})$/.test(value) && BigInt(value)<=1000000000000n;
}

function parsePlan(input: unknown, timeZone: string): Plan | null | undefined {
  if (input===null) return null;
  if (!input || typeof input!=="object" || Array.isArray(input)) return;
  const {kind,name,targetMinor,dueDate=null,valueMinor=null,valuedOn=null} = input as Record<string,unknown>;
  if ((kind!=="saving" && kind!=="investment") || typeof name!=="string" ||
      !name.trim() || name.trim().length>100 || /[\x00-\x1f\x7f]/.test(name) ||
      !minor(targetMinor) || targetMinor==="0" || (dueDate!==null && !date(dueDate))) return;
  const base = {name:name.trim(),targetMinor,dueDate};
  if (valueMinor===null && valuedOn===null) return {...base,kind,valueMinor,valuedOn};
  if (kind!=="investment" || !minor(valueMinor) || !date(valuedOn)) return;
  const today = new Intl.DateTimeFormat("sv-SE",{timeZone,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  if (valuedOn>today) return;
  return {...base,kind,valueMinor,valuedOn};
}

export const plansQuery = `WITH balances AS (
  SELECT account_id, SUM(CASE side WHEN 'debit' THEN amount_minor ELSE -amount_minor END) AS balance
  FROM journal_postings WHERE family_id=? AND book_id=? GROUP BY account_id
)
SELECT a.id AS accountId,a.name,a.archived_at AS archivedAt,
  CAST(COALESCE(b.balance,0) AS TEXT) AS balanceMinor,
  COALESCE(p.revision,0) AS revision,p.kind,p.name AS planName,
  CAST(p.target_minor AS TEXT) AS targetMinor,p.due_date AS dueDate,
  CAST(p.value_minor AS TEXT) AS valueMinor,p.valued_on AS valuedOn
FROM ledger_accounts a
LEFT JOIN balances b ON b.account_id=a.id
LEFT JOIN account_plans p ON p.family_id=a.family_id AND p.book_id=a.book_id AND p.account_id=a.id
  AND p.revision=(SELECT MAX(r.revision) FROM account_plans r
    WHERE r.family_id=a.family_id AND r.book_id=a.book_id AND r.account_id=a.id)
WHERE a.family_id=? AND a.book_id=? AND a.kind='cash' AND (a.archived_at IS NULL OR p.kind IS NOT NULL)
ORDER BY a.name COLLATE NOCASE,a.id LIMIT 501`;

export async function plansRoute(request: Request, db: Database, headers: Headers) {
  const url = new URL(request.url);
  const match = /^\/api\/v1\/books\/([\w-]{1,128})\/plans$/.exec(url.pathname);
  if (!match) return;
  const json = (data: unknown,status=200)=>Response.json(data,{status,headers});
  const error = (code:string,status=400)=>json({code,requestId:headers.get("x-request-id")},status);
  const user = await authenticatedUser(request,db);
  if (!user) return error("AUTH_REQUIRED",401);
  const family = url.searchParams.get("familyId") ?? "";
  if (!id.test(family)) return error("INVALID_INPUT");
  const book = match[1];
  const access = await db.prepare(`SELECT m.role,b.currency,b.time_zone AS timeZone FROM books b
    JOIN family_memberships m ON m.family_id=b.family_id AND m.revoked_at IS NULL
    WHERE b.family_id=? AND b.id=? AND m.user_id=? AND b.archived_at IS NULL`)
    .bind(family,book,user.id).first<{role:string;currency:string;timeZone:string}>();
  if (!access) return error("NOT_FOUND",404);
  if (request.method==="GET") {
    const {results} = await db.prepare(plansQuery).bind(family,book,family,book).all<Account>();
    if (results.length>500) return error("PLAN_ACCOUNT_LIMIT",422);
    const accounts = results.map(({kind,planName,targetMinor,dueDate,valueMinor,valuedOn,...account})=>({
      ...account,plan:kind ? {kind,name:planName,targetMinor,dueDate,valueMinor,valuedOn} : null,
    }));
    return json({currency:access.currency,accounts});
  }
  if (request.method!=="POST") return error("METHOD_NOT_ALLOWED",405);
  if (request.headers.get("origin")!==url.origin) return error("ORIGIN_REQUIRED",403);
  if (!["owner","administrator"].includes(access.role)) return error("NOT_FOUND",404);
  const body = await readJsonObject(request);
  const {accountId,revision,currency} = body;
  const plan = parsePlan(body.plan,access.timeZone);
  if (typeof accountId!=="string" || !id.test(accountId) || currency!==access.currency ||
      typeof revision!=="number" || !Number.isSafeInteger(revision) || revision<0 ||
      revision===Number.MAX_SAFE_INTEGER || plan===undefined || (plan===null && revision===0)) return error("INVALID_INPUT");

  const row = await db.prepare(`INSERT INTO account_plans
    (family_id,book_id,account_id,revision,kind,name,target_minor,due_date,value_minor,valued_on,actor_id,recorded_at)
    SELECT a.family_id,a.book_id,a.id,?,?,?,?,?,?,?,?,?
    FROM ledger_accounts a JOIN books b ON b.family_id=a.family_id AND b.id=a.book_id
    JOIN family_memberships m ON m.family_id=a.family_id AND m.user_id=? AND m.revoked_at IS NULL
    LEFT JOIN account_plans p ON p.family_id=a.family_id AND p.book_id=a.book_id AND p.account_id=a.id
      AND p.revision=(SELECT MAX(r.revision) FROM account_plans r
        WHERE r.family_id=a.family_id AND r.book_id=a.book_id AND r.account_id=a.id)
    WHERE a.family_id=? AND a.book_id=? AND a.id=? AND a.kind='cash'
      AND b.archived_at IS NULL AND b.currency=? AND m.role IN ('owner','administrator')
      AND COALESCE(p.revision,0)=?
      AND CASE WHEN ? IS NULL THEN p.kind IS NOT NULL ELSE a.archived_at IS NULL END
    ON CONFLICT DO NOTHING RETURNING revision`)
    .bind(revision+1,plan?.kind??null,plan?.name??null,plan ? Number(plan.targetMinor) : null,plan?.dueDate??null,
      plan?.valueMinor==null ? null : Number(plan.valueMinor),plan?.valuedOn??null,user.id,Date.now(),
      user.id,family,book,accountId,currency,revision,plan?.kind??null).first();
  return row ? json(row,201) : error("PLAN_CONFLICT",409);
}
