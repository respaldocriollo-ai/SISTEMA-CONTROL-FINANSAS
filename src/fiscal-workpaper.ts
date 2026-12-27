import type {Database} from "./database.ts";
import {authenticatedSessionHash,authenticatedUserSql} from "./identity/routes.ts";

// Use scoped, date-indexed branches of result_lines_v2. Joining the full UNION view
// once per holder can materialize unrelated families, payments and transfers.
// Monetary aggregates stay INTEGER in SQLite and cross the D1 boundary as TEXT.
export const fiscalWorkpaperSql=`WITH actor AS MATERIALIZED (${authenticatedUserSql}), holder AS MATERIALIZED (
  SELECT l.family_id,l.id,l.name,l.country,l.tax_identifier,l.archived_at
  FROM legal_entities l JOIN family_memberships m ON m.family_id=l.family_id AND m.user_id=(SELECT id FROM actor)
  WHERE l.family_id=? AND l.id=? AND m.revoked_at IS NULL AND m.role IN ('owner','administrator')
), projects AS MATERIALIZED (
  SELECT b.family_id,b.id,b.name,b.currency,b.archived_at,
    (SELECT id FROM book_legal_entity_events h WHERE h.family_id=b.family_id AND h.book_id=b.id
      ORDER BY rowid DESC LIMIT 1) AS assignment_id
  FROM holder h CROSS JOIN books b ON b.family_id=h.family_id AND b.legal_entity_id=h.id
  WHERE h.country='EC' AND b.kind='project' LIMIT 101
), lines AS MATERIALIZED (
  SELECT p.id AS book_id,a.kind,CASE WHEN e.kind=a.kind THEN e.amount_minor ELSE -e.amount_minor END AS signed_minor,
    e.currency<>p.currency AS mismatch
  FROM projects p CROSS JOIN journal_entries e ON e.family_id=p.family_id AND e.book_id=p.id
  CROSS JOIN ledger_accounts a ON a.family_id=e.family_id AND a.book_id=e.book_id AND a.id=e.category_account_id
  WHERE e.effective_date BETWEEN ? AND ? AND a.kind IN ('income','expense')
  UNION ALL
  SELECT p.id,a.kind,CASE WHEN (a.kind='expense')=(x.side='debit') THEN x.amount_minor ELSE -x.amount_minor END,
    f.currency<>p.currency
  FROM projects p CROSS JOIN finance_events f ON f.family_id=p.family_id AND f.book_id=p.id
  CROSS JOIN finance_postings x ON x.family_id=f.family_id AND x.book_id=f.book_id AND x.event_id=f.id
  CROSS JOIN ledger_accounts a ON a.family_id=x.family_id AND a.book_id=x.book_id AND a.id=x.account_id
  WHERE f.effective_date BETWEEN ? AND ? AND a.kind IN ('income','expense')
  LIMIT 20001
), ledger AS (
  SELECT book_id,SUM(CASE WHEN kind='income' THEN signed_minor ELSE 0 END) AS income,
    SUM(CASE WHEN kind='expense' THEN signed_minor ELSE 0 END) AS expense
  FROM lines GROUP BY book_id
), history AS MATERIALIZED (
  SELECT e.book_id,e.invoice_id,e.version,json_extract(e.event,'$.date') AS event_date,
    json_extract(e.event,'$.kind') AS action,CAST(json_extract(e.event,'$.amountMinor') AS INTEGER) AS amount,
    (p.id IS NULL OR b.assignment_id IS NOT p.assignment_id OR b.issuer_tax_id IS NOT h.tax_identifier
      OR b.currency IS NOT p.currency OR json_extract(e.event,'$.issuerTaxId') IS NOT h.tax_identifier
      OR json_extract(e.event,'$.currency') IS NOT p.currency) AS mismatch
  FROM holder h CROSS JOIN invoice_inbox_events e ON e.family_id=h.family_id AND e.legal_entity_id=h.id
  CROSS JOIN invoice_inbox_batches b ON b.family_id=e.family_id AND b.book_id=e.book_id
    AND b.legal_entity_id=e.legal_entity_id AND b.id=e.batch_id
  LEFT JOIN projects p ON p.family_id=e.family_id AND p.id=e.book_id
  WHERE h.country='EC' LIMIT 5001
), commercial AS (
  -- A void cancels only the residual document after prior credits. Future
  -- payments and later corrections must never rewrite a previous month's flows.
  SELECT book_id,event_date,action,amount,
    SUM(CASE action WHEN 'issued' THEN amount WHEN 'credit' THEN -amount ELSE 0 END)
    OVER (PARTITION BY book_id,invoice_id ORDER BY version ROWS UNBOUNDED PRECEDING) AS residual
  FROM history
), documents AS (
  SELECT book_id,SUM(action='issued') AS issued_count,
    SUM(CASE WHEN action='issued' THEN amount ELSE 0 END) AS issued,
    SUM(CASE WHEN action='credit' THEN amount ELSE 0 END) AS credited,
    SUM(CASE WHEN action='voided' THEN residual ELSE 0 END) AS voided,
    SUM(CASE WHEN action='paid' THEN amount ELSE 0 END) AS collected,
    SUM(CASE WHEN action='refunded' THEN amount ELSE 0 END) AS refunded
  FROM commercial WHERE event_date BETWEEN ? AND ? GROUP BY book_id
)
SELECT h.id IS NOT NULL AS authorized,h.name AS holderName,h.tax_identifier AS taxIdentifier,h.country,h.archived_at IS NOT NULL AS holderArchived,
  (SELECT COUNT(*) FROM projects)>100 OR (SELECT COUNT(*) FROM lines)>20000 OR (SELECT COUNT(*) FROM history)>5000 AS overflow,
  EXISTS (SELECT 1 FROM history WHERE mismatch) OR EXISTS (SELECT 1 FROM lines WHERE mismatch) AS mismatch,
  p.id AS bookId,p.name AS bookName,p.currency,p.archived_at IS NOT NULL AS archived,
  CAST(COALESCE(l.income,0) AS TEXT) AS incomeMinor,CAST(COALESCE(l.expense,0) AS TEXT) AS expenseMinor,
  COALESCE(d.issued_count,0) AS invoiceCount,CAST(COALESCE(d.issued,0) AS TEXT) AS issuedMinor,
  CAST(COALESCE(d.credited,0) AS TEXT) AS creditedMinor,CAST(COALESCE(d.voided,0) AS TEXT) AS voidedMinor,
  CAST(COALESCE(d.collected,0) AS TEXT) AS collectedMinor,CAST(COALESCE(d.refunded,0) AS TEXT) AS refundedMinor
FROM actor LEFT JOIN holder h ON 1 LEFT JOIN projects p ON 1
LEFT JOIN ledger l ON l.book_id=p.id LEFT JOIN documents d ON d.book_id=p.id
ORDER BY p.currency,p.name COLLATE NOCASE,p.id`;

