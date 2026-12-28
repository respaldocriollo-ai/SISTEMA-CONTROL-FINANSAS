import type { Database } from "./database.ts";
import { readJsonObject } from "./http.ts";
import { authenticatedUser, authenticatedSessionHash } from "./identity/routes.ts";

const idPattern = /^[a-zA-Z0-9_-]{1,128}$/;

export async function cashiersRoute(request: Request, db: Database, headers: Headers): Promise<Response | undefined> {
  const url = new URL(request.url);
  const path = /^\/api\/v1\/books\/([a-zA-Z0-9_-]{1,128})\/cashiers(?:\/([a-zA-Z0-9_-]{1,128}))?$/.exec(url.pathname);
  if (!path) return;
  const [, bookId, grantId] = path;
  const json = (value: unknown, status = 200) => Response.json(value, { status, headers });
  const error = (code: string, status: number) => json({ code, requestId: headers.get("x-request-id") }, status);

  const user = await authenticatedUser(request, db);
  if (!user) return error("AUTH_REQUIRED", 401);
  const familyId = url.searchParams.get("familyId") ?? "";
  if (!idPattern.test(familyId)) return error("INVALID_INPUT", 400);
  const list = request.method==="GET" && !grantId;
  const edit = grantId && request.method==="PUT";
  if (!list && !edit && request.method !== (grantId ? "DELETE" : "POST")) return error("METHOD_NOT_ALLOWED", 405);
  if (!list && request.headers.get("origin") !== url.origin) return error("ORIGIN_REQUIRED", 403);

  const manager = await db.prepare(`SELECT 1 FROM books JOIN family_memberships ON books.family_id = family_memberships.family_id
    WHERE books.family_id = ? AND books.id = ? AND books.archived_at IS NULL AND books.kind = 'project'
    AND user_id = ? AND role IN ('owner','administrator') AND revoked_at IS NULL`).bind(familyId, bookId, user.id).first();
  if (!manager) return error("NOT_FOUND", 404);

  if (url.searchParams.has("history")) {
    if (!list || url.searchParams.get("history")!=="1") return error("INVALID_INPUT",400);
    const after=url.searchParams.get("after")??"";
    if (after && !/^[a-f0-9]{16}\.[a-zA-Z0-9_-]{1,128}$/.test(after)) return error("INVALID_INPUT",400);
    const time=after?parseInt(after.slice(0,16),16):Number.MAX_SAFE_INTEGER;
    if (!Number.isSafeInteger(time)) return error("INVALID_INPUT",400);
    const {results}=await db.prepare(`SELECT h.new_grant_id AS cursor,h.recorded_at AS changedAt,
        s.manager AS changedBy,s.employee AS username,s.previous_accounts AS previous,s.new_accounts AS current
      FROM cashier_scope_changes h JOIN cashier_scope_snapshots s ON s.change_id=h.new_grant_id
      WHERE h.family_id=? AND h.book_id=? AND (h.recorded_at,h.new_grant_id)<(?,?)
        AND EXISTS (SELECT 1 FROM family_memberships m JOIN users u ON u.id=m.user_id
          WHERE m.family_id=h.family_id AND m.user_id=? AND m.revoked_at IS NULL AND u.disabled_at IS NULL
            AND m.role IN ('owner','administrator'))
      ORDER BY h.recorded_at DESC,h.new_grant_id DESC LIMIT 11`)
      .bind(familyId,bookId,time,after.slice(17),user.id)
      .all<{cursor:string;changedAt:number;changedBy:string;username:string;previous:string;current:string}>();
    return json({
      changes:results.slice(0,10).map(({username,changedAt,changedBy,previous,current})=>({
        username,changedAt,changedBy,before:JSON.parse(previous),after:JSON.parse(current)
      })),
      nextCursor:results.length>10?results[9].changedAt.toString(16).padStart(16,"0")+"."+results[9].cursor:null,
    });
  }

  if (list) {
    const after = url.searchParams.get("after") ?? "";
    if (after && !idPattern.test(after)) return error("INVALID_INPUT",400);
    const {results} = await db.prepare(`SELECT g.id,u.username,g.created_at AS createdAt,
      (SELECT json_group_array(json_object('id',l.id,'name',l.name,'kind',l.kind,'archivedAt',l.archived_at))
        FROM cashier_accounts a JOIN ledger_accounts l ON l.family_id=a.family_id AND l.book_id=a.book_id
        AND l.id=a.account_id WHERE a.grant_id=g.id AND a.family_id=g.family_id AND a.book_id=g.book_id) AS scope
      FROM cashier_grants g JOIN users u ON u.id=g.user_id
      WHERE g.family_id=? AND g.book_id=? AND g.revoked_at IS NULL AND g.id>?
      ORDER BY g.id LIMIT 26`).bind(familyId,bookId,after)
      .all<{id:string;username:string;createdAt:number;scope:string}>();
    const rows = results.slice(0,25);
    return json({grants:rows.map(({scope,...grant})=>({...grant,accounts:JSON.parse(scope)})),
      nextCursor:results.length>25 ? rows.at(-1)?.id : null});
  }

  if (edit) {
    const input=await readJsonObject(request,8192);
    const ids=input.accountIds;
    if (Object.keys(input).length!==1 || !Array.isArray(ids) || ids.length<2 || ids.length>20 ||
        !ids.every(v=>typeof v==="string" && idPattern.test(v)) || new Set(ids).size!==ids.length) {
      return error("INVALID_INPUT",400);
    }
    // A grant ID is a compare-and-swap token. A stale editor cannot target the replacement.
    try {
      const updated=await db.prepare(`INSERT INTO cashier_scope_changes
          (new_grant_id,previous_grant_id,family_id,book_id,changed_by,recorded_at,account_ids)
        SELECT ?,g.id,g.family_id,g.book_id,s.user_id,CAST(unixepoch('subsec')*1000 AS INTEGER),?
        FROM cashier_grants g JOIN sessions s ON s.token_hash=? AND s.user_id=?
          AND s.revoked_at IS NULL AND s.expires_at>unixepoch('subsec')*1000
        WHERE g.id=? AND g.family_id=? AND g.book_id=? AND g.revoked_at IS NULL
        RETURNING new_grant_id AS id,recorded_at AS createdAt`)
        .bind(crypto.randomUUID(),JSON.stringify(ids),await authenticatedSessionHash(request),user.id,
          grantId,familyId,bookId).first<{id:string;createdAt:number}>();
      return updated ? json({grant:{...updated,bookId,accountIds:ids}}) : error("CASHIER_GRANT_CHANGED",409);
    } catch (reason) {
      if (reason instanceof Error) {
        if (reason.message.includes("CASHIER_GRANT_CHANGED")) return error("CASHIER_GRANT_CHANGED",409);
        if (reason.message.includes("CASHIER_SCOPE_UNCHANGED")) return error("CASHIER_SCOPE_UNCHANGED",422);
        if (reason.message.includes("CASHIER_SCOPE_INVALID")) return error("CASHIER_SCOPE_INVALID",422);
      }
      throw reason;
    }
  }
  const now = Date.now();
  if (grantId) {
    // Retiring the last relationship is a permanent boundary for recovery links.
    // Re-granting the same user later must never resurrect a previously scanned QR.
    const [revoked]=await db.batch([
      db.prepare(`UPDATE cashier_grants SET revoked_at=? WHERE id=?
        AND family_id=? AND book_id=? AND revoked_at IS NULL
        AND EXISTS (SELECT 1 FROM family_memberships WHERE family_id=cashier_grants.family_id
          AND user_id=? AND role IN ('owner','administrator') AND revoked_at IS NULL)
        AND EXISTS (SELECT 1 FROM sessions WHERE token_hash=? AND user_id=?
          AND revoked_at IS NULL AND expires_at>unixepoch('subsec')*1000)`)
        .bind(now,grantId,familyId,bookId,user.id,await authenticatedSessionHash(request),user.id),
      db.prepare(`UPDATE recovery_codes SET consumed_at=? WHERE family_id=? AND issued_by IS NOT NULL
        AND consumed_at IS NULL AND user_id=(SELECT user_id FROM cashier_grants
          WHERE id=? AND family_id=? AND book_id=? AND revoked_at=?)
        AND NOT EXISTS (SELECT 1 FROM cashier_grants g WHERE g.family_id=recovery_codes.family_id
          AND g.user_id=recovery_codes.user_id AND g.revoked_at IS NULL)
        AND NOT EXISTS (SELECT 1 FROM family_memberships m WHERE m.family_id=recovery_codes.family_id
          AND m.user_id=recovery_codes.user_id AND m.revoked_at IS NULL)`)
        .bind(now,familyId,grantId,familyId,bookId,now),
    ]);
    return revoked.meta.changes>0 ? json({status:"revoked"}) : error("NOT_FOUND",404);
  }

  const input = await readJsonObject(request, 8192);
  const username = typeof input.username === "string" ? input.username.trim().toLowerCase() : "";
  if (!/^[a-z0-9_.-]{3,48}$/.test(username) || !Array.isArray(input.accountIds) ||
      input.accountIds.length < 2 || input.accountIds.length > 20 ||
      !input.accountIds.every(value => typeof value === "string" && idPattern.test(value))) return error("INVALID_INPUT", 400);
  const accounts = [...new Set(input.accountIds as string[])];
  const placeholders = accounts.map(() => "?").join(", ");
  const id = crypto.randomUUID();
  const bindings = [familyId, bookId, ...accounts];
  const writes = [
    db.prepare(`INSERT INTO cashier_grants (id, family_id, book_id, user_id, granted_by, created_at)
      SELECT ?, books.family_id, books.id, candidate.id, managers.user_id, ?
      FROM books JOIN family_memberships managers ON managers.family_id = books.family_id
      JOIN users candidate ON candidate.username = ? AND candidate.disabled_at IS NULL
      WHERE books.family_id = ? AND books.id = ? AND books.archived_at IS NULL AND books.kind = 'project'
        AND managers.user_id = ? AND managers.role IN ('owner','administrator') AND managers.revoked_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM supervisor_grants WHERE user_id=candidate.id)
        AND NOT EXISTS (SELECT 1 FROM family_memberships members WHERE members.family_id = books.family_id
          AND members.user_id = candidate.id AND members.revoked_at IS NULL)
        AND (SELECT COUNT(*) FROM ledger_accounts WHERE family_id = ? AND book_id = ?
          AND id IN (${placeholders}) AND archived_at IS NULL AND kind IN ('cash','income','expense')) = ?
        AND EXISTS (SELECT 1 FROM ledger_accounts WHERE family_id = ? AND book_id = ?
          AND id IN (${placeholders}) AND archived_at IS NULL AND kind = 'cash')
        AND EXISTS (SELECT 1 FROM ledger_accounts WHERE family_id = ? AND book_id = ?
          AND id IN (${placeholders}) AND archived_at IS NULL AND kind IN ('income','expense'))
      ON CONFLICT(family_id, book_id, user_id) WHERE revoked_at IS NULL DO NOTHING`)
      .bind(id, now, username, familyId, bookId, user.id, ...bindings, accounts.length, ...bindings, ...bindings),
    db.prepare(`INSERT INTO cashier_accounts
      SELECT grant.id, account.family_id, account.book_id, account.id
      FROM cashier_grants grant JOIN ledger_accounts account ON account.family_id = grant.family_id
        AND account.book_id = grant.book_id
      WHERE grant.id = ? AND account.id IN (${placeholders})`).bind(id, ...accounts),
  ];
  const results = await db.batch(writes);
  return results[0].meta.changes === 1 ? json({ grant: { id, bookId, username, accountIds: accounts } }, 201)
    : error("CASHIER_GRANT_UNAVAILABLE", 422);
}
