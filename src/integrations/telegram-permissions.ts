import type {Database} from "../database.ts";
import {authenticatedSessionHash,authenticatedUserSql} from "../identity/routes.ts";
import {readJsonObject} from "../http.ts";
import type {TelegramBook, TelegramContext, TelegramLink} from "./telegram.ts";

const validId=/^[\w-]{1,128}$/;
const validAlias=/^[a-z0-9_-]{1,32}$/;
const access=`WITH allowed AS (
 SELECT t.id link_id,t.user_id,t.scope_version,b.family_id,b.id book_id,
    COALESCE(m.role,'cashier') role, g.id grant_id
 FROM telegram_links t JOIN users u ON t.user_id=u.id AND u.disabled_at IS NULL
 JOIN books b ON b.family_id=? AND b.id=? AND b.archived_at IS NULL
 LEFT JOIN family_memberships m ON m.family_id=b.family_id AND m.user_id=u.id AND m.revoked_at IS NULL
 LEFT JOIN cashier_grants g ON m.user_id IS NULL AND g.user_id=u.id AND g.family_id=b.family_id
   AND g.book_id=b.id AND g.revoked_at IS NULL
 JOIN sessions s ON s.user_id=t.user_id AND s.token_hash=? AND s.revoked_at IS NULL
   AND s.expires_at>unixepoch('subsec')*1000
 WHERE t.user_id=? AND t.linked_at<=? AND t.revoked_at IS NULL AND (t.expires_at IS NULL OR t.expires_at>unixepoch('subsec')*1000)
   AND t.chat_id IS NOT NULL AND (m.role IS NOT NULL OR g.id IS NOT NULL)
)`;

export async function telegramPermissionRoute(request:Request,db:Database,headers:Headers) {
  const url=new URL(request.url);
  const match=/^\/api\/v1\/books\/([\w-]{1,128})\/telegram$/.exec(url.pathname);
  if (!match) return;
  const json=(data:unknown,status=200)=>Response.json(data,{status,headers});
  const session=await authenticatedSessionHash(request);
  const user=session && await db.prepare(authenticatedUserSql).bind(session,Date.now()).first<{id:string}>();
  if (!user) return json({code:"AUTH_REQUIRED"},401);
  const family=url.searchParams.get("familyId")??"";
  if(!validId.test(family) || url.searchParams.getAll("familyId").length!==1) return json({code:"INVALID_INPUT"},400);
  const now=Date.now();
  const scope=[family,match[1],session,user.id,now];
  if(request.method==="GET") {
    const row=await db.prepare(access+` SELECT a.link_id linkId,a.scope_version revision,a.role,p.alias,
      CASE WHEN p.role=a.role AND p.grant_id IS a.grant_id THEN p.expense ELSE 0 END expense,
      CASE WHEN p.role=a.role AND p.grant_id IS a.grant_id THEN p.income ELSE 0 END income,
      CASE WHEN p.role=a.role AND p.grant_id IS a.grant_id THEN p.shift ELSE 0 END shift,
      CASE WHEN p.role=a.role AND p.grant_id IS a.grant_id THEN p.report ELSE 0 END report
      FROM allowed a LEFT JOIN telegram_book_permissions p ON p.link_id=a.link_id
        AND p.family_id=a.family_id AND p.book_id=a.book_id`).bind(...scope).first();
    return row ? json(row) : json({code:"NOT_FOUND"},404);
  }
  if(request.method!=="PUT") return json({code:"METHOD_NOT_ALLOWED"},405);
  if(request.headers.get("origin")!==url.origin) return json({code:"ORIGIN_REQUIRED"},403);
  const {linkId,revision,alias,expense,report,income=false,shift=false}=await readJsonObject(request);
  if(typeof linkId!=="string" || !validId.test(linkId) || typeof alias!=="string" || !validAlias.test(alias)
    || typeof revision!=="number" || !Number.isSafeInteger(revision) || revision<1 ||
    typeof income!=="boolean" || typeof shift!=="boolean" || typeof expense!=="boolean" || typeof report!=="boolean") return json({code:"INVALID_INPUT"},400);
  const conflict=()=>json({code:"SCOPE_CONFLICT"},409);
  try {
    const row=await db.prepare(access+`
      INSERT INTO telegram_book_permissions (link_id,user_id,family_id,book_id,role,grant_id,alias,expense,report,income,shift,updated_at)
      SELECT link_id,user_id,family_id,book_id,role,grant_id,?,?,?,?,?,? FROM allowed
      WHERE link_id=? AND scope_version=? AND (role<>'cashier' OR ?=0) AND (role<>'reader' OR ?=0)
      ON CONFLICT(link_id,family_id,book_id) DO UPDATE SET
        income=excluded.income,shift=excluded.shift,expense=excluded.expense,report=excluded.report,role=excluded.role,grant_id=excluded.grant_id,updated_at=excluded.updated_at
        WHERE alias=excluded.alias RETURNING alias`)
      .bind(...scope,alias,Number(expense),Number(report),Number(income),Number(shift),now,linkId,revision,Number(report),Number(expense||income||shift)).first();
    return row ? json(row) : conflict();
  } catch(error) {
    if(error instanceof Error && error.message.includes("UNIQUE constraint failed")) return conflict();
    throw error;
  }
}

