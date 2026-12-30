import {validDate} from "./cash-closures.ts";
import type {Database} from "./database.ts";
import {authenticatedSessionHash, authenticatedUserSql} from "./identity/routes.ts";

const pageSize=100;

// Authorize the page and read notes in the same snapshot. The cut report may
// aggregate a whole account, but that permission never grants access to notes.
// Free visits predate grant IDs, so check both authorship and grant start time.
// Start with the day's journal index, then fetch each receipt's payment lines.
// Group by account as well as receipt so non-visit splits stay in the right box.
const notebookScope=`WITH actor AS MATERIALIZED (${authenticatedUserSql}),
scope AS MATERIALIZED (
  SELECT b.family_id family,b.id book,actor.id userId,
    CASE WHEN m.role IS NULL THEN g.id END grantId,g.created_at grantStart
  FROM actor JOIN books b ON b.family_id=? AND b.id=? AND b.kind='project' AND b.archived_at IS NULL
  LEFT JOIN family_memberships m ON m.family_id=b.family_id AND m.user_id=actor.id AND m.revoked_at IS NULL
  LEFT JOIN cashier_grants g ON g.family_id=b.family_id AND g.book_id=b.id AND g.user_id=actor.id AND g.revoked_at IS NULL
  WHERE (m.role IN ('owner','administrator') OR (m.role IS NULL AND g.id IS NOT NULL))
    AND NOT EXISTS (SELECT 1 FROM platform_archives a WHERE a.family_id=b.family_id)
), allowed AS MATERIALIZED (
  SELECT a.id FROM scope s CROSS JOIN cashier_accounts ca ON ca.grant_id=s.grantId
  CROSS JOIN ledger_accounts a ON a.family_id=s.family AND a.book_id=s.book AND a.id=ca.account_id AND a.archived_at IS NULL
)`;
const paidAccess=`(s.grantId IS NULL OR (j.actor_id=s.userId AND j.cashier_grant_id=s.grantId
    AND c.id IN (SELECT id FROM allowed) AND k.id IN (SELECT id FROM allowed)
    AND j.cash_account_id IN (SELECT id FROM allowed)))`;
const freeAccess=`(s.grantId IS NULL OR (f.actor_id=s.userId AND f.created_at>=s.grantStart
    AND f.account_id IN (SELECT id FROM allowed) AND f.category_id IN (SELECT id FROM allowed)))`;

// Use the notebook's authorization in the same statement as the private text.
// Aggregate reporting alone never grants access. Do not fetch authorizations,
// redemption codes, staff names, closure notes or free-text clinical fields.
const cutNotesSql=`${notebookScope}, selected AS MATERIALIZED (
  SELECT s.*,a.id AS account FROM scope s JOIN ledger_accounts a
    ON a.family_id=s.family AND a.book_id=s.book AND a.id=? AND a.kind='cash' AND a.archived_at IS NULL
  WHERE s.userId=? AND (s.grantId IS NULL OR a.id IN (SELECT id FROM allowed))
), notes AS (
  SELECT j.id entryId,j.effective_date date,j.created_at recordedAt,k.name category,j.note,'paid' kind
  FROM selected s CROSS JOIN journal_entries j
    ON j.family_id=s.family AND j.book_id=s.book AND j.cash_account_id=s.account
  JOIN ledger_accounts k ON k.family_id=s.family AND k.book_id=s.book AND k.id=j.category_account_id
  JOIN ledger_accounts c ON c.family_id=s.family AND c.book_id=s.book AND c.id=s.account
  WHERE j.attendance_record=1 AND j.reversal_of_entry_id IS NULL AND j.effective_date BETWEEN ? AND ?
    AND ${paidAccess}
  UNION ALL
  SELECT NULL,f.effective_date,f.created_at,f.category_name,f.note,f.reason
  FROM selected s CROSS JOIN free_visits f
    ON f.family_id=s.family AND f.book_id=s.book AND f.account_id=s.account
  WHERE f.cancelled_at IS NULL AND f.effective_date BETWEEN ? AND ? AND ${freeAccess}
  LIMIT 5001
)
SELECT s.book, n.* FROM selected s LEFT JOIN notes n ON 1`;

