import type {Database} from "../database.ts";
import {authenticatedSessionHash,authenticatedUserSql} from "../identity/routes.ts";

// Only the last event of each imported invoice in each batch has a projection.
// If a cut falls within a batch, reconstruct that prefix from its validated events.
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
  SELECT e.invoice_id,e.version,e.establishment,e.point_of_sale,e.projection,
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
    MAX(version) AS version,COUNT(*) AS versions,
    MAX(CASE WHEN projection IS NOT NULL THEN version END) AS projectedVersion,
    CASE WHEN MAX(action='voided') THEN 0 ELSE
      SUM(CASE action WHEN 'issued' THEN amount WHEN 'credit' THEN -amount ELSE 0 END) END AS net,
    SUM(CASE action WHEN 'paid' THEN amount WHEN 'refunded' THEN -amount ELSE 0 END) AS collected
  FROM history WHERE effectiveDate<=(SELECT cutoff FROM scope)
  GROUP BY invoice_id,establishment,point_of_sale
), balances AS (
  SELECT p.invoiceId,p.establishment,p.pointOfSale,p.number,p.dueDate,p.date,
    COALESCE(CAST(json_extract(h.projection,'$.netMinor') AS INTEGER),p.net) AS netMinor,
    COALESCE(CAST(json_extract(h.projection,'$.netCollectedMinor') AS INTEGER),p.collected) AS netCollectedMinor,
    (p.version<>p.versions OR p.number IS NULL OR p.dueDate IS NULL) AS incomplete
  FROM prefix p LEFT JOIN history h ON h.invoice_id=p.invoiceId AND h.version=p.version AND p.projectedVersion=p.version
), classified AS MATERIALIZED (
  SELECT *,MAX(netMinor-netCollectedMinor,0) AS dueMinor,MAX(netCollectedMinor-netMinor,0) AS refundDueMinor,
    CASE WHEN netMinor<netCollectedMinor THEN 'refund_due' WHEN netMinor=netCollectedMinor THEN 'settled'
      WHEN dueDate<(SELECT cutoff FROM scope) THEN 'overdue' ELSE 'pending' END AS state
  FROM balances
), filtered AS MATERIALIZED (
  SELECT * FROM classified WHERE (SELECT selection FROM scope) IN ('all',state)
), totals AS (
  SELECT COUNT(*) AS invoiceCount,CAST(COALESCE(SUM(dueMinor),0) AS TEXT) AS totalDue,
    CAST(COALESCE(SUM(CASE WHEN state='overdue' THEN dueMinor ELSE 0 END),0) AS TEXT) AS overdue,
    CAST(COALESCE(SUM(refundDueMinor),0) AS TEXT) AS totalRefund FROM filtered
), page AS (
  SELECT * FROM filtered ORDER BY dueDate,invoiceId LIMIT ? OFFSET ?
)
SELECT s.id IS NOT NULL AS authorized,s.currency,s.holderId,s.holderName,s.issuerTaxId,s.assignmentId,s.timeZone,t.*,
  (SELECT COUNT(*) FROM history)>5000 AS overflow,
  EXISTS(SELECT 1 FROM history WHERE mismatch) OR EXISTS(SELECT 1 FROM classified WHERE incomplete) AS mismatch,
  p.invoiceId,p.number,p.establishment,p.pointOfSale,p.date,p.dueDate,p.state,
  CAST(p.netMinor AS TEXT) AS netMinor,CAST(p.netCollectedMinor AS TEXT) AS netCollectedMinor,
  CAST(p.dueMinor AS TEXT) AS dueMinor,CAST(p.refundDueMinor AS TEXT) AS refundDueMinor
FROM actor LEFT JOIN scope s ON 1 CROSS JOIN totals t LEFT JOIN page p ON 1 ORDER BY p.dueDate,p.invoiceId`;

interface Row {
  authorized:number;
  currency:string;holderId:string|null;holderName:string|null;issuerTaxId:string|null;assignmentId:string|null;timeZone:string;
  invoiceCount:number;totalDue:string;overdue:string;totalRefund:string;overflow:number;mismatch:number;
  invoiceId:string|null;number:string;establishment:string;pointOfSale:string;date:string;dueDate:string;state:string;
  netMinor:string;netCollectedMinor:string;dueMinor:string;refundDueMinor:string;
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
  params.forEach((_,key)=>{if(!["familyId","asOf","state","offset","export"].includes(key)||params.getAll(key).length!==1) invalid=true;});
  if(invalid || !/^[\w-]{1,128}$/.test(family) || !/^(0|[1-9]\d{0,3})$/.test(raw) ||
    !["all","pending","overdue","settled","refund_due"].includes(state) ||
    !/^[1-9]\d{3}-\d\d-\d\d$/.test(asOf) || !Number.isFinite(Date.parse(asOf)) ||
    new Date(asOf).toISOString().slice(0,10)!==asOf) return error("INVALID_INPUT",400);
  const offset=Number(raw);
  const {results}=await db.prepare(invoicePortfolioSql).bind(session,Date.now(),asOf,state,family,bookId,exporting?500:25,offset).all<Row>();
  // Empty actor means the account or session is no longer live. The outer
  // join retains a single null scope for a live actor without report access.
  if(!results.length) return error("AUTH_REQUIRED",401);
  if(!results[0].authorized) return error("NOT_FOUND",404);
  const {currency,holderId,holderName,issuerTaxId,assignmentId,timeZone,invoiceCount,totalDue,overdue,totalRefund,overflow,mismatch}=results[0];
  if(!holderId || !assignmentId || !issuerTaxId || !/^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}$/.test(issuerTaxId))
    return error("INBOX_HOLDER_REQUIRED",422);
  const today=new Intl.DateTimeFormat("sv-SE",{timeZone,year:"numeric",month:"2-digit",day:"2-digit"}).format();
  if(asOf>today) return error("FUTURE_DATE",422);
  if(overflow) return error("PORTFOLIO_CAPACITY",422);
  if(mismatch) return error("INBOX_SCOPE_CHANGED",409);
  if(exporting && invoiceCount>500) return error("PORTFOLIO_EXPORT_CAPACITY",422);
  const invoices=results.filter(r=>r.invoiceId).map(({invoiceId,number,establishment,pointOfSale,date,dueDate,state,
    netMinor,netCollectedMinor,dueMinor,refundDueMinor})=>({invoiceId,number,establishment,pointOfSale,date,dueDate,state,
    netMinor,netCollectedMinor,dueMinor,refundDueMinor}));
  return Response.json({bookId,holderId,holderName,issuerTaxId,currency,asOf,state,reviewRequired:true,
    totals:{invoiceCount,dueMinor:totalDue,overdueMinor:overdue,refundDueMinor:totalRefund},invoices,
    nextOffset:!exporting && offset+25<invoiceCount?offset+25:null},{headers});
}
