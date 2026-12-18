import type { Database } from "./database.ts";
import { readJsonObject } from "./http.ts";
import { authenticatedUser } from "./identity/routes.ts";

const idPattern = /^[A-Za-z0-9_-]{1,128}$/;
const countries = /^[A-Z]{2}$/;

export async function bookLegalEntityHistoryRoute(request: Request, db: Database, headers: Headers): Promise<Response | undefined> {
  const url = new URL(request.url);
  const path = /^\/api\/v1\/books\/([A-Za-z0-9_-]{1,128})\/legal-entity-events$/.exec(url.pathname);
  if (!path) return;
  const json = (value: unknown, status = 200) => Response.json(value, { status, headers });
  const error = (code: string, status: number) => json({ code, requestId: headers.get("x-request-id") }, status);
  if (request.method !== "GET") return error("METHOD_NOT_ALLOWED", 405);
  const bookId = path[1];
  const familyId = url.searchParams.get("familyId") ?? "";
  const after = url.searchParams.get("after") ?? "";
  if (!idPattern.test(bookId) || !idPattern.test(familyId) || after.length > 160) return error("INVALID_INPUT", 400);
  const actor = await authenticatedUser(request, db);
  if (!actor) return error("AUTH_REQUIRED", 401);
  const access = await db.prepare(`SELECT 1 FROM books JOIN family_memberships member ON member.family_id = books.family_id
    WHERE books.family_id = ? AND books.id = ? AND books.kind = 'project'
      AND member.user_id = ? AND member.revoked_at IS NULL AND member.role IN ('owner','administrator')`)
    .bind(familyId, bookId, actor.id).first();
  if (!access) return error("NOT_FOUND", 404);

  let afterAt: number | null = null;
  let afterId: string | null = null;
  if (after) {
    const cursor = /^(\d{1,16}):([A-Za-z0-9_-]{1,128})$/.exec(after);
    if (!cursor) return error("INVALID_INPUT", 400);
    afterAt = Number(cursor[1]);
    afterId = cursor[2];
  }
  const { results } = await db.prepare(`SELECT event.id, event.actor_id AS actorId,
      actor.username AS actorUsername, event.occurred_at AS occurredAt, event.reason,
      event.old_legal_entity_id AS oldLegalEntityId, old_entity.name AS oldName,
      event.new_legal_entity_id AS newLegalEntityId, new_entity.name AS newName,
      CASE WHEN event.old_legal_entity_id IS NULL THEN 'assigned'
        WHEN event.new_legal_entity_id IS NULL THEN 'removed' ELSE 'changed' END AS action
    FROM book_legal_entity_events event
    LEFT JOIN users actor ON actor.id = event.actor_id
    LEFT JOIN legal_entities old_entity ON old_entity.family_id = event.family_id AND old_entity.id = event.old_legal_entity_id
    LEFT JOIN legal_entities new_entity ON new_entity.family_id = event.family_id AND new_entity.id = event.new_legal_entity_id
    WHERE event.family_id = ? AND event.book_id = ?
      AND (? IS NULL OR event.occurred_at < ? OR (event.occurred_at = ? AND event.id < ?))
    ORDER BY event.occurred_at DESC, event.id DESC LIMIT 101`)
    .bind(familyId, bookId, afterAt, afterAt, afterAt, afterId)
    .all<{ id: string; occurredAt: number }>();
  const page = results.slice(0, 100);
  const last = page.at(-1);
  return json({ events: page, nextCursor: results.length > 100 && last ? `${last.occurredAt}:${last.id}` : null });
}

