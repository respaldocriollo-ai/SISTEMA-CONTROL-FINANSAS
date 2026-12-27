-- Financing is separate from ordinary entries. No existing reader is repointed here.
CREATE TABLE finance_events (
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  id TEXT NOT NULL CHECK(length(id) BETWEEN 1 AND 128),
  contract_id TEXT NOT NULL,
  sequence INTEGER NOT NULL,
  currency TEXT NOT NULL,
  operation TEXT NOT NULL,
  effective_date TEXT NOT NULL,
  recorded_at INTEGER NOT NULL,
  actor_id TEXT NOT NULL REFERENCES users(id),
  reason TEXT,
  external_reference TEXT,
  idempotency_key TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  principal_minor INTEGER NOT NULL,
  interest_minor INTEGER NOT NULL,
  fee_minor INTEGER NOT NULL,
  cash_account_id TEXT,
  purchase_account_id TEXT,
  interest_category_id TEXT,
  fee_category_id TEXT,
  method TEXT,
  purchase_event_id TEXT,
  reversal_of_event_id TEXT,
  local_today TEXT NOT NULL,
  PRIMARY KEY(family_id,book_id,id),
  UNIQUE(family_id,book_id,actor_id,idempotency_key),
  UNIQUE(family_id,book_id,contract_id,sequence),
  FOREIGN KEY(family_id,book_id,contract_id) REFERENCES finance_contracts(family_id,book_id,id),
  FOREIGN KEY(family_id,book_id,cash_account_id) REFERENCES ledger_accounts(family_id,book_id,id),
  FOREIGN KEY(family_id,book_id,purchase_account_id) REFERENCES ledger_accounts(family_id,book_id,id),
  FOREIGN KEY(family_id,book_id,interest_category_id) REFERENCES ledger_accounts(family_id,book_id,id),
  FOREIGN KEY(family_id,book_id,fee_category_id) REFERENCES ledger_accounts(family_id,book_id,id),
  FOREIGN KEY(family_id,book_id,purchase_event_id) REFERENCES finance_events(family_id,book_id,id),
  FOREIGN KEY(family_id,book_id,reversal_of_event_id) REFERENCES finance_events(family_id,book_id,id)
) STRICT;
CREATE UNIQUE INDEX finance_one_reversal ON finance_events(family_id,book_id,reversal_of_event_id)
  WHERE reversal_of_event_id IS NOT NULL;
CREATE UNIQUE INDEX finance_one_reference ON finance_events(family_id,book_id,external_reference)
  WHERE external_reference IS NOT NULL;
CREATE INDEX finance_by_contract_date ON finance_events(family_id,book_id,contract_id,effective_date,sequence);
CREATE INDEX finance_by_date ON finance_events(family_id,book_id,effective_date,id);
CREATE INDEX finance_cash_grants ON cashier_accounts(family_id,book_id,account_id,grant_id);
CREATE INDEX finance_by_cash ON finance_events(family_id,book_id,cash_account_id,effective_date) WHERE cash_account_id IS NOT NULL;
CREATE INDEX finance_by_purchase ON finance_events(family_id,book_id,purchase_event_id,effective_date,sequence)
  WHERE purchase_event_id IS NOT NULL;

-- Snapshots by insertion sequence, not historical balances by business date.
CREATE TABLE finance_event_balances (
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  contract_id TEXT NOT NULL,
  sequence INTEGER NOT NULL,
  balance_minor INTEGER NOT NULL,
  drawn_minor INTEGER NOT NULL,
  PRIMARY KEY(family_id,book_id,contract_id,sequence),
  FOREIGN KEY(family_id,book_id,contract_id,sequence) REFERENCES finance_events(family_id,book_id,contract_id,sequence)
) STRICT;

CREATE TABLE finance_postings (
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL CHECK(ordinal BETWEEN 0 AND 3),
  account_id TEXT,
  contract_id TEXT,
  side TEXT NOT NULL CHECK(side IN ('debit','credit')),
  amount_minor INTEGER NOT NULL CHECK(amount_minor BETWEEN 1 AND 1000000000000),
  CHECK((account_id IS NULL)<>(contract_id IS NULL)),
  PRIMARY KEY(family_id,book_id,event_id,ordinal),
  FOREIGN KEY(family_id,book_id,event_id) REFERENCES finance_events(family_id,book_id,id),
  FOREIGN KEY(family_id,book_id,account_id) REFERENCES ledger_accounts(family_id,book_id,id),
  FOREIGN KEY(family_id,book_id,contract_id) REFERENCES finance_contracts(family_id,book_id,id)
) STRICT;
CREATE INDEX finance_postings_ledger ON finance_postings(family_id,book_id,account_id,event_id) WHERE account_id IS NOT NULL;
CREATE INDEX finance_postings_contract ON finance_postings(family_id,book_id,contract_id,event_id) WHERE contract_id IS NOT NULL;

