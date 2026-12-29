-- Retain all 0060 checks except that an unpaid card installment may already be overdue.
-- The accounting date remains constrained by the contract. Historical dates never create postings.
DROP TRIGGER finance_plan_validate;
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
      OR (json_extract(NEW.plan_terms,'$.firstDue')<NEW.effective_date AND NOT EXISTS(
        SELECT 1 FROM finance_contracts c WHERE c.family_id=NEW.family_id AND c.book_id=NEW.book_id
          AND c.id=NEW.contract_id AND c.kind='card'))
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
