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
  const account=[familyId,bookId,accountId];
  const {results}=await db.prepare(query).bind(familyId,bookId,date,...account,date,...account,...account)
    .all<{method:string;inMinor:string;outMinor:string}>();
  const overflow=results.some(item=>item.method==="limit");
  return {familyId,bookId,accountId,currency,date,idempotencyKey,overflow,lines:overflow?[]:results};
}
