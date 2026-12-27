-- A payment is its own allocation. An immutable projection cannot outlive the
-- event, move to another installment, or cause an additional cash withdrawal.
ALTER TABLE finance_events ADD COLUMN obligation_id TEXT;
ALTER TABLE finance_events ADD COLUMN obligation_revision INTEGER;
CREATE UNIQUE INDEX finance_allocation_revision
  ON finance_events(family_id,book_id,obligation_id,obligation_revision)
  WHERE obligation_id IS NOT NULL;
CREATE INDEX finance_allocation_date
  ON finance_events(family_id,book_id,obligation_id,effective_date,sequence)
  WHERE obligation_id IS NOT NULL;

CREATE VIEW finance_allocations AS
SELECT family_id,book_id,contract_id,obligation_id,id AS event_id,sequence,
  obligation_revision+1 AS revision,effective_date,recorded_at,actor_id,method,reversal_of_event_id,
  CASE WHEN reversal_of_event_id IS NULL THEN principal_minor ELSE -principal_minor END AS principal_minor,
  CASE WHEN reversal_of_event_id IS NULL THEN interest_minor ELSE -interest_minor END AS interest_minor,
  CASE WHEN reversal_of_event_id IS NULL THEN fee_minor ELSE -fee_minor END AS fee_minor,
  (CASE WHEN reversal_of_event_id IS NULL THEN 1 ELSE -1 END)*
    (principal_minor+interest_minor+fee_minor) AS amount_minor
FROM finance_events WHERE obligation_id IS NOT NULL;

-- Preserve all ordinary payment/unlink semantics. Financial reversals increase the revision.
DROP VIEW obligation_status;
CREATE VIEW obligation_status AS
SELECT o.*,c.recorded_at AS cancelled_at,c.reason AS cancelled_reason,
  MAX(COALESCE((SELECT MAX(v.revision) FROM obligation_events v
    WHERE v.family_id=o.family_id AND v.book_id=o.book_id AND v.obligation_id=o.id),1),
    CASE WHEN o.kind IN ('loan','card') THEN COALESCE((
      SELECT f.obligation_revision+1 FROM finance_events f
      WHERE f.family_id=o.family_id AND f.book_id=o.book_id AND f.obligation_id=o.id
      ORDER BY f.obligation_revision DESC LIMIT 1),1) ELSE 1 END) AS revision,
  CASE WHEN o.kind IN ('loan','card') THEN
    COALESCE((SELECT SUM(a.amount_minor) FROM finance_allocations a
      WHERE a.family_id=o.family_id AND a.book_id=o.book_id AND a.obligation_id=o.id),0)
  ELSE COALESCE((SELECT SUM(p.amount_minor) FROM obligation_payments p
    WHERE p.family_id=o.family_id AND p.book_id=o.book_id AND p.obligation_id=o.id
      AND p.reversal_id IS NULL AND p.unlinked_reason IS NULL),0) END AS paid_minor
FROM obligations o LEFT JOIN obligation_events c ON c.family_id=o.family_id AND c.book_id=o.book_id
  AND c.obligation_id=o.id AND c.action='cancel';

CREATE VIEW finance_open_installments AS
SELECT l.family_id,l.book_id,l.contract_id,l.obligation_id,o.amount_minor-o.paid_minor AS remaining_minor
FROM finance_schedule_links l JOIN obligation_status o
  ON o.family_id=l.family_id AND o.book_id=l.book_id AND o.id=l.obligation_id
WHERE o.cancelled_at IS NULL AND o.amount_minor>o.paid_minor;

DROP TRIGGER finance_contract_open_schedule;
CREATE TRIGGER finance_contract_open_schedule BEFORE INSERT ON finance_contract_history
WHEN NEW.action='archive' AND EXISTS (SELECT 1 FROM finance_open_installments
  WHERE family_id=NEW.family_id AND book_id=NEW.book_id AND contract_id=NEW.contract_id)
BEGIN SELECT RAISE(ABORT,'FINANCE_OPEN_SCHEDULE'); END;

