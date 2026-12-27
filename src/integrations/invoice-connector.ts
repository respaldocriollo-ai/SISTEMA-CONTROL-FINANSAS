import type {Database} from "../database.ts";
import {currencyInfo} from "../currency.ts";
import {readJsonObject} from "../http.ts";
import {authenticatedSessionHash,authenticatedUser} from "../identity/routes.ts";
import {tokenHash} from "../identity/crypto.ts";
import {InvoiceInputError,normalizeInvoiceEvent,projectInvoiceBatch,type InvoiceScope,type InvoiceEvent} from "./invoice.ts";

export interface InvoiceConnectorEnvironment {
  INVOICE_CONNECTOR_ENABLED?:string;
  INVOICE_CONNECTOR_SECRET?:string;
  INVOICE_CONNECTOR_SCOPE?:string;
}
type Config=Omit<InvoiceScope,"today"|"enabled">&{assignmentId:string};
const id=/^[\w-]{1,128}$/;
const terminal=/^[a-zA-Z0-9][\w-]{0,31}$/;
const encoder=new TextEncoder();
const maximum=16384;
const decodeHex=(value:string)=>Uint8Array.from(value.match(/../g)!,x=>parseInt(x,16));
function configuration(env:InvoiceConnectorEnvironment) {
  const secret=env.INVOICE_CONNECTOR_SECRET,raw=env.INVOICE_CONNECTOR_SCOPE;
  if (env.INVOICE_CONNECTOR_ENABLED!=="true" || !secret || !/^[a-fA-F0-9]{64}$/.test(secret) ||
      !raw || raw.length>4096) return;
  try {
    const config:Config=JSON.parse(raw);
    const {connectionId,familyId,bookId,legalEntityId,assignmentId,issuerTaxId,establishment,pointOfSale,currency}=config;
    if (Object.keys(config).length!==9 || !Object.values(config).every(x=>typeof x==="string") ||
        ![connectionId,familyId,bookId,legalEntityId,assignmentId].every(x=>x && id.test(x)) ||
        !issuerTaxId || !/^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}$/.test(issuerTaxId) ||
        !establishment || !pointOfSale || !terminal.test(establishment) || !terminal.test(pointOfSale) || !currencyInfo(currency)) return;
    return {secret,config,params:[familyId,bookId,legalEntityId,assignmentId,issuerTaxId,currency,establishment,pointOfSale]};
  } catch {return;}
}

async function signedBody(request:Request,secret:string) {
  const timestamp=request.headers.get("x-invoice-timestamp")??"";
  const delivery=request.headers.get("x-invoice-delivery")??"";
  const signature=request.headers.get("x-invoice-signature")??"";
  const fresh=()=>Math.abs(Math.floor(Date.now()/1000)-Number(timestamp))<=300;
  if (!/^\d{10}$/.test(timestamp) || !fresh() || !/^[\w-]{1,80}$/.test(delivery) ||
      !/^v1=[a-f0-9]{64}$/.test(signature)) return {error:"INVALID_SIGNATURE",status:401} as const;
  if (request.headers.get("content-type")?.split(";")[0].trim()!=="application/json" ||
      request.headers.has("content-encoding") || !request.body) return {error:"INVALID_INPUT",status:400} as const;
  const prefix=encoder.encode(timestamp+"."+delivery+".");
  const bytes=new Uint8Array(prefix.length+maximum);
  bytes.set(prefix);
  const reader=request.body.getReader();
  let offset=prefix.length;
  while(true) {
    const {done,value}=await reader.read();
    if (done) break;
    if (offset+value.length>bytes.length) {
      await reader.cancel();
      return {error:"INPUT_TOO_LARGE",status:413} as const;
    }
    bytes.set(value,offset);
    offset+=value.length;
  }
  const key=await crypto.subtle.importKey("raw",decodeHex(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
  if (!fresh() || !await crypto.subtle.verify("HMAC",key,decodeHex(signature.slice(3)),bytes.subarray(0,offset)))
    return {error:"INVALID_SIGNATURE",status:401} as const;
  try {
    const input=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes.subarray(prefix.length,offset)));
    if (input && Object.keys(input).length===1 && Array.isArray(input.events) && input.events.length>=1 && input.events.length<=10)
      return {delivery,events:input.events as unknown[]} as const;
  } catch { /* fixed code only */ }
  return {error:"INVALID_INPUT",status:400} as const;
}

