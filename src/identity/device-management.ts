import {canBlockDevice,listDevices} from "./device-list.ts";
import type { Database } from "../database.ts";
import { readJsonObject } from "../http.ts";
import { authenticatedSessionHash, authenticatedUser } from "./routes.ts";
import { randomToken, tokenHash } from "./crypto.ts";

export async function deviceManagement(request: Request, db: Database, headers: Headers): Promise<Response | undefined> {
  const url = new URL(request.url);
  const path = /^\/api\/v1\/device-management(?:\/([a-f0-9-]{32,36}))?$/.exec(url.pathname);
  if (!path) return;
  const json = (value: unknown, status = 200) => Response.json(value, { status, headers });
  const error = (code: string, status: number) => json({ code, requestId: headers.get("x-request-id") }, status);
  const actor = await authenticatedUser(request, db);
  if (!actor) return error("AUTH_REQUIRED", 401);
  const familyId = url.searchParams.get("familyId") ?? "";
  if (!familyId || familyId.length > 128) return error("INVALID_INPUT", 400);

  const session=await authenticatedSessionHash(request);
  if (request.method === "GET" && !path[1]) {
    const views=url.searchParams.getAll("view");
    if(views.length>1 || views[0]==="" || url.searchParams.getAll("familyId").length!==1)return error("INVALID_INPUT",400);
    const page=await listDevices(db,session,actor.id,url.searchParams.get("after")??"",familyId,views[0]);
    return page?json(page):error("INVALID_INPUT",400);
  }
  if (request.headers.get("origin") !== url.origin) return error("ORIGIN_REQUIRED", 403);
  if (request.method === "DELETE" && path[1]) {
    const result = await db.prepare(`UPDATE trusted_devices SET revoked_at = ? WHERE public_id = ?
      AND revoked_at IS NULL AND ${canBlockDevice}
      AND EXISTS(SELECT 1 FROM sessions WHERE token_hash=? AND user_id=? AND revoked_at IS NULL AND expires_at>unixepoch('subsec')*1000)
      AND EXISTS (SELECT 1 FROM device_supervisors scope WHERE scope.target_id = trusted_devices.user_id
      AND scope.owner_id = ? AND scope.family_id = ?) RETURNING public_id`).bind(Date.now(), path[1], session, actor.id, actor.id, familyId).first();
    return result ? json({ status: "revoked" }) : error("NOT_FOUND", 404);
  }
  if (request.method !== "POST" || path[1]) return error("METHOD_NOT_ALLOWED", 405);

  const { username } = await readJsonObject(request);
  if (typeof username !== "string" || !/^[a-z0-9_.-]{3,48}$/.test(username.trim().toLowerCase())) {
    return error("INVALID_INPUT", 400);
  }
  const token = randomToken();
  const expiresAt = Date.now() + 24 * 60 * 60_000;
  const result = await db.prepare(`INSERT INTO recovery_codes (code_hash, user_id, issued_by, family_id, expires_at)
    SELECT ?, users.id, scope.owner_id, scope.family_id, ? FROM users JOIN device_supervisors scope ON scope.target_id = users.id
    WHERE users.username = ? AND users.disabled_at IS NULL AND scope.owner_id = ? AND scope.family_id = ?
      AND EXISTS(SELECT 1 FROM sessions WHERE token_hash=? AND user_id=? AND revoked_at IS NULL AND expires_at>unixepoch('subsec')*1000)
      AND NOT EXISTS (SELECT 1 FROM available_recovery_codes existing WHERE existing.user_id = users.id
        AND existing.issued_by = scope.owner_id AND existing.family_id = scope.family_id)`)
    .bind(await tokenHash(token), expiresAt, username.trim().toLowerCase(), actor.id, familyId, session, actor.id).run();
  return result.meta.changes === 1 ? json({ path: "/#device-recovery=" + token, expiresAt }, 201)
    : error("RECOVERY_LINK_UNAVAILABLE", 422);
}