export async function readCutNotes(db:Database,session:string,user:string,family:string,book:string,
  account:string,from:string,to:string){
  const {results}=await db.prepare(cutNotesSql).bind(session,Date.now(),family,book,account,user,from,to,from,to)
    .all<{book:string;entryId:string|null;date:string;recordedAt:number;category:string;note:string;kind:string}>();
  if(!results.length)return null;
  if(!results[0].date)return [];
  return results.map(({book:_book,...row})=>row);
}

const notebookSql=`${notebookScope}, reception AS (
  SELECT c.id FROM scope s CROSS JOIN ledger_accounts c ON c.family_id=s.family AND c.book_id=s.book
    AND c.id=(SELECT json_extract(accounts,'$[0]') FROM reception_events e
      WHERE e.family_id=s.family AND e.book_id=s.book AND e.action!='confirm' ORDER BY e.seq DESC LIMIT 1)
    AND c.kind='cash' AND c.archived_at IS NULL
  WHERE s.grantId IS NULL OR c.id IN (SELECT id FROM allowed)
), movements AS (
  SELECT 1 AS source,j.id,j.created_at AS at,p.account_id AS accountId,c.name AS accountName,
    k.name AS category,j.kind,j.attendance_record AS attendance,j.note,j.reversal_of_entry_id AS original,
    SUM(p.amount_minor) AS amount,
    json_group_array(json_object('method',p.method,'amountMinor',CAST(p.amount_minor AS TEXT)) ORDER BY p.ordinal) AS lines,
    0 AS cancelled
  FROM scope s CROSS JOIN journal_entries j INDEXED BY journal_by_date ON j.family_id=s.family AND j.book_id=s.book AND j.effective_date=?
  CROSS JOIN journal_payments p ON p.family_id=s.family AND p.book_id=s.book AND p.entry_id=j.id
  JOIN ledger_accounts c ON c.family_id=s.family AND c.book_id=s.book AND c.id=p.account_id
  JOIN ledger_accounts k ON k.family_id=s.family AND k.book_id=s.book AND k.id=j.category_account_id
  WHERE ${paidAccess}
    AND (j.reversal_of_entry_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM journal_entries base WHERE base.family_id=s.family AND base.book_id=s.book
        AND base.id=j.reversal_of_entry_id AND base.effective_date=j.effective_date))
  GROUP BY j.id,p.account_id
  UNION ALL
  SELECT 0,f.id,f.created_at,c.id,c.name,f.category_name,
    CASE WHEN f.reason='prepaid' THEN 'prepaid' ELSE 'free' END,1,f.note,NULL,0,'[]',f.cancelled_at IS NOT NULL
  FROM scope s CROSS JOIN ledger_accounts c ON c.family_id=s.family AND c.book_id=s.book AND c.kind='cash'
  CROSS JOIN free_visits f ON f.family_id=s.family AND f.book_id=s.book AND f.account_id=c.id AND f.effective_date=?
  WHERE ${freeAccess}
), page AS (
  SELECT * FROM movements WHERE (at,source,id,accountId)<(?,?,?,?)
  ORDER BY at DESC,source DESC,id DESC,accountId DESC LIMIT ${pageSize+1}
)
SELECT s.book,(SELECT id FROM reception) generalAccountId,p.*,r.effective_date AS reversedOn,-credit.delta_minor AS credit,
  CASE WHEN p.cancelled THEN 'cancelled'
    WHEN v.operation='method' THEN 'corrected'
    WHEN v.operation='refund' OR refund.action IS NOT NULL THEN 'refunded'
    WHEN r.id IS NOT NULL OR p.original IS NOT NULL THEN 'reversed'
    WHEN discard.action IS NOT NULL THEN 'discarded'
    WHEN v.operation='defer' AND EXISTS(SELECT 1 FROM free_visits f WHERE f.family_id=s.family
      AND f.book_id=s.book AND f.prepaid_entry=v.entry_id AND f.cancelled_at IS NULL) THEN 'used'
    WHEN v.operation='defer' THEN 'deferred' ELSE 'active' END AS status
FROM actor LEFT JOIN scope s ON 1 LEFT JOIN page p ON 1
LEFT JOIN journal_entries r ON p.source=1 AND r.family_id=s.family AND r.book_id=s.book AND r.reversal_of_entry_id=p.id
LEFT JOIN change_events credit ON p.source=1 AND credit.family_id=s.family AND credit.book_id=s.book
  AND credit.entry_id=coalesce(p.original,p.id) AND credit.account_id=p.accountId AND credit.kind='apply'
LEFT JOIN visit_adjustments v ON p.source=1 AND v.family_id=s.family AND v.book_id=s.book AND v.entry_id=coalesce(p.original,p.id)
LEFT JOIN visit_resolutions refund ON refund.family_id=v.family_id AND refund.book_id=v.book_id
  AND refund.entry_id=v.entry_id AND refund.action='refund'
LEFT JOIN visit_resolutions discard ON discard.family_id=v.family_id AND discard.book_id=v.book_id
  AND discard.entry_id=v.entry_id AND discard.action='discard'
ORDER BY p.at DESC,p.source DESC,p.id DESC,p.accountId DESC`;

