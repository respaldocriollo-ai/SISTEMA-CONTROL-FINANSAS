import { invitationExpiry } from "./business-days.ts";
import { readJsonObject } from "../http.ts";
import { authenticatedUser, setCookie, type IdentityEnvironment } from "./routes.ts";
import { createBackupCodes, decryptTotp, encryptTotp, matchingStep, passwordVerifier, randomToken, tokenHash, totpSetup } from "./crypto.ts";

const tokenPattern = /^[a-f0-9]{64}$/;
const invitationRoutes = new Set([
  "/api/v1/invitations", "/api/v1/invitations/enroll", "/api/v1/invitations/confirm",
]);

interface Enrollment {
  invite_hash: string;
  user_id: string;
  username: string;
  password_verifier: string;
  encrypted_secret: string;
  family_id: string;
  role: string;
  cashier_book_id: string | null;
}

export async function invitationsRoute(
  request: Request, env: IdentityEnvironment, headers: Headers,
): Promise<Response | undefined> {
  const url = new URL(request.url);
  if (!invitationRoutes.has(url.pathname)) return;
  const json = (value: unknown, status = 200) => Response.json(value, { status, headers });
  const error = (code: string, status: number) => json({ code, requestId: headers.get("x-request-id") }, status);
  if (request.method !== "POST") return error("METHOD_NOT_ALLOWED", 405);
  if (request.headers.get("origin") !== url.origin) return error("ORIGIN_REQUIRED", 403);
  const now = Date.now();

  if (url.pathname === "/api/v1/invitations") {
    const actor = await authenticatedUser(request, env.DB);
    if (!actor) return error("AUTH_REQUIRED", 401);
    const { familyId, role, bookId, accountIds } = await readJsonObject(request, 8192);
    if (typeof familyId !== "string" || familyId.length > 128 ||
        (role !== "administrator" && role !== "reader" && role !== "cashier")) return error("INVALID_INPUT", 400);
    const token = randomToken();
    const tokenDigest = await tokenHash(token);
    const expiresAt = invitationExpiry(now);
    if (role === "cashier") {
      const id = /^[a-zA-Z0-9_-]{1,128}$/;
      if (typeof bookId !== "string" || !id.test(bookId) || !Array.isArray(accountIds) ||
          accountIds.length < 2 || accountIds.length > 20 ||
          !accountIds.every(account => typeof account === "string" && id.test(account))) return error("INVALID_INPUT", 400);
      const unique = [...new Set(accountIds as string[])];
      const scope = JSON.stringify(unique);
      const base = [familyId, bookId, scope] as const;
      const results = await env.DB.batch([
        env.DB.prepare(`INSERT INTO invitations
          (token_hash, family_id, created_by, role, created_at, expires_at, cashier_book_id)
          SELECT ?, books.family_id, issuer.user_id, 'reader', ?, ?, books.id FROM books
          JOIN family_memberships issuer ON issuer.family_id = books.family_id
          WHERE books.family_id = ? AND books.id = ? AND books.kind = 'project' AND books.archived_at IS NULL
          AND issuer.user_id = ? AND issuer.role IN ('owner','administrator') AND issuer.revoked_at IS NULL
          AND (SELECT COUNT(*) FROM ledger_accounts WHERE family_id = ? AND book_id = ?
            AND id IN (SELECT value FROM json_each(?)) AND archived_at IS NULL AND kind IN ('cash','income','expense')) = ?
          AND EXISTS (SELECT 1 FROM ledger_accounts WHERE family_id = ? AND book_id = ?
            AND id IN (SELECT value FROM json_each(?)) AND archived_at IS NULL AND kind = 'cash')
          AND EXISTS (SELECT 1 FROM ledger_accounts WHERE family_id = ? AND book_id = ?
            AND id IN (SELECT value FROM json_each(?)) AND archived_at IS NULL AND kind IN ('income','expense'))`)
          .bind(tokenDigest, now, expiresAt, familyId, bookId, actor.id, ...base, unique.length, ...base, ...base),
        env.DB.prepare(`INSERT INTO invitation_accounts (invite_hash, family_id, book_id, account_id)
          SELECT token_hash, family_id, cashier_book_id, scope.value
          FROM invitations, json_each(?) scope WHERE token_hash = ?`).bind(scope, tokenDigest),
      ]);
      if (results[0].meta.changes !== 1) return error("INVITATION_SCOPE_UNAVAILABLE", 422);
    } else {
      const created = await env.DB.prepare(`INSERT INTO invitations
        (token_hash, family_id, created_by, role, created_at, expires_at)
        SELECT ?, family_id, user_id, ?, ?, ? FROM family_memberships
        WHERE family_id = ? AND user_id = ? AND role = 'owner' AND revoked_at IS NULL`)
        .bind(tokenDigest, role, now, expiresAt, familyId, actor.id).run();
      if (created.meta.changes !== 1) return error("NOT_FOUND", 404);
    }
    return json({ path: "/#invitation=" + token, expiresAt }, 201);
  }

  if (!env.TOTP_KEY) return error("AUTH_UNAVAILABLE", 503);
  if (url.pathname === "/api/v1/invitations/enroll") {
    const { token, username: inputName, password } = await readJsonObject(request);
    const username = typeof inputName === "string" ? inputName.trim().toLowerCase() : "";
    if (typeof token !== "string" || !tokenPattern.test(token) || !/^[a-z0-9_.-]{3,48}$/.test(username) ||
        typeof password !== "string" || password.length < 12 || password.length > 256) return error("INVALID_INPUT", 400);

    const inviteHash = await tokenHash(token);
    const active = await env.DB.prepare(`SELECT 1 FROM available_invitations WHERE token_hash = ?`).bind(inviteHash).first();
    if (!active) return error("INVITATION_UNAVAILABLE", 404);
    if (await env.DB.prepare("SELECT 1 FROM users WHERE username = ?").bind(username).first()) {
      return error("USERNAME_UNAVAILABLE", 409);
    }

    const enrollment = randomToken();
    const userId = crypto.randomUUID();
    const secret = crypto.getRandomValues(new Uint8Array(20));
    const expiresAt = now + 10 * 60_000;
    const stored = await env.DB.prepare(`INSERT INTO enrollments
      (token_hash, invite_hash, user_id, username, password_verifier, encrypted_secret, expires_at)
      SELECT ?, token_hash, ?, ?, ?, ?, ? FROM available_invitations invite
      WHERE token_hash = ?
      AND (SELECT COUNT(*) FROM enrollments WHERE invite_hash = invite.token_hash AND expires_at > ?) < 3`)
      .bind(await tokenHash(enrollment), userId, username, await passwordVerifier(password, undefined, env.PASSWORD_EXECUTOR),
        await encryptTotp(secret, env.TOTP_KEY, userId), expiresAt, inviteHash, now).run();
    if (stored.meta.changes !== 1) return error("INVITATION_UNAVAILABLE", 409);

    return json({ enrollment, ...totpSetup(secret, username), expiresAt }, 201);
  }

  const { enrollment, code } = await readJsonObject(request);
  if (typeof enrollment !== "string" || !tokenPattern.test(enrollment) ||
      typeof code !== "string" || !/^\d{6}$/.test(code)) return error("INVALID_INPUT", 400);

  const hash = await tokenHash(enrollment);
  const data = await env.DB.prepare(`UPDATE enrollments SET attempts = attempts + 1
    WHERE token_hash = ? AND expires_at > ? AND attempts < 5
    AND invite_hash IN (SELECT token_hash FROM available_invitations)
    RETURNING invite_hash, user_id, username, password_verifier, encrypted_secret,
      (SELECT family_id FROM invitations WHERE token_hash = invite_hash) AS family_id,
      (SELECT role FROM invitations WHERE token_hash = invite_hash) AS role,
      (SELECT cashier_book_id FROM invitations WHERE token_hash = invite_hash) AS cashier_book_id`)
    .bind(hash, now).first<Enrollment>();
  if (!data) return error("INVITATION_UNAVAILABLE", 404);

  const secret = await decryptTotp(data.encrypted_secret, env.TOTP_KEY, data.user_id);
  const step = await matchingStep(secret, code, now);
  if (step === null) return error("INVALID_CREDENTIALS", 401);

  const used = "EXISTS (SELECT 1 FROM invitations WHERE token_hash = ? AND consumed_by = ?)";
  const session = randomToken();
  const backups = await createBackupCodes();
  const nonce = crypto.randomUUID();
  const grantId = crypto.randomUUID();
  const access = data.cashier_book_id ? [
    env.DB.prepare(`INSERT INTO cashier_grants (id, family_id, book_id, user_id, granted_by, created_at)
      SELECT ?, family_id, cashier_book_id, ?, created_by, ? FROM invitations WHERE token_hash = ? AND consumed_by = ?`)
      .bind(grantId, data.user_id, now, data.invite_hash, nonce),
    env.DB.prepare(`INSERT INTO cashier_accounts (grant_id, family_id, book_id, account_id)
      SELECT ?, family_id, book_id, account_id FROM invitation_accounts WHERE invite_hash = ? AND ${used}`)
      .bind(grantId, data.invite_hash, data.invite_hash, nonce),
  ] : [
    env.DB.prepare(`INSERT INTO family_memberships (family_id, user_id, role)
      SELECT ?, ?, ? WHERE ${used}`).bind(data.family_id, data.user_id, data.role, data.invite_hash, nonce),
  ];
  const result = await env.DB.batch([
    env.DB.prepare(`UPDATE invitations SET consumed_at = ?, consumed_by = ?
      WHERE token_hash = ? AND token_hash IN (SELECT token_hash FROM available_invitations)
      AND NOT EXISTS (SELECT 1 FROM users WHERE username = ?)`)
      .bind(now, nonce, data.invite_hash, data.username),
    env.DB.prepare(`INSERT INTO users (id, username, password_verifier)
      SELECT ?, ?, ? WHERE ${used}`).bind(data.user_id, data.username, data.password_verifier, data.invite_hash, nonce),
    ...access,
    env.DB.prepare(`INSERT INTO totp_credentials (user_id, encrypted_secret, key_version, verified_at, last_accepted_step)
      SELECT ?, ?, '1', ?, ? WHERE ${used}`).bind(data.user_id, data.encrypted_secret, now, step, data.invite_hash, nonce),
    ...backups.map(backup => env.DB.prepare(`INSERT INTO recovery_codes (code_hash, user_id)
      SELECT ?, ? WHERE ${used}`).bind(backup.hash, data.user_id, data.invite_hash, nonce)),
    env.DB.prepare(`INSERT INTO sessions (token_hash, user_id, created_at, expires_at)
      SELECT ?, ?, ?, ? WHERE ${used}`).bind(await tokenHash(session), data.user_id, now, now + 12 * 60 * 60_000,
        data.invite_hash, nonce),
    env.DB.prepare(`DELETE FROM enrollments WHERE invite_hash = ? AND ${used}`)
      .bind(data.invite_hash, data.invite_hash, nonce),
  ]);
  if (result[0].meta.changes !== 1) return error("INVITATION_UNAVAILABLE", 409);
  const response = json({ username: data.username, backupCodes: backups.map(backup => backup.value) }, 201);
  setCookie(response, "__Host-finansas_session", session, 12 * 60 * 60);
  return response;
}
