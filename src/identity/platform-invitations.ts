import {currencyInfo} from "../currency.ts";
import {readJsonObject} from "../http.ts";
import {invitationExpiry} from "./business-days.ts";
import {allowAttempt,authenticatedSessionHash,authenticatedUser,setCookie,type IdentityEnvironment} from "./routes.ts";
import {createBackupCodes,decryptTotp,encryptTotp,matchingStep,passwordVerifier,randomToken,tokenHash,totpSetup} from "./crypto.ts";

export interface PlatformInvitationEnvironment extends IdentityEnvironment {
  PLATFORM_ADMIN_ID?:string;
  PLATFORM_INVITATION_EPOCH?:string;
}

type Enrollment={
  invitation_id:string;user_id:string;username:string;password_verifier:string;encrypted_secret:string;
  family_name:string;home_name:string;currency:string;time_zone:string;
};
const id=/^[\w-]{1,128}$/;
const tokenPattern=/^[a-f0-9]{64}$/;
const cookieName="__Host-finansas_session";
const lifetime=12*60*60;
const validCode=(v:unknown):v is string=>typeof v==="string" && /^\d{6}$/.test(v);
function name(input:unknown) {
  if (typeof input!=="string" || /[\x00-\x1f\x7f]/.test(input)) return "";
  const value=input.trim();
  return value.length<=120?value:"";
}
function zone(input:unknown):input is string {
  if (typeof input!=="string" || input.length>80 ||
      !/^(?:UTC|[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)+)$/.test(input)) return false;
  try {new Intl.DateTimeFormat("en",{timeZone:input});return true;} catch {return false;}
}

const authorized=`SELECT u.id,t.encrypted_secret FROM users u
  JOIN sessions s ON s.user_id=u.id AND s.token_hash=? AND s.revoked_at IS NULL AND s.expires_at>unixepoch('subsec')*1000
  JOIN totp_credentials t ON t.user_id=u.id AND t.key_version='1' AND t.verified_at IS NOT NULL
  WHERE u.id=? AND u.disabled_at IS NULL`;