CREATE VIEW finance_event_deltas AS
SELECT e.*, c.kind AS contract_kind,c.limit_minor,
  CASE WHEN e.reversal_of_event_id IS NULL THEN 1 ELSE -1 END AS effect_sign,
  (CASE WHEN e.reversal_of_event_id IS NULL THEN 1 ELSE -1 END) *
    CASE e.operation WHEN 'charge' THEN e.interest_minor+e.fee_minor
      WHEN 'payment' THEN -e.principal_minor WHEN 'refund' THEN -e.principal_minor ELSE e.principal_minor END AS delta_minor
FROM finance_events e JOIN finance_contracts c
  ON c.family_id=e.family_id AND c.book_id=e.book_id AND c.id=e.contract_id;

-- Corresponds to financingEntry() in src/domain/financing.ts. Positive is a debit.
CREATE VIEW finance_template_lines AS
SELECT family_id,book_id,id AS event_id,
  CASE operation WHEN 'disbursement' THEN 0
    ELSE (principal_minor>0)+(interest_minor>0)+(fee_minor>0) END AS ordinal,
  cash_account_id AS account_id,NULL AS contract_id,
  effect_sign*(CASE WHEN (operation='disbursement')<>(contract_kind='lent') THEN 1 ELSE -1 END)
    *(principal_minor+interest_minor+fee_minor) AS signed_minor
