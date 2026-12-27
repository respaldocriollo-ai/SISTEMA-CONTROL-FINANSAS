import type {Database} from "../database.ts";
import {readJsonObject} from "../http.ts";
import {authenticatedSessionHash,authenticatedUser} from "../identity/routes.ts";
import {tokenHash} from "../identity/crypto.ts";

const id=/^[\w-]{1,128}$/;
const external=/^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}$/;
const position=/^(0|[1-9]\d{0,8})$/;
interface Scope {
  currency:string;holderId:string|null;holderName:string|null;issuerTaxId:string|null;assignmentId:string|null;
}

// Recheck the session and current assignment in the statement that reads or writes sensitive data.
const access=`SELECT b.family_id,b.id AS book_id,m.user_id,b.currency,l.id AS holderId,l.name AS holderName,
  l.tax_identifier AS issuerTaxId,(SELECT id FROM book_legal_entity_events h
    WHERE h.family_id=b.family_id AND h.book_id=b.id ORDER BY h.rowid DESC LIMIT 1) AS assignmentId
  FROM books b JOIN family_memberships m ON m.family_id=b.family_id
  JOIN users u ON u.id=m.user_id AND u.disabled_at IS NULL
  JOIN sessions s ON s.user_id=m.user_id AND s.token_hash=? AND s.revoked_at IS NULL AND s.expires_at>unixepoch('subsec')*1000
  LEFT JOIN legal_entities l ON l.family_id=b.family_id AND l.id=b.legal_entity_id AND l.archived_at IS NULL
  WHERE b.family_id=? AND b.id=? AND m.user_id=? AND m.revoked_at IS NULL
    AND m.role IN ('owner','administrator') AND b.archived_at IS NULL`;
const guarded=`WITH scope AS MATERIALIZED (SELECT * FROM (${access})
  WHERE holderId=? AND assignmentId=? AND issuerTaxId=? AND currency=?)`;

const base=`${guarded}, page AS MATERIALIZED (
  SELECT d.*,COALESCE(m.state,'unmatched') AS state,COALESCE(m.revision,0) AS revision,
    CASE WHEN m.state IN ('matched','reversed') THEN m.entry_id END AS entry_id
  FROM scope s JOIN invoice_match_documents d ON s.family_id=d.family_id AND s.book_id=d.book_id
    AND s.holderId=d.legal_entity_id AND s.assignmentId=d.assignment_id
    AND s.currency=d.currency AND s.issuerTaxId=d.issuer_tax_id
  LEFT JOIN invoice_match_current m ON m.family_id=d.family_id AND m.legal_entity_id=d.legal_entity_id
    AND m.event_id=d.event_id
  WHERE d.date=? AND (? IS NULL OR d.event_id=?) ORDER BY d.event_id LIMIT ? OFFSET ?
)`;

const daily=`${base}
SELECT p.event_id AS eventId,p.number,p.date,p.kind,p.amount_minor AS amountMinor,
  p.lines,p.state,p.entry_id AS entryId FROM page p ORDER BY p.event_id`;

const list=`${base}
SELECT p.event_id AS eventId,p.invoice_id AS invoiceId,p.number,p.establishment,p.point_of_sale AS pointOfSale,
  p.date,p.kind,p.amount_minor AS amountMinor,p.lines,p.revision,p.state,p.entry_id AS entryId,
  CASE WHEN p.state='matched' THEN '[]' ELSE (
    SELECT json_group_array(json_object('entryId',entry_id,'createdAt',created_at,'categoryName',category,
      'note',note,'accounts',json(accounts))) FROM (
      SELECT c.entry_id,c.created_at,c.note,a.name AS category,(
        SELECT json_group_array(name) FROM (
          SELECT DISTINCT account.name FROM journal_payments split JOIN ledger_accounts account ON
            account.family_id=split.family_id AND account.book_id=split.book_id AND account.id=split.account_id
          WHERE split.family_id=c.family_id AND split.book_id=c.book_id AND split.entry_id=c.entry_id
          ORDER BY account.name
        )
      ) AS accounts
      FROM invoice_match_candidates c JOIN ledger_accounts a ON a.family_id=c.family_id
        AND a.book_id=c.book_id AND a.id=c.category_account_id
      WHERE c.family_id=p.family_id AND c.book_id=p.book_id AND c.legal_entity_id=p.legal_entity_id AND c.event_id=p.event_id
      ORDER BY c.created_at,c.entry_id LIMIT 11 OFFSET ?
    )
  ) END AS candidates FROM page p ORDER BY p.event_id`;

