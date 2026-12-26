-- Quantities are integral thousandths. These tables track physical stock, not revenue or costs.
CREATE TABLE inventory_items (
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 100),
  sku TEXT NOT NULL CHECK(length(sku) BETWEEN 1 AND 48 AND sku NOT GLOB '*[^A-Z0-9_./-]*'),
  unit TEXT NOT NULL CHECK(length(trim(unit)) BETWEEN 1 AND 24),
  search_key TEXT NOT NULL,
  minimum_milli INTEGER NOT NULL CHECK(minimum_milli BETWEEN 0 AND 1000000000000),
  stock_milli INTEGER NOT NULL DEFAULT 0 CHECK(stock_milli BETWEEN 0 AND 1000000000000),
  unit_locked INTEGER NOT NULL DEFAULT 0 CHECK(unit_locked IN (0,1)),
  archived_at INTEGER CHECK(archived_at IS NULL OR stock_milli=0),
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0),
  actor_id TEXT NOT NULL REFERENCES users(id),
  updated_at INTEGER NOT NULL,
  creator_id TEXT NOT NULL REFERENCES users(id),
  idempotency_key TEXT NOT NULL,
  PRIMARY KEY(family_id,book_id,id),
  UNIQUE(family_id,book_id,sku),
  UNIQUE(family_id,book_id,creator_id,idempotency_key),
  FOREIGN KEY(family_id,book_id) REFERENCES books(family_id,id)
) STRICT;

CREATE TABLE inventory_history (
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  name TEXT NOT NULL,
  sku TEXT NOT NULL,
  unit TEXT NOT NULL,
  minimum_milli INTEGER NOT NULL,
  archived_at INTEGER,
  actor_id TEXT NOT NULL REFERENCES users(id),
  changed_at INTEGER NOT NULL,
  PRIMARY KEY(family_id,book_id,item_id,revision),
  FOREIGN KEY(family_id,book_id,item_id) REFERENCES inventory_items(family_id,book_id,id)
) STRICT;

CREATE TABLE inventory_movements (
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('in','out','adjustment')),
  quantity_milli INTEGER NOT NULL CHECK(quantity_milli BETWEEN -1000000000000 AND 1000000000000
    AND quantity_milli<>0 AND (quantity_milli>0 OR kind='adjustment')),
  effective_date TEXT NOT NULL CHECK(length(effective_date)=10 AND date(effective_date,'+0 days') IS effective_date),
  reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 500),
  actor_id TEXT NOT NULL REFERENCES users(id),
  recorded_at INTEGER NOT NULL,
  idempotency_key TEXT NOT NULL,
  PRIMARY KEY(family_id,book_id,item_id,revision),
  UNIQUE(family_id,book_id,id),
  UNIQUE(family_id,book_id,actor_id,idempotency_key),
  FOREIGN KEY(family_id,book_id,item_id) REFERENCES inventory_items(family_id,book_id,id)
) STRICT;
CREATE INDEX inventory_movements_by_date ON inventory_movements(family_id,book_id,item_id,effective_date DESC,revision DESC);

CREATE TRIGGER inventory_created AFTER INSERT ON inventory_items BEGIN
  SELECT RAISE(ABORT,'INVENTORY_CONFLICT') WHERE NEW.stock_milli<>0 OR NEW.revision<>1 OR NEW.unit_locked<>0;
  INSERT INTO inventory_history VALUES(NEW.family_id,NEW.book_id,NEW.id,NEW.revision,NEW.name,NEW.sku,
    NEW.unit,NEW.minimum_milli,NEW.archived_at,NEW.actor_id,NEW.updated_at);
END;
CREATE TRIGGER inventory_guard BEFORE UPDATE ON inventory_items BEGIN
  SELECT RAISE(ABORT,'INVENTORY_CONFLICT') WHERE NEW.revision<>OLD.revision+1 OR
    NEW.family_id<>OLD.family_id OR NEW.book_id<>OLD.book_id OR NEW.id<>OLD.id OR
    NEW.creator_id<>OLD.creator_id OR NEW.idempotency_key<>OLD.idempotency_key OR NEW.unit_locked<OLD.unit_locked;
  SELECT RAISE(ABORT,'INVENTORY_UNIT_LOCKED') WHERE OLD.unit_locked=1 AND NEW.unit<>OLD.unit;
  SELECT RAISE(ABORT,'INVENTORY_NOT_EMPTY') WHERE NEW.archived_at IS NOT NULL AND NEW.stock_milli<>0;
  SELECT RAISE(ABORT,'INVENTORY_CONFLICT') WHERE
    (NEW.stock_milli<>OLD.stock_milli OR NEW.unit_locked<>OLD.unit_locked) AND NOT EXISTS (
      SELECT 1 FROM inventory_movements m WHERE m.family_id=OLD.family_id AND m.book_id=OLD.book_id
        AND m.item_id=OLD.id AND m.revision=NEW.revision AND NEW.unit_locked=1
        AND NEW.stock_milli=OLD.stock_milli+CASE m.kind WHEN 'out' THEN -m.quantity_milli ELSE m.quantity_milli END);