// Values come from Worker configuration only. An inbox terminal already pinned
// to a different project or assignment cannot be adopted by the connector.
const authorized=`SELECT b.family_id,b.id AS book_id,l.id AS legal_entity_id,b.time_zone AS zone
  FROM books b JOIN legal_entities l ON l.family_id=b.family_id AND l.id=b.legal_entity_id
  WHERE b.family_id=? AND b.id=? AND l.id=? AND b.kind='project' AND b.archived_at IS NULL AND l.archived_at IS NULL
    AND (SELECT h.id FROM book_legal_entity_events h WHERE h.family_id=b.family_id AND h.book_id=b.id
      ORDER BY h.rowid DESC LIMIT 1)=? AND l.tax_identifier=? AND b.currency=?
    AND NOT COALESCE((SELECT i.book_id<>b.id OR i.issuer_tax_id<>l.tax_identifier OR i.assignment_id<>(
      SELECT h.id FROM book_legal_entity_events h WHERE h.family_id=b.family_id AND h.book_id=b.id
        ORDER BY h.rowid DESC LIMIT 1) FROM invoice_inbox_batches i WHERE i.family_id=b.family_id
      AND i.legal_entity_id=l.id AND i.establishment=? AND i.point_of_sale=? LIMIT 1),0)`;
const manager=`SELECT m.user_id,b.id AS book_id,b.family_id FROM books b JOIN family_memberships m ON m.family_id=b.family_id
  JOIN users u ON u.id=m.user_id AND u.disabled_at IS NULL JOIN sessions s ON s.user_id=m.user_id
  WHERE b.family_id=? AND b.id=? AND b.archived_at IS NULL AND m.user_id=? AND m.role IN ('owner','administrator')
    AND m.revoked_at IS NULL AND s.token_hash=? AND s.revoked_at IS NULL AND s.expires_at>unixepoch('subsec')*1000`;
const guarded=`WITH access AS MATERIALIZED (SELECT m.* FROM (${manager}) m JOIN (${authorized}) a
  ON m.family_id=a.family_id AND m.book_id=a.book_id)`;

