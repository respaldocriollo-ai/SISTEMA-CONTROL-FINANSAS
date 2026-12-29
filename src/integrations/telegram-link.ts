import {TelegramRetry,type ReceiptTransport} from "./telegram-receipt.ts";
import {navigation,telegramCommand} from "./telegram-commands.ts";
import type {Database} from "../database.ts";
import {readJsonObject} from "../http.ts";
import {randomToken,tokenHash} from "../identity/crypto.ts";
import {authenticatedSessionHash,authenticatedUserSql} from "../identity/routes.ts";

export interface TelegramLinkConfiguration {
  telegramReceiptTransport?:ReceiptTransport;
  TELEGRAM_ENABLED?: string;
  TELEGRAM_COMMANDS_ENABLED?: string;
  TELEGRAM_BOT_USERNAME?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
}

const ttl=300_000;
const linkPath="/api/v1/telegram/link";
const confirmPath=linkPath+"/confirm";
const webhookPath="/api/v1/telegram/webhook";
const encoder=new TextEncoder();

function configuration(env:TelegramLinkConfiguration) {
  const username=env.TELEGRAM_BOT_USERNAME;
  const secret=env.TELEGRAM_WEBHOOK_SECRET;
  if (env.TELEGRAM_ENABLED!=="true" || !username || !/^[a-z][a-z0-9_]{1,28}bot$/i.test(username) ||
      !secret || !/^[a-zA-Z0-9_-]{32,256}$/.test(secret)) return;
  return {username,secret};
}

function verified(provided:string|null,expected:string) {
  if (!provided || provided.length!==expected.length) return false;
  let difference=0;
  for (let i=0;i<expected.length;i++) difference|=provided.charCodeAt(i)^expected.charCodeAt(i);
  return difference===0;
}

function verificationCode() {
  // Rejection sampling keeps all eight-digit values equally likely.
  const sample=new Uint32Array(1);
  do {crypto.getRandomValues(sample);} while (sample[0]>=4_200_000_000);
  return String(sample[0]%100_000_000).padStart(8,"0");
}

async function digest(secret:string,text:string) {
  const key=await crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const mac=await crypto.subtle.sign("HMAC",key,encoder.encode(text));
  return Array.from(new Uint8Array(mac),byte=>byte.toString(16).padStart(2,"0")).join("");
}

function record(value:unknown):value is Record<string,unknown> {
  return !!value && typeof value==="object" && !Array.isArray(value);
}
function positive(value:unknown):value is number {
  return typeof value==="number" && Number.isSafeInteger(value) && value>0;
}

function privateStart(update:Record<string,unknown>,now:number) {
  const m=update.message;
  if (!positive(update.update_id) || !record(m) || !positive(m.message_id) || !positive(m.date) ||
      !record(m.chat) || m.chat.type!=="private" || !positive(m.chat.id) || !record(m.from) ||
      m.from.id!==m.chat.id || m.from.is_bot!==false || typeof m.text!=="string" ||
      Object.keys(update).some(key=>key!=="update_id" && key!=="message") ||
      Object.keys(m).some(key=>key.startsWith("forward_") || ["sender_chat","via_bot","edit_date",
        "business_connection_id","sender_business_bot","is_automatic_forward"].includes(key))) return;
  const match=/^\/start ([a-f0-9]{64})$/.exec(m.text);
  const sentAt=m.date*1000;
  if ((!match && m.text!=="/start") || sentAt>now || sentAt<=now-ttl) return;
  return {updateId:update.update_id,chatId:m.chat.id,token:match?.[1],spanish:m.from.language_code!=="en",sentAt};
}