const amounts=["incomeMinor","expenseMinor","issuedMinor","creditedMinor","voidedMinor","collectedMinor","refundedMinor"] as const;
type Values=Record<typeof amounts[number],string>;
type Row=Values & {
  authorized:number;
  holderName:string;country:string;taxIdentifier:string|null;holderArchived:number;overflow:number;mismatch:number;
  bookId:string|null;bookName:string;currency:string;archived:number;invoiceCount:number;
};
type Total=Values & {currency:string;bookCount:number;invoiceCount:number};
function nets(values:Values) {
  return {netMinor:String(BigInt(values.incomeMinor)-BigInt(values.expenseMinor)),
    documentNetMinor:String(BigInt(values.issuedMinor)-BigInt(values.creditedMinor)-BigInt(values.voidedMinor))};
}

export async function fiscalWorkpaperRoute(request:Request,db:Database,headers:Headers){
  const url=new URL(request.url);
  const match=/^\/api\/v1\/families\/([\w-]{1,128})\/legal-entities\/([\w-]{1,128})\/fiscal-workpaper$/.exec(url.pathname);
  if(!match) return;
  const error=(code:string,status:number)=>Response.json({code,requestId:headers.get("x-request-id")},{status,headers});
  if(request.method!=="GET") return error("METHOD_NOT_ALLOWED",405);
  const session=await authenticatedSessionHash(request);
  if(!session) return error("AUTH_REQUIRED",401);
  const month=url.searchParams.get("month")??"";
  if(!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month) || url.searchParams.getAll("month").length!==1)
    return error("INVALID_MONTH",400);
  const [,family,entity]=match;
  const [year,number]=month.split("-").map(Number);
  const period=[month+"-01",new Date(Date.UTC(year,number,0)).toISOString().slice(0,10)];
  const {results}=await db.prepare(fiscalWorkpaperSql).bind(session,Date.now(),family,entity,...period,...period,...period).all<Row>();
  // Empty actor means the account or session is no longer live. The outer
  // join retains a single null scope for a live actor without report access.
  if(!results.length) return error("AUTH_REQUIRED",401);
  if(!results[0].authorized) return error("NOT_FOUND",404);
  const {country,holderName,taxIdentifier,holderArchived,overflow,mismatch}=results[0];
  if(country!=="EC") return error("ECUADOR_ONLY",422);
  if(!taxIdentifier || !/^\d{13}$/.test(taxIdentifier)) return error("RUC_REQUIRED",422);
  if(overflow) return error("FISCAL_CAPACITY",422);
  if(mismatch) return error("FISCAL_SCOPE_CHANGED",409);
  const totals=new Map<string,Total>();
  const projects=[];
  for(const row of results){
    const {bookId,bookName,archived,currency,invoiceCount}=row;
    if(!bookId) continue;
    const fields=Object.fromEntries(amounts.map(key=>[key,row[key]])) as Values;
    projects.push({bookId,bookName,archived:Boolean(archived),currency,invoiceCount,...fields,...nets(fields)});
    const total=totals.get(currency);
    if(!total) totals.set(currency,{currency,bookCount:1,invoiceCount,...fields});
    else {
      total.bookCount++;
      total.invoiceCount+=invoiceCount;
      for(const key of amounts) total[key]=String(BigInt(total[key])+BigInt(row[key]));
    }
  }
  const warnings=["UNVERIFIED_RUC","INTERNAL_REVIEW_ONLY","INBOX_SEPARATE"];
  if([...totals.keys()].some(currency=>currency!=="USD")) warnings.push("NON_USD");
  if(projects.some(p=>p.archived)) warnings.push("ARCHIVED_PROJECTS");
  if(holderArchived) warnings.push("ARCHIVED_HOLDER");
  if(!projects.length) warnings.push("NO_PROJECTS");
  return Response.json({month,holder:{id:entity,name:holderName,country,taxIdentifier,archived:Boolean(holderArchived)},
    reviewRequired:true,warnings,projects,totals:[...totals.values()].map(total=>({...total,...nets(total)}))},{headers});
}
