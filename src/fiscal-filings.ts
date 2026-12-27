import type {Database} from "./database.ts";
import {readJsonObject} from "./http.ts";
import {authenticatedSessionHash,authenticatedUser} from "./identity/routes.ts";
import {tokenHash} from "./identity/crypto.ts";

const kinds=["vat","income","withholding","ats"];
const states=["pending","prepared","submitted","paid","correction"];
const fields=["holderVersion","profileRevision","revision","obligation","period","state","date","reference","amountMinor","reviewed"];
const id=/^[\w-]{1,128}$/;
const isYear=(year:string)=>/^\d{4}$/.test(year) && year>="1900";
const isPeriod=(value:string)=>isYear(value.slice(0,4)) && /^\d{4}(?:-S[12]|-0[1-9]|-1[012])?$/.test(value);
const suffixes=["","-S1","-S2",...Array.from({length:12},(_,i)=>"-"+String(i+1).padStart(2,"0"))];

function readFiling(input:Record<string,unknown>) {
  const {holderVersion,profileRevision,revision,obligation,period,state,date,reviewed}=input;
  const {reference=null,amountMinor=null}=input;
  if (Object.keys(input).some(k=>!fields.includes(k)) || reviewed!==true ||
      typeof holderVersion!=="string" || !id.test(holderVersion) ||
      typeof profileRevision!=="number" || !Number.isSafeInteger(profileRevision) || profileRevision<1 ||
      typeof revision!=="number" || !Number.isSafeInteger(revision) || revision<0 || revision>=Number.MAX_SAFE_INTEGER ||
      typeof obligation!=="string" || !kinds.includes(obligation) || typeof period!=="string" || !isPeriod(period) ||
      typeof state!=="string" || !states.includes(state) || typeof date!=="string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10)!==date ||
      date>new Date(Date.now()-5*3600000).toISOString().slice(0,10)) return;
  const start=period.length===4 || period.endsWith("-S1")?period.slice(0,4)+"-01":
    period.endsWith("-S2")?period.slice(0,4)+"-07":period;
  const formal=state!=="pending" && state!=="prepared";
  if (date<start+"-01" ||
      (reference!==null && (typeof reference!=="string" || !/^[\w-]{3,40}$/.test(reference) || /\d{10}/.test(reference))) ||
      (amountMinor!==null && (typeof amountMinor!=="string" || !/^(0|[1-9]\d{0,12})$/.test(amountMinor) || BigInt(amountMinor)>1000000000000n)) ||
      (formal && !reference) || (state==="paid" && amountMinor==="0") ||
      (obligation==="ats" ? state==="paid" || amountMinor!==null : formal && amountMinor===null)) return;
  return {holderVersion,profileRevision,revision,obligation,period,state,date,reference,amountMinor};
}

type Access={country:string;tax_identifier:string|null;holder_version:string|null;profile_revision:number|null;
  identity_version:string|null;obligations:string|null};
const access=`SELECT h.*,m.user_id FROM fiscal_filing_scope h
  JOIN family_memberships m ON m.family_id=h.family_id AND m.revoked_at IS NULL
  JOIN users u ON u.id=m.user_id AND u.disabled_at IS NULL
  JOIN sessions s ON s.user_id=m.user_id AND s.token_hash=? AND s.revoked_at IS NULL AND s.expires_at>unixepoch('subsec')*1000
  WHERE h.family_id=? AND h.legal_entity_id=? AND m.user_id=? AND m.role IN ('owner','administrator')`;
const guarded=`WITH scope AS MATERIALIZED (SELECT * FROM (${access}) WHERE holder_version=? AND profile_revision=?
  AND identity_version=? AND country='EC' AND length(tax_identifier)=13 AND tax_identifier NOT GLOB '*[^0-9]*')`;
const columns=`e.obligation,e.period,e.revision,e.state,e.status_date AS date,e.reference,
  CAST(e.amount_minor AS TEXT) AS amountMinor,e.recorded_at AS recordedAt`;
