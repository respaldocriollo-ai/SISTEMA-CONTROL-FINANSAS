ALTER TABLE journal_entries ADD COLUMN reversal_of_entry_id TEXT;
ALTER TABLE journal_entries ADD COLUMN reversal_reason TEXT;

CREATE UNIQUE INDEX journal_one_reversal_per_entry
  ON journal_entries(family_id, book_id, reversal_of_entry_id)
  WHERE reversal_of_entry_id IS NOT NULL;

CREATE TRIGGER journal_reversal_must_offset BEFORE INSERT ON journal_entries
WHEN NEW.reversal_of_entry_id IS NOT NULL
BEGIN
  SELECT CASE WHEN NEW.reversal_reason IS NULL OR length(trim(NEW.reversal_reason)) = 0
    THEN RAISE(ABORT, 'REVERSAL_REASON_REQUIRED') END;
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM journal_entries original
    WHERE original.family_id = NEW.family_id AND original.book_id = NEW.book_id
      AND original.id = NEW.reversal_of_entry_id AND original.reversal_of_entry_id IS NULL
      AND original.currency = NEW.currency AND original.amount_minor = NEW.amount_minor
      AND original.kind <> NEW.kind
      AND original.cash_account_id = NEW.cash_account_id
      AND original.category_account_id = NEW.category_account_id
      AND COALESCE(original.payment_lines, '') = COALESCE(NEW.payment_lines, '')
  ) THEN RAISE(ABORT, 'REVERSAL_DOES_NOT_OFFSET') END;
END;

CREATE TABLE journal_transfers (
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  id TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES users(id),
  effective_date TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  currency TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK (amount_minor BETWEEN 1 AND 1000000000000),
  from_account_id TEXT NOT NULL,
  to_account_id TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  late_reason TEXT,
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  PRIMARY KEY (family_id, book_id, id),
  UNIQUE (family_id, book_id, actor_id, idempotency_key),
  CHECK (from_account_id <> to_account_id),
  FOREIGN KEY (family_id, book_id) REFERENCES books(family_id, id),
  FOREIGN KEY (family_id, book_id, from_account_id) REFERENCES ledger_accounts(family_id, book_id, id),
  FOREIGN KEY (family_id, book_id, to_account_id) REFERENCES ledger_accounts(family_id, book_id, id)
) STRICT;

CREATE INDEX journal_transfers_by_date
  ON journal_transfers(family_id, book_id, effective_date DESC, id DESC);
CREATE INDEX journal_transfers_by_account
  ON journal_transfers(family_id, book_id, from_account_id, effective_date, id);
CREATE INDEX journal_transfers_to_account
  ON journal_transfers(family_id, book_id, to_account_id, effective_date, id);
CREATE INDEX journal_by_category_date
  ON journal_entries(family_id, book_id, category_account_id, effective_date, id);

CREATE TRIGGER journal_transfer_accounts_valid BEFORE INSERT ON journal_transfers
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM ledger_accounts account
    WHERE account.family_id = NEW.family_id AND account.book_id = NEW.book_id
      AND account.id = NEW.from_account_id AND account.kind = 'cash' AND account.archived_at IS NULL
  ) OR NOT EXISTS (
    SELECT 1 FROM ledger_accounts account
    WHERE account.family_id = NEW.family_id AND account.book_id = NEW.book_id
      AND account.id = NEW.to_account_id AND account.kind = 'cash' AND account.archived_at IS NULL
  ) THEN RAISE(ABORT, 'INVALID_TRANSFER_ACCOUNTS') END;
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM books JOIN family_memberships member ON member.family_id = books.family_id
    WHERE books.family_id = NEW.family_id AND books.id = NEW.book_id AND books.archived_at IS NULL
      AND member.user_id = NEW.actor_id AND member.role IN ('owner','administrator') AND member.revoked_at IS NULL
      AND books.currency = NEW.currency
  ) THEN RAISE(ABORT, 'TRANSFER_SCOPE_DENIED') END;
END;

CREATE TRIGGER journal_transfer_immutable_update BEFORE UPDATE ON journal_transfers BEGIN
  SELECT RAISE(ABORT, 'JOURNAL_TRANSFER_IMMUTABLE');
END;
CREATE TRIGGER journal_transfer_immutable_delete BEFORE DELETE ON journal_transfers BEGIN
  SELECT RAISE(ABORT, 'JOURNAL_TRANSFER_IMMUTABLE');
END;

CREATE TABLE account_reconciliations (
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES users(id),
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  currency TEXT NOT NULL,
  statement_opening_minor INTEGER NOT NULL CHECK (statement_opening_minor BETWEEN -1000000000000 AND 1000000000000),
  statement_closing_minor INTEGER NOT NULL CHECK (statement_closing_minor BETWEEN -1000000000000 AND 1000000000000),
  ledger_net_minor INTEGER NOT NULL CHECK (ledger_net_minor BETWEEN -1000000000000 AND 1000000000000),
  variance_minor INTEGER NOT NULL CHECK (variance_minor BETWEEN -1000000000000 AND 1000000000000),
  note TEXT NOT NULL DEFAULT '',
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  PRIMARY KEY (family_id, book_id, id),
  UNIQUE (family_id, book_id, actor_id, idempotency_key),
  CHECK (period_start <= period_end),
  FOREIGN KEY (family_id, book_id, account_id) REFERENCES ledger_accounts(family_id, book_id, id)
) STRICT;

CREATE INDEX account_reconciliations_by_account
  ON account_reconciliations(family_id, book_id, account_id, period_end DESC, id DESC);

CREATE TRIGGER account_reconciliation_immutable_update BEFORE UPDATE ON account_reconciliations BEGIN
  SELECT RAISE(ABORT, 'ACCOUNT_RECONCILIATION_IMMUTABLE');
END;
CREATE TRIGGER account_reconciliation_immutable_delete BEFORE DELETE ON account_reconciliations BEGIN
  SELECT RAISE(ABORT, 'ACCOUNT_RECONCILIATION_IMMUTABLE');
END;

DROP VIEW journal_postings;
CREATE VIEW journal_postings AS
SELECT entry.family_id, entry.book_id, entry.id AS entry_id, payment.account_id, payment.amount_minor,
  CASE entry.kind WHEN 'income' THEN 'debit' ELSE 'credit' END AS side,
  entry.effective_date, entry.created_at, 'entry' AS source_kind
FROM journal_entries entry JOIN journal_payments payment ON payment.family_id = entry.family_id
  AND payment.book_id = entry.book_id AND payment.entry_id = entry.id
UNION ALL
SELECT family_id, book_id, id, category_account_id, amount_minor,
  CASE kind WHEN 'income' THEN 'credit' ELSE 'debit' END,
  effective_date, created_at, 'entry'
FROM journal_entries
UNION ALL
SELECT family_id, book_id, id, from_account_id, amount_minor, 'credit', effective_date, created_at, 'transfer'
FROM journal_transfers
UNION ALL
SELECT family_id, book_id, id, to_account_id, amount_minor, 'debit', effective_date, created_at, 'transfer'
FROM journal_transfers;
