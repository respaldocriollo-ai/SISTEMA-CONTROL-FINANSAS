import {readJsonObject} from "../http.ts";
import {decryptTotp,matchingStep} from "./crypto.ts";
import {allowAttempt,authenticatedSessionHash,authenticatedUser,type IdentityEnvironment} from "./routes.ts";

const owner = `SELECT m.family_id,m.user_id FROM family_memberships m JOIN users u ON u.id=m.user_id
  WHERE m.family_id=? AND m.user_id=? AND m.role='owner' AND m.revoked_at IS NULL AND u.disabled_at IS NULL`;

const target = `FROM (${owner}) o
  JOIN family_memberships m ON m.family_id=o.family_id AND m.revoked_at IS NULL
  JOIN users u ON u.id=m.user_id
  LEFT JOIN totp_credentials t ON t.user_id=o.user_id AND t.verified_at IS NOT NULL AND t.key_version='1'
  WHERE u.username=? AND m.role=? AND m.role IN ('administrator','reader')`;

export async function familyMembersRoute(request:Request,env:IdentityEnvironment,headers:Headers){
  const url=new URL(request.url);
  const match=/^\/api\/v1\/families\/([\w-]{1,128})\/members$/.exec(url.pathname);
  if(!match) return;
  const family=match[1], db=env.DB;
  const json=(value:unknown,status=200)=>Response.json(value,{status,headers});
  const error=(code:string,status:number)=>json({code,requestId:headers.get("x-request-id")},status);
  if(request.method!=="GET" && request.method!=="POST") return error("METHOD_NOT_ALLOWED",405);
  const actor=await authenticatedUser(request,db);
  if(!actor) return error("AUTH_REQUIRED",401);
  if(url.searchParams.has("history") && (url.searchParams.get("history")!=="1" || request.method!=="GET")){
    return error("INVALID_INPUT",400);
  }
  if(request.method==="GET"){
    const offset=url.searchParams.get("offset")??"0";
    if(!/^(0|[1-9][0-9]{0,5})$/.test(offset)) return error("INVALID_INPUT",400);
    if(!await db.prepare(owner).bind(family,actor.id).first()) return error("NOT_FOUND",404);
    if(url.searchParams.get("history")==="1"){
      const cursor=url.searchParams.get("after")??"";
      if(cursor && !/^[a-f0-9]{48}$/.test(cursor))return error("INVALID_INPUT",400);
      const before=cursor?parseInt(cursor.slice(0,16),16):Number.MAX_SAFE_INTEGER;
      if(!Number.isSafeInteger(before))return error("INVALID_INPUT",400);
      const {results}=await db.prepare(`SELECT h.id,h.recorded_at AS revokedAt,m.username,h.member_role AS role,
          issuer.username AS revokedBy
        FROM (${owner}) o JOIN family_member_withdrawals h ON h.family_id=o.family_id
        JOIN users m ON m.id=h.member_id JOIN users issuer ON issuer.id=h.owner_id
        WHERE (h.recorded_at,h.id)<(?,?) ORDER BY h.recorded_at DESC,h.id DESC LIMIT 21`)
        .bind(family,actor.id,before,cursor.slice(16))
        .all<{id:string;revokedAt:number;username:string;role:string;revokedBy:string}>();
      return json({withdrawals:results.slice(0,20).map(({id,...item})=>item),
        nextCursor:results.length>20?results[19].revokedAt.toString(16).padStart(16,"0")+results[19].id:null});
    }
    const {results}=await db.prepare(`SELECT u.username,m.role FROM (${owner}) o
      JOIN family_memberships m ON m.family_id=o.family_id AND m.revoked_at IS NULL
      JOIN users u ON u.id=m.user_id
      WHERE m.role IN ('reader','administrator')
      ORDER BY m.user_id LIMIT 21 OFFSET ?`).bind(family,actor.id,Number(offset)).all<{username:string;role:string}>();
    return json({members:results.slice(0,20),more:results.length>20});
  }
  if(request.headers.get("origin")!==url.origin) return error("ORIGIN_REQUIRED",403);
  const input=await readJsonObject(request,512);
  const {username,role,code}=input;
  if(Object.keys(input).length!==3 || typeof username!=="string" || !/^[\w.-]{1,128}$/.test(username)
      || (role!=="reader" && role!=="administrator") || typeof code!=="string" || !/^\d{6}$/.test(code)){
    return error("INVALID_INPUT",400);
  }
  const values=[family,actor.id,username,role] as const;
  const member=await db.prepare(`SELECT m.user_id,t.encrypted_secret ${target}`).bind(...values)
    .first<{user_id:string;encrypted_secret:string|null}>();
  if(!member) return error("NOT_FOUND",404);
  if(!env.TOTP_KEY || !member.encrypted_secret) return error("AUTH_UNAVAILABLE",503);
  const now=Date.now();
  if(!await allowAttempt(db,"member-withdraw:"+actor.id,now,5)) return error("RATE_LIMIT",429);
  const secret=await decryptTotp(member.encrypted_secret,env.TOTP_KEY,actor.id);
  const step=await matchingStep(secret,code,now);
  if(step===null) return error("INVALID_TOTP",401);
  const conflict=()=>error("MEMBERSHIP_CHANGED",409);
  try{
    const row=await db.prepare(`INSERT INTO family_member_withdrawals
        (id,family_id,owner_id,member_id,member_role,recorded_at,verified_step)
      SELECT ?,o.family_id,o.user_id,m.user_id,m.role,CAST(unixepoch('subsec')*1000 AS INTEGER),?
      ${target} AND m.user_id=? AND t.encrypted_secret=?
      AND EXISTS (SELECT 1 FROM sessions s WHERE s.user_id=o.user_id AND s.token_hash=?
        AND s.revoked_at IS NULL AND s.expires_at>unixepoch('subsec')*1000)
      RETURNING recorded_at AS revokedAt`).bind(crypto.randomUUID().replaceAll("-",""),step,...values,member.user_id,
        member.encrypted_secret,await authenticatedSessionHash(request)).first<{revokedAt:number}>();
    return row?json({username,role,revokedAt:row.revokedAt}):conflict();
  }catch(cause){
    if(cause instanceof Error && cause.message.includes("INVALID_TOTP")) return error("INVALID_TOTP",401);
    if(cause instanceof Error && cause.message.includes("MEMBERSHIP_CHANGED")) return conflict();
    throw cause;
  }
}
