-- Existing transactions remain unchanged. An opening carries the initial debt,
-- not a purchase, disbursement or cash payment. The event ID identifies its plan.
ALTER TABLE finance_events ADD COLUMN plan_id TEXT;
ALTER TABLE finance_events ADD COLUMN plan_terms TEXT CHECK(plan_terms IS NULL OR json_valid(plan_terms));
CREATE INDEX finance_plan_date ON finance_events(family_id,book_id,contract_id,plan_id,effective_date,sequence);
CREATE INDEX finance_opening_contract ON finance_events(family_id,book_id,contract_id,id)
  WHERE operation='opening' AND reversal_of_event_id IS NULL;

CREATE VIEW finance_opening_plans AS
SELECT e.family_id,e.book_id,e.contract_id,e.id,e.effective_date,e.plan_terms,e.principal_minor
FROM finance_events e WHERE e.operation='opening' AND e.reversal_of_event_id IS NULL
  AND NOT EXISTS(SELECT 1 FROM finance_events r WHERE r.family_id=e.family_id AND r.book_id=e.book_id
    AND r.reversal_of_event_id=e.id);

-- Manual schedules and opening plans must never duplicate the same installments.
CREATE TRIGGER finance_plan_no_link BEFORE INSERT ON finance_schedule_links
WHEN EXISTS(SELECT 1 FROM finance_opening_plans
  WHERE family_id=NEW.family_id AND book_id=NEW.book_id AND contract_id=NEW.contract_id)
BEGIN SELECT RAISE(ABORT,'FINANCE_LINK_CONFLICT'); END;

CREATE TRIGGER finance_plan_validate BEFORE INSERT ON finance_events BEGIN
  SELECT CASE WHEN (NEW.operation='opening' AND NEW.reversal_of_event_id IS NULL)<>(NEW.plan_terms IS NOT NULL)
    OR (NEW.operation='opening' AND NEW.plan_id IS NOT COALESCE(NEW.reversal_of_event_id,NEW.id))
    OR (NEW.plan_id IS NOT NULL AND (NEW.operation NOT IN ('opening','payment') OR NEW.obligation_id IS NOT NULL))
    OR (NEW.reversal_of_event_id IS NOT NULL AND NEW.plan_id IS NOT (SELECT plan_id FROM finance_events
       WHERE family_id=NEW.family_id AND book_id=NEW.book_id AND id=NEW.reversal_of_event_id))
    THEN RAISE(ABORT,'FINANCE_PLAN_INVALID') END;
  SELECT CASE WHEN NEW.operation='opening' AND NEW.reversal_of_event_id IS NULL AND EXISTS (
    SELECT 1 FROM finance_open_installments WHERE family_id=NEW.family_id AND book_id=NEW.book_id
      AND contract_id=NEW.contract_id) THEN RAISE(ABORT,'FINANCE_PLAN_SCHEDULE') END;
  SELECT CASE WHEN NEW.plan_terms IS NOT NULL AND (
      JSON_TYPE(NEW.plan_terms,'$.name') IS NOT 'text'
      OR length(trim(json_extract(NEW.plan_terms,'$.name'))) NOT BETWEEN 1 AND 80
      OR json_type(NEW.plan_terms,'$.remaining') IS NOT 'integer'
      OR json_extract(NEW.plan_terms,'$.remaining') NOT BETWEEN 1 AND 600
      OR json_type(NEW.plan_terms,'$.firstDue') IS NOT 'text'
      OR date(json_extract(NEW.plan_terms,'$.firstDue'),'+0 days') IS NOT json_extract(NEW.plan_terms,'$.firstDue')
      OR json_extract(NEW.plan_terms,'$.firstDue')<NEW.effective_date
      OR json_type(NEW.plan_terms,'$.installmentMinor') IS NOT 'text'
      OR CAST(json_extract(NEW.plan_terms,'$.installmentMinor') AS INTEGER) NOT BETWEEN 1 AND 1000000000000
    ) THEN RAISE(ABORT,'FINANCE_PLAN_INVALID') END;
  SELECT CASE WHEN NEW.plan_terms IS NOT NULL AND (
    (SELECT COUNT(*) FROM finance_opening_plans WHERE family_id=NEW.family_id AND book_id=NEW.book_id
      AND contract_id=NEW.contract_id)>=50 OR
    EXISTS (SELECT 1 FROM finance_opening_plans p JOIN finance_contracts c
      ON c.family_id=p.family_id AND c.book_id=p.book_id AND c.id=p.contract_id
      WHERE p.family_id=NEW.family_id AND p.book_id=NEW.book_id AND p.contract_id=NEW.contract_id
      AND (c.kind='borrowed' OR lower(json_extract(p.plan_terms,'$.name'))=lower(json_extract(NEW.plan_terms,'$.name'))))
    OR EXISTS (SELECT 1 FROM finance_events e WHERE e.family_id=NEW.family_id AND e.book_id=NEW.book_id
      AND e.contract_id=NEW.contract_id AND e.operation='disbursement')
    ) THEN RAISE(ABORT,'FINANCE_PLAN_CONFLICT') END;
  SELECT CASE WHEN NEW.operation='payment' AND NEW.plan_id IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM finance_opening_plans p WHERE p.family_id=NEW.family_id AND p.book_id=NEW.book_id
      AND p.contract_id=NEW.contract_id AND p.id=NEW.plan_id AND p.effective_date<=NEW.effective_date)
    THEN RAISE(ABORT,'FINANCE_PLAN_INVALID') END;
  SELECT CASE WHEN NEW.operation='opening' AND NEW.reversal_of_event_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM finance_events e WHERE e.family_id=NEW.family_id AND e.book_id=NEW.book_id
      AND e.contract_id=NEW.contract_id AND e.plan_id=NEW.plan_id AND e.operation='payment'
      AND e.reversal_of_event_id IS NULL AND NOT EXISTS(SELECT 1 FROM finance_events r
        WHERE r.family_id=e.family_id AND r.book_id=e.book_id AND r.reversal_of_event_id=e.id
          AND r.effective_date<=NEW.effective_date)
    ) THEN RAISE(ABORT,'FINANCE_PLAN_CONFLICT') END;
