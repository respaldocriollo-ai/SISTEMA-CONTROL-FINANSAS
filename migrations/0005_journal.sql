CREATE TABLE ledger_accounts (
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
  kind TEXT NOT NULL CHECK (kind IN ('cash', 'income', 'expense', 'liability', 'equity')),
  archived_at INTEGER,
  PRIMARY KEY (family_id, book_id, id),
  FOREIGN KEY (family_id, book_id) REFERENCES books(family_id, id)
) STRICT;

CREATE TABLE journal_entries (
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  id TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES users(id),
  effective_date TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  currency TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK (amount_minor BETWEEN 1 AND 1000000000000),
  kind TEXT NOT NULL CHECK (kind IN ('income', 'expense')),
  cash_account_id TEXT NOT NULL,
  category_account_id TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  late_reason TEXT,
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  PRIMARY KEY (family_id, book_id, id),
  UNIQUE (family_id, book_id, actor_id, idempotency_key),
  FOREIGN KEY (family_id, book_id, cash_account_id) REFERENCES ledger_accounts(family_id, book_id, id),
  FOREIGN KEY (family_id, book_id, category_account_id) REFERENCES ledger_accounts(family_id, book_id, id)
) STRICT;

CREATE INDEX journal_by_date ON journal_entries(family_id, book_id, effective_date DESC, id DESC);

CREATE VIEW journal_postings AS
SELECT family_id, book_id, id AS entry_id, cash_account_id AS account_id, amount_minor,
  CASE kind WHEN 'income' THEN 'debit' ELSE 'credit' END AS side
FROM journal_entries
UNION ALL
SELECT family_id, book_id, id, category_account_id, amount_minor,
  CASE kind WHEN 'income' THEN 'credit' ELSE 'debit' END
FROM journal_entries;