END;
CREATE TRIGGER inventory_changed AFTER UPDATE ON inventory_items
WHEN OLD.stock_milli=NEW.stock_milli BEGIN
  INSERT INTO inventory_history VALUES(NEW.family_id,NEW.book_id,NEW.id,NEW.revision,NEW.name,NEW.sku,
    NEW.unit,NEW.minimum_milli,NEW.archived_at,NEW.actor_id,NEW.updated_at);
END;
CREATE TRIGGER inventory_history_immutable BEFORE UPDATE ON inventory_history BEGIN
  SELECT RAISE(ABORT,'INVENTORY_HISTORY_IMMUTABLE');
END;
CREATE TRIGGER inventory_history_keep BEFORE DELETE ON inventory_history BEGIN
  SELECT RAISE(ABORT,'INVENTORY_HISTORY_IMMUTABLE');
END;
CREATE TRIGGER inventory_movements_immutable BEFORE UPDATE ON inventory_movements BEGIN
  SELECT RAISE(ABORT,'INVENTORY_MOVEMENT_IMMUTABLE');
END;
CREATE TRIGGER inventory_movements_keep BEFORE DELETE ON inventory_movements BEGIN
  SELECT RAISE(ABORT,'INVENTORY_MOVEMENT_IMMUTABLE');
END;

-- Insert at the end of its effective day. Walk only later movements backwards from today's
-- balance, checking every intermediate state, including multiple movements on one day.
CREATE TRIGGER inventory_post AFTER INSERT ON inventory_movements BEGIN
  SELECT RAISE(ABORT,'INVENTORY_CONFLICT') WHERE NOT EXISTS (
    SELECT 1 FROM inventory_items i WHERE i.family_id=NEW.family_id AND i.book_id=NEW.book_id
      AND i.id=NEW.item_id AND i.archived_at IS NULL AND i.revision+1=NEW.revision);
  SELECT CASE
    WHEN stock_milli+CASE NEW.kind WHEN 'out' THEN -NEW.quantity_milli ELSE NEW.quantity_milli END < 0
      THEN RAISE(ABORT,'INVENTORY_NEGATIVE')
    WHEN stock_milli+CASE NEW.kind WHEN 'out' THEN -NEW.quantity_milli ELSE NEW.quantity_milli END > 1000000000000
      THEN RAISE(ABORT,'INVENTORY_OVERFLOW')
  END FROM inventory_items WHERE family_id=NEW.family_id AND book_id=NEW.book_id AND id=NEW.item_id;
  SELECT CASE WHEN projected<0 THEN RAISE(ABORT,'INVENTORY_NEGATIVE')
              WHEN projected>1000000000000 THEN RAISE(ABORT,'INVENTORY_OVERFLOW') END
  FROM (
    SELECT (SELECT stock_milli FROM inventory_items WHERE family_id=NEW.family_id AND book_id=NEW.book_id AND id=NEW.item_id)
      +CASE NEW.kind WHEN 'out' THEN -NEW.quantity_milli ELSE NEW.quantity_milli END
      -SUM(CASE kind WHEN 'out' THEN -quantity_milli ELSE quantity_milli END)
        OVER (ORDER BY effective_date DESC,revision DESC ROWS UNBOUNDED PRECEDING) AS projected
    FROM inventory_movements WHERE family_id=NEW.family_id AND book_id=NEW.book_id
      AND item_id=NEW.item_id AND effective_date>NEW.effective_date
  );
  UPDATE inventory_items SET stock_milli=stock_milli+CASE NEW.kind WHEN 'out' THEN -NEW.quantity_milli ELSE NEW.quantity_milli END,
    unit_locked=1,actor_id=NEW.actor_id,updated_at=NEW.recorded_at,revision=NEW.revision
    WHERE family_id=NEW.family_id AND book_id=NEW.book_id AND id=NEW.item_id;
END;