// The only bot response is a Telegram webhook reply. No outgoing requests,
// session cookies, financial permissions or chat text are needed here.
async function handleStart(db:Database,secret:string,update:Record<string,unknown>,commands:boolean) {
  const now=Date.now();
  const start=privateStart(update,now);
  if (!start) return;
  const {chatId,token,updateId,sentAt}=start;
  if(!token){
    if(!commands)return;
    const text=start.spanish
      ? "En Finansas, abre Mi Telegram → Vincular Telegram. Usa el QR o enlace, pulsa Iniciar y confirma los 8 dígitos solo en Finansas. Guarda los permisos de cada espacio. Si ya lo hiciste, pulsa Menú."
      : "In Finansas, open My Telegram → Link Telegram. Use the QR or link, tap Start and confirm the 8 digits only in Finansas. Save permissions for each workspace. Already linked? Tap Menu.";
    return {method:"sendMessage",chat_id:chatId,text,protect_content:true,...navigation(start.spanish)};
  }
  const scopeHash=await digest(secret,"rate:"+chatId);
  const allowed=await db.prepare(`INSERT INTO telegram_start_limits (scope_hash,reset_at,attempts) VALUES(?,?,1)
    ON CONFLICT(scope_hash) DO UPDATE SET
      attempts=CASE WHEN reset_at<=? THEN 1 ELSE attempts+1 END,
      reset_at=CASE WHEN reset_at<=? THEN excluded.reset_at ELSE reset_at END
    WHERE reset_at<=? OR attempts<10 RETURNING attempts`)
    .bind(scopeHash,now+60_000,now,now,now).first();
  if (!allowed) return;
  const tokenDigest=await tokenHash(token);
  const pending=await db.prepare(`SELECT id FROM telegram_links WHERE challenge_hash=?
    AND created_at<? AND challenge_expires_at>? AND linked_at IS NULL AND revoked_at IS NULL`)
    .bind(tokenDigest,sentAt+1000,now).first<{id:string}>();
  if (!pending) return;
  const code=verificationCode();
  const codeHash=await digest(secret,"code:"+pending.id+":"+code);
  const claimed=await db.prepare(`UPDATE OR IGNORE telegram_links
    SET chat_id=?,start_update_id=?,challenge_hash=NULL,code_hash=?
    WHERE id=? AND challenge_hash=? AND challenge_expires_at>? AND linked_at IS NULL AND revoked_at IS NULL
      AND EXISTS (SELECT 1 FROM users WHERE id=telegram_links.user_id AND disabled_at IS NULL)
      AND NOT EXISTS (SELECT 1 FROM telegram_links WHERE chat_id=? AND linked_at IS NOT NULL AND revoked_at IS NULL)
    RETURNING language`)
    .bind(chatId,updateId,codeHash,pending.id,tokenDigest,Date.now(),chatId).first<{language:string}>();
  if (!claimed) {
    // Only warn the owner of the private chat, on a still-valid challenge.
    // Do not identify either profile, modify consent, or claim the new link.
    const occupied=await db.prepare(`SELECT 1 FROM telegram_links t
      JOIN users u ON u.id=t.user_id AND u.disabled_at IS NULL
      WHERE t.id=? AND t.challenge_hash=? AND t.revoked_at IS NULL AND t.linked_at IS NULL
        AND t.challenge_expires_at>unixepoch('subsec')*1000
        AND EXISTS(SELECT 1 FROM telegram_links active WHERE active.chat_id=?
          AND active.linked_at IS NOT NULL AND active.revoked_at IS NULL)`)
      .bind(pending.id,tokenDigest,chatId).first();
    if(!occupied)return;
    const text=start.spanish
      ? "Este Telegram ya está vinculado a otro usuario de Finansas. Si ambos usuarios son tuyos, entra con el anterior y abre Ayuda y acceso → Mi Telegram → Desvincular Telegram. Después entra con el nuevo y genera un enlace nuevo. Si no reconoces la solicitud, ignórala. Tu vínculo sigue igual."
      : "This Telegram chat is already linked to another Finansas account. If both accounts are yours, sign in to the previous one and open Help and access → My Telegram → Unlink Telegram. Then sign in to the new account and create a fresh link. If you didn’t request this, ignore it. Your link is unchanged.";
    return {method:"sendMessage",chat_id:chatId,text,protect_content:true};
  }
  const text=claimed.language==="es"
    ? "Código de vinculación: "+code+". Escríbelo únicamente en tu perfil de Finansas si tú iniciaste la solicitud. No lo compartas."
    : "Link code: "+code+". Enter it only in your Finansas profile if you started this request. Do not share it.";
  const es=claimed.language==="es";
  const next=es?"Después de confirmar el vínculo y guardar los permisos en Finansas, toca Menú.":"After confirming the link and saving permissions in Finansas, tap Menu.";
  return {method:"sendMessage",chat_id:chatId,text:commands?text+"\n"+next:text,protect_content:true,
    ...(commands?navigation(es):{})};
}

