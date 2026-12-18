CREATE TABLE cash_activity (
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  effective_date TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  attention_count INTEGER NOT NULL CHECK (attention_count BETWEEN 0 AND 9999),
  detail TEXT NOT NULL CHECK (length(detail) <= 240),
  reason TEXT NOT NULL CHECK (length(reason) <= 240),
  actor_id TEXT NOT NULL REFERENCES users(id),
  recorded_at INTEGER NOT NULL,
  PRIMARY KEY (family_id, book_id, account_id, effective_date, revision),
  FOREIGN KEY (family_id, book_id, account_id) REFERENCES ledger_accounts(family_id, book_id, id)
) STRICT;

CREATE TRIGGER cash_activity_no_update BEFORE UPDATE ON cash_activity BEGIN
  SELECT RAISE(ABORT, 'CASH_ACTIVITY_IMMUTABLE');
END;
CREATE TRIGGER cash_activity_no_delete BEFORE DELETE ON cash_activity BEGIN
  SELECT RAISE(ABORT, 'CASH_ACTIVITY_IMMUTABLE');
END;