export async function legalEntitiesRoute(request: Request, db: Database, headers: Headers): Promise<Response | undefined> {
  const url = new URL(request.url);
  const path = /^\/api\/v1\/families\/([A-Za-z0-9_-]{1,128})\/legal-entities(?:\/([A-Za-z0-9_-]{1,128})(?:\/(events))?)?$/.exec(url.pathname);
  if (!path) return;

  const [, familyId, entityId, events] = path;
  const json = (value: unknown, status = 200) => Response.json(value, { status, headers });
  const error = (code: string, status: number) => json({ code, requestId: headers.get("x-request-id") }, status);
  const actor = await authenticatedUser(request, db);
  if (!actor) return error("AUTH_REQUIRED", 401);
  if (request.method === "GET") {
    const after = url.searchParams.get("after") ?? "";
    if (after.length > 128) return error("INVALID_INPUT", 400);
    if (!idPattern.test(familyId) || (entityId && !idPattern.test(entityId))) return error("INVALID_INPUT", 400);
    const authorized = await db.prepare(`SELECT 1 FROM family_memberships
      WHERE family_id = ? AND user_id = ? AND revoked_at IS NULL AND role IN ('owner','administrator')`)
      .bind(familyId, actor.id).first();
    if (!authorized) return error("NOT_FOUND", 404);

    if (events && entityId) {
      const entity = await db.prepare(`SELECT 1 FROM legal_entities WHERE family_id = ? AND id = ?`)
        .bind(familyId, entityId).first();
      if (!entity) return error("NOT_FOUND", 404);
      let afterAt: number | null = null;
      let afterId: string | null = null;
      if (after) {
        const cursor = /^(\d{1,16}):([A-Za-z0-9_-]{1,128})$/.exec(after);
        if (!cursor) return error("INVALID_INPUT", 400);
        afterAt = Number(cursor[1]);
        afterId = cursor[2];
      }
      const { results } = await db.prepare(`SELECT event.id, event.action, event.actor_id AS actorId,
        actor.username AS actorUsername, event.occurred_at AS occurredAt, event.reason,
        event.previous_name AS previousName, event.previous_country AS previousCountry,
        event.previous_tax_identifier AS previousTaxIdentifier, event.name, event.country,
        event.tax_identifier AS taxIdentifier
        FROM legal_entity_events event LEFT JOIN users actor ON actor.id = event.actor_id
        WHERE event.family_id = ? AND event.legal_entity_id = ?
          AND (? IS NULL OR event.occurred_at < ? OR (event.occurred_at = ? AND event.id < ?))
        ORDER BY event.occurred_at DESC, event.id DESC LIMIT 101`)
        .bind(familyId, entityId, afterAt, afterAt, afterAt, afterId)
        .all<{ id: string; occurredAt: number }>();
      const page = results.slice(0, 100);
      const last = page.at(-1);
      return json({ events: page, nextCursor: results.length > 100 && last ? `${last.occurredAt}:${last.id}` : null });
    }
    if (entityId) return error("METHOD_NOT_ALLOWED", 405);
    const { results } = await db.prepare(`SELECT id, name, country, tax_identifier AS taxIdentifier,
      created_at AS createdAt, updated_at AS updatedAt, archived_at AS archivedAt
      FROM legal_entities WHERE family_id = ? AND id > ? ORDER BY id LIMIT 101`)
      .bind(familyId, after).all<{ id: string; archivedAt: number | null }>();
    const page = results.slice(0, 100);
    return json({ legalEntities: page, nextCursor: results.length > 100 ? page.at(-1)?.id : null });
  }

  if (request.headers.get("origin") !== url.origin) return error("ORIGIN_REQUIRED", 403);
  if (!idPattern.test(familyId) || (entityId && !idPattern.test(entityId))) return error("INVALID_INPUT", 400);
  if (request.method !== (entityId && !events ? "PATCH" : !entityId && !events ? "POST" : "METHOD_NOT_ALLOWED")) {
    return error("METHOD_NOT_ALLOWED", 405);
  }

  const input = await readJsonObject(request);
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const country = typeof input.country === "string" ? input.country.trim().toUpperCase() : "";
  const taxIdentifier = input.taxIdentifier === null || input.taxIdentifier === "" ? null :
    typeof input.taxIdentifier === "string" ? input.taxIdentifier.trim() : undefined;
  const hasArchive = typeof input.archived === "boolean";
  if (!name || name.length > 120 || !countries.test(country) || taxIdentifier === undefined ||
      (taxIdentifier !== null && (taxIdentifier.length === 0 || taxIdentifier.length > 64)) ||
      (input.archived !== undefined && !hasArchive) || (!entityId && hasArchive)) {
    return error("INVALID_INPUT", 400);
  }

  const now = Date.now();
  if (!entityId) {
    const id = crypto.randomUUID();
    try {
      const entity = await db.prepare(`INSERT INTO legal_entities
        (family_id, id, name, country, tax_identifier, created_at, created_by)
        SELECT family_id, ?, ?, ?, ?, ?, user_id FROM family_memberships
        WHERE family_id = ? AND user_id = ? AND revoked_at IS NULL AND role IN ('owner','administrator')
        RETURNING id, name, country, tax_identifier AS taxIdentifier, created_at AS createdAt,
          updated_at AS updatedAt, archived_at AS archivedAt`)
        .bind(id, name, country, taxIdentifier, now, familyId, actor.id)
        .first<{ id: string; name: string; country: string; taxIdentifier: string | null; createdAt: number; updatedAt: number | null }>();
      return entity ? json({ legalEntity: entity }, 201) : error("NOT_FOUND", 404);
    } catch (cause) {
      if (cause instanceof Error && /UNIQUE constraint failed: legal_entities\./.test(cause.message)) {
        return error("LEGAL_ENTITY_CONFLICT", 409);
      }
      throw cause;
    }
  }

  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  if (reason.length < 3 || reason.length > 500) return error("CHANGE_REASON_REQUIRED", 400);
  const archiveAt = input.archived === true ? now : null;

  const current = await db.prepare(`SELECT entity.id, entity.country, entity.tax_identifier AS taxIdentifier,
      EXISTS (SELECT 1 FROM books book WHERE book.family_id = entity.family_id AND book.legal_entity_id = entity.id
        AND (EXISTS (SELECT 1 FROM journal_entries entry WHERE entry.family_id = book.family_id AND entry.book_id = book.id)
          OR EXISTS (SELECT 1 FROM journal_transfers transfer WHERE transfer.family_id = book.family_id AND transfer.book_id = book.id)
          OR EXISTS (SELECT 1 FROM cash_closures closure WHERE closure.family_id = book.family_id AND closure.book_id = book.id)
          OR EXISTS (SELECT 1 FROM cashier_shift_closures closure WHERE closure.family_id = book.family_id AND closure.book_id = book.id)
          OR EXISTS (SELECT 1 FROM account_reconciliations reconciliation WHERE reconciliation.family_id = book.family_id AND reconciliation.book_id = book.id))) AS hasActivity
    FROM legal_entities entity JOIN family_memberships member ON member.family_id = entity.family_id
    WHERE entity.family_id = ? AND entity.id = ? AND member.user_id = ? AND member.revoked_at IS NULL
      AND member.role IN ('owner','administrator')`)
    .bind(familyId, entityId, actor.id)
    .first<{ id: string; country: string; taxIdentifier: string | null; hasActivity: number }>();
  if (!current) return error("NOT_FOUND", 404);
  const taxIdentityChanged = current.country !== country || current.taxIdentifier !== taxIdentifier;
  if (taxIdentityChanged && current.hasActivity) return error("LEGAL_ENTITY_HISTORY_LOCKED", 409);

  try {
    const entity = await db.prepare(`UPDATE legal_entities SET name = ?, country = ?, tax_identifier = ?,
      archived_at = CASE WHEN ? THEN ? ELSE archived_at END,
      updated_at = ?, updated_by = ?, last_change_reason = ?
      WHERE family_id = ? AND id = ? AND EXISTS (SELECT 1 FROM family_memberships member
        WHERE member.family_id = legal_entities.family_id AND member.user_id = ?
          AND member.revoked_at IS NULL AND member.role IN ('owner','administrator'))
        AND ((country = ? AND tax_identifier IS ?) OR NOT EXISTS (
          SELECT 1 FROM books book WHERE book.family_id = legal_entities.family_id AND book.legal_entity_id = legal_entities.id
            AND (EXISTS (SELECT 1 FROM journal_entries entry WHERE entry.family_id = book.family_id AND entry.book_id = book.id)
              OR EXISTS (SELECT 1 FROM journal_transfers transfer WHERE transfer.family_id = book.family_id AND transfer.book_id = book.id)
              OR EXISTS (SELECT 1 FROM cash_closures closure WHERE closure.family_id = book.family_id AND closure.book_id = book.id)
              OR EXISTS (SELECT 1 FROM cashier_shift_closures closure WHERE closure.family_id = book.family_id AND closure.book_id = book.id)
              OR EXISTS (SELECT 1 FROM account_reconciliations reconciliation WHERE reconciliation.family_id = book.family_id AND reconciliation.book_id = book.id))))
      RETURNING id, name, country, tax_identifier AS taxIdentifier, created_at AS createdAt, updated_at AS updatedAt,
        archived_at AS archivedAt`)
      .bind(name, country, taxIdentifier, Number(hasArchive), archiveAt, now, actor.id, reason, familyId, entityId, actor.id,
        current.country, current.taxIdentifier)
      .first<{ id: string; name: string; country: string; taxIdentifier: string | null; createdAt: number | null; updatedAt: number; archivedAt: number | null }>();
    return entity ? json({ legalEntity: entity }) : error("LEGAL_ENTITY_HISTORY_LOCKED", 409);
  } catch (cause) {
    if (cause instanceof Error && /UNIQUE constraint failed: legal_entities\./.test(cause.message)) {
      return error("LEGAL_ENTITY_CONFLICT", 409);
    }
    throw cause;
  }
}