export async function invoiceMatchesRoute(request:Request,db:Database,headers:Headers) {
  const url=new URL(request.url);
  const book=/^\/api\/v1\/books\/([\w-]{1,128})\/invoice-matches$/.exec(url.pathname)?.[1];
  if (!book) return;
  const json=(body:unknown,status=200)=>Response.json(body,{headers,status});
  const error=(code:string,status=400)=>json({code,requestId:headers.get("x-request-id")},status);
  const user=await authenticatedUser(request,db);
  if (!user) return error("AUTH_REQUIRED",401);
  const query=url.searchParams;
  const family=query.get("familyId")??"";
  if (!id.test(family)) return error("INVALID_INPUT");
  const identity=[await authenticatedSessionHash(request),family,book,user.id];
  const scope=await db.prepare(access).bind(...identity).first<Scope>();
  if (!scope) return error("NOT_FOUND",404);
  const {holderId,holderName,assignmentId,issuerTaxId,currency}=scope;
  if (!holderId || !assignmentId || !issuerTaxId || !external.test(issuerTaxId)) return error("INBOX_HOLDER_REQUIRED",422);
  const args=[...identity,holderId,assignmentId,issuerTaxId,currency];

  if (request.method==="GET") {
    const date=query.get("date")??"",eventId=query.get("eventId");
    const raw=query.get("offset")??"0",candidate=query.get("candidateOffset")??"0";
    if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0,10)!==date || !position.test(raw) || !position.test(candidate) ||
        (eventId!==null ? !external.test(eventId) || raw!=="0" : query.has("candidateOffset"))) return error("INVALID_INPUT");
    if (query.has("export")) {
      if (query.get("export")!=="daily" || eventId!==null || raw!=="0") return error("INVALID_INPUT");
      const {results}=await db.prepare(daily).bind(...args,date,null,null,501,0).all<{lines:string}>();
      if (results.length>500) return error("MATCH_LIMIT",422);
      const events=results.map(({lines,...item})=>({...item,lines:JSON.parse(lines)}));
      return json({date,currency,holderId,issuerTaxId,events,nextOffset:null});
    }
    const {results}=await db.prepare(list).bind(...args,date,eventId,eventId,11,Number(raw),Number(candidate))
      .all<{lines:string;candidates:string}>();
    const events=results.slice(0,10).map(({lines,candidates,...item})=>{
      const rows:unknown[]=JSON.parse(candidates);
      return {...item,lines:JSON.parse(lines),candidates:rows.slice(0,10),nextCandidateOffset:rows.length>10?Number(candidate)+10:null};
    });
    return json({date,currency,holderId,holderName,issuerTaxId,events,nextOffset:results.length>10?Number(raw)+10:null});
  }
  if (request.method!=="POST") return error("METHOD_NOT_ALLOWED",405);
  if (request.headers.get("origin")!==url.origin) return error("ORIGIN_REQUIRED",403);
  const key=request.headers.get("idempotency-key")??"";
  if (!id.test(key)) return error("IDEMPOTENCY_KEY_REQUIRED");
  const body=await readJsonObject(request,2048);
  const {action,eventId,entryId,revision}=body;
  const reason=typeof body.reason==="string"?body.reason.trim():"";
  if (Object.keys(body).some(k=>!["action","eventId","entryId","revision","reason"].includes(k)) ||
      typeof eventId!=="string" || !external.test(eventId) || typeof entryId!=="string" || !id.test(entryId) ||
      typeof revision!=="number" || !Number.isSafeInteger(revision) || revision<0 || revision>=Number.MAX_SAFE_INTEGER ||
      (body.reason!==undefined && typeof body.reason!=="string") ||
      (action!=="link" && action!=="unlink") || (action==="link"?reason!=="":reason.length<3 || reason.length>180 || reason.includes("\0")))
    return error("INVALID_INPUT");
  const fingerprint=await tokenHash(JSON.stringify([family,book,holderId,assignmentId,issuerTaxId,currency,
    user.id,eventId,entryId,revision,action,reason]));
  const receipt={eventId,entryId,revision:revision+1,action};
  try {
    const saved=await db.prepare(`${guarded} INSERT INTO invoice_match_events
      (family_id,book_id,legal_entity_id,event_id,revision,entry_id,action,reason,actor_id,recorded_at,idempotency_key,fingerprint)
      SELECT family_id,book_id,holderId,?,?,?,?,?,user_id,?,?,? FROM scope RETURNING revision`)
      .bind(...args,eventId,revision+1,entryId,action,reason||null,Date.now(),key,fingerprint).first();
    return saved?json(receipt,201):error("NOT_FOUND",404);
  } catch (cause) {
    if (!(cause instanceof Error) || !cause.message.includes("MATCH_CONFLICT")) throw cause;
    const previous=await db.prepare(`${guarded} SELECT m.fingerprint FROM scope s JOIN invoice_match_events m
      ON m.family_id=s.family_id AND m.book_id=s.book_id AND m.actor_id=s.user_id
      WHERE m.idempotency_key=?`).bind(...args,key).first<{fingerprint:string}>();
    if (!previous) return error("MATCH_CONFLICT",409);
    return previous.fingerprint===fingerprint?json(receipt,201):error("IDEMPOTENCY_CONFLICT",409);
  }
}
