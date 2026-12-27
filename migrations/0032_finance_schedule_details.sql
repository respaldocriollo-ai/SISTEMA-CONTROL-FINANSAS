-- Optional, immutable statement breakdown. The obligation remains the only forecast.
CREATE TABLE finance_schedule_details (
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  obligation_id TEXT NOT NULL,
  principal_minor INTEGER CHECK(principal_minor BETWEEN 0 AND 1000000000000),
  interest_minor INTEGER CHECK(interest_minor BETWEEN 0 AND 1000000000000),
  fee_minor INTEGER CHECK(fee_minor BETWEEN 0 AND 1000000000000),
  statement_minor INTEGER CHECK(statement_minor BETWEEN 1 AND 1000000000000),
  minimum_minor INTEGER CHECK(minimum_minor BETWEEN 0 AND 1000000000000),
  PRIMARY KEY(family_id,book_id,obligation_id),
  FOREIGN KEY(family_id,book_id,obligation_id) REFERENCES obligations(family_id,book_id,id)
) STRICT;

CREATE TRIGGER finance_schedule_consistent BEFORE INSERT ON finance_schedule_details
WHEN NOT EXISTS (
  SELECT 1 FROM obligations o WHERE o.family_id=NEW.family_id AND o.book_id=NEW.book_id AND o.id=NEW.obligation_id
  AND ((o.kind='loan' AND NEW.statement_minor IS NULL AND NEW.minimum_minor IS NULL
        AND NEW.principal_minor+NEW.interest_minor+NEW.fee_minor=o.amount_minor)
    OR (o.kind='card' AND NEW.principal_minor IS NULL AND NEW.interest_minor IS NULL AND NEW.fee_minor IS NULL
        AND NEW.minimum_minor<=o.amount_minor AND o.amount_minor<=NEW.statement_minor))
)
BEGIN SELECT RAISE(ABORT,'INVALID_FINANCE_SCHEDULE'); END;

CREATE TRIGGER finance_schedule_no_update BEFORE UPDATE ON finance_schedule_details
BEGIN SELECT RAISE(ABORT,'IMMUTABLE_FINANCE_SCHEDULE'); END;
CREATE TRIGGER finance_schedule_no_delete BEFORE DELETE ON finance_schedule_details
BEGIN SELECT RAISE(ABORT,'IMMUTABLE_FINANCE_SCHEDULE'); END;
