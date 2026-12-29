import type {Database} from "./database.ts";
import {authenticatedUser} from "./identity/routes.ts";

// Equivalent to the cash branches of cash_lines_v2. Drive each branch through
// the account indexes rather than materializing other accounts or other families.
export const accountStatementSql=`WITH scope AS MATERIALIZED (
  SELECT b.family_id,b.id,b.name AS bookName,b.currency,a.id AS accountId,a.name AS accountName,
    a.archived_at IS NOT NULL AS archived,? AS startDate,? AS endDate
  FROM books b JOIN ledger_accounts a ON a.family_id=b.family_id AND a.book_id=b.id
  JOIN family_memberships m ON m.family_id=b.family_id AND m.user_id=? AND m.revoked_at IS NULL
    AND m.role IN ('owner','administrator','reader')
  WHERE b.family_id=? AND b.id=? AND b.archived_at IS NULL AND a.id=? AND a.kind='cash'
), reconciliation AS (
  SELECT r.id,r.created_at,r.statement_opening_minor,r.statement_closing_minor,r.variance_minor,r.currency
  FROM scope s CROSS JOIN account_reconciliations r ON r.family_id=s.family_id AND r.book_id=s.id
    AND r.account_id=s.accountId AND r.period_start=s.startDate AND r.period_end=s.endDate
  ORDER BY r.created_at DESC,r.rowid DESC LIMIT 1
), movements AS MATERIALIZED (
  SELECT 'entry' AS sourceKind,e.id AS sourceId,p.ordinal,e.effective_date AS effectiveDate,e.created_at AS createdAt,
    p.method,e.kind AS operation,e.reversal_of_entry_id AS reversalOf,e.category_account_id AS otherId,
    CASE e.kind WHEN 'income' THEN p.amount_minor ELSE -p.amount_minor END AS amount,e.currency
  FROM scope s CROSS JOIN journal_payments p ON p.family_id=s.family_id AND p.book_id=s.id AND p.account_id=s.accountId
  CROSS JOIN journal_entries e ON e.family_id=p.family_id AND e.book_id=p.book_id AND e.id=p.entry_id
  WHERE e.effective_date<=s.endDate
  UNION ALL
  SELECT 'transfer',t.id,0,t.effective_date,t.created_at,'transfer','transfer_out',NULL,t.to_account_id,-t.amount_minor,t.currency
  FROM scope s CROSS JOIN journal_transfers t ON t.family_id=s.family_id AND t.book_id=s.id
    AND t.from_account_id=s.accountId AND t.effective_date<=s.endDate
  UNION ALL
  SELECT 'transfer',t.id,1,t.effective_date,t.created_at,'transfer','transfer_in',NULL,t.from_account_id,t.amount_minor,t.currency
  FROM scope s CROSS JOIN journal_transfers t ON t.family_id=s.family_id AND t.book_id=s.id
    AND t.to_account_id=s.accountId AND t.effective_date<=s.endDate
  UNION ALL
  SELECT 'finance',f.id,x.ordinal,f.effective_date,f.recorded_at,f.method,f.operation,f.reversal_of_event_id,f.contract_id,
    CASE x.side WHEN 'debit' THEN x.amount_minor ELSE -x.amount_minor END,f.currency
  FROM scope s CROSS JOIN finance_events f ON f.family_id=s.family_id AND f.book_id=s.id
    AND f.cash_account_id=s.accountId AND f.effective_date<=s.endDate
  CROSS JOIN finance_postings x ON x.family_id=f.family_id AND x.book_id=f.book_id AND x.event_id=f.id
    AND x.account_id=s.accountId
  UNION ALL
  SELECT 'change',x.id,0,x.effective_date,x.created_at,'cash','change_'||x.kind,NULL,NULL,x.delta_minor,s.currency
  FROM scope s CROSS JOIN change_events x ON x.family_id=s.family_id AND x.book_id=s.id
    AND x.account_id=s.accountId AND x.effective_date<=s.endDate
  LIMIT 20001
), summary AS (
  SELECT COUNT(*) AS historyCount,COUNT(*) FILTER(WHERE effectiveDate>=s.startDate) AS periodCount,
    CAST(COALESCE(SUM(CASE WHEN effectiveDate<s.startDate THEN amount ELSE 0 END),0) AS TEXT) AS openingMinor,
    COUNT(*) FILTER(WHERE m.currency<>s.currency) AS mismatches
  FROM scope s CROSS JOIN movements m
), ordered AS (
  SELECT d.*,COALESCE(c.name,a.name,CASE WHEN d.sourceKind='change' THEN s.accountName END) AS description,
    SUM(d.amount) OVER (ORDER BY d.effectiveDate,d.createdAt,d.sourceKind,d.sourceId,d.ordinal
      ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS running
  FROM scope s CROSS JOIN movements d
  LEFT JOIN ledger_accounts a ON d.sourceKind<>'finance' AND a.family_id=s.family_id AND a.book_id=s.id AND a.id=d.otherId
  LEFT JOIN finance_contracts c ON d.sourceKind='finance' AND c.family_id=s.family_id AND c.book_id=s.id AND c.id=d.otherId
  WHERE d.effectiveDate>=s.startDate AND (SELECT periodCount FROM summary)<=500 AND (SELECT historyCount FROM summary)<=20000
  ORDER BY d.effectiveDate,d.createdAt,d.sourceKind,d.sourceId,d.ordinal
), packed AS (
  SELECT COUNT(*) AS lineCount,
    CAST(COALESCE(SUM(amount) FILTER(WHERE amount>0),0) AS TEXT) AS inflow,
    CAST(-COALESCE(SUM(amount) FILTER(WHERE amount<0),0) AS TEXT) AS outflow,
    COUNT(*) FILTER(WHERE createdAt>(SELECT created_at FROM reconciliation)) AS laterMovements,
    json_group_array(json_object(
      'sourceKind',sourceKind,'sourceId',sourceId,'ordinal',ordinal,'effectiveDate',effectiveDate,
      'createdAt',createdAt,'method',method,'operation',operation,'reversalOf',reversalOf,
      'description',description,'signedMinor',CAST(amount AS TEXT),
      'balanceMinor',CAST(running+CAST((SELECT openingMinor FROM summary) AS INTEGER) AS TEXT)
    )) AS lines
  FROM ordered
)
SELECT s.bookName,s.currency,s.accountName,s.archived,summary.*,r.id AS reconciliationId,
  r.created_at AS reconciledAt,r.currency AS statementCurrency,
  CAST(r.statement_opening_minor AS TEXT) AS statementOpeningMinor,
  CAST(r.statement_closing_minor AS TEXT) AS statementClosingMinor,CAST(r.variance_minor AS TEXT) AS originalVarianceMinor,
  packed.*
FROM scope s CROSS JOIN summary CROSS JOIN packed LEFT JOIN reconciliation r ON 1`;

