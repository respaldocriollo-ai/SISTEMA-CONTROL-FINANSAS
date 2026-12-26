-- Appointments here are financial reminders only. They never post to the ledger.
CREATE TABLE financial_notes (
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  id TEXT NOT NULL,
  effective_date TEXT NOT NULL CHECK(length(effective_date)=10 AND date(effective_date,'+0 days') IS effective_date),
  kind TEXT NOT NULL CHECK(kind IN ('note','reminder','due')),
  body TEXT NOT NULL CHECK(length(trim(body)) BETWEEN 1 AND 500),
  created_at INTEGER NOT NULL,
  actor_id TEXT NOT NULL REFERENCES users(id),
  completed_at INTEGER,
  completed_by TEXT REFERENCES users(id),
  CHECK ((completed_at IS NULL) = (completed_by IS NULL)),
  PRIMARY KEY(family_id,book_id,id),
  FOREIGN KEY(family_id,book_id) REFERENCES books(family_id,id)
) STRICT;
CREATE INDEX financial_notes_by_date ON financial_notes(family_id,book_id,effective_date,created_at);
CREATE INDEX financial_notes_open ON financial_notes(family_id,book_id,effective_date)
  WHERE completed_at IS NULL AND kind IN ('reminder','due');

CREATE TABLE suppliers (
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 120),
  name_key TEXT NOT NULL,
  archived_at INTEGER,
  revision INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL,
  actor_id TEXT NOT NULL REFERENCES users(id),
  PRIMARY KEY(family_id,book_id,id),
  UNIQUE(family_id,book_id,name_key),
  FOREIGN KEY(family_id,book_id) REFERENCES books(family_id,id)
) STRICT;

CREATE TABLE supplier_history (
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  supplier_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  name TEXT NOT NULL,
  archived_at INTEGER,
  changed_at INTEGER NOT NULL,
  actor_id TEXT NOT NULL REFERENCES users(id),
  PRIMARY KEY(family_id,book_id,supplier_id,revision),
  FOREIGN KEY(family_id,book_id,supplier_id) REFERENCES suppliers(family_id,book_id,id)
) STRICT;
CREATE TRIGGER supplier_created AFTER INSERT ON suppliers BEGIN
  INSERT INTO supplier_history VALUES(NEW.family_id,NEW.book_id,NEW.id,NEW.revision,NEW.name,NEW.archived_at,NEW.updated_at,NEW.actor_id);
END;
CREATE TRIGGER supplier_changed AFTER UPDATE ON suppliers BEGIN
  INSERT INTO supplier_history VALUES(NEW.family_id,NEW.book_id,NEW.id,NEW.revision,NEW.name,NEW.archived_at,NEW.updated_at,NEW.actor_id);
END;

ALTER TABLE journal_entries ADD COLUMN supplier_id TEXT;
ALTER TABLE journal_entries ADD COLUMN supplier_name TEXT;
CREATE INDEX journal_supplier_date ON journal_entries(family_id,book_id,supplier_id,effective_date)
  WHERE supplier_id IS NOT NULL;
CREATE TRIGGER journal_supplier_guard BEFORE INSERT ON journal_entries
WHEN NEW.supplier_id IS NOT NULL OR NEW.supplier_name IS NOT NULL
BEGIN
  SELECT RAISE(ABORT,'INVALID_SUPPLIER') WHERE NEW.reversal_of_entry_id IS NULL AND
    (NEW.kind <> 'expense' OR NOT EXISTS (
      SELECT 1 FROM suppliers s WHERE s.family_id=NEW.family_id AND s.book_id=NEW.book_id
        AND s.id=NEW.supplier_id AND s.archived_at IS NULL AND s.name=NEW.supplier_name));
  SELECT RAISE(ABORT,'INVALID_SUPPLIER') WHERE NEW.reversal_of_entry_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM journal_entries o WHERE o.family_id=NEW.family_id AND o.book_id=NEW.book_id
      AND o.id=NEW.reversal_of_entry_id AND o.supplier_id=NEW.supplier_id AND o.supplier_name=NEW.supplier_name);
END;
CREATE TRIGGER journal_supplier_immutable BEFORE UPDATE OF supplier_id,supplier_name ON journal_entries
WHEN NEW.supplier_id IS NOT OLD.supplier_id OR NEW.supplier_name IS NOT OLD.supplier_name
BEGIN
  SELECT RAISE(ABORT,'IMMUTABLE_SUPPLIER');
END;
