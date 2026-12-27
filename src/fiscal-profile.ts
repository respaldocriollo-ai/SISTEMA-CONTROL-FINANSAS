import type {Database} from "./database.ts";
import {readJsonObject} from "./http.ts";
import {authenticatedUser,authenticatedSessionHash} from "./identity/routes.ts";
import {tokenHash} from "./identity/crypto.ts";

const obligations=["vat","income","withholding","ats"];
const common=["holderVersion","revision","enabled","effectiveDate","reviewed","reason"];
const details=["regime","activity","obligations","sourceUrl"];
const source=/^https:\/\/www\.sri\.gob\.ec\/(?:[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\/?)?$/;
function text(value:unknown,min:number,max:number) {
  if (typeof value!=="string" || /[\u0000-\u001f\u007f]/.test(value)) return null;
  const normalized=value.trim();
  return [...normalized].length>=min && normalized.length<=max ? normalized : null;
}
function readProfile(input:Record<string,unknown>) {
  const {enabled,holderVersion,revision,effectiveDate,reviewed}=input;
  const reason=text(input.reason,3,180);
  const allowed=enabled?[...common,...details]:common;
  if (Object.keys(input).some(key=>!allowed.includes(key)) || typeof enabled!=="boolean" || reviewed!==true || !reason ||
      typeof holderVersion!=="string" || !/^[\w-]{1,128}$/.test(holderVersion) ||
      typeof revision!=="number" || !Number.isSafeInteger(revision) || revision<0 || revision>=Number.MAX_SAFE_INTEGER ||
      typeof effectiveDate!=="string" || !/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate) || !Number.isFinite(Date.parse(effectiveDate)) ||
      new Date(effectiveDate).toISOString().slice(0,10)!==effectiveDate || effectiveDate<"1900-01-01" ||
      effectiveDate>new Date(Date.now()-5*3600000).toISOString().slice(0,10)) return;
  const reviewedFields={enabled,holderVersion,revision,effectiveDate,reason};
  if (!enabled) return {...reviewedFields,regime:null,activity:null,selected:null,sourceUrl:null};
  const {obligations:items,sourceUrl}=input;
  const regime=text(input.regime,2,100),activity=text(input.activity,2,160);
  if (!regime || !activity || typeof sourceUrl!=="string" || sourceUrl.length>300 || !source.test(sourceUrl) ||
      !Array.isArray(items) || items.length>4 || items.some(item=>!obligations.includes(item)) ||
      new Set(items).size!==items.length) return;
  return {...reviewedFields,regime,activity,selected:obligations.filter(item=>items.includes(item)),sourceUrl};
}

// One snapshot for the current holder, session and authorization. Reused on insert and replay.
// A change in the legal record (even a restore) requires a new review.
const scope=`WITH holder AS MATERIALIZED (
  SELECT l.family_id,l.id,l.name,l.country,l.tax_identifier,s.user_id,
    (SELECT h.id FROM legal_entity_events h WHERE h.family_id=l.family_id AND h.legal_entity_id=l.id
      ORDER BY h.rowid DESC LIMIT 1) AS version
  FROM legal_entities l JOIN family_memberships m ON m.family_id=l.family_id
  JOIN users u ON u.id=m.user_id AND u.disabled_at IS NULL
  JOIN sessions s ON s.user_id=m.user_id AND s.token_hash=? AND s.revoked_at IS NULL AND s.expires_at>unixepoch('subsec')*1000
  WHERE l.family_id=? AND l.id=? AND l.archived_at IS NULL AND m.user_id=? AND m.revoked_at IS NULL
    AND m.role IN ('owner','administrator')
)`;
type Current={
  holderName:string;country:string;taxIdentifier:string|null;holderVersion:string;
  revision:number;enabled:number;effectiveDate:string|null;regime:string;activity:string;
  obligations:string;sourceUrl:string;reviewedAt:number;
};
const current=`${scope}
  SELECT h.name AS holderName,h.country,h.tax_identifier AS taxIdentifier,h.version AS holderVersion,
    COALESCE(e.revision,0) AS revision,e.enabled AND e.holder_version=h.version AS enabled,
    CASE WHEN e.holder_version=h.version THEN e.effective_date END AS effectiveDate,
    e.regime,e.activity,e.obligations,e.source_url AS sourceUrl,e.reviewed_at AS reviewedAt
  FROM holder h LEFT JOIN fiscal_profile_events e ON e.family_id=h.family_id AND e.legal_entity_id=h.id
    AND e.revision=(SELECT MAX(revision) FROM fiscal_profile_events p WHERE p.family_id=h.family_id AND p.legal_entity_id=h.id)`;