// Caller has already validated the webhook and the sender. Never trust aliases
// supplied by Telegram as a source of roles, grant IDs or resource identifiers.
// Delivery timestamps have second precision. Suppress a delayed command for
// a book whose permission was granted or changed in a later second.
export async function telegramContext(db:Database,chatId:number,now:number,sentSecond=Number.MAX_SAFE_INTEGER):Promise<TelegramContext|null> {
  if(!Number.isSafeInteger(chatId) || chatId<1) return null;
  const link=await db.prepare(`SELECT t.id,t.user_id userId,t.chat_id chatId,t.linked_at linkedAt,t.expires_at expiresAt,
    t.revoked_at revokedAt,t.scope_version scopeVersion,t.language
    FROM telegram_links t JOIN users u ON u.id=t.user_id AND u.disabled_at IS NULL
    WHERE t.chat_id=? AND t.linked_at<=? AND t.revoked_at IS NULL AND (t.expires_at IS NULL OR t.expires_at>?)`)
    .bind(chatId,now,now).first<TelegramLink>();
  if(!link) return null;
  type Row=Pick<TelegramBook,"familyId"|"id"|"name"|"currency"|"timeZone"|"role"|"grantId"|"alias"> &
    {income:number;shift:number;expense:number;report:number;accountId:string|null;accountName:string;accountKind:"cash"|"expense"|"income";accountAlias:string};
  const {results}=await db.prepare(`SELECT b.family_id familyId,b.id,b.name,b.currency,b.time_zone timeZone,
      p.role,p.grant_id grantId,p.alias,p.expense,p.income,p.shift,p.report,
      a.id accountId,a.name accountName,a.kind accountKind,
      CASE a.kind WHEN 'expense' THEN 'r' WHEN 'income' THEN 'i' ELSE 'c' END || aa.id accountAlias
    FROM telegram_book_permissions p JOIN books b ON b.family_id=p.family_id AND b.id=p.book_id AND b.archived_at IS NULL
    JOIN telegram_links t ON t.id=p.link_id AND t.scope_version=? AND t.revoked_at IS NULL
    LEFT JOIN ledger_accounts a ON a.family_id=b.family_id AND a.book_id=b.id AND a.archived_at IS NULL
      AND ((a.kind='cash' AND (p.expense=1 OR p.income=1 OR p.shift=1)) OR (a.kind='expense' AND p.expense=1) OR (a.kind='income' AND p.income=1))
      AND (p.role<>'cashier' OR EXISTS(SELECT 1 FROM cashier_accounts ca WHERE ca.grant_id=p.grant_id
        AND ca.family_id=b.family_id AND ca.book_id=b.id AND ca.account_id=a.id))
    LEFT JOIN telegram_account_aliases aa ON aa.family_id=a.family_id AND aa.book_id=a.book_id AND aa.account_id=a.id
    WHERE p.link_id=? AND CAST(p.updated_at/1000 AS INTEGER)<=? AND (p.expense=1 OR p.income=1 OR p.shift=1 OR p.report=1) AND (
      (p.role='cashier' AND EXISTS(SELECT 1 FROM cashier_grants g WHERE g.id=p.grant_id AND g.user_id=p.user_id
        AND g.family_id=p.family_id AND g.book_id=p.book_id AND g.revoked_at IS NULL)) OR
      EXISTS(SELECT 1 FROM family_memberships m WHERE m.user_id=p.user_id AND m.family_id=p.family_id
        AND m.role=p.role AND m.revoked_at IS NULL))
    ORDER BY p.alias,a.id LIMIT 501`).bind(link.scopeVersion,link.id,sentSecond).all<Row>();
  if(results.length>500) return null;
  type BuildingBook=Omit<TelegramBook,"accounts"> & {accounts:TelegramBook["accounts"][number][]};
  const books=new Map<string,BuildingBook>();
  for(const row of results) {
    const {expense,report,income,shift,accountId,accountName,accountKind,accountAlias,...info}=row;
    const item:BuildingBook=books.get(row.alias)??{...info,userId:link.userId,archivedAt:null,canIncome:income===1,canShift:shift===1,canExpense:expense===1,canReport:report===1,accounts:[]};
    if(accountId) item.accounts.push({id:accountId,name:accountName,kind:accountKind,alias:accountAlias,archivedAt:null});
    books.set(row.alias,item);
  }
  return {now,link,webhookVerified:true,books:[...books.values()]};
}
