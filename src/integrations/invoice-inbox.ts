import type {Database} from "../database.ts";
import {readJsonObject} from "../http.ts";
import {authenticatedSessionHash,authenticatedUser} from "../identity/routes.ts";
import {tokenHash} from "../identity/crypto.ts";
import {InvoiceInputError,normalizeInvoiceEvent,projectInvoiceBatch,type InvoiceEvent,type InvoiceScope} from "./invoice.ts";

const id=/^[\w-]{1,128}$/;
const terminal=/^[a-zA-Z0-9][\w-]{0,31}$/;
interface Assignment {
  currency:string;
  timeZone:string;
  holder:string|null;
  holderName:string|null;
  issuerTaxId:string|null;
  assignmentId:string|null;
}

const historySql=`SELECT event FROM invoice_inbox_events
  WHERE family_id=? AND legal_entity_id=? AND book_id=? AND establishment=? AND point_of_sale=?
    AND invoice_id IN (SELECT value FROM json_each(?)) ORDER BY invoice_id,version LIMIT 201`;

const pageSql=`SELECT e.projection,e.received_at AS receivedAt,e.establishment,e.point_of_sale AS pointOfSale
  FROM invoice_inbox_events e
  WHERE e.family_id=? AND e.book_id=? AND e.legal_entity_id=? AND e.projection IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM invoice_inbox_events later WHERE later.family_id=e.family_id
      AND later.legal_entity_id=e.legal_entity_id AND later.invoice_id=e.invoice_id AND later.version>e.version)
  ORDER BY e.received_at DESC,e.event_id DESC LIMIT 26 OFFSET ?`;

// Probe existing unique references during preview too. The corresponding indexes remain
// the authority at commit, including when another manager imports concurrently.
const conflicts=`WITH pending AS (SELECT value AS j FROM json_each(?)),
  current AS NOT MATERIALIZED (SELECT * FROM invoice_inbox_events WHERE family_id=? AND legal_entity_id=?)
  SELECT 1 FROM pending WHERE
    EXISTS (SELECT 1 FROM current WHERE event_id=json_extract(j,'$.eventId')) OR
    EXISTS (SELECT 1 FROM current WHERE invoice_id=json_extract(j,'$.invoiceId') AND version=json_extract(j,'$.version')) OR
    EXISTS (SELECT 1 FROM current WHERE json_extract(event,'$.fiscalKey') IS NOT NULL
      AND json_extract(event,'$.fiscalKey')=json_extract(j,'$.fiscalKey')) OR
    EXISTS (SELECT 1 FROM current WHERE json_extract(event,'$.kind')='issued'
      AND establishment=json_extract(j,'$.establishment') AND point_of_sale=json_extract(j,'$.pointOfSale')
      AND json_extract(event,'$.number')=json_extract(j,'$.number')) OR
    (json_extract(j,'$.kind')='paid' AND EXISTS (SELECT 1 FROM current WHERE json_extract(event,'$.kind')='paid'
      AND json_extract(event,'$.paymentId')=json_extract(j,'$.paymentId'))) OR
    EXISTS (SELECT 1 FROM current WHERE json_extract(event,'$.kind')='credit'
      AND json_extract(event,'$.creditId')=json_extract(j,'$.creditId')) OR
    EXISTS (SELECT 1 FROM current WHERE json_extract(event,'$.kind')='refunded'
      AND json_extract(event,'$.refundId')=json_extract(j,'$.refundId'))
  LIMIT 1`;