FROM finance_event_deltas WHERE cash_account_id IS NOT NULL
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
    AND ((NEW.operation='disbursement' AND kind<>'card' AND NEW.interest_minor+NEW.fee_minor=0)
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

-- Refuse duplicate ordinals even with INSERT OR REPLACE. At rest every expected
-- ordinal is occupied. A direct append cannot add any line outside the template.
CREATE TRIGGER finance_validate_posting BEFORE INSERT ON finance_postings
WHEN EXISTS (SELECT 1 FROM finance_postings WHERE family_id=NEW.family_id AND book_id=NEW.book_id
  AND event_id=NEW.event_id AND ordinal=NEW.ordinal)
OR NOT EXISTS (
  SELECT 1 FROM finance_template_lines WHERE family_id=NEW.family_id AND book_id=NEW.book_id
    AND event_id=NEW.event_id AND ordinal=NEW.ordinal AND account_id IS NEW.account_id
    AND contract_id IS NEW.contract_id AND signed_minor=CASE NEW.side WHEN 'debit' THEN NEW.amount_minor ELSE -NEW.amount_minor END
)
BEGIN SELECT RAISE(ABORT,'FINANCE_TEMPLATE_MISMATCH'); END;

CREATE TRIGGER finance_validate_balance BEFORE INSERT ON finance_event_balances BEGIN
  SELECT CASE WHEN EXISTS (SELECT 1 FROM finance_event_balances WHERE family_id=NEW.family_id AND book_id=NEW.book_id
    AND contract_id=NEW.contract_id AND sequence=NEW.sequence)
    THEN RAISE(ABORT,'IMMUTABLE_FINANCE_BALANCE') END;
  SELECT CASE WHEN NEW.balance_minor<0 OR NEW.drawn_minor<0 THEN RAISE(ABORT,'FINANCE_OVERPAYMENT') END;
  SELECT CASE WHEN EXISTS (SELECT 1 FROM finance_contracts WHERE family_id=NEW.family_id AND book_id=NEW.book_id
    AND id=NEW.contract_id AND (NEW.balance_minor>limit_minor OR NEW.drawn_minor>limit_minor))
    THEN RAISE(ABORT,'FINANCE_LIMIT_EXCEEDED') END;
END;

CREATE TRIGGER finance_commit_event AFTER INSERT ON finance_events BEGIN
  -- Normal appends use a single indexed predecessor. Loans cannot reuse paid principal as revolving credit.
  INSERT INTO finance_event_balances
  SELECT d.family_id,d.book_id,d.contract_id,d.sequence,COALESCE(p.balance_minor,0)+d.delta_minor,
    COALESCE(p.drawn_minor,0)+CASE WHEN d.operation='disbursement' THEN d.delta_minor ELSE 0 END
  FROM finance_event_deltas d LEFT JOIN finance_event_balances p ON p.family_id=d.family_id AND p.book_id=d.book_id
    AND p.contract_id=d.contract_id AND p.sequence=d.sequence-1
  WHERE d.family_id=NEW.family_id AND d.book_id=NEW.book_id AND d.id=NEW.id;
  SELECT CASE WHEN NEW.operation='payment' AND NEW.principal_minor=0 AND NEW.reversal_of_event_id IS NULL
    AND NOT EXISTS (SELECT 1 FROM finance_events e
      WHERE e.family_id=NEW.family_id AND e.book_id=NEW.book_id AND e.contract_id=NEW.contract_id
        AND e.operation='disbursement' AND e.reversal_of_event_id IS NULL AND e.effective_date<=NEW.effective_date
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
        SUM(CASE WHEN operation='disbursement' THEN delta_minor ELSE 0 END) OVER ordered AS drawn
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

CREATE TRIGGER finance_balance_blocks_archive BEFORE INSERT ON finance_contract_history
WHEN NEW.action='archive' AND COALESCE((SELECT balance_minor FROM finance_event_balances
  WHERE family_id=NEW.family_id AND book_id=NEW.book_id AND contract_id=NEW.contract_id
  ORDER BY sequence DESC LIMIT 1),0)<>0
BEGIN SELECT RAISE(ABORT,'FINANCE_OPEN_BALANCE'); END;

CREATE TRIGGER finance_event_no_update BEFORE UPDATE ON finance_events
BEGIN SELECT RAISE(ABORT,'IMMUTABLE_FINANCE_EVENT'); END;
CREATE TRIGGER finance_event_no_delete BEFORE DELETE ON finance_events
BEGIN SELECT RAISE(ABORT,'IMMUTABLE_FINANCE_EVENT'); END;
CREATE TRIGGER finance_posting_no_update BEFORE UPDATE ON finance_postings
BEGIN SELECT RAISE(ABORT,'IMMUTABLE_FINANCE_POSTING'); END;
CREATE TRIGGER finance_posting_no_delete BEFORE DELETE ON finance_postings
BEGIN SELECT RAISE(ABORT,'IMMUTABLE_FINANCE_POSTING'); END;
CREATE TRIGGER finance_balance_no_update BEFORE UPDATE ON finance_event_balances
BEGIN SELECT RAISE(ABORT,'IMMUTABLE_FINANCE_BALANCE'); END;
CREATE TRIGGER finance_balance_no_delete BEFORE DELETE ON finance_event_balances
BEGIN SELECT RAISE(ABORT,'IMMUTABLE_FINANCE_BALANCE'); END;

-- Explicit ordinals retain all original payment methods. Transfers are internal,
-- and categories are separate from payments to avoid multiplying split entries.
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
  COALESCE('ledger:'||p.account_id,'contract:'||p.contract_id),
  COALESCE(a.kind,CASE c.kind WHEN 'lent' THEN 'asset' ELSE 'liability' END),p.amount_minor,p.side,
  e.effective_date,e.recorded_at,e.currency,CASE WHEN a.kind='cash' THEN e.method END
FROM finance_postings p JOIN finance_events e ON e.family_id=p.family_id AND e.book_id=p.book_id AND e.id=p.event_id
LEFT JOIN ledger_accounts a ON a.family_id=p.family_id AND a.book_id=p.book_id AND a.id=p.account_id
LEFT JOIN finance_contracts c ON c.family_id=p.family_id AND c.book_id=p.book_id AND c.id=p.contract_id;

CREATE VIEW cash_lines_v2 AS SELECT *,substr(account_id,8) AS ledger_account_id,
  CASE side WHEN 'debit' THEN amount_minor ELSE -amount_minor END AS signed_minor
FROM book_postings_v2 WHERE account_kind='cash';

CREATE VIEW result_lines_v2 AS SELECT *,substr(account_id,8) AS ledger_account_id,
  CASE WHEN (side='debit')=(account_kind='expense') THEN amount_minor ELSE -amount_minor END AS signed_minor,
  CASE side WHEN 'credit' THEN amount_minor ELSE -amount_minor END AS result_minor
FROM book_postings_v2 WHERE account_kind IN ('income','expense');
