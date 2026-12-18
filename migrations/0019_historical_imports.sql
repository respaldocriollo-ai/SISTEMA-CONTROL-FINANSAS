CREATE TABLE journal_import_batches (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id),
  applied_by TEXT REFERENCES users(id),
  payload_hash TEXT NOT NULL CHECK (length(payload_hash) = 64),
  payload_json TEXT CHECK (payload_json IS NULL OR json_valid(payload_json)),
  row_count INTEGER NOT NULL CHECK (row_count BETWEEN 1 AND 100),
  status TEXT NOT NULL CHECK (status IN ('preview', 'applying', 'applied')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK (expires_at > created_at),
  applied_at INTEGER,
  UNIQUE (family_id, book_id, payload_hash),
  FOREIGN KEY (family_id, book_id) REFERENCES books(family_id, id)
) STRICT;

CREATE INDEX journal_import_batches_by_book
  ON journal_import_batches(family_id, book_id, created_at DESC, id DESC);

ALTER TABLE journal_entries ADD COLUMN import_batch_id TEXT REFERENCES journal_import_batches(id);
ALTER TABLE journal_entries ADD COLUMN import_row_number INTEGER
  CHECK (import_row_number IS NULL OR import_row_number BETWEEN 1 AND 100);

CREATE UNIQUE INDEX journal_import_batch_row
  ON journal_entries(family_id, book_id, import_batch_id, import_row_number)
  WHERE import_batch_id IS NOT NULL;

CREATE TRIGGER journal_import_batch_create_valid BEFORE INSERT ON journal_import_batches
WHEN NOT EXISTS (
  SELECT 1 FROM books JOIN family_memberships member ON member.family_id = books.family_id
  WHERE books.family_id = NEW.family_id AND books.id = NEW.book_id AND books.archived_at IS NULL
    AND member.user_id = NEW.created_by AND member.role IN ('owner', 'administrator') AND member.revoked_at IS NULL
)
BEGIN
  SELECT RAISE(ABORT, 'IMPORT_SCOPE_DENIED');
END;

CREATE TRIGGER journal_import_batch_transition BEFORE UPDATE ON journal_import_batches
WHEN NOT (
  OLD.status = 'preview' AND NEW.status = 'applying'
  AND NEW.id = OLD.id AND NEW.family_id = OLD.family_id AND NEW.book_id = OLD.book_id
  AND NEW.created_by = OLD.created_by AND NEW.payload_hash = OLD.payload_hash
  AND NEW.payload_json = OLD.payload_json AND NEW.row_count = OLD.row_count
  AND NEW.created_at = OLD.created_at AND NEW.expires_at = OLD.expires_at
  AND NEW.applied_by IS NOT NULL AND NEW.applied_at IS NOT NULL
  AND NEW.expires_at > NEW.applied_at
  AND EXISTS (SELECT 1 FROM books JOIN family_memberships member ON member.family_id = books.family_id
    WHERE books.family_id = NEW.family_id AND books.id = NEW.book_id AND books.archived_at IS NULL
      AND member.user_id = NEW.applied_by AND member.role IN ('owner', 'administrator') AND member.revoked_at IS NULL)
) AND NOT (
  OLD.status = 'applying' AND NEW.status = 'applied'
  AND NEW.id = OLD.id AND NEW.family_id = OLD.family_id AND NEW.book_id = OLD.book_id
  AND NEW.created_by = OLD.created_by AND NEW.applied_by = OLD.applied_by
  AND NEW.payload_hash = OLD.payload_hash AND NEW.payload_json IS NULL
  AND NEW.row_count = OLD.row_count AND NEW.created_at = OLD.created_at AND NEW.expires_at = OLD.expires_at
  AND NEW.applied_at = OLD.applied_at
  AND (SELECT COUNT(*) FROM journal_entries WHERE import_batch_id = OLD.id) = OLD.row_count
)
BEGIN
  SELECT RAISE(ABORT, 'IMPORT_BATCH_IMMUTABLE');
END;

CREATE TRIGGER journal_import_batch_delete BEFORE DELETE ON journal_import_batches
WHEN OLD.status <> 'preview' OR OLD.expires_at > CAST(strftime('%s','now') AS INTEGER) * 1000
BEGIN
  SELECT RAISE(ABORT, 'IMPORT_BATCH_IMMUTABLE');
END;

CREATE TRIGGER journal_import_entry_valid BEFORE INSERT ON journal_entries
WHEN NEW.import_batch_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM journal_import_batches batch
  JOIN books ON books.family_id = batch.family_id AND books.id = batch.book_id
  JOIN family_memberships member ON member.family_id = batch.family_id
  JOIN ledger_accounts cash ON cash.family_id = batch.family_id AND cash.book_id = batch.book_id
    AND cash.id = NEW.cash_account_id
  JOIN ledger_accounts category ON category.family_id = batch.family_id AND category.book_id = batch.book_id
    AND category.id = NEW.category_account_id
  WHERE batch.id = NEW.import_batch_id AND batch.status = 'applying'
    AND batch.family_id = NEW.family_id AND batch.book_id = NEW.book_id
    AND batch.applied_by = NEW.actor_id AND NEW.import_row_number BETWEEN 1 AND batch.row_count
    AND books.archived_at IS NULL AND books.currency = NEW.currency
    AND member.user_id = NEW.actor_id AND member.role IN ('owner', 'administrator') AND member.revoked_at IS NULL
    AND cash.kind = 'cash' AND cash.archived_at IS NULL
    AND category.kind = NEW.kind AND category.archived_at IS NULL
)
BEGIN
  SELECT RAISE(ABORT, 'IMPORT_SCOPE_DENIED');
END;
