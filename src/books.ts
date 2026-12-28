import type { Database } from "./database.ts";
import { readJsonObject } from "./http.ts";
import {tokenHash} from "./identity/crypto.ts";
import { authenticatedUser, authenticatedSessionHash } from "./identity/routes.ts";
import { currencyInfo } from "./currency.ts";

export async function booksRoute(request: Request, db: Database, headers: Headers): Promise<Response | undefined> {
  const url = new URL(request.url);
  if (url.pathname !== "/api/v1/books") return;

  const json = (value: unknown, status = 200) => Response.json(value, { status, headers });
  const error = (code: string, status: number) => json({ code, requestId: headers.get("x-request-id") }, status);
  const user = await authenticatedUser(request, db);
  if (!user) return error("AUTH_REQUIRED", 401);

  if (request.method === "GET") {
    const after = url.searchParams.get("after") ?? "";
    if (after.length > 257) return error("INVALID_INPUT", 400);
    if (url.searchParams.get("archived") === "true") {
      const familyId = url.searchParams.get("familyId") ?? "";
      if (!/^[A-Za-z0-9_-]{1,128}$/.test(familyId)) return error("INVALID_INPUT", 400);
      const membership = await db.prepare(`SELECT 1 FROM family_memberships
        WHERE family_id = ? AND user_id = ? AND revoked_at IS NULL AND role IN ('owner','administrator')`)
        .bind(familyId, user.id).first();
      if (!membership) return error("NOT_FOUND", 404);
      const { results } = await db.prepare(`SELECT b.family_id AS familyId, b.id, b.name, b.currency,
          b.archived_at AS archivedAt
        FROM books b JOIN family_memberships m ON m.family_id = b.family_id
        WHERE b.family_id = ? AND m.user_id = ? AND m.revoked_at IS NULL AND m.role IN ('owner','administrator')
          AND b.kind = 'project' AND b.archived_at IS NOT NULL AND b.id > ?
        ORDER BY b.id LIMIT 51`).bind(familyId, user.id, after).all<{ id: string }>();
      const books = results.slice(0, 50);
      return json({ books, nextCursor: results.length > 50 ? books.at(-1)?.id : null });
    }
    const { results } = await db.prepare(`WITH accessible AS (
      SELECT books.family_id, books.id, books.name, books.kind, members.role, books.currency, books.time_zone,
        CASE WHEN members.role IN ('owner','administrator') THEN books.legal_entity_id ELSE NULL END AS legal_entity_id, NULL AS permission
      FROM family_memberships AS members JOIN books ON members.family_id = books.family_id
      WHERE members.user_id = ? AND members.revoked_at IS NULL AND books.archived_at IS NULL
      UNION ALL
      SELECT books.family_id, books.id, books.name, books.kind, 'cashier', books.currency, books.time_zone, NULL AS legal_entity_id, grant.id AS permission
      FROM cashier_grants AS grant JOIN books ON grant.family_id = books.family_id AND grant.book_id = books.id
      WHERE grant.user_id = ? AND grant.revoked_at IS NULL AND books.archived_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM family_memberships members WHERE members.family_id = books.family_id
          AND members.user_id = grant.user_id AND members.revoked_at IS NULL)
      UNION ALL
      SELECT b.family_id,b.id,b.name,b.kind,'supervisor',b.currency,b.time_zone,NULL,g.grant_id
      FROM (SELECT DISTINCT family_id,book_id,grant_id FROM active_supervisor_accounts WHERE user_id=?) g
      JOIN books b ON b.family_id=g.family_id AND b.id=g.book_id
    )
    SELECT family_id AS familyId, id, name, kind, role, currency, time_zone AS timeZone,
      legal_entity_id AS legalEntityId, permission,
      CASE WHEN role NOT IN ('cashier','supervisor') THEN (SELECT name FROM families WHERE id=accessible.family_id) END AS familyName,
      CASE WHEN role='supervisor' THEN (
        SELECT json_group_array(json_object('id',a.id,'name',a.name) ORDER BY a.name,a.id)
        FROM active_supervisor_accounts scope JOIN ledger_accounts a ON a.family_id=scope.family_id
          AND a.book_id=scope.book_id AND a.id=scope.account_id
        WHERE scope.grant_id=accessible.permission AND scope.user_id=?
      ) END AS supervision,
      family_id || ':' || id AS cursor
      FROM accessible WHERE family_id || ':' || id > ? ORDER BY family_id || ':' || id LIMIT 51`).bind(user.id, user.id, user.id, user.id, after)
      .all<{ cursor:string; supervision:string|null; permission:string|null; role:string; id:string; name:string }>();
    const page = results.slice(0, 50);
    // A revised cashier grant may retain exactly the same book, role and account count.
    // Emit opaque in-memory validators only to clients asking to recheck access.
    if(request.headers.get("x-finansas-access")==="1"){
      const session=await authenticatedSessionHash(request);
      headers.set("x-finansas-session-view",await tokenHash("view:session:"+session));
      headers.set("x-finansas-scope-view",await tokenHash(JSON.stringify(
        page.map(row=>[row.cursor,row.role,row.permission,row.supervision]))));
    }
    return json({
      books: page.map(({ cursor: _, permission, supervision, ...book }) => supervision ?
        {...book,supervision:{grantId:permission,accounts:JSON.parse(supervision)}} : book),
      nextCursor: results.length > 50 ? page.at(-1)?.cursor : null,
    });
  }

  if (request.method !== "POST") return error("METHOD_NOT_ALLOWED", 405);
  if (request.headers.get("origin") !== url.origin) return error("ORIGIN_REQUIRED", 403);
  const input = await readJsonObject(request);
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const legalEntityId = input.legalEntityId === null || input.legalEntityId === undefined || input.legalEntityId === "" ? null :
    typeof input.legalEntityId === "string" ? input.legalEntityId : undefined;
  if (!name || name.length > 120 || typeof input.familyId !== "string" || input.familyId.length > 128 ||
      typeof input.currency !== "string" || !currencyInfo(input.currency) ||
      typeof input.timeZone !== "string" || input.timeZone.length > 80 ||
      legalEntityId === undefined || (legalEntityId !== null && !/^[A-Za-z0-9_-]{1,128}$/.test(legalEntityId))) return error("INVALID_INPUT", 400);

  try {
    new Intl.DateTimeFormat("en", { timeZone: input.timeZone });
  } catch {
    return error("INVALID_INPUT", 400);
  }

  const id = crypto.randomUUID();
  const created = await db.prepare(`INSERT INTO books
      (family_id, id, legal_entity_id, kind, name, currency, time_zone, created_by, legal_entity_changed_at, legal_entity_change_reason)
    SELECT member.family_id, ?, ?, 'project', ?, ?, ?, member.user_id, ?,
      CASE WHEN ? IS NULL THEN NULL ELSE 'Proyecto creado con titular asignado.' END
    FROM family_memberships member LEFT JOIN legal_entities entity
      ON entity.family_id = member.family_id AND entity.id = ? AND entity.archived_at IS NULL
    WHERE member.family_id = ? AND member.user_id = ? AND member.revoked_at IS NULL
      AND member.role IN ('owner', 'administrator') AND (? IS NULL OR entity.id IS NOT NULL)
    RETURNING family_id AS familyId, id, legal_entity_id AS legalEntityId, name, kind, currency, time_zone AS timeZone`)
    .bind(id, legalEntityId, name, input.currency, input.timeZone, Date.now(), legalEntityId,
      legalEntityId, input.familyId, user.id, legalEntityId)
    .first<{ familyId: string; id: string; legalEntityId: string | null; name: string; kind: string; currency: string; timeZone: string }>();
  if (!created) return error("NOT_FOUND", 404);
  return json({ book: created }, 201);
}
