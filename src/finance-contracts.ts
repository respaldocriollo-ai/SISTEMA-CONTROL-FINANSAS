import {cardSchedule} from "./card-schedule.ts";
import type {Database} from "./database.ts";
import {currencyDigits} from "./currency.ts";
import {readJsonObject} from "./http.ts";
import {tokenHash} from "./identity/crypto.ts";
import {authenticatedUser} from "./identity/routes.ts";

const identifier = /^[\w-]{1,128}$/;
const validDay = (n:unknown): n is number => typeof n==="number" && Number.isInteger(n) && n>=1 && n<=31;

function label(value:unknown,max:number) {
  if (typeof value!=="string") return "";
  const text=value.trim().normalize("NFKC");
  // Only aliases belong here. Never accept a PAN as the alias, party or archive reason.
  if (text.length>max || /[\x00-\x1f\x7f]/.test(text) || /(?:\p{Nd}[\s./-]*){12}/u.test(text)) return "";
  return text;
}

function terms(input:Record<string,unknown>) {
  const {kind,limitMinor,startDate}=input;
  const name=label(input.name,80), counterparty=label(input.counterparty,100);
  const allowed=["kind","name","counterparty","currency","startDate","limitMinor"];
  if (kind==="card") allowed.push("cutDay","dueDay","last4");
  if (Object.keys(input).some(k=>!allowed.includes(k)) || !name || !counterparty ||
      (kind!=="borrowed" && kind!=="lent" && kind!=="card") ||
      typeof limitMinor!=="string" || !/^[1-9]\d{0,12}$/.test(limitMinor) || BigInt(limitMinor)>1000000000000n ||
      typeof startDate!=="string" || !/^[1-9]\d{3}-\d\d-\d\d$/.test(startDate) ||
      !Number.isFinite(Date.parse(startDate)) || new Date(startDate).toISOString().slice(0,10)!==startDate) return;
  const base={kind,name,counterparty,startDate,limitMinor};
  if (kind!=="card") return {...base,cutDay:null,dueDay:null,last4:null};
  const {cutDay,dueDay,last4}=input;
  if (!validDay(cutDay) || !validDay(dueDay) ||
      (last4!==undefined && (typeof last4!=="string" || !/^\d{4}$/.test(last4)))) return;
  return {...base,cutDay,dueDay,last4:last4??null};
}

const readContracts = `SELECT c.id,c.kind,c.name,c.counterparty,c.start_date AS startDate,
  CAST(c.limit_minor AS TEXT) AS limitMinor,c.cut_day AS cutDay,c.due_day AS dueDay,c.last4,
  c.created_at AS createdAt,COALESCE(a.revision,1) AS revision,
  a.recorded_at AS archivedAt,a.reason AS archivedReason
  FROM finance_contracts c LEFT JOIN finance_contract_history a
    ON a.family_id=c.family_id AND a.book_id=c.book_id AND a.contract_id=c.id AND a.action='archive'
  WHERE c.family_id=? AND c.book_id=?`;

// One key namespace covers creation and archival. D1 serializes the conditional
// write and the audit trigger, so a retry cannot introduce a second contract.
const unusedKey = `NOT EXISTS (SELECT 1 FROM finance_contract_history
  WHERE family_id=? AND book_id=? AND actor_id=? AND idempotency_key=?)`;

