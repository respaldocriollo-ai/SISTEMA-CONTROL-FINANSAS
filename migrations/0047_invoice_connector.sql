-- Staging only. No write path into the confirmed invoice inbox, books or tax records.
CREATE TABLE invoice_deliveries (
  id TEXT PRIMARY KEY,
  scope_hash TEXT NOT NULL CHECK(length(scope_hash)=64),
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  legal_entity_id TEXT NOT NULL,
  assignment_id TEXT NOT NULL,
  issuer_tax_id TEXT NOT NULL,
  currency TEXT NOT NULL,
  establishment TEXT NOT NULL,
  point_of_sale TEXT NOT NULL,
  received_at INTEGER NOT NULL,
  delivery_hash TEXT NOT NULL CHECK(length(delivery_hash)=64),
  fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64),
  -- A second delivery ID for the exact same normalized batch reserves only its receipt.
  events TEXT CHECK(events IS NULL OR (length(CAST(events AS BLOB))<=16384
    AND json_valid(events) AND json_type(events)='array' AND json_array_length(events) BETWEEN 1 AND 10)),
  prior_versions TEXT NOT NULL CHECK(json_valid(prior_versions) AND json_type(prior_versions)='array'),
  UNIQUE(scope_hash,delivery_hash),
  FOREIGN KEY(family_id,book_id,assignment_id) REFERENCES book_legal_entity_events(family_id,book_id,id),
  FOREIGN KEY(family_id,legal_entity_id) REFERENCES legal_entities(family_id,id)
) STRICT;
CREATE UNIQUE INDEX invoice_delivery_content ON invoice_deliveries(scope_hash,fingerprint) WHERE events IS NOT NULL;
CREATE INDEX invoice_delivery_rate ON invoice_deliveries(scope_hash,received_at);

CREATE TABLE invoice_delivery_reviews (
  id TEXT PRIMARY KEY REFERENCES invoice_deliveries(id),
  scope_hash TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES users(id),
  action TEXT NOT NULL CHECK(action IN ('confirmed','discarded')),
  recorded_at INTEGER NOT NULL,
  idempotency_key TEXT NOT NULL CHECK(length(idempotency_key) BETWEEN 1 AND 128),
  UNIQUE(scope_hash,actor_id,idempotency_key)
) STRICT;

-- Only these small queue indexes are released when the immutable review is recorded.
CREATE TABLE invoice_delivery_queue (
  id TEXT PRIMARY KEY REFERENCES invoice_deliveries(id),
  scope_hash TEXT NOT NULL,
  received_at INTEGER NOT NULL
) STRICT;
CREATE INDEX invoice_delivery_page ON invoice_delivery_queue(scope_hash,received_at,id);
CREATE TABLE invoice_delivery_claims (
  id TEXT NOT NULL REFERENCES invoice_deliveries(id),
  scope_hash TEXT NOT NULL,
  event_id TEXT NOT NULL,
  invoice_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  fiscal_key TEXT,
  number TEXT,
  payment TEXT,
  credit TEXT,
  refund TEXT,
  PRIMARY KEY(id,event_id),
  UNIQUE(scope_hash,event_id),
  UNIQUE(scope_hash,invoice_id,version),
  UNIQUE(scope_hash,fiscal_key),
  UNIQUE(scope_hash,number),
  UNIQUE(scope_hash,payment),
  UNIQUE(scope_hash,credit),
  UNIQUE(scope_hash,refund)
) STRICT;

CREATE VIEW invoice_delivery_current AS
SELECT d.* FROM invoice_deliveries d
JOIN books b ON b.family_id=d.family_id AND b.id=d.book_id AND b.legal_entity_id=d.legal_entity_id
JOIN legal_entities l ON l.family_id=d.family_id AND l.id=d.legal_entity_id
WHERE b.archived_at IS NULL AND b.kind='project' AND b.currency=d.currency
  AND l.archived_at IS NULL AND l.tax_identifier=d.issuer_tax_id
  AND d.assignment_id=(SELECT id FROM book_legal_entity_events h
    WHERE h.family_id=d.family_id AND h.book_id=d.book_id ORDER BY h.rowid DESC LIMIT 1)
  AND NOT COALESCE((SELECT b.book_id<>d.book_id OR b.assignment_id<>d.assignment_id OR b.issuer_tax_id<>d.issuer_tax_id
    FROM invoice_inbox_batches b WHERE b.family_id=d.family_id AND b.legal_entity_id=d.legal_entity_id
      AND b.establishment=d.establishment AND b.point_of_sale=d.point_of_sale LIMIT 1),0);