// One snapshot. No actor row means 401. A valid actor without a permitted
// (family, holder) row gets 404. Keep the profile view inside a scoped CTE:
// a LEFT JOIN directly to that view can materialize unrelated families.
const readScope=`WITH actor AS MATERIALIZED (
    SELECT u.id FROM sessions t JOIN users u ON u.id=t.user_id
    WHERE t.token_hash=? AND t.revoked_at IS NULL AND t.expires_at>MAX(?,unixepoch('subsec')*1000)
      AND u.disabled_at IS NULL
  ), permitted AS MATERIALIZED (
    SELECT h.* FROM actor a CROSS JOIN family_memberships m CROSS JOIN fiscal_filing_scope h
    WHERE m.user_id=a.id AND m.family_id=? AND m.role IN ('owner','administrator') AND m.revoked_at IS NULL
      AND h.family_id=m.family_id AND h.legal_entity_id=?
  )`;
// Annual reads perform at most 4 x 15 indexed seeks for the most recent
// revision. The history cursor uses the same primary key in descending order.
const annual=`SELECT ${columns} FROM json_each(s.obligations) k CROSS JOIN json_each(?) p
  CROSS JOIN fiscal_filing_events e
  WHERE e.rowid=(SELECT prev.rowid FROM fiscal_filing_events prev
    WHERE prev.family_id=s.family_id AND prev.legal_entity_id=s.legal_entity_id AND prev.identity_version=s.identity_version
      AND prev.obligation=k.value AND prev.period=p.value ORDER BY prev.revision DESC LIMIT 1)
  ORDER BY e.period DESC,e.obligation LIMIT 60`;
const history=`SELECT ${columns} FROM fiscal_filing_events e
  WHERE e.family_id=s.family_id AND e.legal_entity_id=s.legal_entity_id AND e.identity_version=s.identity_version
    AND e.obligation=? AND e.period=? AND e.revision<?
  ORDER BY e.revision DESC LIMIT 21`;

function readQuery(mode:"annual"|"history"){
  return `${readScope}
    SELECT s.country,s.tax_identifier,s.holder_version,s.profile_revision,s.identity_version,s.obligations,
      CASE WHEN ? AND s.country='EC' AND length(s.tax_identifier)=13 AND s.tax_identifier NOT GLOB '*[^0-9]*'
        AND s.holder_version IS NOT NULL AND s.profile_revision>0 AND s.identity_version IS NOT NULL
        AND s.obligations IS NOT NULL
        ${mode==="history"?"AND EXISTS(SELECT 1 FROM json_each(s.obligations) WHERE value=?)":""}
      THEN (SELECT json_group_array(json_object(
        'obligation',obligation,'period',period,'revision',revision,'state',state,'date',date,
        'reference',reference,'amountMinor',amountMinor,'recordedAt',recordedAt
      )) FROM (${mode==="history"?history:annual})) END AS filings
    FROM actor LEFT JOIN permitted s ON 1`;
}
const annualQuery=readQuery("annual"),historyQuery=readQuery("history");

