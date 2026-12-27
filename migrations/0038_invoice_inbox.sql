-- Manual receipts only. These tables have no triggers into accounts, tax filings or obligations.
CREATE TABLE invoice_inbox_batches (
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  legal_entity_id TEXT NOT NULL,
  id TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES users(id),
  received_at INTEGER NOT NULL,
  assignment_id TEXT NOT NULL,
  issuer_tax_id TEXT NOT NULL,
  establishment TEXT NOT NULL,
  point_of_sale TEXT NOT NULL,
  currency TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  prior_versions TEXT NOT NULL CHECK(json_valid(prior_versions)),
  receipt TEXT NOT NULL CHECK(json_valid(receipt) AND json_extract(receipt,'$.reviewRequired') IS 1),
  PRIMARY KEY(family_id,book_id,legal_entity_id,id),
  UNIQUE(family_id,book_id,actor_id,idempotency_key),
  FOREIGN KEY (family_id,book_id) REFERENCES books(family_id,id),
  FOREIGN KEY (family_id,legal_entity_id) REFERENCES legal_entities(family_id,id),
  FOREIGN KEY (family_id,book_id,assignment_id) REFERENCES book_legal_entity_events(family_id,book_id,id)
) STRICT;
CREATE INDEX invoice_manual_source ON invoice_inbox_batches(family_id,legal_entity_id,establishment,point_of_sale);
CREATE INDEX invoice_assignment ON book_legal_entity_events(family_id,book_id);

-- The first successful manual import pins the selected terminal to one book and assignment.
-- Re-assigning a book to the previous holder still requires review of its earlier terminal.
CREATE TRIGGER invoice_inbox_scope BEFORE INSERT ON invoice_inbox_batches BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM books b JOIN legal_entities l ON b.family_id=l.family_id AND b.legal_entity_id=l.id
    JOIN family_memberships m ON m.family_id=b.family_id JOIN users u ON u.id=m.user_id
    WHERE b.family_id=NEW.family_id AND b.id=NEW.book_id AND l.id=NEW.legal_entity_id
      AND l.tax_identifier=NEW.issuer_tax_id AND b.currency=NEW.currency AND m.user_id=NEW.actor_id
      AND b.archived_at IS NULL AND l.archived_at IS NULL AND u.disabled_at IS NULL
      AND m.role IN ('owner','administrator') AND m.revoked_at IS NULL
      AND NEW.assignment_id=(SELECT id FROM book_legal_entity_events
        WHERE family_id=b.family_id AND book_id=b.id ORDER BY rowid DESC LIMIT 1)
  ) THEN RAISE(ABORT,'INBOX_SCOPE_CHANGED') END;
  SELECT CASE WHEN (
    SELECT book_id<>NEW.book_id OR assignment_id<>NEW.assignment_id OR issuer_tax_id<>NEW.issuer_tax_id
      FROM invoice_inbox_batches WHERE family_id=NEW.family_id AND legal_entity_id=NEW.legal_entity_id
      AND establishment=NEW.establishment AND point_of_sale=NEW.point_of_sale LIMIT 1
  ) THEN RAISE(ABORT,'INBOX_SOURCE_CONFLICT') END;
END;

CREATE TABLE invoice_inbox_events (
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  legal_entity_id TEXT NOT NULL,
  batch_id TEXT NOT NULL,
  received_at INTEGER NOT NULL,
  event_id TEXT NOT NULL,
  invoice_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK(version BETWEEN 1 AND 200),
  establishment TEXT NOT NULL,
  point_of_sale TEXT NOT NULL,
  event TEXT NOT NULL CHECK(json_valid(event) AND json_extract(event,'$.eventId') IS event_id
    AND json_extract(event,'$.invoiceId') IS invoice_id AND json_extract(event,'$.version') IS version
    AND json_extract(event,'$.establishment') IS establishment AND json_extract(event,'$.pointOfSale') IS point_of_sale),
  projection TEXT CHECK(projection IS NULL OR (json_valid(projection)
    AND json_extract(projection,'$.invoiceId') IS invoice_id AND json_extract(projection,'$.version') IS version)),
  PRIMARY KEY(family_id,legal_entity_id,event_id),
  UNIQUE(family_id,legal_entity_id,invoice_id,version),
  FOREIGN KEY(family_id,book_id,legal_entity_id,batch_id) REFERENCES invoice_inbox_batches(family_id,book_id,legal_entity_id,id)
) STRICT;
-- The manual source namespace is one holder. An invoice version cannot move between its terminals.
CREATE UNIQUE INDEX invoice_fiscal_key ON invoice_inbox_events(family_id,legal_entity_id,json_extract(event,'$.fiscalKey'))
  WHERE json_extract(event,'$.fiscalKey') IS NOT NULL;
CREATE UNIQUE INDEX invoice_terminal_number ON invoice_inbox_events(
  family_id,legal_entity_id,establishment,point_of_sale,json_extract(event,'$.number'))
  WHERE json_extract(event,'$.kind')='issued';
CREATE UNIQUE INDEX invoice_payment_reference ON invoice_inbox_events(family_id,legal_entity_id,json_extract(event,'$.paymentId'))
  WHERE json_extract(event,'$.kind')='paid';
CREATE UNIQUE INDEX invoice_credit_reference ON invoice_inbox_events(family_id,legal_entity_id,json_extract(event,'$.creditId'))
  WHERE json_extract(event,'$.kind')='credit';
CREATE UNIQUE INDEX invoice_refund_reference ON invoice_inbox_events(family_id,legal_entity_id,json_extract(event,'$.refundId'))
  WHERE json_extract(event,'$.kind')='refunded';
CREATE INDEX invoice_inbox_recent ON invoice_inbox_events(family_id,book_id,legal_entity_id,received_at DESC,event_id DESC)
  WHERE projection IS NOT NULL;

-- Another writer may have committed between preview, validation and the actual batch.
CREATE TRIGGER invoice_inbox_versions BEFORE INSERT ON invoice_inbox_batches
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.prior_versions) v WHERE json_extract(v.value,'$[1]')<>COALESCE((
    SELECT version FROM invoice_inbox_events
    WHERE family_id=NEW.family_id AND legal_entity_id=NEW.legal_entity_id AND invoice_id=json_extract(v.value,'$[0]')
    ORDER BY version DESC LIMIT 1
  ),0)
)
BEGIN SELECT RAISE(ABORT,'INBOX_VERSION_CONFLICT'); END;

CREATE TRIGGER invoice_batch_keep BEFORE DELETE ON invoice_inbox_batches
BEGIN SELECT RAISE(ABORT,'IMMUTABLE_INVOICE_INBOX'); END;
CREATE TRIGGER invoice_batch_freeze BEFORE UPDATE ON invoice_inbox_batches
BEGIN SELECT RAISE(ABORT,'IMMUTABLE_INVOICE_INBOX'); END;
CREATE TRIGGER invoice_event_keep BEFORE DELETE ON invoice_inbox_events
BEGIN SELECT RAISE(ABORT,'IMMUTABLE_INVOICE_INBOX'); END;
CREATE TRIGGER invoice_event_freeze BEFORE UPDATE ON invoice_inbox_events
BEGIN SELECT RAISE(ABORT,'IMMUTABLE_INVOICE_INBOX'); END;
