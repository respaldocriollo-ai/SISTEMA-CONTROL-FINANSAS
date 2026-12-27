import type {Database} from "../database.ts";
import {authenticatedSessionHash,authenticatedUserSql} from "../identity/routes.ts";

// Derive both batch-end and intra-batch cuts from the same immutable validated
// events. Credits reduce the issue, a void zeros it, and refunds reduce receipts.
// No projection blobs or second join against the event history are needed.
// Read scope, totals and page in one SQLite snapshot to keep their revisions aligned.
export const invoicePortfolioSql=`WITH actor AS MATERIALIZED (${authenticatedUserSql}), scope AS MATERIALIZED (
  SELECT b.family_id,b.id,b.currency,b.time_zone AS timeZone,l.id AS holderId,l.name AS holderName,
    l.tax_identifier AS issuerTaxId,(SELECT id FROM book_legal_entity_events h
      WHERE h.family_id=b.family_id AND h.book_id=b.id ORDER BY h.rowid DESC LIMIT 1) AS assignmentId,
    ? AS cutoff, ? AS selection
  FROM books b JOIN family_memberships m ON m.family_id=b.family_id
  LEFT JOIN legal_entities l ON l.family_id=b.family_id AND l.id=b.legal_entity_id AND l.archived_at IS NULL
  WHERE b.family_id=? AND b.id=? AND b.archived_at IS NULL AND m.user_id=(SELECT id FROM actor)
    AND m.revoked_at IS NULL AND m.role IN ('owner','administrator')
), history AS MATERIALIZED (
  SELECT e.invoice_id,e.version,e.establishment,e.point_of_sale,
    json_extract(e.event,'$.date') AS effectiveDate,json_extract(e.event,'$.kind') AS action,
    json_extract(e.event,'$.number') AS number,json_extract(e.event,'$.dueDate') AS dueDate,
    CAST(json_extract(e.event,'$.amountMinor') AS INTEGER) AS amount,
    (b.assignment_id IS NOT s.assignmentId OR b.issuer_tax_id IS NOT s.issuerTaxId OR b.currency IS NOT s.currency
      OR json_extract(e.event,'$.currency') IS NOT s.currency OR json_extract(e.event,'$.issuerTaxId') IS NOT s.issuerTaxId) AS mismatch
  FROM scope s CROSS JOIN invoice_inbox_events e ON e.family_id=s.family_id AND e.book_id=s.id AND e.legal_entity_id=s.holderId
  CROSS JOIN invoice_inbox_batches b ON b.family_id=e.family_id AND b.book_id=e.book_id
    AND b.legal_entity_id=e.legal_entity_id AND b.id=e.batch_id
  LIMIT 5001
), prefix AS (
  SELECT invoice_id AS invoiceId,establishment,point_of_sale AS pointOfSale,
    MAX(number) AS number,MAX(dueDate) AS dueDate,MIN(effectiveDate) AS date,
    (MAX(version)<>COUNT(*) OR MAX(number) IS NULL OR MAX(dueDate) IS NULL) AS incomplete,
    CASE WHEN MAX(action='voided') THEN 0 ELSE
      SUM(CASE action WHEN 'issued' THEN amount WHEN 'credit' THEN -amount ELSE 0 END) END AS netMinor,
    SUM(CASE action WHEN 'paid' THEN amount WHEN 'refunded' THEN -amount ELSE 0 END) AS netCollectedMinor
  FROM history WHERE effectiveDate<=(SELECT cutoff FROM scope)
  GROUP BY invoice_id,establishment,point_of_sale
), classified AS MATERIALIZED (
  SELECT *,MAX(netMinor-netCollectedMinor,0) AS dueMinor,MAX(netCollectedMinor-netMinor,0) AS refundDueMinor,
    CASE WHEN netMinor<netCollectedMinor THEN 'refund_due' WHEN netMinor=netCollectedMinor THEN 'settled'
      WHEN dueDate<(SELECT cutoff FROM scope) THEN 'overdue' ELSE 'pending' END AS state
  FROM prefix
), filtered AS MATERIALIZED (
  SELECT * FROM classified WHERE (SELECT selection FROM scope) IN ('all',state)
), totals AS (
  SELECT COUNT(*) AS invoiceCount,CAST(COALESCE(SUM(dueMinor),0) AS TEXT) AS totalDue,
    CAST(COALESCE(SUM(CASE WHEN state='overdue' THEN dueMinor ELSE 0 END),0) AS TEXT) AS overdue,
    CAST(COALESCE(SUM(refundDueMinor),0) AS TEXT) AS totalRefund FROM filtered
), page AS (
  SELECT * FROM filtered ORDER BY dueDate,invoiceId LIMIT ? OFFSET ?
), checks AS (
  SELECT COUNT(*)>5000 AS overflow,COALESCE(MAX(mismatch),0) AS mismatch FROM history
)
SELECT s.id IS NOT NULL AS authorized,s.currency,s.holderId,s.holderName,s.issuerTaxId,s.assignmentId,s.timeZone,t.*,
  c.overflow,c.mismatch OR EXISTS(SELECT 1 FROM classified WHERE incomplete) AS mismatch,
  CASE WHEN NOT c.overflow AND NOT c.mismatch AND t.invoiceCount<=? THEN (
    SELECT json_group_array(json_array(
      invoiceId,number,establishment,pointOfSale,date,dueDate,state,
      CAST(netMinor AS TEXT),CAST(netCollectedMinor AS TEXT),CAST(dueMinor AS TEXT),CAST(refundDueMinor AS TEXT)
    )) FROM page
  ) END AS invoices
FROM actor LEFT JOIN scope s ON 1 CROSS JOIN totals t CROSS JOIN checks c`;