-- Replacing an existing mapping or adding a breakdown after collection would
-- silently reinterpret the allocations. Existing mappings are append-only.
CREATE TRIGGER finance_schedule_no_replace BEFORE INSERT ON finance_schedule_links
WHEN EXISTS (SELECT 1 FROM finance_schedule_links
  WHERE family_id=NEW.family_id AND book_id=NEW.book_id AND obligation_id=NEW.obligation_id)
BEGIN SELECT RAISE(ABORT,'FINANCE_LINK_CONFLICT'); END;
CREATE TRIGGER finance_details_frozen BEFORE INSERT ON finance_schedule_details
WHEN EXISTS (SELECT 1 FROM finance_allocations
  WHERE family_id=NEW.family_id AND book_id=NEW.book_id AND obligation_id=NEW.obligation_id)
BEGIN SELECT RAISE(ABORT,'FINANCE_SCHEDULE_CONFLICT'); END;

CREATE TRIGGER finance_validate_allocation BEFORE INSERT ON finance_events BEGIN
  SELECT CASE WHEN (NEW.obligation_id IS NULL)<>(NEW.obligation_revision IS NULL)
    OR (NEW.obligation_id IS NOT NULL AND NEW.operation<>'payment')
    OR (NEW.reversal_of_event_id IS NOT NULL AND NEW.obligation_id IS NOT (
      SELECT obligation_id FROM finance_events WHERE family_id=NEW.family_id AND book_id=NEW.book_id
        AND id=NEW.reversal_of_event_id))
    THEN RAISE(ABORT,'FINANCE_SCHEDULE_MISMATCH') END;
  SELECT CASE WHEN NEW.operation='payment' AND NEW.reversal_of_event_id IS NULL AND NEW.obligation_id IS NULL
    AND EXISTS (SELECT 1 FROM finance_open_installments
      WHERE family_id=NEW.family_id AND book_id=NEW.book_id AND contract_id=NEW.contract_id)
    THEN RAISE(ABORT,'FINANCE_SCHEDULE_REQUIRED') END;
  SELECT CASE WHEN NEW.obligation_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM finance_schedule_links l JOIN obligation_status o
      ON o.family_id=l.family_id AND o.book_id=l.book_id AND o.id=l.obligation_id
    WHERE l.family_id=NEW.family_id AND l.book_id=NEW.book_id AND l.contract_id=NEW.contract_id
      AND l.obligation_id=NEW.obligation_id AND o.cancelled_at IS NULL AND o.revision=NEW.obligation_revision
  ) THEN RAISE(ABORT,'FINANCE_SCHEDULE_CONFLICT') END;
END;

-- The event, its postings, the balance snapshot and the allocation share a
-- single SQLite statement. A late payment must fit every later effective date.
CREATE TRIGGER finance_check_allocation AFTER INSERT ON finance_events
WHEN NEW.obligation_id IS NOT NULL BEGIN
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM (
      SELECT SUM(amount_minor) OVER history AS paid,
        SUM(principal_minor) OVER history AS principal,
        SUM(interest_minor) OVER history AS interest,
        SUM(fee_minor) OVER history AS fee
      FROM finance_allocations
      WHERE family_id=NEW.family_id AND book_id=NEW.book_id AND obligation_id=NEW.obligation_id
      WINDOW history AS (ORDER BY effective_date,sequence ROWS UNBOUNDED PRECEDING)
    ) totals JOIN obligations o ON o.family_id=NEW.family_id AND o.book_id=NEW.book_id AND o.id=NEW.obligation_id
    LEFT JOIN finance_schedule_details d ON d.family_id=o.family_id AND d.book_id=o.book_id AND d.obligation_id=o.id
    WHERE totals.paid NOT BETWEEN 0 AND o.amount_minor OR totals.principal<0 OR totals.interest<0 OR totals.fee<0
      OR (o.kind='loan' AND d.obligation_id IS NOT NULL AND
        (totals.principal>d.principal_minor OR totals.interest>d.interest_minor OR totals.fee>d.fee_minor))
  ) THEN RAISE(ABORT,'FINANCE_SCHEDULE_EXCESS') END;
END;