interface Row {
  bookName:string;currency:string;accountName:string;archived:number;historyCount:number;periodCount:number;
  openingMinor:string;mismatches:number;reconciliationId:string|null;reconciledAt:number;statementCurrency:string;
  statementOpeningMinor:string;statementClosingMinor:string;originalVarianceMinor:string;
  lineCount:number;inflow:string;outflow:string;laterMovements:number;lines:string;
}

function date(raw:string){
  return /^[1-9]\d{3}-\d\d-\d\d$/.test(raw) && Number.isFinite(Date.parse(raw)) &&
    new Date(raw).toISOString().slice(0,10)===raw;
}

export async function accountStatementRoute(request:Request,db:Database,headers:Headers){
  const url=new URL(request.url);
  const match=/^\/api\/v1\/books\/([\w-]{1,128})\/accounts\/([\w-]{1,128})\/statement$/.exec(url.pathname);
  if(!match) return;
  const error=(code:string,status:number)=>Response.json({code,requestId:headers.get("x-request-id")},{status,headers});
  if(request.method!=="GET") return error("METHOD_NOT_ALLOWED",405);
  const user=await authenticatedUser(request,db);
  if(!user) return error("AUTH_REQUIRED",401);
  const [,bookId,accountId]=match;
  const params=url.searchParams;
  const family=params.get("familyId")??"",from=params.get("from")??"",to=params.get("to")??"";
  if(!/^[\w-]{1,128}$/.test(family)||params.getAll("familyId").length!==1) return error("INVALID_INPUT",400);
  if(!date(from)||!date(to)||from>to||Date.parse(to)-Date.parse(from)>365*86400000||
    params.getAll("from").length!==1||params.getAll("to").length!==1) return error("INVALID_DATE_RANGE",400);
  const {results}=await db.prepare(accountStatementSql).bind(from,to,user.id,family,bookId,accountId).all<Row>();
  if(!results.length) return error("NOT_FOUND",404);
  const {bookName,accountName,currency,archived,historyCount,periodCount,openingMinor,mismatches,reconciliationId,
    reconciledAt,statementCurrency,statementOpeningMinor,statementClosingMinor,originalVarianceMinor}=results[0];
  if(historyCount>20000||periodCount>500) return error("STATEMENT_CAPACITY",422);
  if(mismatches || (reconciliationId && statementCurrency!==currency)) return error("STATEMENT_MISMATCH",409);
  const {lines,lineCount,inflow,outflow,laterMovements}=results[0];
  if(lineCount!==periodCount) return error("STATEMENT_MISMATCH",409);
  const net=BigInt(inflow)-BigInt(outflow);
  const balance=BigInt(openingMinor)+net;
  const reconciliation=reconciliationId?{
    id:reconciliationId,createdAt:reconciledAt,statementOpeningMinor,statementClosingMinor,originalVarianceMinor,laterMovements,
    openingDifferenceMinor:String(BigInt(statementOpeningMinor)-BigInt(openingMinor)),
    closingDifferenceMinor:String(BigInt(statementClosingMinor)-balance),
    varianceMinor:String(BigInt(statementClosingMinor)-BigInt(statementOpeningMinor)-net),
  }:null;
  // D1 encodes all user strings via json_object. Keep this exact array intact:
  // no per-line Worker deserialization, numeric coercion or repeated metadata.
  const meta=JSON.stringify({bookId,bookName,accountId,accountName,archived:Boolean(archived),currency,from,to,openingMinor,
    inflowMinor:inflow,outflowMinor:outflow,netMinor:String(net),closingMinor:String(balance),reconciliation});
  headers.set("content-type","application/json");
  return new Response(meta.slice(0,-1)+',"lines":'+lines+'}',{headers});
}
