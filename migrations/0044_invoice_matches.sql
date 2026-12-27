-- References existing journal entries. No posting or change to an invoice projection.
CREATE TABLE invoice_match_events (
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  legal_entity_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision>0),
  entry_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK(action IN ('link','unlink')),
  reason TEXT,
  actor_id TEXT NOT NULL REFERENCES users(id),
  recorded_at INTEGER NOT NULL,
  idempotency_key TEXT NOT NULL CHECK(length(idempotency_key) BETWEEN 1 AND 128),
  fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64),
  CHECK((action='link' AND reason IS NULL) OR
    (action='unlink' AND reason IS NOT NULL AND length(trim(reason)) BETWEEN 3 AND 180)),
  PRIMARY KEY(family_id,legal_entity_id,event_id,revision),
  UNIQUE(family_id,book_id,actor_id,idempotency_key),
  FOREIGN KEY(family_id,legal_entity_id,event_id) REFERENCES invoice_inbox_events(family_id,legal_entity_id,event_id),
  FOREIGN KEY(family_id,book_id,entry_id) REFERENCES journal_entries(family_id,book_id,id)
) STRICT;
CREATE INDEX invoice_match_by_entry ON invoice_match_events(family_id,book_id,entry_id);
CREATE INDEX invoice_match_date ON invoice_inbox_events(family_id,book_id,legal_entity_id,json_extract(event,'$.date'),event_id)
  WHERE json_extract(event,'$.kind') IN ('paid','refunded');
CREATE INDEX invoice_match_journal ON journal_entries(family_id,book_id,currency,effective_date,kind,amount_minor,created_at,id)
  WHERE reversal_of_entry_id IS NULL;

CREATE VIEW invoice_match_current AS
SELECT m.*, CASE WHEN m.action='unlink' THEN 'unlinked'
  WHEN EXISTS (SELECT 1 FROM journal_entries r WHERE r.family_id=m.family_id AND r.book_id=m.book_id
    AND r.reversal_of_entry_id=m.entry_id) THEN 'reversed'
  ELSE 'matched' END AS state
FROM invoice_match_events m WHERE NOT EXISTS (SELECT 1 FROM invoice_match_events n
  WHERE n.family_id=m.family_id AND n.legal_entity_id=m.legal_entity_id AND n.event_id=m.event_id
    AND n.revision>m.revision);

CREATE VIEW invoice_match_documents AS
SELECT e.family_id,e.book_id,e.legal_entity_id,e.event_id,e.invoice_id,e.establishment,e.point_of_sale,
  json_extract(i.event,'$.number') AS number,json_extract(e.event,'$.date') AS date,
  json_extract(e.event,'$.kind') AS kind,json_extract(e.event,'$.amountMinor') AS amount_minor,
  json_extract(e.event,'$.lines') AS lines,b.currency,b.assignment_id,b.issuer_tax_id
FROM invoice_inbox_events e
JOIN invoice_inbox_batches b ON b.family_id=e.family_id AND b.book_id=e.book_id
  AND b.legal_entity_id=e.legal_entity_id AND b.id=e.batch_id
JOIN invoice_inbox_events i ON i.family_id=e.family_id AND i.legal_entity_id=e.legal_entity_id
  AND i.invoice_id=e.invoice_id AND i.version=1 AND i.book_id=e.book_id
WHERE json_extract(e.event,'$.kind') IN ('paid','refunded')
  AND json_extract(e.event,'$.currency')=b.currency AND json_extract(e.event,'$.issuerTaxId')=b.issuer_tax_id;

-- A method may be split across accounts. Group the signed difference so extra
-- methods on either side cannot hide behind a matching total.
CREATE VIEW invoice_match_candidates AS
SELECT d.family_id,d.book_id,d.legal_entity_id,d.event_id,j.id AS entry_id,j.category_account_id,j.created_at,j.note
FROM invoice_match_documents d
JOIN journal_entries j ON j.family_id=d.family_id AND j.book_id=d.book_id AND j.currency=d.currency
  AND j.kind=CASE d.kind WHEN 'paid' THEN 'income' ELSE 'expense' END
  AND j.effective_date=d.date AND j.amount_minor=CAST(d.amount_minor AS INTEGER)
