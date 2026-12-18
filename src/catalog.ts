import type { Database } from "./database.ts";
import { readJsonObject } from "./http.ts";
import { authenticatedUser } from "./identity/routes.ts";

const ids = /^[A-Za-z0-9_-]{1,128}$/;

export async function catalogRoute(request: Request, db: Database, headers: Headers): Promise<Response | undefined> {
  const url = new URL(request.url);
  const path = /^\/api\/v1\/books\/([A-Za-z0-9_-]{1,128})(?:\/(accounts)(?:\/([A-Za-z0-9_-]{1,128}))?)?$/.exec(url.pathname);
  if (!path || request.method === "GET") return;
  const [, bookId, accounts, accountId] = path;
  const json = (value: unknown, status = 200) => Response.json(value, { status, headers });
  const error = (code: string, status: number) => json({ code, requestId: headers.get("x-request-id") }, status);
  if (request.method !== (accounts && !accountId ? "POST" : "PATCH")) return error("METHOD_NOT_ALLOWED", 405);
  if (request.headers.get("origin") !== url.origin) return error("ORIGIN_REQUIRED", 403);
  const actor = await authenticatedUser(request, db);
  if (!actor) return error("AUTH_REQUIRED", 401);
  const family = url.searchParams.get("familyId") ?? "";
  if (!ids.test(family)) return error("INVALID_INPUT", 400);

  const input = await readJsonObject(request);
  const name = typeof input.name === "string" ? input.name.trim() : null;
  const hasArchive = typeof input.archived === "boolean";
  const archive = input.archived === true ? Date.now() : null;
  if ((name !== null && (name.length === 0 || name.length > 120)) ||
      (input.name !== undefined && name === null) ||
      (input.archived !== undefined && !hasArchive)) return error("INVALID_INPUT", 400);

  if (accounts && !accountId) {
    const { kind } = input;
    if (!name || (kind !== "cash" && kind !== "income" && kind !== "expense")) return error("INVALID_INPUT", 400);
    const id = crypto.randomUUID();
    const account = await db.prepare(`INSERT INTO ledger_accounts (family_id, book_id, id, name, kind)
      SELECT books.family_id, books.id, ?, ?, ? FROM books
      JOIN family_memberships actor ON actor.family_id = books.family_id
      WHERE books.family_id = ? AND books.id = ? AND books.archived_at IS NULL
        AND actor.user_id = ? AND actor.revoked_at IS NULL AND actor.role IN ('owner','administrator')
      RETURNING id, name, kind`).bind(id, name, kind, family, bookId, actor.id).first();
    return account ? json({ account }, 201) : error("NOT_FOUND", 404);
  }

  if (name === null && !hasArchive) return error("INVALID_INPUT", 400);

  if (accountId) {
    const account = await db.prepare(`UPDATE ledger_accounts SET name = COALESCE(?, name),
      archived_at = CASE WHEN ? THEN ? ELSE archived_at END
      WHERE family_id = ? AND book_id = ? AND id = ?
      AND EXISTS (SELECT 1 FROM books JOIN family_memberships actor ON actor.family_id = books.family_id
        WHERE books.family_id = ledger_accounts.family_id AND books.id = ledger_accounts.book_id
          AND books.archived_at IS NULL
          AND actor.user_id = ? AND actor.revoked_at IS NULL AND actor.role IN ('owner','administrator'))
      RETURNING id, name, kind, archived_at AS archivedAt`)
      .bind(name, Number(hasArchive), archive, family, bookId, accountId, actor.id).first();
    return account ? json({ account }) : error("NOT_FOUND", 404);
  }

  const book = await db.prepare(`UPDATE books SET name = COALESCE(?, name),
    archived_at = CASE WHEN ? THEN ? ELSE archived_at END
    WHERE family_id = ? AND id = ? AND kind = 'project'
    AND EXISTS (SELECT 1 FROM family_memberships actor WHERE actor.family_id = books.family_id
      AND actor.user_id = ? AND actor.revoked_at IS NULL AND actor.role IN ('owner','administrator'))
    RETURNING id, name, archived_at AS archivedAt`)
    .bind(name, Number(hasArchive), archive === null ? null : new Date(archive).toISOString(), family, bookId, actor.id).first();
  return book ? json({ book }) : error("NOT_FOUND", 404);
}
