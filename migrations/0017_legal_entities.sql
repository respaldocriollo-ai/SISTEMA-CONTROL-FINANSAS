ALTER TABLE legal_entities ADD COLUMN created_at INTEGER;
ALTER TABLE legal_entities ADD COLUMN created_by TEXT REFERENCES users(id);
ALTER TABLE legal_entities ADD COLUMN updated_at INTEGER;
ALTER TABLE legal_entities ADD COLUMN updated_by TEXT REFERENCES users(id);
ALTER TABLE legal_entities ADD COLUMN last_change_reason TEXT;
ALTER TABLE legal_entities ADD COLUMN archived_at INTEGER;

ALTER TABLE books ADD COLUMN created_by TEXT REFERENCES users(id);
ALTER TABLE books ADD COLUMN legal_entity_changed_at INTEGER;
ALTER TABLE books ADD COLUMN legal_entity_changed_by TEXT REFERENCES users(id);
ALTER TABLE books ADD COLUMN legal_entity_change_reason TEXT;

CREATE TABLE legal_entity_events (
  family_id TEXT NOT NULL,
  legal_entity_id TEXT NOT NULL,
  id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('baseline', 'created', 'updated', 'archived', 'restored')),
  actor_id TEXT REFERENCES users(id),
  occurred_at INTEGER NOT NULL,
  reason TEXT NOT NULL,
  previous_name TEXT,
  previous_country TEXT,
  previous_tax_identifier TEXT,
  name TEXT NOT NULL,
  country TEXT NOT NULL,
  tax_identifier TEXT,
  PRIMARY KEY (family_id, legal_entity_id, id),
  FOREIGN KEY (family_id, legal_entity_id) REFERENCES legal_entities(family_id, id)
) STRICT;

CREATE INDEX legal_entity_events_by_entity
  ON legal_entity_events(family_id, legal_entity_id, occurred_at DESC, id DESC);

INSERT INTO legal_entity_events (family_id, legal_entity_id, id, action, actor_id, occurred_at, reason,
  name, country, tax_identifier)
SELECT family_id, id, lower(hex(randomblob(16))), 'baseline', NULL, CAST(strftime('%s','now') AS INTEGER) * 1000,
  'Registro previo a la activación del historial de cambios.', name, country, tax_identifier
FROM legal_entities;

CREATE TRIGGER legal_entity_created_event AFTER INSERT ON legal_entities
BEGIN
  INSERT INTO legal_entity_events (family_id, legal_entity_id, id, action, actor_id, occurred_at, reason,
    name, country, tax_identifier)
  VALUES (NEW.family_id, NEW.id, lower(hex(randomblob(16))), 'created', NEW.created_by,
    COALESCE(NEW.created_at, CAST(strftime('%s','now') AS INTEGER) * 1000), 'Creación del titular.', NEW.name, NEW.country, NEW.tax_identifier);
END;

CREATE TRIGGER legal_entity_status_event AFTER UPDATE OF archived_at ON legal_entities
WHEN OLD.archived_at IS NOT NEW.archived_at
BEGIN
  INSERT INTO legal_entity_events (family_id, legal_entity_id, id, action, actor_id, occurred_at, reason,
    previous_name, previous_country, previous_tax_identifier, name, country, tax_identifier)
  VALUES (NEW.family_id, NEW.id, lower(hex(randomblob(16))),
    CASE WHEN NEW.archived_at IS NULL THEN 'restored' ELSE 'archived' END,
    NEW.updated_by, COALESCE(NEW.updated_at, CAST(strftime('%s','now') AS INTEGER) * 1000),
    COALESCE(NEW.last_change_reason, 'Estado cambiado sin motivo registrado.'),
    OLD.name, OLD.country, OLD.tax_identifier, NEW.name, NEW.country, NEW.tax_identifier);
END;