export async function financeContractsRoute(request:Request,db:Database,headers:Headers,financeEventsEnabled=false,readOnly=false) {
  const url=new URL(request.url);
  const match=/^\/api\/v1\/books\/([\w-]{1,128})\/finance\/contracts(?:\/([\w-]{1,128}))?$/.exec(url.pathname);
  if (!match) return;
  const [,book,id]=match;
  const json=(data:unknown,status=200)=>Response.json(data,{status,headers});
  const error=(code:string,status=400)=>json({code,requestId:headers.get("x-request-id")},status);
  const user=await authenticatedUser(request,db);
  if (!user) return error("AUTH_REQUIRED",401);
  const params=url.searchParams;
  const family=params.get("familyId")??"";
  if (!identifier.test(family)) return error("INVALID_INPUT");
  const access=await db.prepare(`SELECT b.currency,b.time_zone AS zone,m.role FROM books b
    JOIN family_memberships m ON m.family_id=b.family_id AND m.user_id=? AND m.revoked_at IS NULL
    WHERE b.family_id=? AND b.id=? AND b.archived_at IS NULL`)
    .bind(user.id,family,book).first<{currency:string;zone:string;role:string}>();
  if (!access) return error("NOT_FOUND",404);
  const {role,currency,zone}=access;
  if (request.method==="GET") {
    if (!id && ["card-dates","commitments"].includes(params.get("view")??"")) {
      if(!financeEventsEnabled || !["owner","administrator","reader"].includes(role))return error("NOT_FOUND",404);
      const period=params.get("view")==="commitments"
        ?new Intl.DateTimeFormat("sv-SE",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"}).format(Date.now()).slice(0,7)
        :undefined;
      const facts=await cardSchedule(db,family,book,period);
      return facts?json({currency,facts}):error("CARD_SCHEDULE_CAPACITY",422);
    }
    if (id) {
      const contract=await db.prepare(readContracts+" AND c.id=?").bind(family,book,id).first();
      return contract ? json({currency,contract}) : error("NOT_FOUND",404);
    }
    const raw=params.get("offset")??"0";
    const status=params.get("status")??"active";
    if (!/^(0|[1-9]\d{0,8})$/.test(raw) || !["active","archived","all"].includes(status)) return error("INVALID_INPUT");
    const offset=Number(raw);
    const {results}=await db.prepare(readContracts+`
      AND CASE ? WHEN 'active' THEN a.revision IS NULL WHEN 'archived' THEN a.revision IS NOT NULL ELSE 1 END
      ORDER BY c.created_at DESC,c.id DESC LIMIT 51 OFFSET ?`).bind(family,book,status,offset).all();
    return json({currency,financeEventsEnabled,financeEventsWritable:financeEventsEnabled && !readOnly && ["owner","administrator"].includes(role),contracts:results.slice(0,50),nextOffset:results.length>50?offset+50:null});
  }
  if (request.method!==(id?"PATCH":"POST")) return error("METHOD_NOT_ALLOWED",405);
  if (request.headers.get("origin")!==url.origin) return error("ORIGIN_REQUIRED",403);
  if (role!=="owner" && role!=="administrator") return error("NOT_FOUND",404);
  const key=request.headers.get("idempotency-key")??"";
  if (!identifier.test(key)) return error("IDEMPOTENCY_KEY_REQUIRED");
  const input=await readJsonObject(request);
  if (input.currency!==currency || currencyDigits(currency)===undefined) return error("INVALID_INPUT");
  const scope=[family,book,user.id,key];
  const now=Date.now();
  let fingerprint:string;
  try {
    if (!id) {
      const data=terms(input);
      if (!data) return error("INVALID_INPUT");
      const today=new Intl.DateTimeFormat("sv-SE",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
      if (data.startDate>today) return error("FINANCE_FUTURE",422);
      fingerprint=await tokenHash(JSON.stringify(["create",currency,data]));
      const contractId=crypto.randomUUID();
      const result=await db.prepare(`INSERT INTO finance_contracts
        (family_id,book_id,id,kind,name,counterparty,currency,start_date,limit_minor,cut_day,due_day,last4,
         actor_id,created_at,idempotency_key,fingerprint)
        SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ${unusedKey} RETURNING id`)
        .bind(family,book,contractId,data.kind,data.name,data.counterparty,currency,data.startDate,Number(data.limitMinor),
          data.cutDay,data.dueDay,data.last4,user.id,now,key,fingerprint,...scope).first<{id:string}>();
      if (result?.id===contractId) return json({id:contractId,revision:1},201);
    } else {
      const {revision,archived}=input;
      const reason=label(input.reason,180);
      if (Object.keys(input).some(k=>!["revision","currency","archived","reason"].includes(k)) ||
          archived!==true || typeof revision!=="number" || !Number.isSafeInteger(revision) || revision<1 || !reason)
        return error("INVALID_INPUT");
      fingerprint=await tokenHash(JSON.stringify(["archive",id,revision,currency,reason]));
      const result=await db.prepare(`INSERT INTO finance_contract_history
        (family_id,book_id,contract_id,revision,action,reason,actor_id,recorded_at,idempotency_key,fingerprint)
        SELECT family_id,book_id,id,2,'archive',?,?,?,?,? FROM finance_contracts
        WHERE family_id=? AND book_id=? AND id=? AND currency=? AND ?=1 AND ${unusedKey}
        AND NOT EXISTS (SELECT 1 FROM finance_contract_history
          WHERE family_id=? AND book_id=? AND contract_id=? AND revision>1)`)
        .bind(reason,user.id,now,key,fingerprint,family,book,id,currency,revision,...scope,family,book,id).run();
      if (result.meta.changes===1) return json({id,revision:2});
    }
  } catch (cause) {
    if (cause instanceof Error && cause.message.includes("FINANCE_OPEN_BALANCE")) return error("FINANCE_OPEN_BALANCE",409);
    if (cause instanceof Error && cause.message.includes("FINANCE_OPEN_SCHEDULE")) return error("FINANCE_OPEN_SCHEDULE",409);
    if (cause instanceof Error && cause.message.includes("FINANCE_CONTRACT_FORBIDDEN")) return error("NOT_FOUND",404);
    throw cause;
  }
  const prior=await db.prepare(`SELECT contract_id AS id,revision,fingerprint FROM finance_contract_history
    WHERE family_id=? AND book_id=? AND actor_id=? AND idempotency_key=?`)
    .bind(...scope).first<{id:string;revision:number;fingerprint:string}>();
  if (prior) return prior.fingerprint===fingerprint ? json({id:prior.id,revision:prior.revision},id?200:201)
    : error("IDEMPOTENCY_CONFLICT",409);
  if (id && await db.prepare("SELECT 1 FROM finance_contracts WHERE family_id=? AND book_id=? AND id=?")
      .bind(family,book,id).first()) return error("FINANCE_REVISION_CONFLICT",409);
  return error("NOT_FOUND",404);
}
