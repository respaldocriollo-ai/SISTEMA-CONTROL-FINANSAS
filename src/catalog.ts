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
  const hasLegalEntity = Object.hasOwn(input, "legalEntityId");
  const legalEntityId = input.legalEntityId === null || input.legalEntityId === "" ? null :
    typeof input.legalEntityId === "string" ? input.legalEntityId : undefined;
  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  const archive = input.archived === true ? Date.now() : null;
  if ((name !== null && (name.length === 0 || name.length > 120)) ||
      (input.name !== undefined && name === null) ||
      (input.archived !== undefined && !hasArchive) ||
      (hasLegalEntity && (legalEntityId === undefined || (legalEntityId !== null && !ids.test(legalEntityId))))) {
    return error("INVALID_INPUT", 400);
  }
  const targetLegalEntityId: string | null = legalEntityId ?? null;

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

  if (name === null && !hasArchive && !hasLegalEntity) return error("INVALID_INPUT", 400);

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

  if (input.archived === false && name === null && !hasLegalEntity) {
    const book = await db.prepare(`UPDATE books SET archived_at = NULL
      WHERE family_id = ? AND id = ? AND kind = 'project'
        AND EXISTS (SELECT 1 FROM family_memberships m WHERE m.family_id = books.family_id
          AND m.user_id = ? AND m.revoked_at IS NULL AND m.role IN ('owner','administrator'))
      RETURNING id, name, legal_entity_id AS legalEntityId, archived_at AS archivedAt`)
      .bind(family, bookId, actor.id).first();
    return book ? json({ book }) : error("NOT_FOUND", 404);
  }

  const current = await db.prepare(`SELECT books.legal_entity_id AS legalEntityId,
      EXISTS (SELECT 1 FROM journal_entries entry WHERE entry.family_id = books.family_id AND entry.book_id = books.id)
      OR EXISTS (SELECT 1 FROM journal_transfers transfer WHERE transfer.family_id = books.family_id AND transfer.book_id = books.id)
      OR EXISTS (SELECT 1 FROM cash_closures closure WHERE closure.family_id = books.family_id AND closure.book_id = books.id)
      OR EXISTS (SELECT 1 FROM cashier_shift_closures closure WHERE closure.family_id = books.family_id AND closure.book_id = books.id)
      OR EXISTS (SELECT 1 FROM account_reconciliations reconciliation WHERE reconciliation.family_id = books.family_id AND reconciliation.book_id = books.id) AS hasActivity
    FROM books JOIN family_memberships actor ON actor.family_id = books.family_id
    WHERE books.family_id = ? AND books.id = ? AND books.kind = 'project' AND books.archived_at IS NULL
      AND actor.user_id = ? AND actor.revoked_at IS NULL AND actor.role IN ('owner','administrator')`)
    .bind(family, bookId, actor.id).first<{ legalEntityId: string | null; hasActivity: number }>();
  if (!current) return error("NOT_FOUND", 404);
  const changesEntity = hasLegalEntity && current.legalEntityId !== targetLegalEntityId;
  if (changesEntity && reason.length < 3) return error("CHANGE_REASON_REQUIRED", 400);
  if (changesEntity && current.hasActivity) return error("PROJECT_ENTITY_HISTORY_LOCKED", 409);
  if (hasLegalEntity && targetLegalEntityId !== null) {
    const entity = await db.prepare("SELECT 1 FROM legal_entities WHERE family_id = ? AND id = ?")
      .bind(family, targetLegalEntityId).first();
    if (!entity) return error("NOT_FOUND", 404);
  }

  const book = await db.prepare(`UPDATE books SET name = COALESCE(?, name),
    archived_at = CASE WHEN ? THEN ? ELSE archived_at END,
    legal_entity_id = CASE WHEN ? THEN ? ELSE legal_entity_id END,
    legal_entity_changed_at = CASE WHEN ? THEN ? ELSE legal_entity_changed_at END,
    legal_entity_changed_by = CASE WHEN ? THEN ? ELSE legal_entity_changed_by END,
    legal_entity_change_reason = CASE WHEN ? THEN ? ELSE legal_entity_change_reason END
    WHERE family_id = ? AND id = ? AND kind = 'project' AND archived_at IS NULL
      AND EXISTS (SELECT 1 FROM family_memberships actor WHERE actor.family_id = books.family_id
        AND actor.user_id = ? AND actor.revoked_at IS NULL AND actor.role IN ('owner','administrator'))
      AND (? = 0 OR ? IS NULL OR EXISTS (SELECT 1 FROM legal_entities entity
        WHERE entity.family_id = books.family_id AND entity.id = ? AND entity.archived_at IS NULL))
      AND (? = 0 OR (books.legal_entity_id IS ? AND NOT EXISTS (
        SELECT 1 FROM journal_entries entry WHERE entry.family_id = books.family_id AND entry.book_id = books.id
        UNION ALL
        SELECT 1 FROM journal_transfers transfer WHERE transfer.family_id = books.family_id AND transfer.book_id = books.id
        UNION ALL
        SELECT 1 FROM cash_closures closure WHERE closure.family_id = books.family_id AND closure.book_id = books.id
        UNION ALL
        SELECT 1 FROM cashier_shift_closures closure WHERE closure.family_id = books.family_id AND closure.book_id = books.id
        UNION ALL
        SELECT 1 FROM account_reconciliations reconciliation WHERE reconciliation.family_id = books.family_id AND reconciliation.book_id = books.id)))
    RETURNING id, name, legal_entity_id AS legalEntityId, archived_at AS archivedAt`)
    .bind(name, Number(hasArchive), archive === null ? null : new Date(archive).toISOString(),
      Number(hasLegalEntity), targetLegalEntityId,
      Number(changesEntity), Date.now(), Number(changesEntity), actor.id, Number(changesEntity), reason,
      family, bookId, actor.id,
      Number(hasLegalEntity), targetLegalEntityId, targetLegalEntityId,
      Number(changesEntity), current.legalEntityId).first();
  return book ? json({ book }) : changesEntity ? error("PROJECT_ENTITY_HISTORY_LOCKED", 409) : error("NOT_FOUND", 404);
}