END;

-- Each plan and the ordinary revolving balance must stay nonnegative independently,
-- including dates following a backdated reversal. The original limit checks still apply.
CREATE TRIGGER finance_plan_totals AFTER INSERT ON finance_events
WHEN NEW.plan_id IS NOT NULL OR EXISTS (SELECT 1 FROM finance_events e WHERE
  e.family_id=NEW.family_id AND e.book_id=NEW.book_id AND e.contract_id=NEW.contract_id
  AND e.operation='opening' AND e.reversal_of_event_id IS NULL)
BEGIN
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM (
      SELECT SUM(delta_minor) OVER (ORDER BY effective_date,sequence ROWS UNBOUNDED PRECEDING) AS balance
      FROM finance_event_deltas WHERE family_id=NEW.family_id AND book_id=NEW.book_id
        AND contract_id=NEW.contract_id AND plan_id IS NEW.plan_id
    ) WHERE balance<0
  ) THEN RAISE(ABORT,'FINANCE_PLAN_BALANCE') END;
END;

-- Retain 0039 invariants. The opening equity leg uses the contract's key and
-- ordinal zero in storage. The ledger view exposes it as a distinct equity account.
DROP VIEW finance_template_lines;
CREATE VIEW finance_template_lines AS
SELECT family_id,book_id,id AS event_id,
  CASE operation WHEN 'disbursement' THEN 0 WHEN 'opening' THEN 0
    ELSE (principal_minor>0)+(interest_minor>0)+(fee_minor>0) END AS ordinal,
  cash_account_id AS account_id,CASE WHEN operation='opening' THEN contract_id END AS contract_id,
  CASE WHEN operation='opening' THEN delta_minor ELSE effect_sign*(CASE WHEN (operation='disbursement')<>(contract_kind='lent') THEN 1 ELSE -1 END)
    *(principal_minor+interest_minor+fee_minor) END AS signed_minor
FROM finance_event_deltas WHERE cash_account_id IS NOT NULL OR operation='opening'
UNION ALL
SELECT family_id,book_id,id,0,purchase_account_id,NULL,delta_minor
FROM finance_event_deltas WHERE purchase_account_id IS NOT NULL
UNION ALL
SELECT family_id,book_id,id,(principal_minor>0),interest_category_id,NULL,
  effect_sign*(CASE WHEN contract_kind='lent' THEN -1 ELSE 1 END)*interest_minor
