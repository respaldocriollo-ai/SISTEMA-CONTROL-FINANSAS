import {commitmentsSql} from "./commitments.ts";
import type {Database} from "./database.ts";

// One read snapshot per book, independent of pagination of the contract list.
// Return compact facts, never expand a 600-month plan into D1 rows.
export async function cardSchedule(db:Database,family:string,book:string,period?:string) {
  const {results}=await db.prepare(`WITH scope AS (SELECT ? family,? book,? period),
    loans AS (
      SELECT c.* FROM finance_contracts c JOIN scope s ON c.family_id=s.family AND c.book_id=s.book
      WHERE c.kind='borrowed' AND NOT EXISTS(SELECT 1 FROM finance_contract_history h WHERE h.family_id=c.family_id
        AND h.book_id=c.book_id AND h.contract_id=c.id AND h.action='archive')
    ), cards AS MATERIALIZED (
      SELECT id,name,cut_day cutDay,due_day dueDay,family_id,book_id
      FROM finance_contracts c JOIN scope s ON c.family_id=s.family AND c.book_id=s.book WHERE kind='card'
      AND NOT EXISTS(SELECT 1 FROM finance_contract_history h WHERE h.family_id=c.family_id
        AND h.book_id=c.book_id AND h.contract_id=c.id AND h.action='archive')
    ), facts AS (
      SELECT c.id, 'plan' AS kind, p.plan_terms AS terms, NULL AS day,
        SUM(m.delta_minor) AS amount, p.principal_minor-SUM(m.delta_minor) AS paid
      FROM cards c JOIN finance_opening_plans p ON p.family_id=c.family_id AND p.book_id=c.book_id AND p.contract_id=c.id
      JOIN finance_event_deltas m ON m.family_id=p.family_id AND m.book_id=p.book_id AND m.contract_id=p.contract_id AND m.plan_id=p.id
      GROUP BY c.id,p.id HAVING SUM(m.delta_minor)>0
      UNION ALL
      SELECT c.id,'manual',NULL,o.due_date,o.amount_minor-o.paid_minor,o.paid_minor
      FROM cards c JOIN finance_schedule_links l ON l.family_id=c.family_id AND l.book_id=c.book_id AND l.contract_id=c.id
      JOIN obligation_status o ON o.family_id=l.family_id AND o.book_id=l.book_id AND o.id=l.obligation_id
      WHERE o.cancelled_at IS NULL AND o.paid_minor<o.amount_minor
      UNION ALL
      SELECT c.id,'regular',NULL,
        CASE WHEN e.operation='payment' THEN NULL ELSE COALESCE(p.effective_date,r.effective_date,e.effective_date) END,
        SUM(e.delta_minor),0
      FROM cards c JOIN finance_event_deltas e ON e.family_id=c.family_id AND e.book_id=c.book_id AND e.contract_id=c.id
      LEFT JOIN finance_events r ON r.family_id=e.family_id AND r.book_id=e.book_id AND r.id=e.reversal_of_event_id
      LEFT JOIN finance_events p ON p.family_id=e.family_id AND p.book_id=e.book_id AND p.id=e.purchase_event_id
      WHERE e.plan_id IS NULL
      GROUP BY 1,4 HAVING SUM(e.delta_minor)<>0
    )
    SELECT c.id,c.name,c.cutDay,c.dueDay,f.kind,f.day,f.terms,
      CAST(f.amount AS TEXT) amount,CAST(f.paid AS TEXT) paid
      FROM facts f JOIN cards c ON c.id=f.id
      ${period?commitmentsSql:""} LIMIT 1001`).bind(family,book,period??null).all();
  return results.length>1000?null:results;
}
