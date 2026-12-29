-- Loan history has a separate civil date. No posting is backdated by the opening.
ALTER TABLE finance_events ADD COLUMN loan_action TEXT CHECK(loan_action IN ('shorten','reduce','payoff'));
ALTER TABLE finance_events ADD COLUMN revised_minor INTEGER CHECK(revised_minor BETWEEN 1 AND 1000000000000);
-- A subset of fee_minor. It must never be posted a second time.
ALTER TABLE finance_events ADD COLUMN insurance_minor INTEGER NOT NULL DEFAULT 0
  CHECK(insurance_minor BETWEEN 0 AND fee_minor);

-- One plan can also be attached atomically to a new, full loan disbursement.
DROP TRIGGER finance_plan_validate;
DROP VIEW finance_opening_plans;
CREATE VIEW finance_opening_plans AS
SELECT e.family_id,e.book_id,e.contract_id,e.id,e.effective_date,e.plan_terms,e.principal_minor
FROM finance_events e WHERE e.operation IN ('opening','disbursement') AND e.plan_terms IS NOT NULL
  AND e.reversal_of_event_id IS NULL
  AND NOT EXISTS(SELECT 1 FROM finance_events r WHERE r.family_id=e.family_id AND r.book_id=e.book_id
    AND r.reversal_of_event_id=e.id);

CREATE TRIGGER finance_plan_validate BEFORE INSERT ON finance_events BEGIN
  SELECT CASE WHEN ((NEW.operation='opening' OR (NEW.operation='disbursement' AND NEW.plan_id IS NOT NULL))
      AND NEW.reversal_of_event_id IS NULL)<>(NEW.plan_terms IS NOT NULL)
    OR (NEW.operation='disbursement' AND NEW.plan_id IS NOT NULL AND (
      NEW.plan_id IS NOT COALESCE(NEW.reversal_of_event_id,NEW.id)
      OR NOT EXISTS(SELECT 1 FROM finance_contracts c WHERE c.family_id=NEW.family_id AND c.book_id=NEW.book_id
        AND c.id=NEW.contract_id AND c.kind='borrowed' AND c.limit_minor=NEW.principal_minor)
      OR (NEW.plan_terms IS NOT NULL AND (
        json_extract(NEW.plan_terms,'$.firstDue')<NEW.effective_date
        OR json_extract(NEW.plan_terms,'$.loanDate') IS NOT NEW.effective_date))))
    OR (NEW.operation='opening' AND NEW.plan_id IS NOT COALESCE(NEW.reversal_of_event_id,NEW.id))
    OR (NEW.plan_id IS NOT NULL AND (NEW.operation NOT IN ('opening','payment','disbursement') OR NEW.obligation_id IS NOT NULL))
    OR (NEW.reversal_of_event_id IS NOT NULL AND NEW.plan_id IS NOT (SELECT plan_id FROM finance_events
       WHERE family_id=NEW.family_id AND book_id=NEW.book_id AND id=NEW.reversal_of_event_id))
    THEN RAISE(ABORT,'FINANCE_PLAN_INVALID') END;
  SELECT CASE WHEN NEW.plan_terms IS NOT NULL AND EXISTS (
    SELECT 1 FROM finance_open_installments WHERE family_id=NEW.family_id AND book_id=NEW.book_id
      AND contract_id=NEW.contract_id) THEN RAISE(ABORT,'FINANCE_PLAN_SCHEDULE') END;
  SELECT CASE WHEN NEW.plan_terms IS NOT NULL AND (
      JSON_TYPE(NEW.plan_terms,'$.name') IS NOT 'text'
      OR length(trim(json_extract(NEW.plan_terms,'$.name'))) NOT BETWEEN 1 AND 80
      OR json_type(NEW.plan_terms,'$.remaining') IS NOT 'integer'
      OR json_extract(NEW.plan_terms,'$.remaining') NOT BETWEEN 1 AND 600
      OR json_type(NEW.plan_terms,'$.firstDue') IS NOT 'text'
      OR date(json_extract(NEW.plan_terms,'$.firstDue'),'+0 days') IS NOT json_extract(NEW.plan_terms,'$.firstDue')
      OR (json_type(NEW.plan_terms,'$.loanDate') IS NOT NULL AND (
        json_type(NEW.plan_terms,'$.loanDate') IS NOT 'text'
        OR date(json_extract(NEW.plan_terms,'$.loanDate'),'+0 days') IS NOT json_extract(NEW.plan_terms,'$.loanDate')
        OR json_extract(NEW.plan_terms,'$.loanDate')>NEW.effective_date
        OR json_extract(NEW.plan_terms,'$.loanDate')>json_extract(NEW.plan_terms,'$.firstDue')
        OR NOT EXISTS(SELECT 1 FROM finance_contracts c WHERE c.family_id=NEW.family_id AND c.book_id=NEW.book_id
          AND c.id=NEW.contract_id AND c.kind='borrowed')))
      OR (json_type(NEW.plan_terms,'$.purchaseDate') IS NOT NULL AND (
        json_type(NEW.plan_terms,'$.purchaseDate') IS NOT 'text'
        OR date(json_extract(NEW.plan_terms,'$.purchaseDate'),'+0 days') IS NOT json_extract(NEW.plan_terms,'$.purchaseDate')
        OR json_extract(NEW.plan_terms,'$.purchaseDate')>NEW.effective_date
        OR json_extract(NEW.plan_terms,'$.purchaseDate')>json_extract(NEW.plan_terms,'$.firstDue')
        OR NOT EXISTS(SELECT 1 FROM finance_contracts c WHERE c.family_id=NEW.family_id AND c.book_id=NEW.book_id
          AND c.id=NEW.contract_id AND c.kind='card')))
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
      AND e.contract_id=NEW.contract_id AND e.operation='disbursement' AND e.reversal_of_event_id IS NULL
      AND NOT EXISTS(SELECT 1 FROM finance_events r WHERE r.family_id=e.family_id AND r.book_id=e.book_id
        AND r.reversal_of_event_id=e.id))
    ) THEN RAISE(ABORT,'FINANCE_PLAN_CONFLICT') END;
  SELECT CASE WHEN NEW.operation='payment' AND NEW.plan_id IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM finance_opening_plans p WHERE p.family_id=NEW.family_id AND p.book_id=NEW.book_id
      AND p.contract_id=NEW.contract_id AND p.id=NEW.plan_id AND p.effective_date<=NEW.effective_date)
    THEN RAISE(ABORT,'FINANCE_PLAN_INVALID') END;
  SELECT CASE WHEN NEW.operation IN ('opening','disbursement') AND NEW.plan_id IS NOT NULL AND NEW.reversal_of_event_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM finance_events e WHERE e.family_id=NEW.family_id AND e.book_id=NEW.book_id
      AND e.contract_id=NEW.contract_id AND e.plan_id=NEW.plan_id AND e.operation='payment'
      AND e.reversal_of_event_id IS NULL AND NOT EXISTS(SELECT 1 FROM finance_events r
        WHERE r.family_id=e.family_id AND r.book_id=e.book_id AND r.reversal_of_event_id=e.id
          AND r.effective_date<=NEW.effective_date)
    ) THEN RAISE(ABORT,'FINANCE_PLAN_CONFLICT') END;