export async function fiscalFilingsRoute(request:Request,db:Database,headers:Headers) {
  const url=new URL(request.url);
  const path=/^\/api\/v1\/families\/([\w-]{1,128})\/legal-entities\/([\w-]{1,128})\/fiscal-filings$/.exec(url.pathname);
  if (!path) return;
  const [,family,holderId]=path;
  const json=(body:unknown,status=200)=>Response.json(body,{headers,status});
  const error=(code:string,status=400)=>json({code,requestId:headers.get("x-request-id")},status);
  const conflict=()=>error("FISCAL_FILING_CONFLICT",409);
  if (request.method!=="GET" && request.method!=="POST") return error("METHOD_NOT_ALLOWED",405);
  if (request.method==="GET") {
    const session=await authenticatedSessionHash(request);
    if (!session) return error("AUTH_REQUIRED",401);
    const q=url.searchParams;
    const year=q.get("year")??"",obligation=q.get("obligation"),period=q.get("period"),before=q.get("before");
    // Preserve authorization and profile errors ahead of invalid filters. Do not
    // pass arbitrary or oversized invalid strings to D1 or read filing details.
    const valid=isYear(year) && ["year","obligation","period","before"].every(k=>q.getAll(k).length<=1) &&
      (obligation===null ? period===null && before===null :
        kinds.includes(obligation) && !!period && isPeriod(period) && period.startsWith(year)) &&
      (before===null || (/^[1-9]\d{0,15}$/.test(before) && Number.isSafeInteger(Number(before))));
    const params=[session,Date.now(),family,holderId,Number(valid)];
    const query=valid && obligation
      ?db.prepare(historyQuery).bind(...params,obligation,obligation,period,before?Number(before):Number.MAX_SAFE_INTEGER)
      :db.prepare(annualQuery).bind(...params,valid?JSON.stringify(suffixes.map(s=>year+s)):"[]");
    const row=await query.first<Access & {filings:string|null}>();
    if (!row) return error("AUTH_REQUIRED",401);
    if (!row.country) return error("NOT_FOUND",404);
    if (row.country!=="EC") return error("ECUADOR_ONLY",422);
    if (!row.tax_identifier || !/^\d{13}$/.test(row.tax_identifier)) return error("RUC_REQUIRED",422);
    if (!row.holder_version || !row.profile_revision || !row.identity_version || !row.obligations)
      return error("FISCAL_PROFILE_REQUIRED",422);
    if (!valid) return error("INVALID_INPUT");
    const obligations:string[]=JSON.parse(row.obligations);
    if (obligation && !obligations.includes(obligation)) return error("FISCAL_OBLIGATION_REQUIRED",422);
    if (row.filings===null) return error("FISCAL_PROFILE_REQUIRED",422);
    const results:{revision:number}[]=JSON.parse(row.filings);
    return json({holderId,holderVersion:row.holder_version,profileRevision:row.profile_revision,year,currency:"USD",obligations,
      filings:obligation?results.slice(0,20):results,nextBefore:obligation && results.length>20?results[19].revision:null});
  }
  const user=await authenticatedUser(request,db);
  if (!user) return error("AUTH_REQUIRED",401);
  const identity=[await authenticatedSessionHash(request),family,holderId,user.id];
  const row=await db.prepare(access).bind(...identity).first<Access>();
  if (!row) return error("NOT_FOUND",404);
  if (row.country!=="EC") return error("ECUADOR_ONLY",422);
  if (!row.tax_identifier || !/^\d{13}$/.test(row.tax_identifier)) return error("RUC_REQUIRED",422);
  if (!row.holder_version || !row.profile_revision || !row.identity_version || !row.obligations)
    return error("FISCAL_PROFILE_REQUIRED",422);
  const obligations:string[]=JSON.parse(row.obligations);
  const args=[...identity,row.holder_version,row.profile_revision,row.identity_version];
  if (request.headers.get("origin")!==url.origin) return error("ORIGIN_REQUIRED",403);
  const key=request.headers.get("idempotency-key")??"";
  if (!id.test(key)) return error("IDEMPOTENCY_KEY_REQUIRED");
  const input=readFiling(await readJsonObject(request,2048));
  if (!input) return error("INVALID_INPUT");
  const {obligation,period,revision,state,date,reference,amountMinor}=input;
  if (input.holderVersion!==row.holder_version || input.profileRevision!==row.profile_revision) return conflict();
  if (!obligations.includes(obligation)) return error("FISCAL_OBLIGATION_REQUIRED",422);
  const fingerprint=await tokenHash(JSON.stringify([family,holderId,user.id,input]));
  const receipt={obligation,period,revision:revision+1,state};
  try {
    const saved=await db.prepare(`${guarded}
      INSERT INTO fiscal_filing_events (family_id,legal_entity_id,identity_version,profile_revision,
        obligation,period,revision,state,status_date,reference,amount_minor,actor_id,reviewed,recorded_at,idempotency_key,fingerprint)
      SELECT family_id,legal_entity_id,identity_version,profile_revision,?,?,?,?,?,?,?,user_id,1,?,?,?
      FROM scope RETURNING revision`).bind(...args,obligation,period,revision+1,state,date,reference,
        amountMinor===null?null:Number(amountMinor),Date.now(),key,fingerprint).first();
    return saved?json(receipt,201):conflict();
  } catch (cause) {
    if (!(cause instanceof Error) || !cause.message.includes("FISCAL_FILING_CONFLICT")) throw cause;
    const prior=await db.prepare(`${guarded} SELECT e.fingerprint FROM scope s JOIN fiscal_filing_events e
      ON e.family_id=s.family_id AND e.legal_entity_id=s.legal_entity_id AND e.identity_version=s.identity_version
      AND e.actor_id=s.user_id AND e.profile_revision=s.profile_revision WHERE e.idempotency_key=?`)
      .bind(...args,key).first<{fingerprint:string}>();
    return !prior?conflict():prior.fingerprint===fingerprint?json(receipt,201):error("IDEMPOTENCY_CONFLICT",409);
  }
}
