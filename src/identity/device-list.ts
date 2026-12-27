import type {Database} from "../database.ts";

// Visible labels are shared with the authorized supervisor. Exclude control
// and bidi override characters that could make one device look like another.
export function deviceLabel(input:unknown):string {
  if(typeof input!=="string" || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}]/u.test(input))return "";
  const value=input.trim().normalize("NFC");
  return value.length<=80?value:"";
}

export async function listDevices(db:Database,session:string|null,actor:string,after:string,family?:string){
  if(after && !/^[a-f0-9]{16}\.[a-f0-9-]{32,36}$/.test(after))return null;
  const before=after?parseInt(after.slice(0,16),16):Number.MAX_SAFE_INTEGER;
  if(!Number.isSafeInteger(before))return null;
  const {results}=await db.prepare(`SELECT d.public_id AS id,d.label,d.created_at AS createdAt,d.expires_at AS expiresAt,
      ${family?"u.username":"d.token_hash IS s.device_hash AS current"}
    FROM trusted_devices d JOIN users u ON u.id=d.user_id AND u.disabled_at IS NULL
    JOIN sessions s ON s.token_hash=? AND s.user_id=? AND s.revoked_at IS NULL AND s.expires_at>unixepoch('subsec')*1000
    ${family?"JOIN device_supervisors scope ON scope.target_id=d.user_id AND scope.owner_id=s.user_id AND scope.family_id=?":""}
    WHERE ${family?"":"d.user_id=s.user_id AND"} d.revoked_at IS NULL AND d.expires_at>unixepoch('subsec')*1000
      AND (d.created_at,d.public_id)<(?,?)
    ORDER BY d.created_at DESC,d.public_id DESC LIMIT 51`)
    .bind(session,actor,...(family?[family]:[]),before,after.slice(17))
    .all<{id:string;label:string;createdAt:number;expiresAt:number;current?:number;username?:string}>();
  const devices=results.slice(0,50).map(({current,...row})=>({
    ...row,label:deviceLabel(row.label),...(family?{}:{current:!!current})
  }));
  return {devices,nextCursor:results.length>50?results[49].createdAt.toString(16).padStart(16,"0")+"."+results[49].id:null};
}
