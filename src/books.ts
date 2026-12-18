import type { Database } from "./database.ts";
import { readJsonObject } from "./http.ts";
import { authenticatedUser } from "./identity/routes.ts";

export async function booksRoute(request: Request, db: Database, headers: Headers): Promise<Response | undefined> {
  const url = new URL(request.url);
  if (url.pathname !== "/api/v1/books") return;

  const json = (value: unknown, status = 200) => Response.json(value, { status, headers });
  const error = (code: string, status: number) => json({ code, requestId: headers.get("x-request-id") }, status);
  const user = await authenticatedUser(request, db);
  if (!user) return error("AUTH_REQUIRED", 401);

  if (request.method === "GET") {
    const after = url.searchParams.get("after") ?? "";
    if (after.length > 256) return error("INVALID_INPUT", 400);
    const { results } = await db.prepare(`SELECT books.family_id AS familyId, books.id, books.name,
      books.kind, books.currency, books.time_zone AS timeZone, books.family_id || ':' || books.id AS cursor
      FROM family_memberships AS members JOIN books ON members.family_id = books.family_id
      WHERE members.user_id = ? AND members.revoked_at IS NULL AND books.archived_at IS NULL
      AND books.family_id || ':' || books.id > ?
      ORDER BY books.family_id || ':' || books.id LIMIT 51`).bind(user.id, after)
      .all<{ cursor: string; id: string; name: string }>();
    const page = results.slice(0, 50);
    return json({
      books: page.map(({ cursor: _, ...book }) => book),
      nextCursor: results.length > 50 ? page.at(-1)?.cursor : null,
    });
  }

  if (request.method !== "POST") return error("METHOD_NOT_ALLOWED", 405);
  if (request.headers.get("origin") !== url.origin) return error("ORIGIN_REQUIRED", 403);
  const input = await readJsonObject(request);
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name || name.length > 120 || typeof input.familyId !== "string" || input.familyId.length > 128 ||
      typeof input.currency !== "string" || !/^[A-Z]{3}$/.test(input.currency) ||
      typeof input.timeZone !== "string" || input.timeZone.length > 80) return error("INVALID_INPUT", 400);

  try {
    new Intl.DateTimeFormat("en", { timeZone: input.timeZone });
  } catch {
    return error("INVALID_INPUT", 400);
  }

  const id = crypto.randomUUID();
  const added = await db.prepare(`INSERT INTO books (family_id, id, kind, name, currency, time_zone)
    SELECT family_id, ?, 'project', ?, ?, ? FROM family_memberships
    WHERE family_id = ? AND user_id = ? AND revoked_at IS NULL AND role IN ('owner', 'administrator')`)
    .bind(id, name, input.currency, input.timeZone, input.familyId, user.id).run();
  if (added.meta.changes !== 1) return error("NOT_FOUND", 404);
  return json({ book: { id, familyId: input.familyId, name, kind: "project", currency: input.currency,
    timeZone: input.timeZone } }, 201);
}