// Recheck a web session at the database boundary, including the confirmation
// fallback. A revoked browser cannot finish a challenge it started earlier.
const liveWebSession=`EXISTS(SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id
  WHERE s.token_hash=? AND s.user_id=? AND s.revoked_at IS NULL
    AND s.expires_at>unixepoch('subsec')*1000 AND u.disabled_at IS NULL)`;
const revoke=`UPDATE telegram_links SET revoked_at=?,scope_version=scope_version+1,
  chat_id=NULL,challenge_hash=NULL,code_hash=NULL WHERE user_id=? AND revoked_at IS NULL`;

export async function telegramLinkRoute(request:Request,db:Database,headers:Headers,env:TelegramLinkConfiguration) {
  const url=new URL(request.url);
  const path=url.pathname;
  if (![linkPath,confirmPath,webhookPath].includes(path)) return;
  const config=configuration(env);
  const enabled=!!config;
  const json=(body:unknown,status=200)=>Response.json(body,{status,headers});
  const error=(code:string,status:number)=>json({code,requestId:headers.get("x-request-id")},status);
  const disabled=()=>error("TELEGRAM_DISABLED",503);
  if (path===webhookPath) {
    if (request.method!=="POST") return error("METHOD_NOT_ALLOWED",405);
    if (!config) return disabled();
    if (!verified(request.headers.get("x-telegram-bot-api-secret-token"),config.secret)) return error("FORBIDDEN",403);
    const update=await readJsonObject(request,8192);
    if (env.TELEGRAM_COMMANDS_ENABLED==="true" && record(update.message) && typeof update.message.text==="string" && !update.message.text.startsWith("/start")) {
      try {
        return json(await telegramCommand(db,update,headers,env.telegramReceiptTransport)??{ok:true});
      }catch(reason){
        if(!(reason instanceof TelegramRetry))throw reason;
        headers.set("retry-after",String(reason.seconds));
        return error("TELEGRAM_RECEIPT_RETRY",503);
      }
    }
    return json(await handleStart(db,config.secret,update,env.TELEGRAM_COMMANDS_ENABLED==="true")??{ok:true});
  }

  const session=await authenticatedSessionHash(request);
  if (!session) return error("AUTH_REQUIRED",401);
  const now=Date.now();
  const unlinked=()=>json({enabled,status:"unlinked"});
  if (request.method==="GET" && path===linkPath) {
    const current=await db.prepare(`WITH actor AS (${authenticatedUserSql})
      SELECT t.id,t.language,t.linked_at AS linkedAt,t.challenge_expires_at AS expiresAt
      FROM actor LEFT JOIN telegram_links t ON t.user_id=actor.id AND t.revoked_at IS NULL
        AND ((t.linked_at IS NOT NULL AND (t.expires_at IS NULL OR t.expires_at>?))
          OR (t.linked_at IS NULL AND t.challenge_expires_at>?))`)
      .bind(session,now,now,now).first<{id:string|null;language:string;linkedAt:number|null;expiresAt:number}>();
    if (!current) return error("AUTH_REQUIRED",401);
    if (!current.id) return unlinked();
    const {id,language,linkedAt,expiresAt}=current;
    return linkedAt===null ? json({enabled,status:"pending",id,language,expiresAt})
      : json({enabled,status:"linked",id,language,linkedAt});
  }
  const actor=()=>db.prepare(authenticatedUserSql).bind(session,Date.now()).first<{id:string}>();
  const user=await actor();
  if (!user) return error("AUTH_REQUIRED",401);
  const remove=request.method==="DELETE" && path===linkPath;
  if (!remove && request.method!=="POST") return error("METHOD_NOT_ALLOWED",405);
  if (request.headers.get("origin")!==url.origin) return error("ORIGIN_REQUIRED",403);
  if (!config && !remove) return disabled();
  const body=await readJsonObject(request,512);
  if (path===linkPath && !remove && config) {
    const {language}=body;
    if ((language!=="es" && language!=="en") || Object.keys(body).length!==1) return error("INVALID_INPUT",400);
    const id=crypto.randomUUID();
    const token=randomToken();
    const expiresAt=now+ttl;
    const results=await db.batch([
      db.prepare(revoke+` AND ((linked_at IS NULL AND challenge_expires_at<=?) OR expires_at<=?) AND ${liveWebSession}`)
        .bind(now,user.id,now,now,session,user.id),
      db.prepare(`INSERT INTO telegram_links(id,user_id,language,created_at,challenge_expires_at,challenge_hash)
        SELECT ?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM telegram_links WHERE user_id=? AND created_at>?)<5
          AND ${liveWebSession}
        ON CONFLICT DO NOTHING`).bind(id,user.id,language,now,expiresAt,await tokenHash(token),user.id,now-900_000,session,user.id),
    ]);
    if (results[1].meta.changes!==1) {
      if(!await actor()) return error("AUTH_REQUIRED",401);
      const existing=await db.prepare("SELECT 1 FROM telegram_links WHERE user_id=? AND revoked_at IS NULL").bind(user.id).first();
      return existing ? error("TELEGRAM_LINK_EXISTS",409) : error("RATE_LIMITED",429);
    }
    return json({enabled,status:"pending",id,language,expiresAt,url:"https://t.me/"+config.username+"?start="+token},201);
  }
  const {id}=body;
  if (typeof id!=="string" || !/^[a-f0-9-]{36}$/.test(id)) return error("INVALID_INPUT",400);
  if (remove) {
    if (Object.keys(body).length!==1) return error("INVALID_INPUT",400);
    const result=await db.prepare(revoke+` AND id=? AND ${liveWebSession}`).bind(now,user.id,id,session,user.id).run();
    if (result.meta.changes===1) return unlinked();
    if(!await actor()) return error("AUTH_REQUIRED",401);
    const old=await db.prepare("SELECT 1 FROM telegram_links WHERE id=? AND user_id=? AND revoked_at IS NOT NULL")
      .bind(id,user.id).first();
    return old ? unlinked() : error("NOT_FOUND",404);
  }
  if (!config) return disabled();
  const {code}=body;
  if (typeof code!=="string" || !/^\d{8}$/.test(code) || Object.keys(body).length!==2) return error("INVALID_INPUT",400);
  const hash=await digest(config.secret,"code:"+id+":"+code);
  // Only one concurrent claim per chat can commit. On the fifth wrong attempt
  // revoke and erase both the challenge and the private chat identifier.
  const result=await db.prepare(`UPDATE OR IGNORE telegram_links SET
      linked_at=CASE WHEN code_hash=? THEN ? END,
      attempts=CASE WHEN code_hash=? THEN attempts ELSE attempts+1 END,
      revoked_at=CASE WHEN code_hash<>? AND attempts=4 THEN ? END,
      chat_id=CASE WHEN code_hash<>? AND attempts=4 THEN NULL ELSE chat_id END,
      code_hash=CASE WHEN code_hash=? OR attempts=4 THEN NULL ELSE code_hash END
    WHERE id=? AND user_id=? AND revoked_at IS NULL AND linked_at IS NULL AND code_hash IS NOT NULL
      AND challenge_expires_at>? AND challenge_expires_at>unixepoch('subsec')*1000 AND attempts<5 AND ${liveWebSession}
    RETURNING language,linked_at AS linkedAt,attempts`)
    .bind(hash,now,hash,hash,now,hash,hash,id,user.id,Date.now(),session,user.id).first<{language:string;linkedAt:number|null;attempts:number}>();
  if (result?.attempts===5) return error("RATE_LIMITED",429);
  if(!result && !await actor()) return error("AUTH_REQUIRED",401);
  const linked=result??await db.prepare(`SELECT language,linked_at AS linkedAt FROM telegram_links
    WHERE user_id=? AND id=? AND revoked_at IS NULL AND linked_at IS NOT NULL AND (expires_at IS NULL OR expires_at>?) AND ${liveWebSession}`)
    .bind(user.id,id,now,session,user.id).first<{language:string;linkedAt:number}>();
  if (!linked?.linkedAt) return error("TELEGRAM_CODE_INVALID",422);
  return json({enabled,status:"linked",id,language:linked.language,linkedAt:linked.linkedAt});
}