FROM finance_event_deltas WHERE interest_minor>0
UNION ALL
SELECT family_id,book_id,id,(principal_minor>0)+(interest_minor>0),fee_category_id,NULL,
  effect_sign*(CASE WHEN contract_kind='lent' THEN -1 ELSE 1 END)*fee_minor
FROM finance_event_deltas WHERE fee_minor>0
UNION ALL
SELECT family_id,book_id,id,
  CASE operation WHEN 'payment' THEN 0 WHEN 'charge' THEN (interest_minor>0)+(fee_minor>0) ELSE 1 END,
  NULL,contract_id,delta_minor*(CASE WHEN contract_kind='lent' THEN 1 ELSE -1 END)
FROM finance_event_deltas WHERE delta_minor<>0;

DROP TRIGGER finance_validate_event;
CREATE TRIGGER finance_validate_event BEFORE INSERT ON finance_events BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM finance_contracts c JOIN books b ON b.family_id=c.family_id AND b.id=c.book_id
    JOIN family_memberships m ON m.family_id=b.family_id JOIN users u ON u.id=m.user_id
    WHERE c.family_id=NEW.family_id AND c.book_id=NEW.book_id AND c.id=NEW.contract_id
      AND c.currency=NEW.currency AND b.currency=NEW.currency AND b.archived_at IS NULL
      AND m.user_id=NEW.actor_id AND m.revoked_at IS NULL AND m.role IN ('owner','administrator')
      AND u.disabled_at IS NULL
  ) THEN RAISE(ABORT,'FINANCE_SCOPE_DENIED') END;
  SELECT CASE WHEN EXISTS (SELECT 1 FROM finance_contract_history WHERE family_id=NEW.family_id
    AND book_id=NEW.book_id AND contract_id=NEW.contract_id AND action='archive')
    THEN RAISE(ABORT,'FINANCE_ARCHIVED') END;
  SELECT CASE WHEN length(NEW.idempotency_key) NOT BETWEEN 1 AND 128 OR NEW.idempotency_key GLOB '*[^A-Za-z0-9_-]*'
    OR length(NEW.fingerprint)<>64 OR NEW.fingerprint GLOB '*[^0-9a-f]*'
    OR EXISTS (SELECT 1 FROM finance_events WHERE family_id=NEW.family_id AND book_id=NEW.book_id
      AND actor_id=NEW.actor_id AND idempotency_key=NEW.idempotency_key)
    THEN RAISE(ABORT,'FINANCE_IDEMPOTENCY_CONFLICT') END;
  SELECT CASE WHEN EXISTS (SELECT 1 FROM finance_events WHERE family_id=NEW.family_id AND book_id=NEW.book_id AND id=NEW.id)
    OR (NEW.external_reference IS NOT NULL AND (NEW.external_reference<>trim(NEW.external_reference)
      OR length(NEW.external_reference) NOT BETWEEN 1 AND 128 OR EXISTS (
       SELECT 1 FROM finance_events WHERE family_id=NEW.family_id AND book_id=NEW.book_id
         AND external_reference=NEW.external_reference)))
    THEN RAISE(ABORT,'FINANCE_REFERENCE_CONFLICT') END;
  SELECT CASE WHEN NEW.sequence<>COALESCE((SELECT MAX(sequence) FROM finance_events
      WHERE family_id=NEW.family_id AND book_id=NEW.book_id AND contract_id=NEW.contract_id),0)+1
    OR NEW.sequence NOT BETWEEN 1 AND 50000 THEN RAISE(ABORT,'FINANCE_SEQUENCE_CONFLICT') END;
  SELECT CASE WHEN NEW.recorded_at NOT BETWEEN 1 AND 253402300799999
    OR date(NEW.effective_date,'+0 days') IS NOT NEW.effective_date
    OR date(NEW.local_today,'+0 days') IS NOT NEW.local_today OR NEW.effective_date>NEW.local_today
    OR NEW.local_today NOT BETWEEN date(NEW.recorded_at/1000,'unixepoch','-12 hours')
                              AND date(NEW.recorded_at/1000,'unixepoch','+14 hours')
    OR NEW.effective_date<(SELECT start_date FROM finance_contracts WHERE family_id=NEW.family_id
      AND book_id=NEW.book_id AND id=NEW.contract_id)
    THEN RAISE(ABORT,'FINANCE_DATE_INVALID') END;
  SELECT CASE WHEN (NEW.reason IS NOT NULL AND length(trim(NEW.reason)) NOT BETWEEN 1 AND 500)
    OR (NEW.reason IS NULL AND (NEW.effective_date<NEW.local_today OR NEW.reversal_of_event_id IS NOT NULL))
    THEN RAISE(ABORT,'FINANCE_REASON_REQUIRED') END;
  SELECT CASE WHEN NEW.principal_minor NOT BETWEEN 0 AND 1000000000000 OR NEW.interest_minor NOT BETWEEN 0 AND 1000000000000
    OR NEW.fee_minor NOT BETWEEN 0 AND 1000000000000
    OR NEW.principal_minor+NEW.interest_minor+NEW.fee_minor NOT BETWEEN 1 AND 1000000000000
    THEN RAISE(ABORT,'FINANCE_AMOUNT_INVALID') END;
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM finance_contracts WHERE family_id=NEW.family_id AND book_id=NEW.book_id AND id=NEW.contract_id
    AND ((NEW.operation='opening' AND kind IN ('card','borrowed') AND NEW.interest_minor+NEW.fee_minor=0)
      OR (NEW.operation='disbursement' AND kind<>'card' AND NEW.interest_minor+NEW.fee_minor=0)
      OR (NEW.operation='payment' AND (kind<>'card' OR NEW.interest_minor+NEW.fee_minor=0))
      OR (NEW.operation IN ('purchase','refund') AND kind='card' AND NEW.interest_minor+NEW.fee_minor=0)
      OR (NEW.operation='charge' AND kind='card' AND NEW.principal_minor=0))
  ) THEN RAISE(ABORT,'FINANCE_OPERATION_INVALID') END;
  SELECT CASE WHEN (NEW.operation IN ('payment','disbursement'))<>(NEW.cash_account_id IS NOT NULL)
    OR (NEW.cash_account_id IS NOT NULL AND COALESCE(NEW.method,'') NOT IN ('cash','transfer','deposit'))
    OR (NEW.cash_account_id IS NULL AND NEW.method IS NOT NULL)
    THEN RAISE(ABORT,'FINANCE_METHOD_INVALID') END;
  SELECT CASE WHEN (NEW.operation IN ('purchase','refund'))<>(NEW.purchase_account_id IS NOT NULL)
    OR (NEW.interest_minor>0)<>(NEW.interest_category_id IS NOT NULL) OR (NEW.fee_minor>0)<>(NEW.fee_category_id IS NOT NULL)
    OR NOT EXISTS (
      SELECT 1 FROM finance_contracts c WHERE c.family_id=NEW.family_id AND c.book_id=NEW.book_id AND c.id=NEW.contract_id
      AND (NEW.cash_account_id IS NULL OR EXISTS (SELECT 1 FROM ledger_accounts a
        WHERE a.family_id=c.family_id AND a.book_id=c.book_id AND a.id=NEW.cash_account_id AND a.kind='cash' AND a.archived_at IS NULL))
      AND (NEW.purchase_account_id IS NULL OR EXISTS (SELECT 1 FROM ledger_accounts a
        WHERE a.family_id=c.family_id AND a.book_id=c.book_id AND a.id=NEW.purchase_account_id AND a.kind='expense' AND a.archived_at IS NULL))
      AND (NEW.interest_category_id IS NULL OR EXISTS (SELECT 1 FROM ledger_accounts a
        WHERE a.family_id=c.family_id AND a.book_id=c.book_id AND a.id=NEW.interest_category_id
          AND a.kind=CASE c.kind WHEN 'lent' THEN 'income' ELSE 'expense' END AND a.archived_at IS NULL))
      AND (NEW.fee_category_id IS NULL OR EXISTS (SELECT 1 FROM ledger_accounts a
        WHERE a.family_id=c.family_id AND a.book_id=c.book_id AND a.id=NEW.fee_category_id
          AND a.kind=CASE c.kind WHEN 'lent' THEN 'income' ELSE 'expense' END AND a.archived_at IS NULL))
    ) THEN RAISE(ABORT,'FINANCE_ACCOUNT_INVALID') END;
  SELECT CASE WHEN NEW.cash_account_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM cashier_accounts a JOIN cashier_grants g ON g.id=a.grant_id
    WHERE a.family_id=NEW.family_id AND a.book_id=NEW.book_id AND a.account_id=NEW.cash_account_id AND g.revoked_at IS NULL
  ) THEN RAISE(ABORT,'FINANCE_SHARED_CASH') END;
  SELECT CASE WHEN NEW.cash_account_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM account_reconciliations WHERE family_id=NEW.family_id AND book_id=NEW.book_id
      AND account_id=NEW.cash_account_id AND period_end>=NEW.effective_date
  ) THEN RAISE(ABORT,'FINANCE_RECONCILED') END;
  SELECT CASE WHEN NEW.reversal_of_event_id IS NOT NULL AND (EXISTS (
    SELECT 1 FROM finance_events WHERE family_id=NEW.family_id AND book_id=NEW.book_id
      AND reversal_of_event_id=NEW.reversal_of_event_id
  ) OR NOT EXISTS (
    SELECT 1 FROM finance_events e WHERE e.family_id=NEW.family_id AND e.book_id=NEW.book_id
      AND e.id=NEW.reversal_of_event_id AND e.contract_id=NEW.contract_id AND e.operation=NEW.operation
      AND e.reversal_of_event_id IS NULL AND e.effective_date<=NEW.effective_date AND e.method IS NEW.method
      AND e.principal_minor=NEW.principal_minor AND e.interest_minor=NEW.interest_minor AND e.fee_minor=NEW.fee_minor
      AND e.cash_account_id IS NEW.cash_account_id AND e.purchase_account_id IS NEW.purchase_account_id
      AND e.interest_category_id IS NEW.interest_category_id AND e.fee_category_id IS NEW.fee_category_id
      AND e.purchase_event_id IS NEW.purchase_event_id
  )) THEN RAISE(ABORT,'FINANCE_REVERSAL_CONFLICT') END;
  SELECT CASE WHEN (NEW.operation='refund')<>(NEW.purchase_event_id IS NOT NULL)
    OR (NEW.operation='refund' AND NOT EXISTS (
      SELECT 1 FROM finance_events e WHERE e.family_id=NEW.family_id AND e.book_id=NEW.book_id
        AND e.id=NEW.purchase_event_id AND e.contract_id=NEW.contract_id AND e.operation='purchase'
        AND e.purchase_account_id=NEW.purchase_account_id AND e.effective_date<=NEW.effective_date
        AND e.reversal_of_event_id IS NULL AND NOT EXISTS (SELECT 1 FROM finance_events r
          WHERE r.family_id=e.family_id AND r.book_id=e.book_id AND r.reversal_of_event_id=e.id)
    )) THEN RAISE(ABORT,'FINANCE_REFUND_INVALID') END;
  SELECT CASE WHEN NEW.operation='purchase' AND NEW.reversal_of_event_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM finance_events e WHERE e.family_id=NEW.family_id AND e.book_id=NEW.book_id
      AND e.purchase_event_id=NEW.reversal_of_event_id AND e.reversal_of_event_id IS NULL
      AND NOT EXISTS (SELECT 1 FROM finance_events r WHERE r.family_id=e.family_id AND r.book_id=e.book_id
        AND r.reversal_of_event_id=e.id AND r.effective_date<=NEW.effective_date)
  ) THEN RAISE(ABORT,'FINANCE_REVERSAL_CONFLICT') END;
