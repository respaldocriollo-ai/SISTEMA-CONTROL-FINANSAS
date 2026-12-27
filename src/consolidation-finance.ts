import type {Database} from "./database.ts";

// End-date stock, independent of the income/expense reporting start date.
// Current schedule corrections apply to all cuts. Payment and reversal dates
// determine how much had actually been paid by the selected day.
export const consolidationFinanceSql=`WITH books_in_scope AS MATERIALIZED (
  SELECT b.family_id,b.id,b.name,b.currency,? AS cutoff
  FROM family_memberships m JOIN books b ON b.family_id=m.family_id
  WHERE b.family_id=? AND m.user_id=? AND m.revoked_at IS NULL AND b.archived_at IS NULL
    AND m.role IN ('owner','administrator','reader') LIMIT 101
), contracts AS MATERIALIZED (
  SELECT b.id AS book,b.name AS bookName,c.id,c.name,c.kind,b.currency,c.currency AS native
  FROM books_in_scope b CROSS JOIN finance_contracts c ON c.family_id=b.family_id AND c.book_id=b.id
  WHERE c.start_date<=b.cutoff LIMIT 501
), events AS MATERIALIZED (
  SELECT e.book_id AS book,e.contract_id,e.delta_minor,e.obligation_id,
    e.effect_sign*(e.principal_minor+e.interest_minor+e.fee_minor) AS allocated,e.currency<>b.currency AS mismatch
  FROM books_in_scope b CROSS JOIN finance_event_deltas e ON e.family_id=b.family_id AND e.book_id=b.id
  WHERE e.effective_date<=b.cutoff LIMIT 20001
), balances AS (
  SELECT book,contract_id,SUM(delta_minor) AS balance FROM events GROUP BY book,contract_id
), allocations AS (
  SELECT book,obligation_id,SUM(allocated) AS paid FROM events WHERE obligation_id IS NOT NULL GROUP BY book,obligation_id
), due AS MATERIALIZED (
  SELECT b.family_id,b.id AS book,b.currency,b.cutoff,o.id,o.direction,o.amount_minor,l.contract_id
  FROM books_in_scope b CROSS JOIN obligations o ON o.family_id=b.family_id AND o.book_id=b.id
  LEFT JOIN finance_schedule_links l ON l.family_id=o.family_id AND l.book_id=o.book_id AND l.obligation_id=o.id
  WHERE o.due_date<=b.cutoff AND NOT EXISTS(SELECT 1 FROM obligation_events c WHERE c.family_id=o.family_id
    AND c.book_id=o.book_id AND c.obligation_id=o.id AND c.action='cancel') LIMIT 5001
), ordinary AS MATERIALIZED (
  SELECT d.book,d.id,e.amount_minor FROM due d
  CROSS JOIN obligation_events p ON p.family_id=d.family_id AND p.book_id=d.book AND p.obligation_id=d.id
  CROSS JOIN journal_entries e ON e.family_id=p.family_id AND e.book_id=p.book_id AND e.id=p.entry_id
  WHERE d.contract_id IS NULL AND p.action='payment' AND e.effective_date<=d.cutoff
    AND NOT EXISTS(SELECT 1 FROM obligation_events u WHERE u.family_id=p.family_id AND u.book_id=p.book_id
      AND u.obligation_id=p.obligation_id AND u.linked_revision=p.revision AND u.action='unlink')
    AND NOT EXISTS(SELECT 1 FROM journal_entries r WHERE r.family_id=e.family_id AND r.book_id=e.book_id
      AND r.reversal_of_entry_id=e.id AND r.effective_date<=d.cutoff) LIMIT 20001
), payments AS (
  SELECT book,id,SUM(amount_minor) AS paid FROM ordinary GROUP BY book,id
), remaining AS MATERIALIZED (
  SELECT d.book,d.currency,d.direction,d.contract_id,d.amount_minor-COALESCE(a.paid,p.paid,0) AS amount
  FROM due d LEFT JOIN allocations a ON a.book=d.book AND a.obligation_id=d.id
  LEFT JOIN payments p ON p.book=d.book AND p.id=d.id
), schedule AS (
  SELECT book,contract_id,SUM(amount) AS amount FROM remaining WHERE contract_id IS NOT NULL GROUP BY book,contract_id
), other AS (
  SELECT currency,SUM(CASE WHEN direction='payable' THEN amount ELSE 0 END) AS payable,
    SUM(CASE WHEN direction='receivable' THEN amount ELSE 0 END) AS receivable
  FROM remaining WHERE contract_id IS NULL GROUP BY currency
), currencies AS (SELECT DISTINCT currency FROM books_in_scope)
SELECT k.currency,c.book,c.bookName,c.id,c.kind,c.name,
  CAST(COALESCE(v.balance,0) AS TEXT) AS balanceMinor,CAST(COALESCE(s.amount,0) AS TEXT) AS dueMinor,
  CAST(COALESCE(o.payable,0) AS TEXT) AS payableMinor,CAST(COALESCE(o.receivable,0) AS TEXT) AS receivableMinor,
  (SELECT COUNT(*) FROM books_in_scope)>100 OR (SELECT COUNT(*) FROM contracts)>500
    OR (SELECT COUNT(*) FROM events)>20000 OR (SELECT COUNT(*) FROM due)>5000
    OR (SELECT COUNT(*) FROM ordinary)>20000 AS overflow,
  c.native IS NOT c.currency OR EXISTS(SELECT 1 FROM events WHERE mismatch)
    OR EXISTS(SELECT 1 FROM remaining WHERE amount<0) OR COALESCE(v.balance,0)<0 AS mismatch
FROM currencies k LEFT JOIN contracts c ON c.currency=k.currency
LEFT JOIN balances v ON v.book=c.book AND v.contract_id=c.id
LEFT JOIN schedule s ON s.book=c.book AND s.contract_id=c.id
LEFT JOIN other o ON o.currency=k.currency
ORDER BY k.currency,c.bookName,c.book,c.name,c.id`;