CREATE TRIGGER legal_entity_updated_event AFTER UPDATE OF name, country, tax_identifier ON legal_entities
WHEN OLD.name IS NOT NEW.name OR OLD.country IS NOT NEW.country OR OLD.tax_identifier IS NOT NEW.tax_identifier
BEGIN
  INSERT INTO legal_entity_events (family_id, legal_entity_id, id, action, actor_id, occurred_at, reason,
    previous_name, previous_country, previous_tax_identifier, name, country, tax_identifier)
  VALUES (NEW.family_id, NEW.id, lower(hex(randomblob(16))), 'updated', NEW.updated_by,
    COALESCE(NEW.updated_at, CAST(strftime('%s','now') AS INTEGER) * 1000), COALESCE(NEW.last_change_reason, 'Cambio sin motivo registrado.'),
    OLD.name, OLD.country, OLD.tax_identifier, NEW.name, NEW.country, NEW.tax_identifier);
END;

CREATE TABLE book_legal_entity_events (
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  id TEXT NOT NULL,
  actor_id TEXT REFERENCES users(id),
  occurred_at INTEGER NOT NULL,
  old_legal_entity_id TEXT,
  new_legal_entity_id TEXT,
  reason TEXT NOT NULL,
  PRIMARY KEY (family_id, book_id, id),
  FOREIGN KEY (family_id, book_id) REFERENCES books(family_id, id),
  FOREIGN KEY (family_id, old_legal_entity_id) REFERENCES legal_entities(family_id, id),
  FOREIGN KEY (family_id, new_legal_entity_id) REFERENCES legal_entities(family_id, id)
) STRICT;

CREATE INDEX book_legal_entity_events_by_book
  ON book_legal_entity_events(family_id, book_id, occurred_at DESC, id DESC);

INSERT INTO book_legal_entity_events (family_id, book_id, id, actor_id, occurred_at,
  old_legal_entity_id, new_legal_entity_id, reason)
SELECT family_id, id, lower(hex(randomblob(16))), NULL, CAST(strftime('%s','now') AS INTEGER) * 1000, NULL, legal_entity_id,
  'Asociación previa a la activación del historial de cambios.'
FROM books WHERE legal_entity_id IS NOT NULL;

CREATE TRIGGER book_entity_created_event AFTER INSERT ON books
WHEN NEW.legal_entity_id IS NOT NULL
BEGIN
  INSERT INTO book_legal_entity_events (family_id, book_id, id, actor_id, occurred_at,
    old_legal_entity_id, new_legal_entity_id, reason)
  VALUES (NEW.family_id, NEW.id, lower(hex(randomblob(16))), NEW.created_by,
    COALESCE(NEW.legal_entity_changed_at, CAST(strftime('%s','now') AS INTEGER) * 1000), NULL, NEW.legal_entity_id,
    COALESCE(NEW.legal_entity_change_reason, 'Proyecto creado con titular asignado.'));
END;

CREATE TRIGGER book_entity_changed_event AFTER UPDATE OF legal_entity_id ON books
WHEN OLD.legal_entity_id IS NOT NEW.legal_entity_id
BEGIN
  INSERT INTO book_legal_entity_events (family_id, book_id, id, actor_id, occurred_at,
    old_legal_entity_id, new_legal_entity_id, reason)
  VALUES (NEW.family_id, NEW.id, lower(hex(randomblob(16))), NEW.legal_entity_changed_by,
    COALESCE(NEW.legal_entity_changed_at, CAST(strftime('%s','now') AS INTEGER) * 1000), OLD.legal_entity_id, NEW.legal_entity_id,
    COALESCE(NEW.legal_entity_change_reason, 'Cambio sin motivo registrado.'));
END;

CREATE TRIGGER legal_entity_events_immutable_update BEFORE UPDATE ON legal_entity_events BEGIN
  SELECT RAISE(ABORT, 'LEGAL_ENTITY_EVENT_IMMUTABLE');
END;
CREATE TRIGGER legal_entity_events_immutable_delete BEFORE DELETE ON legal_entity_events BEGIN
  SELECT RAISE(ABORT, 'LEGAL_ENTITY_EVENT_IMMUTABLE');
END;
CREATE TRIGGER book_legal_entity_events_immutable_update BEFORE UPDATE ON book_legal_entity_events BEGIN
  SELECT RAISE(ABORT, 'BOOK_LEGAL_ENTITY_EVENT_IMMUTABLE');
END;
CREATE TRIGGER book_legal_entity_events_immutable_delete BEFORE DELETE ON book_legal_entity_events BEGIN
  SELECT RAISE(ABORT, 'BOOK_LEGAL_ENTITY_EVENT_IMMUTABLE');
END;