END;

DROP TRIGGER finance_commit_event;
CREATE TRIGGER finance_commit_event AFTER INSERT ON finance_events BEGIN
  -- Normal appends use a single indexed predecessor. Loans cannot reuse paid principal as revolving credit.
  INSERT INTO finance_event_balances
  SELECT d.family_id,d.book_id,d.contract_id,d.sequence,COALESCE(p.balance_minor,0)+d.delta_minor,
    COALESCE(p.drawn_minor,0)+CASE WHEN d.operation='disbursement' THEN d.delta_minor
      WHEN d.operation='opening' AND d.contract_kind='borrowed' THEN d.effect_sign*d.limit_minor ELSE 0 END
  FROM finance_event_deltas d LEFT JOIN finance_event_balances p ON p.family_id=d.family_id AND p.book_id=d.book_id
    AND p.contract_id=d.contract_id AND p.sequence=d.sequence-1
  WHERE d.family_id=NEW.family_id AND d.book_id=NEW.book_id AND d.id=NEW.id;
  SELECT CASE WHEN NEW.operation='payment' AND NEW.principal_minor=0 AND NEW.reversal_of_event_id IS NULL
    AND NOT EXISTS (SELECT 1 FROM finance_events e
      WHERE e.family_id=NEW.family_id AND e.book_id=NEW.book_id AND e.contract_id=NEW.contract_id
        AND (e.operation='disbursement' OR (e.operation='opening' AND e.id=NEW.plan_id)) AND e.reversal_of_event_id IS NULL AND e.effective_date<=NEW.effective_date
        AND NOT EXISTS (SELECT 1 FROM finance_events r WHERE r.family_id=e.family_id AND r.book_id=e.book_id
          AND r.reversal_of_event_id=e.id))
    THEN RAISE(ABORT,'FINANCE_OVERPAYMENT') END;
  -- A principal-free installment still needs an actual loan. Reversing the
  -- last draw may not strand interest payments without a supporting contract flow.
  SELECT CASE WHEN NEW.operation='disbursement' AND NEW.reversal_of_event_id IS NOT NULL
    AND EXISTS (SELECT 1 FROM finance_events p WHERE p.family_id=NEW.family_id AND p.book_id=NEW.book_id
      AND p.contract_id=NEW.contract_id AND p.operation='payment' AND p.principal_minor=0
      AND p.reversal_of_event_id IS NULL AND NOT EXISTS (SELECT 1 FROM finance_events r
        WHERE r.family_id=p.family_id AND r.book_id=p.book_id AND r.reversal_of_event_id=p.id
          AND r.effective_date<=NEW.effective_date)
      AND NOT EXISTS (SELECT 1 FROM finance_events d WHERE d.family_id=p.family_id AND d.book_id=p.book_id
        AND d.contract_id=p.contract_id AND d.operation='disbursement' AND d.reversal_of_event_id IS NULL
        AND d.effective_date<=p.effective_date AND NOT EXISTS (SELECT 1 FROM finance_events r
          WHERE r.family_id=d.family_id AND r.book_id=d.book_id AND r.reversal_of_event_id=d.id)))
    THEN RAISE(ABORT,'FINANCE_REVERSAL_CONFLICT') END;
  -- A backdated event can breach a limit temporarily even when the closing balance is valid.
  SELECT CASE WHEN EXISTS (SELECT 1 FROM finance_events WHERE family_id=NEW.family_id AND book_id=NEW.book_id
     AND contract_id=NEW.contract_id AND effective_date>NEW.effective_date)
    THEN CASE (SELECT CASE WHEN MIN(balance)<0 OR MIN(drawn)<0 THEN 1
      WHEN MAX(balance)>MAX(limit_minor) OR MAX(drawn)>MAX(limit_minor) THEN 2 END FROM (
      SELECT limit_minor,SUM(delta_minor) OVER ordered AS balance,
        SUM(CASE WHEN operation='disbursement' THEN delta_minor
          WHEN operation='opening' AND contract_kind='borrowed' THEN effect_sign*limit_minor ELSE 0 END) OVER ordered AS drawn
      FROM finance_event_deltas
      WHERE family_id=NEW.family_id AND book_id=NEW.book_id AND contract_id=NEW.contract_id
      WINDOW ordered AS (ORDER BY effective_date,sequence ROWS UNBOUNDED PRECEDING)
    )) WHEN 1 THEN RAISE(ABORT,'FINANCE_OVERPAYMENT') WHEN 2 THEN RAISE(ABORT,'FINANCE_LIMIT_EXCEEDED') END END;
  -- A refund references one particular purchase, even if other purchases would cover the total.
  SELECT CASE WHEN NEW.operation='refund' AND EXISTS (
    SELECT 1 FROM (
      SELECT SUM(-delta_minor) OVER (ORDER BY effective_date,sequence ROWS UNBOUNDED PRECEDING) AS refunded
      FROM finance_event_deltas WHERE family_id=NEW.family_id AND book_id=NEW.book_id
        AND purchase_event_id=NEW.purchase_event_id
    ) WHERE refunded<0 OR refunded>(SELECT principal_minor FROM finance_events
      WHERE family_id=NEW.family_id AND book_id=NEW.book_id AND id=NEW.purchase_event_id)
  ) THEN RAISE(ABORT,'FINANCE_REFUND_INVALID') END;
  INSERT INTO finance_postings(family_id,book_id,event_id,ordinal,account_id,contract_id,side,amount_minor)
    SELECT family_id,book_id,event_id,ordinal,account_id,contract_id,
      CASE WHEN signed_minor>0 THEN 'debit' ELSE 'credit' END,ABS(signed_minor)
    FROM finance_template_lines WHERE family_id=NEW.family_id AND book_id=NEW.book_id AND event_id=NEW.id;
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM finance_postings WHERE family_id=NEW.family_id AND book_id=NEW.book_id AND event_id=NEW.id
    GROUP BY family_id,book_id,event_id
    HAVING COUNT(*)=1+(NEW.principal_minor>0)+(NEW.interest_minor>0)+(NEW.fee_minor>0)
      AND SUM(CASE WHEN side='debit' THEN amount_minor ELSE -amount_minor END)=0
      AND SUM(amount_minor)=2*(NEW.principal_minor+NEW.interest_minor+NEW.fee_minor)
  ) THEN RAISE(ABORT,'FINANCE_IMBALANCE') END;
