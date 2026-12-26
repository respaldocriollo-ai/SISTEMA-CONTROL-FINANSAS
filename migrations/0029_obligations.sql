-- Forecasts only. The ledger is the source of payments; no balance is duplicated.
CREATE TABLE obligations (
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  id TEXT NOT NULL,
  direction TEXT NOT NULL CHECK(direction IN ('payable','receivable')),
  kind TEXT NOT NULL CHECK(kind IN ('invoice','other','loan','card')),
  counterparty TEXT NOT NULL CHECK(length(trim(counterparty)) BETWEEN 1 AND 100),
  amount_minor INTEGER NOT NULL CHECK(amount_minor BETWEEN 1 AND 1000000000000),
  due_date TEXT NOT NULL CHECK(length(due_date)=10 AND date(due_date,'+0 days') IS due_date),
  note TEXT NOT NULL CHECK(length(note)<=500),
  actor_id TEXT NOT NULL REFERENCES users(id),
  recorded_at INTEGER NOT NULL,
  idempotency_key TEXT NOT NULL,
  PRIMARY KEY(family_id,book_id,id),
  UNIQUE(family_id,book_id,actor_id,idempotency_key),
  FOREIGN KEY(family_id,book_id) REFERENCES books(family_id,id),
  CHECK(kind<>'card' OR direction='payable')
) STRICT;
CREATE INDEX obligations_by_due ON obligations(family_id,book_id,due_date,id);

CREATE TABLE obligation_events (
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  obligation_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision>=2),
  action TEXT NOT NULL CHECK(action IN ('payment','unlink','cancel')),
  entry_id TEXT,
  linked_revision INTEGER,
  reason TEXT CHECK(length(trim(reason)) BETWEEN 1 AND 500),
  actor_id TEXT NOT NULL REFERENCES users(id),
  recorded_at INTEGER NOT NULL,
  PRIMARY KEY(family_id,book_id,obligation_id,revision),
  FOREIGN KEY(family_id,book_id,obligation_id) REFERENCES obligations(family_id,book_id,id),
  FOREIGN KEY(family_id,book_id,entry_id) REFERENCES journal_entries(family_id,book_id,id),
  FOREIGN KEY(family_id,book_id,obligation_id,linked_revision)
    REFERENCES obligation_events(family_id,book_id,obligation_id,revision),
  CHECK((action='payment' AND entry_id IS NOT NULL AND reason IS NULL AND linked_revision IS NULL)
    OR (action='unlink' AND entry_id IS NOT NULL AND reason IS NOT NULL AND linked_revision IS NOT NULL AND linked_revision<revision)
    OR (action='cancel' AND entry_id IS NULL AND reason IS NOT NULL AND linked_revision IS NULL))
) STRICT;
CREATE UNIQUE INDEX obligation_one_cancel ON obligation_events(family_id,book_id,obligation_id) WHERE action='cancel';
CREATE UNIQUE INDEX obligation_one_unlink ON obligation_events(family_id,book_id,obligation_id,linked_revision) WHERE action='unlink';
CREATE INDEX obligation_entry_links ON obligation_events(family_id,book_id,entry_id) WHERE action='payment';

CREATE VIEW obligation_payments AS
SELECT p.family_id,p.book_id,p.obligation_id,p.revision,p.entry_id,e.amount_minor,e.effective_date,
       u.reason AS unlinked_reason,r.id AS reversal_id
FROM obligation_events p
JOIN journal_entries e ON e.family_id=p.family_id AND e.book_id=p.book_id AND e.id=p.entry_id
LEFT JOIN obligation_events u ON u.family_id=p.family_id AND u.book_id=p.book_id
  AND u.obligation_id=p.obligation_id AND u.linked_revision=p.revision AND u.action='unlink'
LEFT JOIN journal_entries r ON r.family_id=p.family_id AND r.book_id=p.book_id AND r.reversal_of_entry_id=p.entry_id
WHERE p.action='payment';

CREATE VIEW obligation_status AS
SELECT o.*,c.recorded_at AS cancelled_at,c.reason AS cancelled_reason,
  COALESCE((SELECT MAX(v.revision) FROM obligation_events v
    WHERE v.family_id=o.family_id AND v.book_id=o.book_id AND v.obligation_id=o.id),1) AS revision,
  COALESCE((SELECT SUM(p.amount_minor) FROM obligation_payments p
    WHERE p.family_id=o.family_id AND p.book_id=o.book_id AND p.obligation_id=o.id
      AND p.reversal_id IS NULL AND p.unlinked_reason IS NULL),0) AS paid_minor
FROM obligations o LEFT JOIN obligation_events c ON c.family_id=o.family_id AND c.book_id=o.book_id
  AND c.obligation_id=o.id AND c.action='cancel';

CREATE TRIGGER obligations_immutable BEFORE UPDATE ON obligations BEGIN
  SELECT RAISE(ABORT,'OBLIGATION_IMMUTABLE');
END;
CREATE TRIGGER obligations_keep_history BEFORE DELETE ON obligations BEGIN
  SELECT RAISE(ABORT,'OBLIGATION_IMMUTABLE');
END;
CREATE TRIGGER obligation_events_immutable BEFORE UPDATE ON obligation_events BEGIN
  SELECT RAISE(ABORT,'OBLIGATION_EVENT_IMMUTABLE');
END;
CREATE TRIGGER obligation_events_keep_history BEFORE DELETE ON obligation_events BEGIN
  SELECT RAISE(ABORT,'OBLIGATION_EVENT_IMMUTABLE');
END;

-- Enforce the same ledger invariants even if another writer bypasses the API.
CREATE TRIGGER obligation_valid_event BEFORE INSERT ON obligation_events BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM obligation_status o WHERE o.family_id=NEW.family_id AND o.book_id=NEW.book_id
      AND o.id=NEW.obligation_id AND o.cancelled_at IS NULL AND o.revision+1=NEW.revision
      AND CASE NEW.action
        WHEN 'cancel' THEN o.paid_minor=0
        WHEN 'unlink' THEN EXISTS (
          SELECT 1 FROM obligation_payments p WHERE p.family_id=o.family_id AND p.book_id=o.book_id
            AND p.obligation_id=o.id AND p.entry_id=NEW.entry_id AND p.revision=NEW.linked_revision
            AND p.unlinked_reason IS NULL AND p.reversal_id IS NULL)
        WHEN 'payment' THEN o.kind IN ('invoice','other') AND EXISTS (
          SELECT 1 FROM journal_entries e WHERE e.family_id=o.family_id AND e.book_id=o.book_id AND e.id=NEW.entry_id
            AND e.kind=CASE o.direction WHEN 'payable' THEN 'expense' ELSE 'income' END
            AND e.amount_minor<=o.amount_minor-o.paid_minor AND e.reversal_of_entry_id IS NULL
            AND NOT EXISTS (SELECT 1 FROM journal_entries r WHERE r.family_id=e.family_id
              AND r.book_id=e.book_id AND r.reversal_of_entry_id=e.id)
            AND NOT EXISTS (SELECT 1 FROM obligation_payments p WHERE p.family_id=e.family_id
              AND p.book_id=e.book_id AND p.entry_id=e.id AND p.unlinked_reason IS NULL))
      END
  ) THEN RAISE(ABORT,'OBLIGATION_CONFLICT') END;
END;
