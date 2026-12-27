import type {Database} from "../database.ts";

// Visible labels are shared with the authorized supervisor. Exclude control
// and bidi override characters that could make one device look like another.
export function deviceLabel(input:unknown):string {
  if(typeof input!=="string" || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}]/u.test(input))return "";
  const value=input.trim().normalize("NFC");
  return value.length<=80?value:"";
}

// Trust and session expiry are independent. A session opened shortly before
// trust expires can still need immediate revocation from a lost device.
function hasSession(alias:"d"|"trusted_devices"){
  return `EXISTS(SELECT 1 FROM sessions linked WHERE linked.device_hash=${alias}.token_hash
    AND linked.user_id=${alias}.user_id AND linked.revoked_at IS NULL
    AND linked.expires_at>unixepoch('subsec')*1000)`;
}
export const canBlockDevice=`(trusted_devices.expires_at>unixepoch('subsec')*1000 OR ${hasSession("trusted_devices")})`;

export async function listDevices(db:Database,session:string|null,actor:string,after:string,family?:string,ownerView=""){
  if(after && !/^[a-f0-9]{16}\.[a-f0-9-]{32,36}$/.test(after))return null;
  const before=after?parseInt(after.slice(0,16),16):Number.MAX_SAFE_INTEGER;
  if(!Number.isSafeInteger(before))return null;
  if(ownerView && (!family || !["active","blocked"].includes(ownerView)))return null;
  const blocked=ownerView==="blocked";
  const order=blocked?"d.revoked_at":"d.created_at";
  const expires="d.expires_at>unixepoch('subsec')*1000";
  const {results}=await db.prepare(`SELECT d.public_id AS id,d.label,d.created_at AS createdAt,d.expires_at AS expiresAt,
      ${family?"u.username":"d.token_hash IS s.device_hash AS current"},
      ${expires} AS trusted
      ${ownerView?", "+hasSession("d")+" AS linked":""}
      ${blocked?", d.revoked_at AS blockedAt":""}
    FROM trusted_devices d JOIN users u ON u.id=d.user_id AND u.disabled_at IS NULL
    JOIN sessions s ON s.token_hash=? AND s.user_id=? AND s.revoked_at IS NULL AND s.expires_at>unixepoch('subsec')*1000
    ${family?"JOIN device_supervisors scope ON scope.target_id=d.user_id AND scope.owner_id=s.user_id AND scope.family_id=?":""}
    ${ownerView?`JOIN family_memberships m ON m.family_id=scope.family_id AND m.user_id=s.user_id
      AND m.role='owner' AND m.revoked_at IS NULL`:""}
    WHERE ${family?"":"d.user_id=s.user_id AND"}
      ${blocked?"d.revoked_at>unixepoch('subsec')*1000-2592000000":`d.revoked_at IS NULL AND (${expires} OR ${hasSession("d")})`}
      AND (${order},d.public_id)<(?,?)
    ORDER BY ${order} DESC,d.public_id DESC LIMIT 51`)
    .bind(session,actor,...(family?[family]:[]),before,after.slice(17))
    .all<{id:string;label:string;createdAt:number;expiresAt:number;current?:number;username?:string;trusted:number;linked?:number;blockedAt?:number}>();
  const devices=results.slice(0,50).map(({current,trusted,linked,...row})=>({
    ...row,label:deviceLabel(row.label),...(family?{}:{current:!!current}),
    ...(!trusted&&!blocked?{trustExpired:true}:{}),...(ownerView?{hasSession:!!linked}:{})
  }));
  const last=devices.at(-1);
  return {devices,nextCursor:results.length>50 && last?(last.blockedAt??last.createdAt).toString(16).padStart(16,"0")+"."+last.id:null};
}
