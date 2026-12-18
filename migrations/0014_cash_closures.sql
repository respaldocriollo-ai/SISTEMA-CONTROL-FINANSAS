CREATE TABLE cash_closures (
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
  PRIMARY KEY (family_id, book_id, effective_date),
  FOREIGN KEY (family_id, book_id) REFERENCES books(family_id, id)
) STRICT;

CREATE TRIGGER cash_closure_is_immutable_update BEFORE UPDATE ON cash_closures BEGIN
  SELECT RAISE(ABORT, 'CASH_CLOSURE_IMMUTABLE');
END;