// Cache only the formatter, never the date, session, report or account. The
// current day must be evaluated again even on reused isolates at midnight.
let zoneFormatter:{zone:string;formatter:Intl.DateTimeFormat}|undefined;
function localDay(zone:string){
  if(zone==="UTC")return new Date().toISOString().slice(0,10);
  if(zoneFormatter?.zone!==zone)zoneFormatter={zone,formatter:new Intl.DateTimeFormat("sv-SE",
    {timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"})};
  return zoneFormatter.formatter.format();
}

interface Row {
  authorized:number;
  currency:string;holderId:string|null;holderName:string|null;issuerTaxId:string|null;assignmentId:string|null;timeZone:string;
  invoiceCount:number;totalDue:string;overdue:string;totalRefund:string;overflow:number;mismatch:number;
  invoices:string|null;
}

export async function invoicePortfolioRoute(request:Request,db:Database,headers:Headers) {
  const url=new URL(request.url);
  const match=/^\/api\/v1\/books\/([\w-]{1,128})\/invoice-portfolio$/.exec(url.pathname);
  if(!match) return;
  const error=(code:string,status:number)=>Response.json({code,requestId:headers.get("x-request-id")},{status,headers});
  if(request.method!=="GET") return error("METHOD_NOT_ALLOWED",405);
  const session=await authenticatedSessionHash(request);
  if(!session) return error("AUTH_REQUIRED",401);
  const bookId=match[1];
  const params=url.searchParams;
  const family=params.get("familyId")??"",asOf=params.get("asOf")??"";
  const state=params.get("state")??"all",raw=params.get("offset")??"0";
  const exporting=params.get("export")==="1";
  let invalid=(params.has("export") && !exporting) || (exporting && raw!=="0");
  const keys=new Set<string>();
  for(const key of params.keys()){
    if(!["familyId","asOf","state","offset","export"].includes(key)||keys.has(key)){invalid=true;break;}
    keys.add(key);
  }
  if(invalid || !/^[\w-]{1,128}$/.test(family) || !/^(0|[1-9]\d{0,3})$/.test(raw) ||
    !["all","pending","overdue","settled","refund_due"].includes(state) ||
    !/^[1-9]\d{3}-\d\d-\d\d$/.test(asOf) || !Number.isFinite(Date.parse(asOf)) ||
    new Date(asOf).toISOString().slice(0,10)!==asOf) return error("INVALID_INPUT",400);
  const offset=Number(raw);
  // Transfer one aggregate row, without repeating the holder and totals up to 500 times.
  const row=await db.prepare(invoicePortfolioSql).bind(session,Date.now(),asOf,state,family,bookId,
    exporting?500:25,offset,exporting?500:5000).first<Row>();
  // Empty actor means the account or session is no longer live. The outer
  // join retains a single null scope for a live actor without report access.
  if(!row) return error("AUTH_REQUIRED",401);
  if(!row.authorized) return error("NOT_FOUND",404);
  const {currency,holderId,holderName,issuerTaxId,assignmentId,timeZone,invoiceCount,totalDue,overdue,totalRefund,overflow,mismatch}=row;
  if(!holderId || !assignmentId || !issuerTaxId || !/^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}$/.test(issuerTaxId))
    return error("INBOX_HOLDER_REQUIRED",422);
  const today=localDay(timeZone);
  if(asOf>today) return error("FUTURE_DATE",422);
  if(overflow) return error("PORTFOLIO_CAPACITY",422);
  if(mismatch) return error("INBOX_SCOPE_CHANGED",409);
  if(exporting && invoiceCount>500) return error("PORTFOLIO_EXPORT_CAPACITY",422);
  if(row.invoices===null) throw Error("PORTFOLIO_PAGE_MISSING");
  // SQLite returns ordered tuples to avoid repeating JSON keys in D1's response.
  const invoices=JSON.parse(row.invoices).map(([invoiceId,number,establishment,pointOfSale,date,dueDate,state,
    netMinor,netCollectedMinor,dueMinor,refundDueMinor]:string[])=>({invoiceId,number,establishment,pointOfSale,
    date,dueDate,state,netMinor,netCollectedMinor,dueMinor,refundDueMinor}));
  return Response.json({bookId,holderId,holderName,issuerTaxId,currency,asOf,state,reviewRequired:true,
    totals:{invoiceCount,dueMinor:totalDue,overdueMinor:overdue,refundDueMinor:totalRefund},invoices,
    nextOffset:!exporting && offset+25<invoiceCount?offset+25:null},{headers});
}
