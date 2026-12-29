import {loanReceipts} from "./finance-opening.ts";

// Combined with the card facts in one D1 read. A manual payment appears
// either through finance_events or through the journal, never through both.
export const commitmentsSql=`
  UNION ALL
  SELECT c.id,c.name,NULL,NULL,'loan',NULL,p.plan_terms,
    CAST(SUM(e.delta_minor) AS TEXT),${loanReceipts("9007199254740991")}
  FROM loans c JOIN finance_opening_plans p ON p.family_id=c.family_id AND p.book_id=c.book_id AND p.contract_id=c.id
    JOIN finance_event_deltas e ON e.family_id=c.family_id AND e.book_id=c.book_id AND e.contract_id=c.id AND e.plan_id=p.id
  GROUP BY c.id,p.id HAVING SUM(e.delta_minor)>0
  UNION ALL
  SELECT o.id,COALESCE(c.name,o.counterparty),NULL,NULL,
    CASE WHEN c.kind='borrowed' THEN 'loanBill' ELSE 'bill' END,o.due_date,NULL,
    CAST(o.amount_minor-o.paid_minor AS TEXT),CAST(o.paid_minor AS TEXT)
  FROM obligation_status o JOIN scope s ON o.family_id=s.family AND o.book_id=s.book
    LEFT JOIN finance_schedule_links l ON l.family_id=o.family_id AND l.book_id=o.book_id AND l.obligation_id=o.id
    LEFT JOIN finance_contracts c ON c.family_id=o.family_id AND c.book_id=o.book_id AND c.id=l.contract_id
  WHERE o.direction='payable' AND o.cancelled_at IS NULL AND o.amount_minor>o.paid_minor
    AND (l.contract_id IS NULL OR c.kind='borrowed')
  UNION ALL
  SELECT c.id,c.name,NULL,NULL,'unscheduled',NULL,NULL,CAST(SUM(e.delta_minor) AS TEXT),'0'
  FROM loans c JOIN finance_event_deltas e ON e.family_id=c.family_id AND e.book_id=c.book_id AND e.contract_id=c.id
  WHERE e.plan_id IS NULL AND NOT EXISTS(SELECT 1 FROM finance_open_installments i
    WHERE i.family_id=c.family_id AND i.book_id=c.book_id AND i.contract_id=c.id)
  GROUP BY c.id HAVING SUM(e.delta_minor)>0
  UNION ALL
  SELECT NULL,NULL,NULL,NULL,'paid',s.period,NULL,CAST(
    COALESCE((SELECT SUM(e.effect_sign*(e.principal_minor+e.interest_minor+e.fee_minor))
      FROM finance_event_deltas e WHERE e.family_id=s.family AND e.book_id=s.book
      AND e.operation='payment' AND e.contract_kind IN ('borrowed','card')
      AND e.effective_date BETWEEN s.period||'-01' AND s.period||'-31'),0)
    +COALESCE((SELECT SUM(p.amount_minor) FROM obligation_payments p JOIN obligations o
      ON o.family_id=p.family_id AND o.book_id=p.book_id AND o.id=p.obligation_id
      WHERE p.family_id=s.family AND p.book_id=s.book AND o.direction='payable'
        AND p.reversal_id IS NULL AND p.unlinked_reason IS NULL
        AND p.effective_date BETWEEN s.period||'-01' AND s.period||'-31'),0)
    AS TEXT),'0' FROM scope s`;
