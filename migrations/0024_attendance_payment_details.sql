ALTER TABLE journal_entries ADD COLUMN attendance_record INTEGER NOT NULL DEFAULT 0
  CHECK (attendance_record IN (0, 1));

CREATE INDEX journal_attendance_by_account_date
  ON journal_entries(family_id, book_id, cash_account_id, effective_date, created_at, id)
  WHERE attendance_record = 1 AND reversal_of_entry_id IS NULL;

CREATE TRIGGER journal_attendance_valid BEFORE INSERT ON journal_entries
WHEN NEW.attendance_record = 1
BEGIN
  SELECT CASE WHEN NEW.kind <> 'income' OR NEW.payment_lines IS NULL
    THEN RAISE(ABORT, 'ATTENDANCE_INCOME_REQUIRED') END;
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM json_each(NEW.payment_lines) line
    WHERE json_extract(line.value, '$.accountId') <> NEW.cash_account_id
      OR json_extract(line.value, '$.method') IN ('unspecified', 'card')
  ) THEN RAISE(ABORT, 'ATTENDANCE_PAYMENT_SCOPE_INVALID') END;
END;
