import type {Database} from "./database.ts";
import {authenticatedSessionHash,authenticatedUserSql} from "./identity/routes.ts";
import {paymentMethods} from "./domain/payment-splits.ts";

const settlementMethodNames=[...paymentMethods,"unclassified"] as const;
const settlementMethodValues=settlementMethodNames.map((method,index)=>`('${method}',${index})`).join(",");

// Use scoped, date-indexed branches of result_lines_v2. Joining the full UNION view
// once per holder can materialize unrelated families, payments and transfers.
// Monetary aggregates stay INTEGER in SQLite and cross the D1 boundary as TEXT.
export const fiscalWorkpaperSql=`WITH actor AS MATERIALIZED (${authenticatedUserSql}), settlement_method_names(method,position) AS (VALUES ${settlementMethodValues}), holder AS MATERIALIZED (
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
), history_scope AS MATERIALIZED (
  -- Keep holder-wide integrity and capacity checks, but defer amount/tax
  -- projections until we know which invoices have activity in this month.
  SELECT e.book_id,e.event_id,e.invoice_id,e.version,e.event,json_extract(e.event,'$.date') AS event_date,
    json_extract(e.event,'$.kind') AS action,
    CASE WHEN json_extract(e.event,'$.kind') NOT IN ('issued','credit') THEN 1
      WHEN json_type(e.event,'$.baseMinor')='text' AND json_type(e.event,'$.taxMinor')='text'
        AND json_extract(e.event,'$.baseMinor') GLOB '[0-9]*' AND json_extract(e.event,'$.baseMinor') NOT GLOB '*[^0-9]*'
        AND json_extract(e.event,'$.taxMinor') GLOB '[0-9]*' AND json_extract(e.event,'$.taxMinor') NOT GLOB '*[^0-9]*'
        AND length(json_extract(e.event,'$.baseMinor'))<=13 AND length(json_extract(e.event,'$.taxMinor'))<=13
        AND CAST(json_extract(e.event,'$.baseMinor') AS INTEGER)+CAST(json_extract(e.event,'$.taxMinor') AS INTEGER)=CAST(json_extract(e.event,'$.amountMinor') AS INTEGER)
      THEN 1 ELSE 0 END AS tax_available,
    (json_extract(e.event,'$.kind') IN ('issued','credit') AND json_type(e.event,'$.baseMinor') IS NULL
      AND json_type(e.event,'$.taxMinor') IS NULL) AS tax_legacy_missing,
    (p.id IS NULL OR b.assignment_id IS NOT p.assignment_id OR b.issuer_tax_id IS NOT h.tax_identifier
      OR b.currency IS NOT p.currency OR json_extract(e.event,'$.issuerTaxId') IS NOT h.tax_identifier
      OR json_extract(e.event,'$.currency') IS NOT p.currency) AS mismatch
  FROM holder h CROSS JOIN invoice_inbox_events e ON e.family_id=h.family_id AND e.legal_entity_id=h.id
  CROSS JOIN invoice_inbox_batches b ON b.family_id=e.family_id AND b.book_id=e.book_id
    AND b.legal_entity_id=e.legal_entity_id AND b.id=e.batch_id
  LEFT JOIN projects p ON p.family_id=e.family_id AND p.id=e.book_id
  WHERE h.country='EC' LIMIT 5001
), report_invoices AS MATERIALIZED (
  SELECT DISTINCT book_id,invoice_id FROM history_scope WHERE event_date BETWEEN ? AND ?
), history AS MATERIALIZED (
  -- Load every version of each invoice touched in the selected month. Older
  -- credits are needed for void residuals; future versions remain ordered and
  -- cannot affect a prior row in the cumulative window below.
  SELECT s.book_id,s.event_id,s.invoice_id,s.version,s.event,s.event_date,s.action,
    CAST(json_extract(s.event,'$.amountMinor') AS INTEGER) AS amount,
    CASE WHEN json_type(s.event,'$.baseMinor')='text' AND json_extract(s.event,'$.baseMinor') GLOB '[0-9]*'
      AND json_extract(s.event,'$.baseMinor') NOT GLOB '*[^0-9]*' AND length(json_extract(s.event,'$.baseMinor'))<=13
      THEN CAST(json_extract(s.event,'$.baseMinor') AS INTEGER) END AS base_amount,
    CASE WHEN json_type(s.event,'$.taxMinor')='text' AND json_extract(s.event,'$.taxMinor') GLOB '[0-9]*'
      AND json_extract(s.event,'$.taxMinor') NOT GLOB '*[^0-9]*' AND length(json_extract(s.event,'$.taxMinor'))<=13
      THEN CAST(json_extract(s.event,'$.taxMinor') AS INTEGER) END AS tax_amount,
    s.tax_available
  FROM report_invoices i JOIN history_scope s ON s.book_id=i.book_id AND s.invoice_id=i.invoice_id
), commercial AS (
  -- A void cancels only the residual document after prior credits. Future
  -- payments and later corrections must never rewrite a previous month's flows.
  SELECT book_id,event_date,action,amount,base_amount,tax_amount,tax_available,
    SUM(CASE action WHEN 'issued' THEN amount WHEN 'credit' THEN -amount ELSE 0 END)
    OVER (PARTITION BY book_id,invoice_id ORDER BY version ROWS UNBOUNDED PRECEDING) AS residual,
    SUM(CASE action WHEN 'issued' THEN base_amount WHEN 'credit' THEN -base_amount ELSE 0 END)
    OVER (PARTITION BY book_id,invoice_id ORDER BY version ROWS UNBOUNDED PRECEDING) AS residual_base,
    SUM(CASE action WHEN 'issued' THEN tax_amount WHEN 'credit' THEN -tax_amount ELSE 0 END)
    OVER (PARTITION BY book_id,invoice_id ORDER BY version ROWS UNBOUNDED PRECEDING) AS residual_tax,
    MIN(CASE WHEN action IN ('issued','credit') THEN tax_available ELSE 1 END)
    OVER (PARTITION BY book_id,invoice_id ORDER BY version ROWS UNBOUNDED PRECEDING) AS tax_history_available
  FROM history
), documents AS (
  SELECT book_id,SUM(action='issued') AS issued_count,
    SUM(CASE WHEN action='issued' THEN amount ELSE 0 END) AS issued,
    SUM(CASE WHEN action='credit' THEN amount ELSE 0 END) AS credited,
    SUM(CASE WHEN action='voided' THEN residual ELSE 0 END) AS voided,
    SUM(CASE WHEN action='paid' THEN amount ELSE 0 END) AS collected,
    SUM(CASE WHEN action='refunded' THEN amount ELSE 0 END) AS refunded
  FROM commercial WHERE event_date BETWEEN ? AND ? GROUP BY book_id
), tax_documents AS (
  SELECT book_id,
    SUM(CASE WHEN action='issued' THEN base_amount ELSE 0 END) AS issued_base,
    SUM(CASE WHEN action='issued' THEN tax_amount ELSE 0 END) AS issued_tax,
    SUM(CASE WHEN action='credit' THEN base_amount ELSE 0 END) AS credited_base,
    SUM(CASE WHEN action='credit' THEN tax_amount ELSE 0 END) AS credited_tax,
    SUM(CASE WHEN action='voided' THEN residual_base ELSE 0 END) AS voided_base,
    SUM(CASE WHEN action='voided' THEN residual_tax ELSE 0 END) AS voided_tax,
    MIN(CASE WHEN action IN ('issued','credit') THEN tax_available
      WHEN action='voided' THEN tax_history_available ELSE 1 END) AS available
  FROM commercial WHERE event_date BETWEEN ? AND ? GROUP BY book_id
), settlement_events AS MATERIALIZED (
  SELECT book_id,event_id,action,amount,event,json_type(event,'$.lines') AS lines_type
  FROM history WHERE action IN ('paid','refunded') AND event_date BETWEEN ? AND ?
), settlement_line_rows AS (
  SELECT s.book_id,s.event_id,s.action,s.amount,s.lines_type,j.key AS line_key,
    j.type AS line_type,CASE WHEN j.type='object' THEN json_extract(j.value,'$.method') END AS method,
    CASE WHEN j.type='object' THEN json_type(j.value,'$.method') END AS method_type,
    CASE WHEN j.type='object' THEN json_extract(j.value,'$.amountMinor') END AS part_text,
    CASE WHEN j.type='object' THEN json_type(j.value,'$.amountMinor') END AS part_type,
    CASE WHEN j.type='object' THEN (SELECT COUNT(*) FROM json_each(j.value)) ELSE 0 END AS property_count
  FROM settlement_events s LEFT JOIN json_each(s.event,'$.lines') j
), settlement_validation AS (
  SELECT book_id,event_id,action,amount,lines_type,COUNT(line_key) AS line_count,
    COALESCE(SUM(CASE WHEN part_type='text' AND part_text GLOB '[1-9]*' AND part_text NOT GLOB '*[^0-9]*'
      AND length(part_text)<=13 THEN CAST(part_text AS INTEGER) ELSE 0 END),0) AS line_total,
    COUNT(DISTINCT method) AS distinct_methods,
    MAX(CASE WHEN line_key IS NOT NULL AND (line_type IS NOT 'object' OR property_count<>2
      OR method_type IS NOT 'text' OR method IS NULL OR method NOT IN (${paymentMethods.map(method=>`'${method}'`).join(",")})
      OR part_type IS NOT 'text' OR part_text IS NULL OR part_text NOT GLOB '[1-9]*'
      OR part_text GLOB '*[^0-9]*' OR length(part_text)>13 OR CAST(part_text AS INTEGER)>1000000000000)
      THEN 1 ELSE 0 END) AS bad_line
  FROM settlement_line_rows GROUP BY book_id,event_id,action,amount,lines_type
), settlement_parts AS (
  -- Old imported events without a lines array retain their amount under an explicit unknown method.
  SELECT book_id,action,'unclassified' AS method,amount AS part_minor
  FROM settlement_validation WHERE lines_type IS NULL AND line_count=0
  UNION ALL
  SELECT r.book_id,r.action,r.method,CAST(r.part_text AS INTEGER)
  FROM settlement_line_rows r JOIN settlement_validation v
    ON v.book_id=r.book_id AND v.event_id=r.event_id AND v.action=r.action
  WHERE v.lines_type='array' AND v.line_count BETWEEN 1 AND 10 AND v.bad_line=0
    AND v.line_total=v.amount AND v.distinct_methods=v.line_count
), settlement_by_method AS (
  SELECT book_id,method,
    SUM(CASE WHEN action='paid' THEN part_minor ELSE 0 END) AS collected,
    SUM(CASE WHEN action='refunded' THEN part_minor ELSE 0 END) AS refunded
  FROM settlement_parts GROUP BY book_id,method
), settlement_reports AS (
  SELECT p.id AS book_id,
    (SELECT json_group_array(json_object('method',m.method,'amountMinor',CAST(COALESCE(s.collected,0) AS TEXT)))
      FROM (SELECT method FROM settlement_method_names ORDER BY position) m
      LEFT JOIN settlement_by_method s ON s.book_id=p.id AND s.method=m.method) AS collections_json,
    (SELECT json_group_array(json_object('method',m.method,'amountMinor',CAST(COALESCE(s.refunded,0) AS TEXT)))
      FROM (SELECT method FROM settlement_method_names ORDER BY position) m
      LEFT JOIN settlement_by_method s ON s.book_id=p.id AND s.method=m.method) AS refunds_json
  FROM projects p
)
SELECT h.id IS NOT NULL AS authorized,h.name AS holderName,h.tax_identifier AS taxIdentifier,h.country,h.archived_at IS NOT NULL AS holderArchived,
  (SELECT COUNT(*) FROM projects)>100 OR (SELECT COUNT(*) FROM lines)>20000 OR (SELECT COUNT(*) FROM history_scope)>5000 AS overflow,
  EXISTS (SELECT 1 FROM history_scope WHERE mismatch) OR EXISTS (SELECT 1 FROM lines WHERE mismatch) AS mismatch,
  EXISTS (SELECT 1 FROM history_scope WHERE action IN ('issued','credit') AND tax_available=0 AND tax_legacy_missing=0) AS taxMismatch,
  EXISTS (SELECT 1 FROM settlement_validation WHERE lines_type IS NOT NULL AND
    (lines_type<>'array' OR line_count NOT BETWEEN 1 AND 10 OR bad_line<>0 OR line_total<>amount OR distinct_methods<>line_count)) AS settlementMismatch,
  p.id AS bookId,p.name AS bookName,p.currency,p.archived_at IS NOT NULL AS archived,
  CAST(COALESCE(l.income,0) AS TEXT) AS incomeMinor,CAST(COALESCE(l.expense,0) AS TEXT) AS expenseMinor,
  COALESCE(d.issued_count,0) AS invoiceCount,CAST(COALESCE(d.issued,0) AS TEXT) AS issuedMinor,
  CAST(COALESCE(d.credited,0) AS TEXT) AS creditedMinor,CAST(COALESCE(d.voided,0) AS TEXT) AS voidedMinor,
  CAST(COALESCE(d.collected,0) AS TEXT) AS collectedMinor,CAST(COALESCE(d.refunded,0) AS TEXT) AS refundedMinor,
  COALESCE(s.collections_json,'[]') AS collectionsJson,COALESCE(s.refunds_json,'[]') AS refundsJson,
  COALESCE(td.available,1) AS taxBreakdownAvailable,
  CAST(COALESCE(td.issued_base,0) AS TEXT) AS issuedBaseMinor,CAST(COALESCE(td.issued_tax,0) AS TEXT) AS issuedTaxMinor,
  CAST(COALESCE(td.credited_base,0) AS TEXT) AS creditedBaseMinor,CAST(COALESCE(td.credited_tax,0) AS TEXT) AS creditedTaxMinor,
  CAST(COALESCE(td.voided_base,0) AS TEXT) AS voidedBaseMinor,CAST(COALESCE(td.voided_tax,0) AS TEXT) AS voidedTaxMinor
FROM actor LEFT JOIN holder h ON 1 LEFT JOIN projects p ON 1
LEFT JOIN ledger l ON l.book_id=p.id LEFT JOIN documents d ON d.book_id=p.id LEFT JOIN tax_documents td ON td.book_id=p.id
LEFT JOIN settlement_reports s ON s.book_id=p.id
ORDER BY p.currency,p.name COLLATE NOCASE,p.id`;