END;

DROP VIEW book_postings_v2;
CREATE VIEW book_postings_v2 AS
SELECT e.family_id,e.book_id,'entry' AS source_kind,e.id AS source_id,p.ordinal,
  'ledger:'||p.account_id AS account_id,'cash' AS account_kind,p.amount_minor,
  CASE e.kind WHEN 'income' THEN 'debit' ELSE 'credit' END AS side,
  e.effective_date,e.created_at,e.currency,p.method
FROM journal_entries e JOIN journal_payments p ON p.family_id=e.family_id AND p.book_id=e.book_id AND p.entry_id=e.id
UNION ALL
SELECT e.family_id,e.book_id,'entry',e.id,-1,'ledger:'||e.category_account_id,a.kind,e.amount_minor,
  CASE e.kind WHEN 'income' THEN 'credit' ELSE 'debit' END,e.effective_date,e.created_at,e.currency,NULL
FROM journal_entries e JOIN ledger_accounts a ON a.family_id=e.family_id AND a.book_id=e.book_id AND a.id=e.category_account_id
UNION ALL
SELECT family_id,book_id,'transfer',id,0,'ledger:'||from_account_id,'cash',amount_minor,'credit',
  effective_date,created_at,currency,'transfer' FROM journal_transfers
UNION ALL
SELECT family_id,book_id,'transfer',id,1,'ledger:'||to_account_id,'cash',amount_minor,'debit',
  effective_date,created_at,currency,'transfer' FROM journal_transfers
UNION ALL
SELECT p.family_id,p.book_id,'finance',p.event_id,p.ordinal,
  CASE WHEN e.operation='opening' AND p.ordinal=0 THEN 'equity:opening'
    ELSE COALESCE('ledger:'||p.account_id,'contract:'||p.contract_id) END,
  CASE WHEN e.operation='opening' AND p.ordinal=0 THEN 'equity'
    ELSE COALESCE(a.kind,CASE c.kind WHEN 'lent' THEN 'asset' ELSE 'liability' END) END,p.amount_minor,p.side,
  e.effective_date,e.recorded_at,e.currency,CASE WHEN a.kind='cash' THEN e.method END
FROM finance_postings p JOIN finance_events e ON e.family_id=p.family_id AND e.book_id=p.book_id AND e.id=p.event_id
LEFT JOIN ledger_accounts a ON a.family_id=p.family_id AND a.book_id=p.book_id AND a.id=p.account_id
LEFT JOIN finance_contracts c ON c.family_id=p.family_id AND c.book_id=p.book_id AND c.id=p.contract_id;