export async function fiscalProfileRoute(request:Request,db:Database,headers:Headers) {
  const url=new URL(request.url);
  const match=/^\/api\/v1\/families\/([\w-]{1,128})\/legal-entities\/([\w-]{1,128})\/fiscal-profile$/.exec(url.pathname);
  if (!match) return;
  const [,family,holderId]=match;
  const json=(body:unknown,status=200)=>Response.json(body,{headers,status});
  const error=(code:string,status=400)=>json({code,requestId:headers.get("x-request-id")},status);
  if (request.method!=="GET" && request.method!=="POST") return error("METHOD_NOT_ALLOWED",405);
  const user=await authenticatedUser(request,db);
  if (!user) return error("AUTH_REQUIRED",401);
  const args=[await authenticatedSessionHash(request),family,holderId,user.id];
  const row=await db.prepare(current).bind(...args).first<Current>();
  if (!row) return error("NOT_FOUND",404);
  if (row.country!=="EC") return error("ECUADOR_ONLY",422);
  if (!row.taxIdentifier || !/^\d{13}$/.test(row.taxIdentifier)) return error("RUC_REQUIRED",422);
  if (!row.holderVersion) return error("FISCAL_PROFILE_CONFLICT",409);
  if (request.method==="GET") {
    const {holderName,taxIdentifier,holderVersion,revision,effectiveDate,regime,activity,sourceUrl,reviewedAt}=row;
    const enabled=Boolean(row.enabled);
    return json({holderId,holderName,taxIdentifier,holderVersion,revision,enabled,effectiveDate,
      profile:enabled?{effectiveDate,regime,activity,obligations:JSON.parse(row.obligations),sourceUrl,reviewedAt}:null});
  }
  if (request.headers.get("origin")!==url.origin) return error("ORIGIN_REQUIRED",403);
  const key=request.headers.get("idempotency-key")??"";
  if (!/^[\w-]{1,128}$/.test(key)) return error("IDEMPOTENCY_KEY_REQUIRED");
  const profile=readProfile(await readJsonObject(request,4096));
  if (!profile) return error("INVALID_INPUT");
  const {holderVersion,revision,enabled,effectiveDate,reason,regime,activity,selected,sourceUrl}=profile;
  if (holderVersion!==row.holderVersion) return error("FISCAL_PROFILE_CONFLICT",409);
  const fingerprint=await tokenHash(JSON.stringify([family,holderId,user.id,profile]));
  const receipt={holderId,revision:revision+1,enabled,effectiveDate};
  try {
    const saved=await db.prepare(`${scope}
      INSERT INTO fiscal_profile_events (family_id,legal_entity_id,revision,holder_version,actor_id,reviewed,
        reviewed_at,enabled,effective_date,reason,regime,activity,obligations,source_url,idempotency_key,fingerprint)
      SELECT family_id,id,?,version,user_id,1,?,?,?,?,?,?,?,?,?,? FROM holder WHERE version=?
      RETURNING revision`).bind(...args,revision+1,Date.now(),Number(enabled),effectiveDate,reason,regime,activity,
        selected?JSON.stringify(selected):null,sourceUrl,key,fingerprint,holderVersion).first();
    return saved?json(receipt,201):error("FISCAL_PROFILE_CONFLICT",409);
  } catch (cause) {
    if (!(cause instanceof Error) || !cause.message.includes("FISCAL_PROFILE_CONFLICT")) throw cause;
    const prior=await db.prepare(`${scope} SELECT e.fingerprint FROM holder h JOIN fiscal_profile_events e
      ON e.family_id=h.family_id AND e.legal_entity_id=h.id AND e.actor_id=h.user_id
      WHERE h.version=? AND e.holder_version=h.version AND e.idempotency_key=?`)
      .bind(...args,holderVersion,key).first<{fingerprint:string}>();
    if (!prior) return error("FISCAL_PROFILE_CONFLICT",409);
    return prior.fingerprint===fingerprint?json(receipt,201):error("IDEMPOTENCY_CONFLICT",409);
  }
}