interface Contract {
  book:string;bookName:string;id:string;name:string;kind:"borrowed"|"lent"|"card";
  balanceMinor:string;dueMinor:string;
}
interface Row extends Contract{
  currency:string;payableMinor:string;receivableMinor:string;overflow:number;mismatch:number;
}
interface Group {
  currency:string;payableMinor:string;receivableMinor:string;assetMinor:string;liabilityMinor:string;
  installmentsInMinor:string;installmentsOutMinor:string;contracts:Contract[];
}
export async function consolidationFinance(db:Database,headers:Headers,family:string,user:string,asOf:string){
  const {results}=await db.prepare(consolidationFinanceSql).bind(asOf,family,user).all<Row>();
  const error=(code:string,status:number)=>Response.json({code,requestId:headers.get("x-request-id")},{headers,status});
  if(!results.length) return error("NOT_FOUND",404);
  if(results[0].overflow) return error("CONSOLIDATION_CAPACITY",422);
  if(results.some(r=>r.mismatch)) return error("CONSOLIDATION_MISMATCH",409);
  const groups=new Map<string,Group>();
  for(const {currency,payableMinor,receivableMinor,book,bookName,id,name,kind,balanceMinor,dueMinor} of results){
    let group=groups.get(currency);
    if(!group){
      group={currency,payableMinor,receivableMinor,assetMinor:"0",liabilityMinor:"0",
        installmentsInMinor:"0",installmentsOutMinor:"0",contracts:[]};
      groups.set(currency,group);
    }
    if(!id) continue;
    const stock=kind==="lent"?"assetMinor":"liabilityMinor";
    const due=kind==="lent"?"installmentsInMinor":"installmentsOutMinor";
    group[stock]=String(BigInt(group[stock])+BigInt(balanceMinor));
    group[due]=String(BigInt(group[due])+BigInt(dueMinor));
    group.contracts.push({book,bookName,id,name,kind,balanceMinor,dueMinor});
  }
  return Response.json({asOf,groups:[...groups.values()]},{headers});
}