CREATE TRIGGER invoice_delivery_guard BEFORE INSERT ON invoice_deliveries BEGIN
  SELECT CASE WHEN EXISTS(SELECT 1 FROM invoice_deliveries WHERE id=NEW.id)
    OR EXISTS(SELECT 1 FROM invoice_deliveries WHERE scope_hash=NEW.scope_hash AND delivery_hash=NEW.delivery_hash)
    OR (NEW.events IS NULL)<>EXISTS(SELECT 1 FROM invoice_deliveries WHERE scope_hash=NEW.scope_hash
      AND fingerprint=NEW.fingerprint AND events IS NOT NULL)
    THEN RAISE(ABORT,'DELIVERY_CONFLICT') END;
  SELECT CASE WHEN EXISTS(SELECT 1 FROM invoice_deliveries WHERE scope_hash=NEW.scope_hash
      AND received_at>=NEW.received_at-60000 LIMIT 1 OFFSET 59)
    OR (NEW.events IS NOT NULL AND EXISTS(SELECT 1 FROM invoice_delivery_queue
      WHERE scope_hash=NEW.scope_hash LIMIT 1 OFFSET 49))
    THEN RAISE(ABORT,'DELIVERY_LIMIT') END;
END;
CREATE TRIGGER invoice_delivery_validate AFTER INSERT ON invoice_deliveries BEGIN
  SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM invoice_delivery_current WHERE id=NEW.id)
    THEN RAISE(ABORT,'DELIVERY_CONFLICT') END;
  SELECT CASE WHEN NEW.events IS NOT NULL AND EXISTS(
    SELECT 1 FROM json_each(NEW.prior_versions) v WHERE json_extract(v.value,'$[1]')<>COALESCE((
      SELECT version FROM invoice_inbox_events WHERE family_id=NEW.family_id AND legal_entity_id=NEW.legal_entity_id
        AND invoice_id=json_extract(v.value,'$[0]') ORDER BY version DESC LIMIT 1
    ),0)
  ) THEN RAISE(ABORT,'DELIVERY_CONFLICT') END;
  -- References on other invoices are not covered by projection of the supplied histories.
  -- Compare against the same indexes as the manual import, in the insertion snapshot.
  SELECT CASE WHEN EXISTS(
    SELECT 1 FROM json_each(NEW.events) e WHERE
      NOT EXISTS(SELECT 1 FROM invoice_inbox_events i WHERE i.family_id=NEW.family_id
        AND i.legal_entity_id=NEW.legal_entity_id AND i.event_id=json_extract(e.value,'$.eventId')
        AND i.book_id=NEW.book_id AND i.event=e.value)
      AND (
        EXISTS(SELECT 1 FROM invoice_inbox_events i WHERE i.family_id=NEW.family_id
          AND i.legal_entity_id=NEW.legal_entity_id AND i.event_id=json_extract(e.value,'$.eventId')) OR
        EXISTS(SELECT 1 FROM invoice_inbox_events i WHERE i.family_id=NEW.family_id
          AND i.legal_entity_id=NEW.legal_entity_id AND json_extract(i.event,'$.fiscalKey') IS NOT NULL
          AND json_extract(i.event,'$.fiscalKey')=json_extract(e.value,'$.fiscalKey')) OR
        EXISTS(SELECT 1 FROM invoice_inbox_events i WHERE i.family_id=NEW.family_id
          AND i.legal_entity_id=NEW.legal_entity_id AND i.establishment=NEW.establishment
          AND i.point_of_sale=NEW.point_of_sale AND json_extract(i.event,'$.kind')='issued'
          AND json_extract(i.event,'$.number')=json_extract(e.value,'$.number')) OR
        (json_extract(e.value,'$.kind')='paid' AND EXISTS(SELECT 1 FROM invoice_inbox_events i
          WHERE i.family_id=NEW.family_id AND i.legal_entity_id=NEW.legal_entity_id
          AND json_extract(i.event,'$.kind')='paid' AND json_extract(i.event,'$.paymentId')=json_extract(e.value,'$.paymentId'))) OR
        EXISTS(SELECT 1 FROM invoice_inbox_events i WHERE i.family_id=NEW.family_id
          AND i.legal_entity_id=NEW.legal_entity_id AND json_extract(i.event,'$.kind')='credit'
          AND json_extract(i.event,'$.creditId')=json_extract(e.value,'$.creditId')) OR
        EXISTS(SELECT 1 FROM invoice_inbox_events i WHERE i.family_id=NEW.family_id
          AND i.legal_entity_id=NEW.legal_entity_id AND json_extract(i.event,'$.kind')='refunded'
          AND json_extract(i.event,'$.refundId')=json_extract(e.value,'$.refundId'))
      )
  ) THEN RAISE(ABORT,'DELIVERY_CONFLICT') END;
  INSERT INTO invoice_delivery_queue SELECT NEW.id,NEW.scope_hash,NEW.received_at WHERE NEW.events IS NOT NULL;
  INSERT INTO invoice_delivery_claims
    SELECT NEW.id,NEW.scope_hash,json_extract(value,'$.eventId'),json_extract(value,'$.invoiceId'),
      json_extract(value,'$.version'),json_extract(value,'$.fiscalKey'),json_extract(value,'$.number'),
      CASE WHEN json_extract(value,'$.kind')='paid' THEN json_extract(value,'$.paymentId') END,
      json_extract(value,'$.creditId'),json_extract(value,'$.refundId') FROM json_each(NEW.events);