export async function platformInvitationsRoute(request:Request,env:PlatformInvitationEnvironment,headers:Headers) {
  const url=new URL(request.url);
  const route=/^\/api\/v1\/platform\/invitations(?:\/(enroll|confirm|revoke))?$/.exec(url.pathname);
  if (!route) return;
  const operation=route[1];
  const db=env.DB;
  const json=(data:unknown,status=200)=>Response.json(data,{headers,status});
  const error=(code:string,status=400)=>json({code,requestId:headers.get("x-request-id")},status);
  const unavailable=()=>error("INVITATION_UNAVAILABLE",404);
  const disabled=()=>request.method==="GET"?json({enabled:false,invitations:[]}):error("NOT_FOUND",404);
  if (url.search) return error("INVALID_INPUT");
  if (request.method!=="POST" && !(request.method==="GET" && !operation)) return error("METHOD_NOT_ALLOWED",405);
  if (request.method==="POST" && request.headers.get("origin")!==url.origin) return error("ORIGIN_REQUIRED",403);
  const admin=env.PLATFORM_ADMIN_ID;
  const epoch=env.PLATFORM_INVITATION_EPOCH;
  const management=!operation || operation==="revoke";
  const actor=management?await authenticatedUser(request,db):null;
  if (management && !actor) return error("AUTH_REQUIRED",401);
  if (typeof admin!=="string" || !id.test(admin) || (epoch!==undefined && (typeof epoch!=="string" || !id.test(epoch))) ||
      !env.TOTP_KEY || !tokenPattern.test(env.TOTP_KEY) || (management && actor?.id!==admin)) return disabled();
  const scope=await tokenHash(JSON.stringify(["platform:1",admin,epoch??null]));
  const now=Date.now();

  if (management) {
    const session=await authenticatedSessionHash(request);
    const credential=await db.prepare(authorized).bind(session,admin).first<{encrypted_secret:string}>();
    if (!credential) return disabled();
    if (request.method==="GET") {
      const {results}=await db.prepare(`SELECT p.id,p.created_at AS createdAt,p.expires_at AS expiresAt
        FROM available_platform_invitations p JOIN (${authorized}) a ON a.id=p.issuer_id
        WHERE p.scope_hash=? ORDER BY p.expires_at,p.id LIMIT 30`).bind(session,admin,scope).all();
      return json({enabled:true,invitations:results});
    }
    const input=await readJsonObject(request,512);
    const {code,id:target}=input;
    if (!validCode(code) || Object.keys(input).length!==(operation?2:1) ||
        (operation && (typeof target!=="string" || !id.test(target)))) return error("INVALID_INPUT");
    if (!await allowAttempt(db,"platform:"+admin,now,5)) return error("RATE_LIMIT",429);
    const secret=await decryptTotp(credential.encrypted_secret,env.TOTP_KEY,admin);
    const step=await matchingStep(secret,code,now);
    if (step===null) return error("INVALID_TOTP",401);
    try {
      if (operation==="revoke" && typeof target==="string") {
        const revoked=await db.prepare(`UPDATE platform_invitations
          SET revoked_at=?,revoked_step=?,revoked_reason='admin'
          WHERE id=? AND scope_hash=? AND issuer_id=? AND revoked_at IS NULL AND consumed_at IS NULL
            AND expires_at>unixepoch('subsec')*1000
            AND EXISTS(SELECT 1 FROM (${authorized}) WHERE encrypted_secret=?) RETURNING id`)
          .bind(now,step,target,scope,admin,session,admin,credential.encrypted_secret).first();
        return revoked?json({id:target,revoked:true}):unavailable();
      }
      const token=randomToken(),expiresAt=invitationExpiry(now),invite=crypto.randomUUID();
      const saved=await db.prepare(`INSERT INTO platform_invitations
        (id,token_hash,issuer_id,scope_hash,created_at,expires_at,issued_step)
        SELECT ?,?,id,?,?,?,? FROM (${authorized}) WHERE encrypted_secret=? RETURNING id`)
        .bind(invite,await tokenHash(token),scope,now,expiresAt,step,session,admin,credential.encrypted_secret).first();
      return saved?json({id:invite,path:"/#family-invitation="+token,expiresAt},201):error("NOT_FOUND",404);
    } catch (cause) {
      if (cause instanceof Error && cause.message.includes("INVALID_TOTP")) return error("INVALID_TOTP",401);
      if (cause instanceof Error && cause.message.includes("INVITATION_CAPACITY")) return error("INVITATION_CAPACITY",422);
      if (cause instanceof Error && cause.message.includes("INVITATION_UNAVAILABLE")) return unavailable();
      throw cause;
    }
  }

  if (operation==="enroll") {
    const input=await readJsonObject(request,4096);
    const {token,password,currency,timeZone}=input;
    const familyName=name(input.familyName),homeName=name(input.homeName);
    const username=typeof input.username==="string"?input.username.trim().toLowerCase():"";
    if (Object.keys(input).length!==7 || typeof token!=="string" || !tokenPattern.test(token) ||
        !/^[a-z0-9_.-]{3,48}$/.test(username) || typeof password!=="string" || password.length<12 || password.length>256 ||
        !familyName || !homeName || typeof currency!=="string" || !currencyInfo(currency) || !zone(timeZone))
      return error("INVALID_INPUT");
    const hash=await tokenHash(token);
    const available=`SELECT p.id,p.expires_at FROM available_platform_invitations p
      WHERE p.token_hash=? AND p.issuer_id=? AND p.scope_hash=? AND
        (SELECT COUNT(*) FROM platform_enrollments e WHERE e.invitation_id=p.id AND e.expires_at>unixepoch('subsec')*1000)<3`;
    const invite=await db.prepare(available).bind(hash,admin,scope).first<{id:string;expires_at:number}>();
    if (!invite) return unavailable();
    if (!await allowAttempt(db,"platform-enroll:"+invite.id,now,6)) return error("RATE_LIMIT",429);
    if (await db.prepare("SELECT 1 FROM users WHERE username=? COLLATE NOCASE").bind(username).first()) return error("USERNAME_UNAVAILABLE",409);
    const userId=crypto.randomUUID(),enrollment=randomToken(),secret=crypto.getRandomValues(new Uint8Array(20));
    const expiresAt=Math.min(now+600000,invite.expires_at);
    const verifier=await passwordVerifier(password,undefined,env.PASSWORD_EXECUTOR);
    const stored=await db.prepare(`INSERT INTO platform_enrollments
      (token_hash,invitation_id,user_id,username,password_verifier,encrypted_secret,family_name,home_name,currency,time_zone,expires_at)
      SELECT ?,id,?,?,?,?,?,?,?,?,? FROM (${available}) WHERE ?>unixepoch('subsec')*1000 RETURNING invitation_id`)
      .bind(await tokenHash(enrollment),userId,username,verifier,await encryptTotp(secret,env.TOTP_KEY,userId),
        familyName,homeName,currency,timeZone,expiresAt,hash,admin,scope,expiresAt).first();
    return stored?json({enrollment,...totpSetup(secret,username),expiresAt},201):unavailable();
  }

  const input=await readJsonObject(request,512);
  const {enrollment,code}=input;
  if (Object.keys(input).length!==2 || typeof enrollment!=="string" || !tokenPattern.test(enrollment) || !validCode(code))
    return error("INVALID_INPUT");
  const hash=await tokenHash(enrollment);
  const data=await db.prepare(`UPDATE platform_enrollments SET attempts=attempts+1
    WHERE token_hash=? AND expires_at>unixepoch('subsec')*1000 AND attempts<5
      AND EXISTS(SELECT 1 FROM available_platform_invitations p WHERE p.id=platform_enrollments.invitation_id
        AND p.issuer_id=? AND p.scope_hash=?)
    RETURNING invitation_id,user_id,username,password_verifier,encrypted_secret,family_name,home_name,currency,time_zone`)
    .bind(hash,admin,scope).first<Enrollment>();
  if (!data) return unavailable();
  const step=await matchingStep(await decryptTotp(data.encrypted_secret,env.TOTP_KEY,data.user_id),code,now);
  if (step===null) return error("INVALID_CREDENTIALS",401);
  const session=randomToken(),backups=await createBackupCodes();
  const nonce=crypto.randomUUID(),family=crypto.randomUUID(),home=crypto.randomUUID();
  const used=`EXISTS(SELECT 1 FROM platform_invitations WHERE id=? AND receipt_nonce=?)`;
  const guard=[data.invitation_id,nonce];
  const previousSession=await authenticatedSessionHash(request);
  // One winner per invitation. The terminal update also erases all competing
  // enrollments. Every subsequent statement checks this transaction's nonce.
  const result=await db.batch([
    db.prepare(`UPDATE platform_invitations SET consumed_at=?,receipt_nonce=?
      WHERE id=? AND issuer_id=? AND scope_hash=?
        AND id IN (SELECT id FROM available_platform_invitations WHERE id=?)
        AND EXISTS (SELECT 1 FROM platform_enrollments e WHERE e.token_hash=? AND e.invitation_id=platform_invitations.id
          AND e.user_id=? AND e.expires_at>unixepoch('subsec')*1000)
        AND NOT EXISTS (SELECT 1 FROM users WHERE username=? COLLATE NOCASE)`)
      .bind(now,nonce,data.invitation_id,admin,scope,data.invitation_id,hash,data.user_id,data.username),
    db.prepare(`INSERT INTO users(id,username,password_verifier) SELECT ?,?,? WHERE ${used}`)
      .bind(data.user_id,data.username,data.password_verifier,...guard),
    db.prepare(`INSERT INTO families(id,name) SELECT ?,? WHERE ${used}`).bind(family,data.family_name,...guard),
    db.prepare(`INSERT INTO family_memberships(family_id,user_id,role) SELECT ?,?,'owner' WHERE ${used}`)
      .bind(family,data.user_id,...guard),
    db.prepare(`INSERT INTO books(family_id,id,kind,name,currency,time_zone,created_by)
      SELECT ?,?,'household',?,?,?,? WHERE ${used}`)
      .bind(family,home,data.home_name,data.currency,data.time_zone,data.user_id,...guard),
    db.prepare(`INSERT INTO totp_credentials(user_id,encrypted_secret,key_version,verified_at,last_accepted_step)
      SELECT ?,?,'1',?,? WHERE ${used}`).bind(data.user_id,data.encrypted_secret,now,step,...guard),
    ...backups.map(backup=>db.prepare(`INSERT INTO recovery_codes(code_hash,user_id) SELECT ?,? WHERE ${used}`)
      .bind(backup.hash,data.user_id,...guard)),
    db.prepare(`INSERT INTO sessions(token_hash,user_id,created_at,expires_at) SELECT ?,?,?,? WHERE ${used}`)
      .bind(await tokenHash(session),data.user_id,now,now+lifetime*1000,...guard),
    ...(previousSession ? [db.prepare(`UPDATE sessions SET revoked_at=?
      WHERE token_hash=? AND revoked_at IS NULL AND ${used}`).bind(now,previousSession,...guard)] : []),
  ]);
  if (!(result[0].meta.changes>0 && result[1].meta.changes>0)) {
    if (await db.prepare("SELECT 1 FROM users WHERE username=? COLLATE NOCASE").bind(data.username).first()) return error("USERNAME_UNAVAILABLE",409);
    return unavailable();
  }
  const response=json({username:data.username,backupCodes:backups.map(b=>b.value)},201);
  setCookie(response,cookieName,session,lifetime);
  return response;
}