export async function invoiceConnectorRoute(request:Request,db:Database,headers:Headers,env:InvoiceConnectorEnvironment) {
  const url=new URL(request.url);
  const webhook=url.pathname==="/api/v1/integrations/invoices/v1";
  const book=/^\/api\/v1\/books\/([\w-]{1,128})\/invoice-deliveries$/.exec(url.pathname)?.[1];
  if (!webhook && !book) return;
  const json=(body:unknown,status=200)=>Response.json(body,{headers,status});
  const error=(code:string,status=400)=>json({code,requestId:headers.get("x-request-id")},status);
  const setup=configuration(env);

  if (book) {
    if (request.method!=="GET" && request.method!=="POST") return error("METHOD_NOT_ALLOWED",405);
    const user=await authenticatedUser(request,db);
    if (!user) return error("AUTH_REQUIRED",401);
    const family=url.searchParams.get("familyId")??"";
    if (!id.test(family)) return error("INVALID_INPUT");
    const identity=[family,book,user.id,await authenticatedSessionHash(request)];
    if (!await db.prepare(manager).bind(...identity).first()) return error("NOT_FOUND",404);
    if (!setup || setup.config.familyId!==family || setup.config.bookId!==book ||
        !await db.prepare(authorized).bind(...setup.params).first())
      return request.method==="GET"?json({enabled:false,pending:[],nextOffset:null}):error("NOT_FOUND",404);
    const scopeHash=await tokenHash(JSON.stringify([setup.config.connectionId,...setup.params]));
    const args=[...identity,...setup.params,scopeHash];
    if (request.method==="GET") {
      const raw=url.searchParams.get("offset")??"0";
      if (!/^(0|[1-9]\d?)$/.test(raw)) return error("INVALID_INPUT");
      const {results}=await db.prepare(`${guarded}
        SELECT d.id,d.received_at AS receivedAt,d.establishment,d.point_of_sale AS pointOfSale,d.events
        FROM access a CROSS JOIN invoice_delivery_queue q JOIN invoice_deliveries d ON d.id=q.id
        WHERE q.scope_hash=? AND d.family_id=a.family_id AND d.book_id=a.book_id
        ORDER BY q.received_at,q.id LIMIT 6 OFFSET ?`).bind(...args,Number(raw)).all<{events:string}>();
      return json({enabled:true,pending:results.slice(0,5).map(({events,...meta})=>({...meta,events:JSON.parse(events)})),
        nextOffset:results.length>5?Number(raw)+5:null});
    }
    if (request.headers.get("origin")!==url.origin) return error("ORIGIN_REQUIRED",403);
    const key=request.headers.get("idempotency-key")??"";
    if (!id.test(key)) return error("IDEMPOTENCY_KEY_REQUIRED");
    const body=await readJsonObject(request,512);
    const {id:delivery,action}=body;
    if (Object.keys(body).length!==2 || typeof delivery!=="string" || !id.test(delivery) ||
        (action!=="confirmed" && action!=="discarded")) return error("INVALID_INPUT");
    const receipt={id:delivery,action};
    try {
      const saved=await db.prepare(`${guarded}
        INSERT INTO invoice_delivery_reviews(scope_hash,id,actor_id,action,recorded_at,idempotency_key)
          SELECT ?,?,user_id,?,?,? FROM access RETURNING id`)
        .bind(...args,delivery,action,Date.now(),key).first();
      return saved?json(receipt,201):error("NOT_FOUND",404);
    } catch (cause) {
      if (!(cause instanceof Error)) throw cause;
      if (cause.message.includes("DELIVERY_NOT_IMPORTED")) return error("DELIVERY_NOT_IMPORTED",409);
      if (!cause.message.includes("DELIVERY_CONFLICT")) throw cause;
      const prior=await db.prepare(`${guarded}
        SELECT r.id,r.action FROM access a JOIN invoice_delivery_reviews r ON r.actor_id=a.user_id
        WHERE r.scope_hash=? AND r.idempotency_key=?`).bind(...args,key).first<typeof receipt>();
      if (!prior) return error("DELIVERY_CONFLICT",409);
      return prior.id===delivery && prior.action===action?json(receipt,201):error("IDEMPOTENCY_CONFLICT",409);
    }
  }

  if (!setup) return error("NOT_FOUND",404);
  if (request.method!=="POST") return error("METHOD_NOT_ALLOWED",405);
  if (url.search) return error("INVALID_INPUT");
  const signed=await signedBody(request,setup.secret);
  if (signed.error) return error(signed.error,signed.status);
  const {params,config}=setup;
  const current=await db.prepare(authorized).bind(...params).first<{zone:string}>();
  if (!current) return error("NOT_FOUND",404);
  const {familyId,bookId,legalEntityId,assignmentId,issuerTaxId,currency,establishment,pointOfSale}=config;
  const scope:InvoiceScope={...config,enabled:true,today:new Intl.DateTimeFormat("sv-SE",
    {timeZone:current.zone,year:"numeric",month:"2-digit",day:"2-digit"}).format()};
  try {
    const events=signed.events.map(e=>normalizeInvoiceEvent(scope,e))
      .sort((a,b)=>a.invoiceId===b.invoiceId?a.version-b.version:a.invoiceId<b.invoiceId?-1:1);
    if (new Set(events.map(e=>e.eventId)).size!==events.length) return error("INVALID_DELIVERY",422);
    const data=JSON.stringify(events);
    const [scopeHash,deliveryHash,fingerprint]=await Promise.all([
      tokenHash(JSON.stringify([config.connectionId,...params])),tokenHash(signed.delivery),tokenHash(data)]);
    const prior=()=>db.prepare(`SELECT d.fingerprint FROM invoice_delivery_current d
      WHERE d.scope_hash=? AND d.delivery_hash=?`).bind(scopeHash,deliveryHash).first<{fingerprint:string}>();
    const accepted=()=>json({accepted:true},202);
    const replay=(row:{fingerprint:string})=>row.fingerprint===fingerprint?accepted():error("DELIVERY_CONFLICT",409);
    const previous=await prior();
    if (previous) return replay(previous);
    const duplicate=await db.prepare(`SELECT 1 FROM invoice_deliveries WHERE scope_hash=? AND fingerprint=? AND events IS NOT NULL`)
      .bind(scopeHash,fingerprint).first();
    const heads=new Map(events.map(e=>[e.invoiceId,0]));
    let staged=data;
    if (!duplicate) {
      const {results}=await db.prepare(`SELECT event FROM invoice_inbox_events
        WHERE family_id=? AND legal_entity_id=? AND book_id=? AND establishment=? AND point_of_sale=?
          AND invoice_id IN (SELECT value FROM json_each(?)) ORDER BY invoice_id,version LIMIT 201`)
        .bind(familyId,legalEntityId,bookId,establishment,pointOfSale,JSON.stringify([...heads.keys()])).all<{event:string}>();
      if (results.length>200) return error("INVALID_DELIVERY",422);
      const history=results.map(row=>JSON.parse(row.event) as InvoiceEvent);
      const imported=new Map<string,string>();
      for (const e of history) {
        heads.set(e.invoiceId,e.version);
        imported.set(e.eventId,JSON.stringify(e));
      }
      const fresh:InvoiceEvent[]=[];
      for (const e of events) {
        if (e.version>heads.get(e.invoiceId)!) fresh.push(e);
        else if (imported.get(e.eventId)!==JSON.stringify(e)) return error("DELIVERY_CONFLICT",409);
      }
      projectInvoiceBatch(scope,[...history,...fresh]);
      // Cumulative feeds can repeat already imported events whose delivery still awaits
      // manual acknowledgement. Keep the full receipt fingerprint, but reserve only new
      // events. The INSERT trigger checks all prior heads, including omitted invoices.
      // A history-only delivery still needs the existing manual confirmation flow.
      if (fresh.length && fresh.length<events.length) staged=JSON.stringify(fresh);
    }
    try {
      await db.prepare(`INSERT INTO invoice_deliveries(id,scope_hash,family_id,book_id,legal_entity_id,
        assignment_id,issuer_tax_id,currency,establishment,point_of_sale,received_at,delivery_hash,fingerprint,events,prior_versions)
        SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,CASE WHEN EXISTS(SELECT 1 FROM invoice_deliveries
          WHERE scope_hash=? AND fingerprint=? AND events IS NOT NULL) THEN NULL ELSE ? END,?`)
        .bind(crypto.randomUUID(),scopeHash,...params,Date.now(),deliveryHash,fingerprint,scopeHash,fingerprint,staged,
          JSON.stringify([...heads])).run();
      return accepted();
    } catch (cause) {
      if (!(cause instanceof Error)) throw cause;
      if (cause.message.includes("DELIVERY_LIMIT")) return error("DELIVERY_LIMIT",429);
      if (!/DELIVERY_CONFLICT|UNIQUE constraint failed/.test(cause.message)) throw cause;
      const row=await prior();
      return row?replay(row):error("DELIVERY_CONFLICT",409);
    }
  } catch (cause) {
    if (cause instanceof InvoiceInputError) {
      // Never project unreviewed deliveries as history. Tell the sender when the
      // same payload may be retried after its predecessors have been imported.
      if (cause.code==="MISSING_INVOICE" || cause.code==="MISSING_VERSION")
        return error("DELIVERY_SEQUENCE_PENDING",422);
      return error("INVALID_DELIVERY",422);
    }
    throw cause;
  }
}
