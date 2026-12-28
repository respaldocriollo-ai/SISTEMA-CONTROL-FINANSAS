import type {Database} from "./database.ts";
import {readJsonObject} from "./http.ts";
import {currencyInfo} from "./currency.ts";
import {authenticatedUser} from "./identity/routes.ts";
import {tokenHash} from "./identity/crypto.ts";

// Only an existing owner can start an independent household. No membership is inherited.
export async function familyRoute(request:Request, db:Database, headers:Headers, invitationOnly=false) {
  const url=new URL(request.url);
  if(url.pathname!=="/api/v1/families") return;
  const error=(code:string,status:number)=>Response.json({code,requestId:headers.get("x-request-id")},{status,headers});
  const actor=await authenticatedUser(request,db);
  if(!actor) return error("AUTH_REQUIRED",401);
  if(request.method!=="POST") return error("METHOD_NOT_ALLOWED",405);
  if(request.headers.get("origin")!==url.origin) return error("ORIGIN_REQUIRED",403);
  if(invitationOnly)return error("PLATFORM_INVITATION_REQUIRED",403);
  const key=request.headers.get("idempotency-key");
  if(!key || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(key)) {
    return error("IDEMPOTENCY_KEY_REQUIRED",400);
  }
  const input=await readJsonObject(request,4096);
  const {currency,timeZone,sourceFamilyId}=input;
  const name=typeof input.name==="string"?input.name.trim():"";
  if(!name || name.length>120 || /[\x00-\x1f\x7f]/.test(name) ||
    typeof sourceFamilyId!=="string" || !/^[\w-]{1,128}$/.test(sourceFamilyId) ||
    typeof currency!=="string" || !currencyInfo(currency) ||
    typeof timeZone!=="string" || !timeZone || timeZone.length>80) return error("INVALID_INPUT",400);
  try { new Intl.DateTimeFormat("en",{timeZone}); }
  catch { return error("INVALID_INPUT",400); }

  const owner=await db.prepare(`SELECT 1 FROM family_memberships WHERE family_id=? AND user_id=?
    AND role='owner' AND revoked_at IS NULL`).bind(sourceFamilyId,actor.id).first();
  if(!owner) return error("NOT_FOUND",404);
  const familyId="family-"+await tokenHash(JSON.stringify(["create-family",actor.id,sourceFamilyId,key.toLowerCase()]));
  const bookId="home";
  // A replay can only return the original household. changes() guards the next write in the same D1 batch.
  await db.batch([
    db.prepare(`INSERT INTO families(id,name) SELECT ?,? FROM family_memberships
      WHERE family_id=? AND user_id=? AND role='owner' AND revoked_at IS NULL
      ON CONFLICT(id) DO NOTHING`).bind(familyId,name,sourceFamilyId,actor.id),
    db.prepare(`INSERT INTO family_memberships(family_id,user_id,role)
      SELECT ?,?,'owner' WHERE changes()=1`).bind(familyId,actor.id),
    db.prepare(`INSERT INTO books(family_id,id,name,kind,currency,time_zone,created_by)
      SELECT ?,?,?,'household',?,?,? WHERE changes()=1`).bind(familyId,bookId,name,currency,timeZone,actor.id),
  ]);
  const book=await db.prepare(`SELECT b.family_id AS familyId,b.id,b.kind,b.name,b.currency,b.time_zone AS timeZone
    FROM books b JOIN family_memberships m ON m.family_id=b.family_id
    WHERE b.family_id=? AND b.id=? AND m.user_id=? AND m.role='owner' AND m.revoked_at IS NULL
    AND b.name=? AND b.currency=? AND b.time_zone=? AND b.created_by=?`)
    .bind(familyId,bookId,actor.id,name,currency,timeZone,actor.id).first();
  return book ? Response.json({book},{status:201,headers}) : error("FAMILY_CONFLICT",409);
}