const amounts=["incomeMinor","expenseMinor","issuedMinor","creditedMinor","voidedMinor","collectedMinor","refundedMinor"] as const;
const taxAmounts=["issuedBaseMinor","issuedTaxMinor","creditedBaseMinor","creditedTaxMinor","voidedBaseMinor","voidedTaxMinor"] as const;
type Values=Record<typeof amounts[number],string>;
type Row=Values & {
  authorized:number;
  holderName:string;country:string;taxIdentifier:string|null;holderArchived:number;overflow:number;mismatch:number;settlementMismatch:number;taxMismatch:number;
  bookId:string|null;bookName:string;currency:string;archived:number;invoiceCount:number;
  collectionsJson:string;refundsJson:string;
  taxBreakdownAvailable:number;
} & Record<typeof taxAmounts[number],string>;
type Total=Values & {currency:string;bookCount:number;invoiceCount:number};
type MethodAmount={method:string;amountMinor:string};
type SettlementValues={collectionsByMethod:MethodAmount[];refundsByMethod:MethodAmount[]};
type TaxBreakdown=Record<typeof taxAmounts[number],string> & {documentBaseNetMinor:string;documentTaxNetMinor:string};
type TaxValues={taxBreakdown:TaxBreakdown|null};
type ReportTotal=Total & SettlementValues & TaxValues;
function taxBreakdown(row:Row):TaxBreakdown|null {
  if(!row.taxBreakdownAvailable) return null;
  const values=Object.fromEntries(taxAmounts.map(key=>[key,row[key]])) as Record<typeof taxAmounts[number],string>;
  const issue=BigInt(values.issuedBaseMinor)+BigInt(values.issuedTaxMinor);
  const credit=BigInt(values.creditedBaseMinor)+BigInt(values.creditedTaxMinor);
  const voided=BigInt(values.voidedBaseMinor)+BigInt(values.voidedTaxMinor);
  if(issue!==BigInt(row.issuedMinor) || credit!==BigInt(row.creditedMinor) || voided!==BigInt(row.voidedMinor))
    throw new Error("FISCAL_DOCUMENT_CHANGED");
  const documentBaseNetMinor=String(BigInt(values.issuedBaseMinor)-BigInt(values.creditedBaseMinor)-BigInt(values.voidedBaseMinor));
  const documentTaxNetMinor=String(BigInt(values.issuedTaxMinor)-BigInt(values.creditedTaxMinor)-BigInt(values.voidedTaxMinor));
  if(BigInt(documentBaseNetMinor)+BigInt(documentTaxNetMinor)!==BigInt(row.issuedMinor)-BigInt(row.creditedMinor)-BigInt(row.voidedMinor))
    throw new Error("FISCAL_DOCUMENT_CHANGED");
  return {...values,documentBaseNetMinor,documentTaxNetMinor};
}
function nets(values:Values) {
  return {netMinor:String(BigInt(values.incomeMinor)-BigInt(values.expenseMinor)),
    documentNetMinor:String(BigInt(values.issuedMinor)-BigInt(values.creditedMinor)-BigInt(values.voidedMinor))};
}

