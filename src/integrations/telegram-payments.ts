import type {Database} from "../database.ts";
import type {TelegramAction} from "./telegram.ts";

type Request=Extract<TelegramAction,{kind:"payments"}>;

// Date-indexed inputs, independent of the book's lifetime history. Stop before
// expanding split payments on an oversized day. Accept no partial totals.
const query=`WITH day AS MATERIALIZED (
  SELECT e.id,e.kind FROM journal_entries e
  WHERE e.family_id=? AND e.book_id=? AND e.effective_date=? LIMIT 1001
), finance AS MATERIALIZED (
  SELECT f.id,f.method FROM finance_events f
  WHERE f.family_id=? AND f.book_id=? AND f.cash_account_id=? AND f.effective_date=? LIMIT 1001
), capacity AS MATERIALIZED (
  SELECT (SELECT count(*) FROM day)+(SELECT count(*) FROM finance) AS n
), flow AS (
  SELECT p.method,CASE WHEN e.kind='income' THEN p.amount_minor ELSE -p.amount_minor END AS delta
  FROM capacity CROSS JOIN day e CROSS JOIN journal_payments p
  WHERE capacity.n<=1000 AND p.family_id=? AND p.book_id=? AND p.account_id=? AND p.entry_id=e.id
  UNION ALL
  SELECT f.method,CASE WHEN p.side='debit' THEN p.amount_minor ELSE -p.amount_minor END
  FROM capacity CROSS JOIN finance f CROSS JOIN finance_postings p
  WHERE capacity.n<=1000 AND p.family_id=? AND p.book_id=? AND p.account_id=? AND p.event_id=f.id
    AND p.contract_id IS NULL
)
SELECT method,CAST(SUM(MAX(delta,0)) AS TEXT) AS inMinor,CAST(SUM(MAX(-delta,0)) AS TEXT) AS outMinor
FROM flow GROUP BY method
UNION ALL SELECT 'limit',NULL,NULL FROM capacity WHERE n>1000`;

export async function telegramPayments(db:Database,action:Request){
  const {familyId,bookId,accountId,currency,date,idempotencyKey}=action;
  if(action.own){
    // Personal activity only, excluding voids, unrelated grants and other operators.
    const {results}=await db.prepare(`WITH items AS MATERIALIZED (
      SELECT e.id,e.kind,e.created_at,CASE WHEN EXISTS(SELECT 1 FROM visit_adjustments v WHERE v.family_id=e.family_id
        AND v.book_id=e.book_id AND v.entry_id=e.id AND v.operation='defer') THEN 0 ELSE e.attendance_record END attendance_record FROM journal_entries e
      WHERE e.family_id=? AND e.book_id=? AND e.effective_date=? AND e.actor_id=?
        AND e.cashier_grant_id IS ? AND e.reversal_of_entry_id IS NULL
        AND NOT EXISTS(SELECT 1 FROM journal_entries r WHERE r.family_id=e.family_id
          AND r.book_id=e.book_id AND r.reversal_of_entry_id=e.id)
      LIMIT 1001
    ), flow AS (
      SELECT p.method,i.kind,i.id,i.created_at,i.attendance_record,p.amount_minor FROM items i
      JOIN journal_payments p ON p.entry_id=i.id AND p.family_id=? AND p.book_id=? AND p.account_id=?
      WHERE (SELECT COUNT(*) FROM items)<=1000
    )
    SELECT method,CAST(SUM(CASE WHEN kind='income' THEN amount_minor ELSE 0 END) AS TEXT) inMinor,
      CAST(SUM(CASE WHEN kind='expense' THEN amount_minor ELSE 0 END) AS TEXT) outMinor,
      (SELECT COUNT(DISTINCT id) FROM flow WHERE attendance_record=1) visits,
      (SELECT CAST(SUM(CASE WHEN kind='income' THEN amount_minor ELSE -amount_minor END) AS TEXT)
       FROM flow GROUP BY id,created_at ORDER BY created_at DESC,id DESC LIMIT 1) latestMinor
    FROM flow GROUP BY method
    UNION ALL SELECT 'limit',NULL,NULL,0,NULL WHERE (SELECT COUNT(*) FROM items)>1000`)
      .bind(familyId,bookId,date,action.userId,action.grantId??null,familyId,bookId,accountId)
      .all<{method:string;inMinor:string;outMinor:string;latestMinor:string|null;visits:number}>();
    const overflow=results.some(item=>item.method==="limit");
    return {familyId,bookId,accountId,currency,date,idempotencyKey,own:true,latestMinor:results[0]?.latestMinor,visits:results[0]?.visits??0,overflow,lines:overflow?[]:results};
  }
  const account=[familyId,bookId,accountId];
  const {results}=await db.prepare(query).bind(familyId,bookId,date,...account,date,...account,...account)
    .all<{method:string;inMinor:string;outMinor:string}>();
  const overflow=results.some(item=>item.method==="limit");
  return {familyId,bookId,accountId,currency,date,idempotencyKey,overflow,lines:overflow?[]:results};
}
