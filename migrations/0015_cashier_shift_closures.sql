ALTER TABLE journal_entries ADD COLUMN cashier_grant_id TEXT REFERENCES cashier_grants(id);
CREATE INDEX journal_by_grant_date ON journal_entries(cashier_grant_id, effective_date) WHERE cashier_grant_id IS NOT NULL;

CREATE TABLE cashier_shift_closures (
  grant_id TEXT NOT NULL,
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  effective_date TEXT NOT NULL,
  id TEXT NOT NULL UNIQUE,
  closed_by TEXT NOT NULL REFERENCES users(id),
  closed_at INTEGER NOT NULL,
  currency TEXT NOT NULL,
  opening_cash_minor INTEGER NOT NULL CHECK (opening_cash_minor BETWEEN 0 AND 1000000000000),
  counted_cash_minor INTEGER NOT NULL CHECK (counted_cash_minor BETWEEN 0 AND 1000000000000),
  cash_net_minor INTEGER NOT NULL,
  transfer_net_minor INTEGER NOT NULL,
  card_net_minor INTEGER NOT NULL,
  other_net_minor INTEGER NOT NULL,
  unspecified_count INTEGER NOT NULL CHECK (unspecified_count >= 0),
  late_reason TEXT,
  note TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (grant_id, effective_date),
  FOREIGN KEY (grant_id, family_id, book_id) REFERENCES cashier_grants(id, family_id, book_id)
) STRICT;

CREATE TRIGGER cashier_shift_is_immutable BEFORE UPDATE ON cashier_shift_closures BEGIN
  SELECT RAISE(ABORT, 'CASHIER_SHIFT_IMMUTABLE');
END;
