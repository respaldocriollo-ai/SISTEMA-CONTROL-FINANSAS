import {canBlockDevice,deviceLabel,listDevices} from "./device-list.ts";
import type { PasswordExecutorBinding } from "./password-executor.ts";
import { readJsonObject } from "../http.ts";
import type { Database } from "../database.ts";
import { createBackupCodes, decryptTotp, encryptTotp, matchingStep, passwordVerifier, randomToken, tokenHash, totpSetup, verifyPassword } from "./crypto.ts";
import { trustExpiresAt } from "./device-trust.ts";

export interface IdentityEnvironment {
  DB: Database;
  PLATFORM_ADMIN_ID?: string;
  PLATFORM_INVITATION_EPOCH?: string;
  TOTP_KEY?: string;
  PASSWORD_EXECUTOR?: PasswordExecutorBinding;
}

const shortSessionMs = 12 * 60 * 60_000;

// Trust is an absolute calendar deadline, never a sliding window.
function sessionDeadline(now:number, userId:string, admin:string|undefined, trustUntil:number|null) {
  if (trustUntil===null) return now + shortSessionMs;
  return userId===admin ? Math.min(now + shortSessionMs,trustUntil) : trustUntil;
}

function sessionCookie(response:Response,token:string,expiresAt:number) {
  setCookie(response,"__Host-finansas_session",token,Math.max(0,Math.ceil((expiresAt-Date.now())/1000)));
}
const limitWindow = 15 * 60_000;
const dummyVerifier = "0".repeat(64) + ":" + "0".repeat(64);

interface Credential {
  id: string;
  password_verifier: string;
  encrypted_secret: string;
  key_version: string;
}

function cookie(request: Request, name: string): string | undefined {
  const parts = request.headers.get("cookie")?.split(";") ?? [];
  const value = parts.find(part => part.trim().startsWith(name + "="))?.trim().slice(name.length + 1);
  return value && /^[a-f0-9]{64}$/.test(value) ? value : undefined;
}

export function setCookie(response: Response, name: string, value: string, maxAge: number): void {
  response.headers.append("set-cookie", name + "=" + value +
    "; Max-Age=" + maxAge + "; Path=/; Secure; HttpOnly; SameSite=Strict");
}

export async function allowAttempt(db: Database, scope: string, now: number, maximum: number): Promise<boolean> {
  const hash = await tokenHash(scope);
  const bucket = Math.floor(now / limitWindow) * limitWindow;
  const row = await db.prepare(`INSERT INTO login_limits (scope_hash, window_start, attempts)
    VALUES (?, ?, 1)
    ON CONFLICT(scope_hash) DO UPDATE SET
      attempts = CASE WHEN window_start = excluded.window_start THEN attempts + 1 ELSE 1 END,
      window_start = excluded.window_start
    WHERE login_limits.window_start <> excluded.window_start OR attempts < ?
    RETURNING attempts`).bind(hash, bucket, maximum).first<{ attempts: number }>();
  return row !== null;
}

export async function authenticatedSessionHash(request: Request): Promise<string | null> {
  const session = cookie(request, "__Host-finansas_session");
  return session ? tokenHash(session) : null;
}

export const authenticatedUserSql = `SELECT users.id, users.username FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ? AND sessions.revoked_at IS NULL AND sessions.expires_at > ?
    AND users.disabled_at IS NULL`;

export async function authenticatedUser(request: Request, db: Database): Promise<{ id: string; username: string } | null> {
  const session = await authenticatedSessionHash(request);
  if (!session) return null;
  return db.prepare(authenticatedUserSql).bind(session, Date.now()).first();
}