END;

CREATE TRIGGER invoice_review_validate BEFORE INSERT ON invoice_delivery_reviews BEGIN
  SELECT CASE WHEN NOT EXISTS(
    SELECT 1 FROM invoice_delivery_current d JOIN invoice_delivery_queue q ON q.id=d.id
    JOIN family_memberships m ON m.family_id=d.family_id JOIN users u ON u.id=m.user_id
    WHERE d.id=NEW.id AND d.scope_hash=NEW.scope_hash AND m.user_id=NEW.actor_id AND m.revoked_at IS NULL
      AND m.role IN ('owner','administrator') AND u.disabled_at IS NULL
  ) OR EXISTS(SELECT 1 FROM invoice_delivery_reviews WHERE scope_hash=NEW.scope_hash
      AND actor_id=NEW.actor_id AND idempotency_key=NEW.idempotency_key)
    THEN RAISE(ABORT,'DELIVERY_CONFLICT') END;
  SELECT CASE WHEN NEW.action='confirmed' AND EXISTS(
    SELECT 1 FROM invoice_deliveries d,json_each(d.events) p WHERE d.id=NEW.id AND NOT EXISTS(
      SELECT 1 FROM invoice_inbox_events e JOIN invoice_inbox_batches b
        ON b.family_id=e.family_id AND b.book_id=e.book_id AND b.legal_entity_id=e.legal_entity_id AND b.id=e.batch_id
      WHERE e.family_id=d.family_id AND e.legal_entity_id=d.legal_entity_id AND e.book_id=d.book_id
        AND e.event_id=json_extract(p.value,'$.eventId') AND e.event=p.value
        AND b.assignment_id=d.assignment_id AND b.issuer_tax_id=d.issuer_tax_id AND b.currency=d.currency
        AND e.establishment=d.establishment AND e.point_of_sale=d.point_of_sale)
  ) THEN RAISE(ABORT,'DELIVERY_NOT_IMPORTED') END;
END;
CREATE TRIGGER invoice_review_release AFTER INSERT ON invoice_delivery_reviews BEGIN
  DELETE FROM invoice_delivery_claims WHERE id=NEW.id;
  DELETE FROM invoice_delivery_queue WHERE id=NEW.id;
END;
CREATE TRIGGER delivery_immutable_update BEFORE UPDATE ON invoice_deliveries BEGIN SELECT RAISE(ABORT,'IMMUTABLE_DELIVERY'); END;
CREATE TRIGGER delivery_immutable_delete BEFORE DELETE ON invoice_deliveries BEGIN SELECT RAISE(ABORT,'IMMUTABLE_DELIVERY'); END;
CREATE TRIGGER delivery_review_immutable_update BEFORE UPDATE ON invoice_delivery_reviews BEGIN SELECT RAISE(ABORT,'IMMUTABLE_DELIVERY'); END;
CREATE TRIGGER delivery_review_immutable_delete BEFORE DELETE ON invoice_delivery_reviews BEGIN SELECT RAISE(ABORT,'IMMUTABLE_DELIVERY'); END;
