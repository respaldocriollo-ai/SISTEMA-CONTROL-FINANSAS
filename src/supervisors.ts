import type {Database} from "./database.ts";
import {readJsonObject} from "./http.ts";
import {authenticatedSessionHash, authenticatedUser} from "./identity/routes.ts";

const id=/^[a-zA-Z0-9_-]{1,128}$/;
export function supervisorScope(input:unknown):string|null {
  if(!Array.isArray(input)||input.length<1||input.length>20||new Set(input).size!==input.length||
      !input.every(value=>typeof value==="string" && id.test(value)))return null;
  return JSON.stringify([...input].sort());
}

// Used on reads and inside the write statement, not just when opening the page.
const authority=`SELECT b.family_id,b.id AS book_id,m.user_id FROM books b
  JOIN family_memberships m ON m.family_id=b.family_id AND m.role='owner' AND m.revoked_at IS NULL
  JOIN users u ON u.id=m.user_id AND u.disabled_at IS NULL
  JOIN sessions s ON s.user_id=u.id AND s.token_hash=? AND s.revoked_at IS NULL AND s.expires_at>unixepoch('subsec')*1000
  WHERE m.user_id=? AND b.family_id=? AND b.id=? AND b.kind='project' AND b.archived_at IS NULL
    AND NOT EXISTS(SELECT 1 FROM platform_archives p WHERE p.family_id=b.family_id)`;

export async function supervisorsRoute(request:Request, db:Database, headers:Headers) {
  const url=new URL(request.url);
  const match=/^\/api\/v1\/books\/([\w-]{1,128})\/supervisors(?:\/([\w-]{1,128}))?$/.exec(url.pathname);
  if(!match)return;
  const [,bookId,grantId]=match;
  const json=(body:unknown,status=200)=>Response.json(body,{headers,status});
  const error=(code:string,status:number)=>json({code,requestId:headers.get("x-request-id")},status);
  const user=await authenticatedUser(request,db);
  if(!user)return error("AUTH_REQUIRED",401);
  const familyId=url.searchParams.get("familyId")??"";
  if(!id.test(familyId)||url.searchParams.getAll("familyId").length!==1)return error("INVALID_INPUT",400);
  if(!(grantId?["PUT","DELETE"]:["GET","POST"]).includes(request.method))return error("METHOD_NOT_ALLOWED",405);
  if(request.method!=="GET" && request.headers.get("origin")!==url.origin)return error("ORIGIN_REQUIRED",403);
  const bindings=[await authenticatedSessionHash(request),user.id,familyId,bookId] as const;
  if(!await db.prepare(authority).bind(...bindings).first())return error("NOT_FOUND",404);
  if(request.method==="GET"){
    const after=url.searchParams.get("after")??"";
    if(after && !id.test(after))return error("INVALID_INPUT",400);
    const {results}=await db.prepare(`SELECT g.id,u.username,g.created_at AS createdAt,
      (SELECT json_group_array(json_object('id',a.id,'name',a.name,'kind',a.kind,'archivedAt',a.archived_at))
       FROM json_each(g.account_ids) j JOIN ledger_accounts a ON a.family_id=g.family_id
        AND a.book_id=g.book_id AND a.id=j.value AND a.kind='cash') AS scope
      FROM (${authority}) owner JOIN supervisor_grants g USING(family_id,book_id) JOIN users u ON u.id=g.user_id
      WHERE g.revoked_at IS NULL AND g.id>? ORDER BY g.id LIMIT 26`)
      .bind(...bindings,after).all<{id:string;username:string;createdAt:number;scope:string}>();
    return json({grants:results.slice(0,25).map(({scope,...row})=>({...row,accounts:JSON.parse(scope)})),
      nextCursor:results.length>25?results[24].id:null});
  }
  const now=Date.now();
  if(request.method==="DELETE"){
    // Only end sessions on the final withdrawal, not on an atomic replacement.
    const [removed]=await db.batch([
      db.prepare(`UPDATE supervisor_grants SET revoked_at=?,revoked_by=?
        WHERE id=? AND family_id=? AND book_id=? AND revoked_at IS NULL AND EXISTS(${authority})`)
        .bind(now,user.id,grantId,familyId,bookId,...bindings),
      db.prepare(`UPDATE sessions SET revoked_at=? WHERE revoked_at IS NULL AND changes()=1
        AND user_id=(SELECT user_id FROM supervisor_grants WHERE id=? AND revoked_at=? AND revoked_by=?)
        AND NOT EXISTS(SELECT 1 FROM supervisor_grants g WHERE g.user_id=sessions.user_id AND g.revoked_at IS NULL)`)
        .bind(now,grantId,now,user.id),
    ]);
    return removed.meta.changes ? json({status:"revoked"}) : error("NOT_FOUND",404);
  }
  const body=await readJsonObject(request,8192);
  const scope=supervisorScope(body.accountIds);
  const username=typeof body.username==="string"?body.username.trim().toLowerCase():"";
  if(!scope || Object.keys(body).length!==(grantId?1:2) ||
     (!grantId && !/^[a-z0-9_.-]{3,48}$/.test(username)))return error("INVALID_INPUT",400);
  // POST extends a previously invited supervisor in this family. A guessed
  // username from elsewhere must not grant access or reveal membership.
  const target=grantId
    ? "JOIN supervisor_grants prev ON prev.family_id=o.family_id AND prev.book_id=o.book_id AND prev.id=? AND prev.revoked_at IS NULL JOIN users u ON u.id=prev.user_id"
    : "JOIN users u ON u.username=? AND EXISTS(SELECT 1 FROM supervisor_grants prev WHERE prev.user_id=u.id AND prev.family_id=o.family_id)";
  const changed=()=>error("SUPERVISOR_GRANT_CHANGED",409);
  const unavailable=()=>error("SUPERVISOR_SCOPE_INVALID",422);
  try {
    const saved=await db.prepare(`INSERT INTO supervisor_grants(id,family_id,book_id,user_id,granted_by,created_at,account_ids,replaces)
      SELECT ?,o.family_id,o.book_id,u.id,o.user_id,?,?,? FROM (${authority}) o ${target}
      WHERE u.disabled_at IS NULL RETURNING id,created_at AS createdAt`)
      .bind(crypto.randomUUID(),now,scope,grantId??null,...bindings,grantId??username)
      .first<{id:string;createdAt:number}>();
    if(!saved)return grantId?changed():unavailable();
    return json({grant:{...saved,bookId,accountIds:JSON.parse(scope)}},grantId?200:201);
  }catch(cause) {
    if(cause instanceof Error){
      if(cause.message.includes("SUPERVISOR_SCOPE_INVALID"))return unavailable();
      if(cause.message.includes("SUPERVISOR_GRANT_CHANGED") || cause.message.includes("UNIQUE constraint failed"))return changed();
    }
    throw cause;
  }
}