export async function identityRoute(request: Request, env: IdentityEnvironment, headers: Headers): Promise<Response | undefined> {
  const url = new URL(request.url);
  const path = url.pathname;
  const devices = /^\/api\/v1\/auth\/devices(?:\/([a-f0-9-]{32,36}))?$/.exec(path);
  if (!devices && !["/api/v1/auth/login", "/api/v1/auth/logout", "/api/v1/auth/me",
    "/api/v1/auth/recovery", "/api/v1/auth/recovery/confirm"].includes(path)) return;

  const json = (value: unknown, status = 200) => Response.json(value, { status, headers });
  const error = (code: string, status: number) => json({ code, requestId: headers.get("x-request-id") }, status);
  if (path === "/api/v1/auth/me") {
    if (request.method !== "GET") return error("METHOD_NOT_ALLOWED", 405);
    const token=cookie(request,"__Host-finansas_session");
    if(!token)return error("AUTH_REQUIRED",401);
    const hash=await tokenHash(token);
    const now=Date.now();
    const row=await env.DB.prepare(`SELECT u.id,u.username,s.created_at,s.expires_at,
      d.token_hash AS device,d.expires_at AS deadline
      FROM sessions s JOIN users u ON u.id=s.user_id AND u.disabled_at IS NULL
      LEFT JOIN trusted_devices d ON d.token_hash=s.device_hash AND d.user_id=u.id AND d.revoked_at IS NULL
      WHERE s.token_hash=? AND s.revoked_at IS NULL AND s.expires_at>?`)
      .bind(hash,now).first<{id:string;username:string;created_at:number;expires_at:number;device:string|null;deadline:number|null}>();
    if(!row)return error("AUTH_REQUIRED",401);
    const response=json({user:{id:row.id,username:row.username}});
    // Upgrade only still-live legacy sessions that present BOTH original cookies.
    // Never recreate a session from a device cookie after logout or expiration.
    if(row.id!==env.PLATFORM_ADMIN_ID && row.device && row.deadline && row.deadline>row.expires_at &&
        row.expires_at-row.created_at===shortSessionMs){
      const device=cookie(request,"__Host-finansas_device");
      if(device && await tokenHash(device)===row.device){
        const changed=await env.DB.prepare(`UPDATE sessions SET expires_at=?
          WHERE token_hash=? AND user_id=? AND device_hash=? AND revoked_at IS NULL
          AND expires_at>unixepoch('subsec')*1000 AND expires_at IN (?,?)
          AND EXISTS(SELECT 1 FROM trusted_devices d JOIN users u ON u.id=d.user_id
            WHERE d.token_hash=sessions.device_hash AND d.user_id=sessions.user_id
            AND d.revoked_at IS NULL AND d.expires_at=? AND u.disabled_at IS NULL)`)
          .bind(row.deadline,hash,row.id,row.device,row.expires_at,row.deadline,row.deadline).run();
        if(!changed.meta.changes)return error("AUTH_REQUIRED",401);
        sessionCookie(response,token,row.deadline);
      }
    }
    return response;
  }

  if (devices) {
    const user = await authenticatedUser(request, env.DB);
    if (!user) return error("AUTH_REQUIRED", 401);
    const deviceId = devices[1];
    const session=await authenticatedSessionHash(request);
    if (!deviceId && request.method === "GET") {
      const page=await listDevices(env.DB,session,user.id,url.searchParams.get("after")??"");
      return page?json(page):error("INVALID_INPUT",400);
    }
    if (!deviceId || !["DELETE","PATCH"].includes(request.method)) return error("METHOD_NOT_ALLOWED",405);
    if (request.headers.get("origin") !== url.origin) return error("ORIGIN_REQUIRED",403);
    const live=`user_id=? AND public_id=? AND revoked_at IS NULL
      AND ${request.method==="DELETE"?canBlockDevice:"expires_at>unixepoch('subsec')*1000"}
      AND EXISTS(SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id AND u.disabled_at IS NULL
        WHERE s.token_hash=? AND s.user_id=trusted_devices.user_id AND s.revoked_at IS NULL
          AND s.expires_at>unixepoch('subsec')*1000)`;
    if(request.method==="PATCH"){
      const body=await readJsonObject(request,2048);
      const label=deviceLabel(body.label);
      if(!label || typeof body.previous!=="string" || body.previous.length>80 || Object.keys(body).length!==2)
        return error("INVALID_INPUT",400);
      // A legacy invalid label is displayed as empty. Never send those original
      // characters to the client, but still compare against the exact stored name.
      const current=await env.DB.prepare(`SELECT label FROM trusted_devices WHERE ${live}`)
        .bind(user.id,deviceId,session).first<{label:string}>();
      if(!current)return error("NOT_FOUND",404);
      if(deviceLabel(current.label)!==body.previous)return error("DEVICE_CHANGED",409);
      const row=await env.DB.prepare(`UPDATE trusted_devices SET label=? WHERE ${live} AND label=?
        RETURNING public_id AS id,label,expires_at AS expiresAt`)
        .bind(label,user.id,deviceId,session,current.label).first();
      return row?json(row):error("DEVICE_CHANGED",409);
    }
    const revoked=await env.DB.prepare(`UPDATE trusted_devices SET revoked_at=? WHERE ${live}
      RETURNING public_id`).bind(Date.now(),user.id,deviceId,session).first();
    return revoked?json({status:"revoked"}):error("NOT_FOUND",404);
  }

  if (request.method !== "POST") return error("METHOD_NOT_ALLOWED", 405);
  if (request.headers.get("origin") !== url.origin) return error("ORIGIN_REQUIRED", 403);

  if (path === "/api/v1/auth/logout") {
    const session = cookie(request, "__Host-finansas_session");
    if (session) {
      await env.DB.prepare("UPDATE sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL")
        .bind(Date.now(), await tokenHash(session)).run();
    }
    const response = json({ status: "signed_out" });
    setCookie(response, "__Host-finansas_session", "", 0);
    return response;
  }

  if (path.startsWith("/api/v1/auth/recovery")) {
    if (!env.TOTP_KEY) return error("AUTH_UNAVAILABLE", 503);
    const body = await readJsonObject(request);
    const now = Date.now();
    const ip = request.headers.get("cf-connecting-ip") ?? "local";

    const scope = env.PLATFORM_ADMIN_ID
      ? await tokenHash(JSON.stringify(["platform:1",env.PLATFORM_ADMIN_ID,env.PLATFORM_INVITATION_EPOCH??null])) : null;
    if (path === "/api/v1/auth/recovery") {
      const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
      const assisted = typeof body.currentPassword === "string";
      const password = assisted ? body.currentPassword : body.newPassword;
      if (!/^[a-z0-9_.-]{3,48}$/.test(username) || typeof body.backupCode !== "string" ||
          !/^[a-f0-9]{64}$/.test(body.backupCode) || typeof password !== "string" ||
          password.length < (assisted ? 1 : 12) || password.length > 256) return error("INVALID_INPUT", 400);
      if (!await allowAttempt(env.DB, "recovery-ip:" + ip, now, 12)) return error("RATE_LIMIT", 429);

      const codeHash = await tokenHash(body.backupCode);
      const account = await env.DB.prepare(`SELECT users.id, users.password_verifier FROM users JOIN available_recovery_codes codes ON users.id = codes.user_id
        WHERE username = ? AND disabled_at IS NULL AND code_hash = ? AND (codes.issued_by IS NOT NULL) = ? AND (codes.platform_scope IS NULL OR codes.platform_scope=?)`)
        .bind(username, codeHash, Number(assisted),scope).first<{ id: string; password_verifier: string }>();
      if (!account) return error("INVALID_CREDENTIALS", 401);
      if (!await allowAttempt(env.DB, "recovery-user:" + account.id, now, 5)) return error("RATE_LIMIT", 429);

      if (assisted && !await verifyPassword(password, account.password_verifier, env.PASSWORD_EXECUTOR)) return error("INVALID_CREDENTIALS", 401);
      const recovery = randomToken();
      const secret = crypto.getRandomValues(new Uint8Array(20));
      const expiresAt = now + 10 * 60_000;
      const row = await env.DB.prepare(`INSERT INTO recovery_enrollments
        (token_hash, code_hash, user_id, password_verifier, encrypted_secret, expires_at)
        SELECT ?, code_hash, user_id, ?, ?, ? FROM available_recovery_codes
        WHERE code_hash = ? AND user_id = ?`)
        .bind(await tokenHash(recovery), assisted ? account.password_verifier : await passwordVerifier(password, undefined, env.PASSWORD_EXECUTOR),
          await encryptTotp(secret, env.TOTP_KEY, account.id), expiresAt, codeHash, account.id).run();
      if (row.meta.changes !== 1) return error("INVALID_CREDENTIALS", 401);
      return json({ recovery, expiresAt, ...totpSetup(secret, username) }, 201);
    }

    if (typeof body.recovery !== "string" || !/^[a-f0-9]{64}$/.test(body.recovery) ||
        typeof body.code !== "string" || !/^\d{6}$/.test(body.code)) return error("INVALID_INPUT", 400);
    const data = await env.DB.prepare(`UPDATE recovery_enrollments SET attempts = attempts + 1
      WHERE token_hash = ? AND expires_at > ? AND attempts < 5
      AND code_hash IN (SELECT code_hash FROM available_recovery_codes WHERE platform_scope IS NULL OR platform_scope=?)
      RETURNING user_id, code_hash, password_verifier, encrypted_secret,
        (SELECT issued_by FROM recovery_codes WHERE code_hash = recovery_enrollments.code_hash) AS issued_by`)
      .bind(await tokenHash(body.recovery), now,scope)
      .first<{ user_id: string; code_hash: string; password_verifier: string; encrypted_secret: string; issued_by: string | null }>();
    if (!data) return error("INVALID_CREDENTIALS", 401);
    const secret = await decryptTotp(data.encrypted_secret, env.TOTP_KEY, data.user_id);
    const step = await matchingStep(secret, body.code, now);
    if (step === null) return error("INVALID_CREDENTIALS", 401);

    const label = deviceLabel(body.deviceName);
    if ((data.issued_by || body.deviceName) && !label) return error("DEVICE_NAME_REQUIRED", 400);
    const operation = crypto.randomUUID();
    const session = randomToken();
    const sessionHash = await tokenHash(session);
    const replacementDevice = data.issued_by ? randomToken() : null;
    const replacementHash = replacementDevice ? await tokenHash(replacementDevice) : null;
    const replacementExpiry = trustExpiresAt(new Date(now)).getTime();
    const sessionEnd=sessionDeadline(now,data.user_id,env.PLATFORM_ADMIN_ID,replacementDevice?replacementExpiry:null);
    const backups = await createBackupCodes();
    const applied = "EXISTS (SELECT 1 FROM recovery_codes WHERE code_hash = ? AND consumed_by = ?)";
    const results = await env.DB.batch([
      env.DB.prepare(`UPDATE recovery_codes SET consumed_at = ?, consumed_by = ?
        WHERE code_hash = ? AND user_id = ? AND consumed_at IS NULL
        AND EXISTS (SELECT 1 FROM users WHERE id = ? AND disabled_at IS NULL)
        AND code_hash IN (SELECT code_hash FROM available_recovery_codes WHERE platform_scope IS NULL OR platform_scope=?)`)
        .bind(now, operation, data.code_hash, data.user_id, data.user_id,scope),
      env.DB.prepare(`UPDATE users SET password_verifier = ? WHERE id = ? AND ${applied}`)
        .bind(data.password_verifier, data.user_id, data.code_hash, operation),
      env.DB.prepare(`UPDATE totp_credentials SET encrypted_secret = ?, key_version = '1',
        verified_at = ?, last_accepted_step = ? WHERE user_id = ? AND ${applied}`)
        .bind(data.encrypted_secret, now, step, data.user_id, data.code_hash, operation),
      env.DB.prepare(`UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL AND ${applied}`)
        .bind(now, data.user_id, data.code_hash, operation),
      env.DB.prepare(`UPDATE trusted_devices SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL AND ${applied}`)
        .bind(now, data.user_id, data.code_hash, operation),
      // The lost device may still control a Telegram chat. Revoke both established
      // links and pending challenges. Trigger 0037 drops drafts for that link.
      env.DB.prepare(`UPDATE telegram_links SET revoked_at=?,scope_version=scope_version+1,
        chat_id=NULL,challenge_hash=NULL,code_hash=NULL WHERE user_id=? AND revoked_at IS NULL AND ${applied}`)
        .bind(now,data.user_id,data.code_hash,operation),
      env.DB.prepare(`UPDATE recovery_codes SET consumed_at = ? WHERE user_id = ? AND consumed_at IS NULL AND ${applied}`)
        .bind(now, data.user_id, data.code_hash, operation),
      ...backups.map(backup => env.DB.prepare(`INSERT INTO recovery_codes (code_hash, user_id)
        SELECT ?, ? WHERE ${applied}`).bind(backup.hash, data.user_id, data.code_hash, operation)),
      env.DB.prepare(`INSERT INTO sessions (token_hash, user_id, created_at, expires_at)
        SELECT ?, ?, ?, ? WHERE ${applied}`).bind(sessionHash, data.user_id, now,
          sessionEnd, data.code_hash, operation),
      ...(replacementHash ? [
        env.DB.prepare(`INSERT INTO trusted_devices (token_hash, user_id, created_at, expires_at, public_id, label)
          SELECT ?, user_id, ?, ?, ?, ? FROM sessions WHERE token_hash = ?`)
          .bind(replacementHash, now, replacementExpiry, crypto.randomUUID(), label, sessionHash),
        env.DB.prepare("UPDATE sessions SET device_hash = ? WHERE token_hash = ?").bind(replacementHash, sessionHash),
      ] : []),
      env.DB.prepare(`DELETE FROM recovery_enrollments WHERE user_id = ? AND ${applied}`)
        .bind(data.user_id, data.code_hash, operation),
    ]);
    if (results[0].meta.changes !== 1) return error("INVALID_CREDENTIALS", 401);
    const response = json({ status: "password_reset", backupCodes: backups.map(backup => backup.value) });
    sessionCookie(response,session,sessionEnd);
    setCookie(response, "__Host-finansas_device", replacementDevice ?? "",
      replacementDevice ? Math.floor((replacementExpiry - now) / 1000) : 0);
    return response;
  }

  if (!env.TOTP_KEY) return error("AUTH_UNAVAILABLE", 503);
  const body = await readJsonObject(request);
  const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
  if (!/^[a-z0-9_.-]{3,48}$/.test(username) || typeof body.password !== "string" ||
      body.password.length < 1 || body.password.length > 256) return error("INVALID_INPUT", 400);

  const now = Date.now();
  const ip = request.headers.get("cf-connecting-ip") ?? "local";
  if (!await allowAttempt(env.DB, "ip:" + ip, now, 30)) return error("RATE_LIMIT", 429);

  const account = await env.DB.prepare(`SELECT users.id, password_verifier, encrypted_secret, key_version
    FROM users JOIN totp_credentials ON users.id = totp_credentials.user_id
    WHERE username = ? AND disabled_at IS NULL AND verified_at IS NOT NULL`).bind(username).first<Credential>();
  if (account && !await allowAttempt(env.DB, "user:" + account.id, now, 8)) return error("RATE_LIMIT", 429);

  const verified = await verifyPassword(body.password, account?.password_verifier ?? dummyVerifier, env.PASSWORD_EXECUTOR);
  if (!account || !verified) return error("INVALID_CREDENTIALS", 401);

  const device = cookie(request, "__Host-finansas_device");
  const deviceHash=device ? await tokenHash(device) : null;
  const trusted = deviceHash && await env.DB.prepare(`SELECT expires_at, revoked_at FROM trusted_devices
    WHERE token_hash = ? AND user_id = ?`)
    .bind(deviceHash, account.id).first<{ expires_at: number; revoked_at: number | null }>();
  if (trusted && trusted.revoked_at !== null) return error("DEVICE_REVOKED", 403);
  const activeTrust = trusted && trusted.expires_at > now;
  const deviceName = deviceLabel(body.deviceName);
  if (deviceName.length > 80 || (!activeTrust && body.trust === true && !deviceName)) return error("DEVICE_NAME_REQUIRED", 400);

  if (!activeTrust) {
    if (typeof body.code !== "string" || !/^\d{6}$/.test(body.code)) return error("TOTP_REQUIRED", 401);
    if (account.key_version !== "1") return error("AUTH_UNAVAILABLE", 503);
    const secret = await decryptTotp(account.encrypted_secret, env.TOTP_KEY, account.id);
    const step = await matchingStep(secret, body.code, now);
    if (step === null) return error("INVALID_CREDENTIALS", 401);
    const accepted = await env.DB.prepare(`UPDATE totp_credentials SET last_accepted_step = ?
      WHERE user_id = ? AND (last_accepted_step IS NULL OR last_accepted_step < ?)`)
      .bind(step, account.id, step).run();
    if (accepted.meta.changes !== 1) return error("INVALID_CREDENTIALS", 401);
  }

  const session = randomToken();
  const sessionHash = await tokenHash(session);
  // A known device may be blocked while its expired trust is being renewed
  // with TOTP. Recheck revocation in both paths. Password-only entry also
  // requires trust to remain valid at the instant the session is written.
  const knownHash = trusted ? deviceHash : null;
  const trustedHash = activeTrust ? knownHash : null;
  const newDevice = !activeTrust && body.trust === true ? randomToken() : null;
  const expires = trustExpiresAt(new Date(now)).getTime();
  const sessionEnd=sessionDeadline(now,account.id,env.PLATFORM_ADMIN_ID,
    activeTrust && trusted ? trusted.expires_at : newDevice ? expires : null);
  const writes = [
    env.DB.prepare(`INSERT INTO sessions (token_hash, user_id, created_at, expires_at)
      SELECT ?, id, ?, ? FROM users WHERE id = ? AND password_verifier = ? AND disabled_at IS NULL
      AND (? IS NULL OR EXISTS (SELECT 1 FROM trusted_devices WHERE token_hash = ?
        AND user_id = users.id AND revoked_at IS NULL
        AND (? = 0 OR expires_at > unixepoch('subsec')*1000)))`)
      .bind(sessionHash, now, sessionEnd, account.id, account.password_verifier,
        knownHash, knownHash, activeTrust ? 1 : 0),
  ];
  const previousSession = cookie(request, "__Host-finansas_session");
  if (previousSession) {
    writes.push(env.DB.prepare(`UPDATE sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL
      AND EXISTS (SELECT 1 FROM sessions WHERE token_hash = ?)`)
      .bind(now, await tokenHash(previousSession), sessionHash));
  }
  if (newDevice) {
    writes.push(env.DB.prepare(`INSERT INTO trusted_devices (token_hash, user_id, created_at, expires_at, public_id, label)
      SELECT ?, user_id, ?, ?, ?, ? FROM sessions WHERE token_hash = ?`)
      .bind(await tokenHash(newDevice), now, expires, crypto.randomUUID(), deviceName, sessionHash));
  }
  const linkedDevice = newDevice ? await tokenHash(newDevice) : trustedHash;
  if (linkedDevice) writes.push(env.DB.prepare("UPDATE sessions SET device_hash = ? WHERE token_hash = ?")
    .bind(linkedDevice, sessionHash));
  const results = await env.DB.batch(writes);
  if (results[0].meta.changes !== 1) return error("INVALID_CREDENTIALS", 401);
  const response = json({ user: { id: account.id, username } });
  sessionCookie(response,session,sessionEnd);
  if (newDevice) setCookie(response, "__Host-finansas_device", newDevice, Math.floor((expires - now) / 1000));
  return response;
}
