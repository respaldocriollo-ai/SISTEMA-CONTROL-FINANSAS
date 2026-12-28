import type {Database} from "../database.ts";
import {tokenHash} from "./crypto.ts";
import {authenticatedSessionHash} from "./routes.ts";

// This marker binds a queue to the same user and named device across sessions.
// It is not a credential. Both live cookies are checked on every queued write.
export async function offlineAccess(request:Request, db:Database, admin?:string){
  const session=await authenticatedSessionHash(request);
  const device=request.headers.get("cookie")?.split(";").map(v=>v.trim()).find(v=>v.startsWith("__Host-finansas_device="))?.split("=")[1];
  if(!session||!device||!/^[a-f0-9]{64}$/.test(device))return null;
  const hash=await tokenHash(device);
  const now=Date.now();
  const user=await db.prepare(`SELECT u.id,u.username,d.expires_at AS until FROM sessions s
    JOIN users u ON u.id=s.user_id AND u.disabled_at IS NULL
    JOIN trusted_devices d ON d.token_hash=s.device_hash AND d.user_id=s.user_id
    WHERE s.token_hash=? AND s.device_hash=? AND s.revoked_at IS NULL AND s.expires_at>?
    AND d.revoked_at IS NULL AND d.expires_at>?`).bind(session,hash,now,now)
    .first<{id:string;username:string;until:number}>();
  if(!user||user.id===admin)return null;
  return {...user,now,binding:await tokenHash("offline:v1:"+user.id+":"+hash)};
}