interface Item {
  book:string; generalAccountId:string|null; source:number; id:string; at:number; accountId:string; accountName:string; category:string;
  kind:string; attendance:number; note:string; original:string|null; amount:number; lines:string;
  reversedOn:string|null; credit:number|null; status:string;
}

function present(item:Item,date:string){
  const {id,at,accountId,accountName,category,kind,attendance,note,amount,credit,status}=item;
  const payments:{method:string;amountMinor:string}[]=JSON.parse(item.lines);
  if(credit){
    // An applied credit replaces all or part of a single cash payment.
    payments.length=0;
    if(amount>credit) payments.push({method:"cash",amountMinor:String(amount-credit)});
    payments.push({method:"credit_applied",amountMinor:String(credit)});
  }
  // Same-day offsets collapse to the original row. A later reversal changes
  // cash on the reversal day; it must not erase the prior day's collection.
  return {id,at,accountId,accountName,category,kind,attendance:!!attendance,note,
    amountMinor:String(amount),payments,status,isReversal:item.original!==null,
    countsMoney:item.source===1 && item.reversedOn!==date,
    countsVisit:!!attendance && status==="active"};
}

export async function cashNotebookRoute(request:Request,db:Database,headers:Headers){
  const url=new URL(request.url);
  const path=/^\/api\/v1\/books\/([\w-]{1,128})\/cash-notebook$/.exec(url.pathname);
  if(!path)return;
  headers.set("cache-control","private, no-store");
  const error=(code:string,status:number)=>Response.json({code,requestId:headers.get("x-request-id")},{headers,status});
  if(request.method!=="GET")return error("METHOD_NOT_ALLOWED",405);
  const token=await authenticatedSessionHash(request);
  if(!token)return error("AUTH_REQUIRED",401);
  const family=url.searchParams.get("familyId")??"",date=url.searchParams.get("date");
  const value=url.searchParams.get("cursor");
  const cursor=value && /^(\d{1,16})\.([01])\.([\w-]{1,128})\.([\w-]{1,128})$/.exec(value);
  if(!/^[\w-]{1,128}$/.test(family)||!validDate(date)||
    (value!==null&&(!cursor||!Number.isSafeInteger(Number(cursor[1])))))return error("INVALID_INPUT",400);
  const after=cursor?[Number(cursor[1]),Number(cursor[2]),cursor[3],cursor[4]]:[Number.MAX_SAFE_INTEGER,2,"",""];
  const {results}=await db.prepare(notebookSql)
    .bind(token,Date.now(),family,path[1],date,date,...after).all<Item>();
  if(!results.length)return error("AUTH_REQUIRED",401);
  if(!results[0].book)return error("NOT_FOUND",404);
  const last=results[pageSize-1];
  const nextCursor=results.length>pageSize?[last.at,last.source,last.id,last.accountId].join("."):null;
  const rows=results[0].id===null?[]:results.slice(0,pageSize).map(item=>present(item,date));
  return Response.json({rows,nextCursor,generalAccountId:results[0].generalAccountId},{headers});
}
