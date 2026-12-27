import {readJsonObject} from "../http.ts";
import {decryptTotp,matchingStep} from "./crypto.ts";
import {allowAttempt,authenticatedSessionHash,authenticatedUser,type IdentityEnvironment} from "./routes.ts";

const candidates=`WITH actor AS (
  SELECT role,user_id,family_id FROM family_memberships
  WHERE user_id=? AND family_id=? AND role IN ('owner','administrator') AND revoked_at IS NULL
), eligible AS (
  SELECT a.family_id,a.user_id,u.username,COALESCE(d.enabled,0) AS enabled,COALESCE(d.revision,0) AS revision
  FROM actor a JOIN eligible_device_delegations e ON e.family_id=a.family_id
    AND ((a.role='owner' AND e.owner_id=a.user_id) OR (a.role='administrator' AND e.delegate_id=a.user_id))
  JOIN users u ON u.id=CASE WHEN a.role='owner' THEN e.delegate_id ELSE e.owner_id END
  LEFT JOIN current_device_delegations d ON d.family_id=e.family_id AND d.owner_id=e.owner_id AND d.delegate_id=e.delegate_id
  WHERE a.role='owner' OR d.enabled=1
)
SELECT a.role,e.username,e.enabled,e.revision FROM actor a LEFT JOIN eligible e USING(family_id,user_id)
ORDER BY e.username LIMIT 101`;

type Member={role:string;username:string|null;enabled:number;revision:number};
type Secret={encrypted:string;version:string;delegate:string;revision:number;enabled:number};

// Keep authorization, verification-step consumption, audit and link invalidation
// in one SQL statement. The triggers of 0042 reject stale steps and revisions.
const recordChange=`INSERT INTO device_delegation_events
  (family_id,owner_id,delegate_id,revision,enabled,cause,recorded_at,verified_step)
  SELECT e.family_id,e.owner_id,e.delegate_id,?,?,'owner',CAST(unixepoch('subsec')*1000 AS INTEGER),?
  FROM eligible_device_delegations e
  JOIN users u ON u.id=e.delegate_id AND u.username=?
  JOIN sessions s ON s.user_id=e.owner_id AND s.token_hash=? AND s.revoked_at IS NULL
    AND s.expires_at>unixepoch('subsec')*1000
  JOIN totp_credentials t ON t.user_id=e.owner_id AND t.encrypted_secret=?
  WHERE e.family_id=? AND e.owner_id=? AND e.delegate_id=?
  RETURNING revision`;

export async function deviceDelegationRoute(request:Request,env:IdentityEnvironment,headers:Headers){
  const url=new URL(request.url);
  if(url.pathname!=="/api/v1/device-delegations") return;
  const db=env.DB;
  const json=(data:unknown,status=200)=>Response.json(data,{headers,status});
  const error=(code:string,status:number)=>json({code,requestId:headers.get("x-request-id")},status);
  if(request.method!=="GET" && request.method!=="PUT") return error("METHOD_NOT_ALLOWED",405);
  const actor=await authenticatedUser(request,db);
  if(!actor) return error("AUTH_REQUIRED",401);
  const family=url.searchParams.get("familyId")??"";
  if(!/^[\w-]{1,128}$/.test(family)||url.searchParams.getAll("familyId").length!==1) return error("INVALID_INPUT",400);
  if(request.method==="GET"){
    const {results}=await db.prepare(candidates).bind(actor.id,family).all<Member>();
    if(!results.length) return error("NOT_FOUND",404);
    if(results.length>100) return error("DELEGATION_CAPACITY",422);
    return json({role:results[0].role,members:results.filter(m=>m.username)
      .map(({username,enabled,revision})=>({username,enabled:Boolean(enabled),revision}))});
  }
  if(request.headers.get("origin")!==url.origin) return error("ORIGIN_REQUIRED",403);
  const body=await readJsonObject(request,512);
  const {username,revision,enabled,code}=body;
  if(Object.keys(body).length!==4 || typeof username!=="string" || !/^[a-z0-9_.-]{3,48}$/.test(username) ||
      typeof revision!=="number" || !Number.isSafeInteger(revision) || revision<0 || revision>=Number.MAX_SAFE_INTEGER ||
      typeof enabled!=="boolean" || typeof code!=="string" || !/^\d{6}$/.test(code)) return error("INVALID_INPUT",400);
  const target=await db.prepare(`SELECT u.id AS delegate,t.encrypted_secret AS encrypted,t.key_version AS version,
      COALESCE(d.enabled,0) AS enabled,COALESCE(d.revision,0) AS revision
    FROM eligible_device_delegations e JOIN users u ON u.id=e.delegate_id AND u.username=?
    LEFT JOIN current_device_delegations d ON d.family_id=e.family_id AND d.owner_id=e.owner_id AND d.delegate_id=e.delegate_id
    LEFT JOIN totp_credentials t ON t.user_id=e.owner_id AND t.verified_at IS NOT NULL
    WHERE e.family_id=? AND e.owner_id=?`).bind(username,family,actor.id).first<Secret>();
  if(!target) return error("NOT_FOUND",404);
  const conflict=()=>error("DELEGATION_CONFLICT",409);
  if(target.revision!==revision || Boolean(target.enabled)===enabled) return conflict();
  if(!env.TOTP_KEY || target.version!=="1" || !target.encrypted) return error("AUTH_UNAVAILABLE",503);
  const now=Date.now();
  if(!await allowAttempt(db,"delegation:"+actor.id,now,5)) return error("RATE_LIMIT",429);
  const secret=await decryptTotp(target.encrypted,env.TOTP_KEY,actor.id);
  const step=await matchingStep(secret,code,now);
  if(step===null) return error("INVALID_TOTP",401);
  try {
    const row=await db.prepare(recordChange).bind(revision+1,Number(enabled),step,username,
      await authenticatedSessionHash(request),target.encrypted,family,actor.id,target.delegate).first<{revision:number}>();
    return row?json({username,enabled,revision:row.revision}):conflict();
  } catch(cause) {
    if(cause instanceof Error && cause.message.includes("INVALID_TOTP")) return error("INVALID_TOTP",401);
    if(cause instanceof Error && cause.message.includes("DELEGATION_CONFLICT")) return conflict();
    throw cause;
  }
}
