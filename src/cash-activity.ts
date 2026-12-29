import {pendingVisits} from "./visit-adjustments.ts";
import {deskEvents} from "./desk-events.ts";
import type { Database } from "./database.ts";
import { readJsonObject } from "./http.ts";
import { authenticatedUser } from "./identity/routes.ts";

export async function cashActivityRoute(request: Request, db: Database, headers: Headers) {
  const url = new URL(request.url);
  const match = /^\/api\/v1\/books\/([\w-]{1,128})\/cash-activity$/.exec(url.pathname);
  if (!match) return;
  const bookId = match[1];
  const json = (value: unknown, status = 200) => Response.json(value, { status, headers });
  const error = (code: string, status: number) => json({ code, requestId: headers.get("x-request-id") }, status);
  const actor = await authenticatedUser(request, db);
  if (!actor) return error("AUTH_REQUIRED", 401);
  const familyId = url.searchParams.get("familyId") ?? "";
  if(url.searchParams.get("mode")==="tickets" && /^[\w-]{1,128}$/.test(familyId))
    return pendingVisits(request,db,headers,familyId,bookId,actor.id);
  const accountId = url.searchParams.get("accountId") ?? "";
  const date = url.searchParams.get("date") ?? "";
  const stamp = Date.parse(date);
  if (![familyId, accountId].every(id => /^[\w-]{1,128}$/.test(id)) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(stamp) ||
      new Date(stamp).toISOString().slice(0, 10) !== date) return error("INVALID_INPUT", 400);

  const scope = `SELECT b.time_zone AS timeZone FROM books b JOIN ledger_accounts a
    ON a.family_id = b.family_id AND a.book_id = b.id
    WHERE b.family_id = ? AND b.id = ? AND a.id = ? AND a.kind = 'cash'
      AND b.archived_at IS NULL AND a.archived_at IS NULL AND (
        EXISTS (SELECT 1 FROM family_memberships m WHERE m.family_id = b.family_id
          AND m.user_id = ? AND m.revoked_at IS NULL AND m.role IN ('owner','administrator'))
        OR EXISTS (SELECT 1 FROM cashier_grants g JOIN cashier_accounts s
          ON s.grant_id = g.id AND s.family_id = g.family_id AND s.book_id = g.book_id
          WHERE g.family_id = b.family_id AND g.book_id = b.id AND g.user_id = ?
            AND g.revoked_at IS NULL AND s.account_id = a.id))`;
  const args = [familyId, bookId, accountId, actor.id, actor.id];
  const key = [familyId, bookId, accountId, date];
  const where = "family_id = ? AND book_id = ? AND account_id = ? AND effective_date = ?";
  const book = await db.prepare(scope).bind(...args).first<{timeZone: string}>();
  if (!book) return error("NOT_FOUND", 404);
  const mode=url.searchParams.get("mode");
  if (mode) return deskEvents(request,db,headers,mode,key,actor.id,book.timeZone);
  if (request.method === "GET") {
    const { results } = await db.prepare(`SELECT revision, attention_count AS count, detail, reason,
      actor_id AS actorId, recorded_at AS recordedAt FROM cash_activity WHERE ${where}
      ORDER BY revision DESC LIMIT 20`).bind(...key).all();
    return json({ revisions: results });
  }
  if (request.method !== "POST") return error("METHOD_NOT_ALLOWED", 405);
  if (request.headers.get("origin") !== url.origin) return error("ORIGIN_REQUIRED", 403);
  const { count, revision, detail, reason } = await readJsonObject(request);
  if (typeof count !== "number" || !Number.isInteger(count) || count < 0 || count > 9999 ||
      typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 0 ||
      typeof detail !== "string" || detail.length > 240 || typeof reason !== "string" ||
      reason.length > 240) return error("INVALID_INPUT", 400);
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en", { timeZone: book.timeZone,
    year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const part = (type: string) => parts.find(item => item.type === type)?.value;
  const today = [part("year"), part("month"), part("day")].join("-");
  if (date > today) return error("FUTURE_ENTRY", 422);
  if ((revision > 0 || date < today) && !reason.trim()) return error("LATE_REASON_REQUIRED", 422);
  const saved = await db.prepare(`INSERT INTO cash_activity
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (${scope})
    AND ? = (SELECT COALESCE(MAX(revision), 0) FROM cash_activity WHERE ${where})
    RETURNING revision`).bind(...key, revision + 1, count, detail.trim(), reason.trim(), actor.id,
      now.getTime(), ...args, revision, ...key).first();
  return saved ? json(saved, 201) : error("CASH_ACTIVITY_CONFLICT", 409);
}