function settlementValues(row:Row):SettlementValues {
  let collectionsByMethod:MethodAmount[],refundsByMethod:MethodAmount[];
  try{
    collectionsByMethod=JSON.parse(row.collectionsJson) as MethodAmount[];
    refundsByMethod=JSON.parse(row.refundsJson) as MethodAmount[];
  }catch{throw new Error("FISCAL_SETTLEMENT_CHANGED");}
  const verify=(entries:MethodAmount[],expected:string)=>{
    if(!Array.isArray(entries) || entries.length!==settlementMethodNames.length) throw new Error("FISCAL_SETTLEMENT_CHANGED");
    const seen=new Set<string>();
    let sum=0n;
    for(const entry of entries){
      if(!entry || !settlementMethodNames.includes(entry.method as typeof settlementMethodNames[number]) || seen.has(entry.method) ||
        typeof entry.amountMinor!=="string" || !/^(0|[1-9]\d*)$/.test(entry.amountMinor)) throw new Error("FISCAL_SETTLEMENT_CHANGED");
      seen.add(entry.method);
      sum+=BigInt(entry.amountMinor);
    }
    if(seen.size!==settlementMethodNames.length || sum!==BigInt(expected)) throw new Error("FISCAL_SETTLEMENT_CHANGED");
  };
  verify(collectionsByMethod,row.collectedMinor);
  verify(refundsByMethod,row.refundedMinor);
  return {collectionsByMethod,refundsByMethod};
}