END;

CREATE TRIGGER finance_loan_payment BEFORE INSERT ON finance_events
WHEN NEW.loan_action IS NOT NULL OR NEW.revised_minor IS NOT NULL OR NEW.insurance_minor>0
BEGIN
  SELECT CASE WHEN NEW.operation<>'payment' OR NEW.reversal_of_event_id IS NOT NULL OR NOT EXISTS(
    SELECT 1 FROM finance_contracts WHERE family_id=NEW.family_id AND book_id=NEW.book_id
      AND id=NEW.contract_id AND kind='borrowed')
    OR (NEW.loan_action IS 'reduce')<>(NEW.revised_minor IS NOT NULL)
    OR (NEW.loan_action IS NOT NULL AND (NEW.plan_id IS NULL OR NEW.principal_minor<=0))
    OR (NEW.loan_action IN ('shorten','reduce') AND (NEW.interest_minor>0 OR NEW.fee_minor>0))
    THEN RAISE(ABORT,'FINANCE_PLAN_INVALID') END;
  SELECT CASE WHEN NEW.loan_action IS NOT NULL AND
    (NEW.loan_action='payoff')<>(NEW.principal_minor=(SELECT SUM(delta_minor) FROM finance_event_deltas
      WHERE family_id=NEW.family_id AND book_id=NEW.book_id AND contract_id=NEW.contract_id AND plan_id=NEW.plan_id))
    THEN RAISE(ABORT,'FINANCE_PLAN_BALANCE') END;
END;