export async function invoiceInboxRoute(request:Request,db:Database,headers:Headers) {
  const url=new URL(request.url);
  const match=/^\/api\/v1\/books\/([\w-]{1,128})\/invoice-inbox(\/preview)?$/.exec(url.pathname);
  if (!match) return;
  const [,book,preview]=match;
  const json=(body:unknown,status=200)=>Response.json(body,{headers,status});
  const error=(code:string,status=400)=>json({code,requestId:headers.get("x-request-id")},status);
  const user=await authenticatedUser(request,db);
  if (!user) return error("AUTH_REQUIRED",401);
  const family=url.searchParams.get("familyId")??"";
  if (!id.test(family)) return error("INVALID_INPUT");
  const access=await db.prepare(`SELECT b.currency,b.time_zone AS timeZone,l.id AS holder,l.name AS holderName,
      l.tax_identifier AS issuerTaxId,(SELECT id FROM book_legal_entity_events
        WHERE family_id=b.family_id AND book_id=b.id ORDER BY rowid DESC LIMIT 1) AS assignmentId
    FROM books b JOIN family_memberships m ON m.family_id=b.family_id
    LEFT JOIN legal_entities l ON l.family_id=b.family_id AND l.id=b.legal_entity_id AND l.archived_at IS NULL
    WHERE b.family_id=? AND b.id=? AND b.archived_at IS NULL AND m.user_id=? AND m.revoked_at IS NULL
      AND m.role IN ('owner','administrator')`).bind(family,book,user.id).first<Assignment>();
  if (!access) return error("NOT_FOUND",404);
  const {holder,holderName,issuerTaxId,currency,assignmentId,timeZone}=access;
  const ready=!!(holder && assignmentId && issuerTaxId && /^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}$/.test(issuerTaxId));
  if (request.method==="GET" && !preview) {
    const raw=url.searchParams.get("offset")??"0";
    if (!/^(0|[1-9]\d{0,8})$/.test(raw)) return error("INVALID_INPUT");
    const offset=Number(raw);
    const {results}=ready ? await db.prepare(pageSql).bind(family,book,holder,offset)
      .all<{projection:string;receivedAt:number;establishment:string;pointOfSale:string}>() : {results:[]};
    return json({currency,issuerTaxId,holderName,ready,reviewRequired:true,
      invoices:results.slice(0,25).map(({projection,...meta})=>({...JSON.parse(projection),...meta})),
      nextOffset:results.length>25?offset+25:null});
  }
  if (request.method!=="POST") return error("METHOD_NOT_ALLOWED",405);
  if (request.headers.get("origin")!==url.origin) return error("ORIGIN_REQUIRED",403);
  if (!holder || !assignmentId || !issuerTaxId || !ready) return error("INBOX_HOLDER_REQUIRED",422);
  const key=request.headers.get("idempotency-key")??"";
  if (!preview && !id.test(key)) return error("IDEMPOTENCY_KEY_REQUIRED");
  const input=await readJsonObject(request,48*1024);
  const {establishment,pointOfSale,events,previewHash}=input;
  if (typeof establishment!=="string" || !terminal.test(establishment) || typeof pointOfSale!=="string" ||
      !terminal.test(pointOfSale) || !Array.isArray(events) || !events.length || events.length>20 ||
      Object.keys(input).length!==(preview?3:4) || (!preview && (typeof previewHash!=="string" || !/^[a-f0-9]{64}$/.test(previewHash))))
    return error("INVALID_INPUT");

  const today=new Intl.DateTimeFormat("sv-SE",{timeZone,year:"numeric",month:"2-digit",day:"2-digit"}).format();
  // The manual terminal comes from separate manager controls. No event supplies authority.
  const scope:InvoiceScope={enabled:true,connectionId:"manual",familyId:family,legalEntityId:holder,
    bookId:book,issuerTaxId,establishment,pointOfSale,currency,today};
  const session=preview?null:await authenticatedSessionHash(request);
  // A receipt discloses invoice data. Check the current session, role and issuer
  // in the same read, including when a competing request has just committed.
  const existing=()=>db.prepare(`SELECT fingerprint,receipt FROM invoice_inbox_batches i
    WHERE i.family_id=? AND i.book_id=? AND i.actor_id=? AND i.idempotency_key=?
      AND EXISTS (SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id AND u.disabled_at IS NULL
        JOIN family_memberships m ON m.family_id=i.family_id AND m.user_id=s.user_id
        JOIN books b ON b.family_id=i.family_id AND b.id=i.book_id AND b.archived_at IS NULL
        JOIN legal_entities l ON l.family_id=i.family_id AND l.id=b.legal_entity_id AND l.archived_at IS NULL
        WHERE s.token_hash=? AND s.user_id=i.actor_id AND s.revoked_at IS NULL AND s.expires_at>unixepoch('subsec')*1000
          AND m.revoked_at IS NULL AND m.role IN ('owner','administrator')
          AND b.currency=i.currency AND l.id=i.legal_entity_id AND l.tax_identifier=i.issuer_tax_id
          AND i.assignment_id=(SELECT id FROM book_legal_entity_events h
            WHERE h.family_id=i.family_id AND h.book_id=i.book_id ORDER BY h.rowid DESC LIMIT 1))`)
    .bind(family,book,user.id,key,session).first<{fingerprint:string;receipt:string}>();
  let fingerprint="";
  const replay=(prior:{fingerprint:string;receipt:string})=>prior.fingerprint===fingerprint
    ? json(JSON.parse(prior.receipt),201) : error("IDEMPOTENCY_CONFLICT",409);
  // Retry only on a conflict: normal previews and first-time commits don't
  // spend an extra read. The same key with a different fingerprint stays 409.
  const resolveConflict=async(code:string)=>{
    const prior=preview?null:await existing();
    return prior?replay(prior):error(code,409);
  };
  try {
    const normalized=events.map(event=>normalizeInvoiceEvent(scope,event));
    fingerprint=await tokenHash(JSON.stringify([family,book,holder,assignmentId,user.id,normalized.map(e=>JSON.stringify(e)).sort()]));
    if (!preview) {
      const prior=await existing();
      if (prior) return replay(prior);
    }
    const source=await db.prepare(`SELECT book_id AS book,assignment_id AS assignment,issuer_tax_id AS issuer
      FROM invoice_inbox_batches WHERE family_id=? AND legal_entity_id=? AND establishment=? AND point_of_sale=? LIMIT 1`)
      .bind(family,holder,establishment,pointOfSale).first<{book:string;assignment:string;issuer:string}>();
    if (source && (source.book!==book || source.assignment!==assignmentId || source.issuer!==issuerTaxId))
      return error("INBOX_SOURCE_CONFLICT",409);

    const invoiceIds=[...new Set(normalized.map(e=>e.invoiceId))].sort();
    const {results}=await db.prepare(historySql)
      .bind(family,holder,book,establishment,pointOfSale,JSON.stringify(invoiceIds)).all<{event:string}>();
    if (results.length>200) return error("INVALID_BATCH_SIZE",422);
    const history=results.map(row=>JSON.parse(row.event) as InvoiceEvent);
    const heads=new Map(invoiceIds.map(ref=>[ref,0]));
    const known=new Map<string,string>();
    for (const event of history) {
      heads.set(event.invoiceId,event.version);
      known.set(event.eventId,JSON.stringify(event));
    }
    const fresh:InvoiceEvent[]=[];
    for (const event of normalized) {
      const previous=known.get(event.eventId);
      const value=JSON.stringify(event);
      if (previous!==undefined && previous!==value) return error("EVENT_ID_CONFLICT",409);
      if (previous===undefined) {
        fresh.push(event);
        known.set(event.eventId,value);
      }
    }
    const {invoices}=projectInvoiceBatch(scope,[...history,...fresh]);
    if (fresh.length && await db.prepare(conflicts).bind(JSON.stringify(fresh),family,holder).first())
      return resolveConflict("INBOX_REFERENCE_CONFLICT");
    const versions=JSON.stringify([...heads]);
    const hash=await tokenHash(JSON.stringify([fingerprint,versions,invoices]));
    const receipt={reviewRequired:true,accepted:fresh.length,duplicates:events.length-fresh.length,invoices,previewHash:hash};
    if (preview) return json(receipt);
    if (previewHash!==hash) return resolveConflict("INBOX_PREVIEW_CHANGED");

    const now=Date.now(),batch=crypto.randomUUID();
    const audit=db.prepare(`INSERT INTO invoice_inbox_batches
      (family_id,book_id,legal_entity_id,id,actor_id,received_at,assignment_id,issuer_tax_id,establishment,point_of_sale,
       currency,idempotency_key,fingerprint,prior_versions,receipt) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(family,book,holder,batch,user.id,now,assignmentId,issuerTaxId,establishment,pointOfSale,
        currency,key,fingerprint,versions,JSON.stringify(receipt));
    const projections=new Map(invoices.map(invoice=>[invoice.invoiceId,invoice]));
    const rows=fresh.map(event=>{
      const projection=projections.get(event.invoiceId)!;
      return {event,projection:projection.version===event.version ? projection : null};
    });
    // One transactional D1 batch and at most two writes, including the audit receipt.
    // A stale version, revoked permission or duplicate reference rolls everything back.
    const write=db.prepare(`INSERT INTO invoice_inbox_events
      (family_id,book_id,legal_entity_id,batch_id,received_at,event_id,invoice_id,version,
       establishment,point_of_sale,event,projection)
      SELECT ?,?,?,?,?,json_extract(value,'$.event.eventId'),json_extract(value,'$.event.invoiceId'),
        json_extract(value,'$.event.version'),?,?,json_extract(value,'$.event'),json_extract(value,'$.projection')
      FROM json_each(?)`).bind(family,book,holder,batch,now,establishment,pointOfSale,JSON.stringify(rows));
    await db.batch([audit,write]);
    return json(receipt,201);
  } catch (cause) {
    if (cause instanceof InvoiceInputError) return error(cause.code,cause.code.endsWith("_CONFLICT")?409:422);
    if (!preview && cause instanceof Error && /INBOX_(SCOPE_CHANGED|SOURCE_CONFLICT|VERSION_CONFLICT)|UNIQUE constraint failed/.test(cause.message)) {
      return resolveConflict("INBOX_CONFLICT");
    }
    throw cause;
  }
}