function mergeSettlement(target:SettlementValues,source:SettlementValues){
  for(const key of ["collectionsByMethod","refundsByMethod"] as const){
    const previous=new Map(target[key].map(entry=>[entry.method,BigInt(entry.amountMinor)]));
    for(const entry of source[key]) previous.set(entry.method,(previous.get(entry.method)??0n)+BigInt(entry.amountMinor));
    target[key]=settlementMethodNames.map(method=>({method,amountMinor:String(previous.get(method)??0n)}));
  }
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
  const {results}=await db.prepare(fiscalWorkpaperSql).bind(session,Date.now(),family,entity,...period,...period,...period,...period,...period,...period).all<Row>();
  // Empty actor means the account or session is no longer live. The outer
  // join retains a single null scope for a live actor without report access.
  if(!results.length) return error("AUTH_REQUIRED",401);
  if(!results[0].authorized) return error("NOT_FOUND",404);
  const {country,holderName,taxIdentifier,holderArchived,overflow,mismatch,settlementMismatch,taxMismatch}=results[0];
  if(country!=="EC") return error("ECUADOR_ONLY",422);
  if(!taxIdentifier || !/^\d{13}$/.test(taxIdentifier)) return error("RUC_REQUIRED",422);
  if(overflow) return error("FISCAL_CAPACITY",422);
  if(mismatch) return error("FISCAL_SCOPE_CHANGED",409);
  if(settlementMismatch) return error("FISCAL_SETTLEMENT_CHANGED",409);
  if(taxMismatch) return error("FISCAL_DOCUMENT_CHANGED",409);
  const totals=new Map<string,ReportTotal>();
  const projects=[];
  for(const row of results){
    const {bookId,bookName,archived,currency,invoiceCount}=row;
    if(!bookId) continue;
    const fields=Object.fromEntries(amounts.map(key=>[key,row[key]])) as Values;
    const settlement=settlementValues(row);
    const tax=taxBreakdown(row);
    projects.push({bookId,bookName,archived:Boolean(archived),currency,invoiceCount,...fields,...nets(fields),...settlement,taxBreakdown:tax});
    const total=totals.get(currency);
    if(!total) totals.set(currency,{currency,bookCount:1,invoiceCount,...fields,
      collectionsByMethod:settlement.collectionsByMethod.map(entry=>({...entry})),
      refundsByMethod:settlement.refundsByMethod.map(entry=>({...entry})),
      taxBreakdown:tax ? {...tax}:null});
    else {
      total.bookCount++;
      total.invoiceCount+=invoiceCount;
      for(const key of amounts) total[key]=String(BigInt(total[key])+BigInt(row[key]));
      mergeSettlement(total,settlement);
      if(!tax || !total.taxBreakdown) total.taxBreakdown=null;
      else for(const key of taxAmounts) total.taxBreakdown[key]=String(BigInt(total.taxBreakdown[key])+BigInt(tax[key]));
      if(total.taxBreakdown){
        total.taxBreakdown.documentBaseNetMinor=String(BigInt(total.taxBreakdown.issuedBaseMinor)-BigInt(total.taxBreakdown.creditedBaseMinor)-BigInt(total.taxBreakdown.voidedBaseMinor));
        total.taxBreakdown.documentTaxNetMinor=String(BigInt(total.taxBreakdown.issuedTaxMinor)-BigInt(total.taxBreakdown.creditedTaxMinor)-BigInt(total.taxBreakdown.voidedTaxMinor));
      }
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