WHERE j.reversal_of_entry_id IS NULL
  AND NOT EXISTS (SELECT 1 FROM journal_entries r WHERE r.family_id=j.family_id
    AND r.book_id=j.book_id AND r.reversal_of_entry_id=j.id)
  AND NOT EXISTS (SELECT 1 FROM invoice_match_current m WHERE m.family_id=j.family_id
    AND m.book_id=j.book_id AND m.entry_id=j.id AND m.state='matched')
  AND NOT EXISTS (SELECT 1 FROM obligation_payments p WHERE p.family_id=j.family_id
    AND p.book_id=j.book_id AND p.entry_id=j.id AND p.unlinked_reason IS NULL)
  AND NOT EXISTS (SELECT method FROM (
    SELECT p.method,p.amount_minor AS delta FROM journal_payments p
      WHERE p.family_id=j.family_id AND p.book_id=j.book_id AND p.entry_id=j.id
    UNION ALL
    SELECT json_extract(v.value,'$.method'),-CAST(json_extract(v.value,'$.amountMinor') AS INTEGER)
      FROM json_each(d.lines) v
  ) GROUP BY method HAVING SUM(delta)<>0);

CREATE TRIGGER invoice_match_validate BEFORE INSERT ON invoice_match_events BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM invoice_match_documents d
    JOIN books b ON b.family_id=d.family_id AND b.id=d.book_id AND b.legal_entity_id=d.legal_entity_id
    JOIN legal_entities l ON l.family_id=d.family_id AND l.id=d.legal_entity_id
    JOIN family_memberships m ON m.family_id=d.family_id AND m.user_id=NEW.actor_id
    JOIN users u ON u.id=m.user_id
    WHERE d.family_id=NEW.family_id AND d.book_id=NEW.book_id AND d.legal_entity_id=NEW.legal_entity_id
      AND d.event_id=NEW.event_id AND b.currency=d.currency AND b.kind='project' AND b.archived_at IS NULL
      AND l.tax_identifier=d.issuer_tax_id AND l.archived_at IS NULL AND m.role IN ('owner','administrator')
      AND m.revoked_at IS NULL AND u.disabled_at IS NULL
      AND d.assignment_id=(SELECT id FROM book_legal_entity_events h
        WHERE h.family_id=d.family_id AND h.book_id=d.book_id ORDER BY h.rowid DESC LIMIT 1)
  ) OR NEW.revision<>1+COALESCE((SELECT MAX(revision) FROM invoice_match_events
    WHERE family_id=NEW.family_id AND legal_entity_id=NEW.legal_entity_id AND event_id=NEW.event_id),0)
  OR EXISTS (SELECT 1 FROM invoice_match_events WHERE family_id=NEW.family_id AND book_id=NEW.book_id
      AND actor_id=NEW.actor_id AND idempotency_key=NEW.idempotency_key)
  THEN RAISE(ABORT,'MATCH_CONFLICT') END;
  SELECT CASE WHEN NEW.action='link' AND (
    EXISTS (SELECT 1 FROM invoice_match_current WHERE family_id=NEW.family_id AND legal_entity_id=NEW.legal_entity_id
      AND event_id=NEW.event_id AND state='matched')
    OR NOT EXISTS (SELECT 1 FROM invoice_match_candidates WHERE family_id=NEW.family_id AND book_id=NEW.book_id
      AND legal_entity_id=NEW.legal_entity_id AND event_id=NEW.event_id AND entry_id=NEW.entry_id)
  ) THEN RAISE(ABORT,'MATCH_CONFLICT') END;
  SELECT CASE WHEN NEW.action='unlink' AND NOT EXISTS (SELECT 1 FROM invoice_match_current
    WHERE family_id=NEW.family_id AND legal_entity_id=NEW.legal_entity_id AND event_id=NEW.event_id
      AND state='matched' AND entry_id=NEW.entry_id)
    THEN RAISE(ABORT,'MATCH_CONFLICT') END;
END;
CREATE TRIGGER invoice_match_no_update BEFORE UPDATE ON invoice_match_events BEGIN
  SELECT RAISE(ABORT,'IMMUTABLE_MATCH');
END;
CREATE TRIGGER invoice_match_no_delete BEFORE DELETE ON invoice_match_events BEGIN
  SELECT RAISE(ABORT,'IMMUTABLE_MATCH');
END;
CREATE TRIGGER invoice_match_obligation BEFORE INSERT ON obligation_events
WHEN NEW.action='payment' AND EXISTS (SELECT 1 FROM invoice_match_current WHERE family_id=NEW.family_id
  AND book_id=NEW.book_id AND entry_id=NEW.entry_id AND state='matched') BEGIN
  SELECT RAISE(ABORT,'OBLIGATION_CONFLICT');
END;
