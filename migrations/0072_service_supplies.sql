-- A new cost creates a new version. NULL withdraws an item from the service picker.
CREATE TABLE service_prices (
  family_id TEXT NOT NULL, book_id TEXT NOT NULL, item_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK(version>1),
  unit_cost INTEGER CHECK(unit_cost BETWEEN 1 AND 1000000000000),
  effective_day TEXT NOT NULL CHECK(date(effective_day,'+0 days') IS effective_day),
  actor_id TEXT NOT NULL REFERENCES users(id), recorded_at INTEGER NOT NULL,
  PRIMARY KEY(family_id,book_id,item_id,version),
  FOREIGN KEY(family_id,book_id,item_id) REFERENCES inventory_items(family_id,book_id,id)
) STRICT;
CREATE TRIGGER service_price_post AFTER INSERT ON service_prices BEGIN
  UPDATE inventory_items SET revision=NEW.version, actor_id=NEW.actor_id, updated_at=NEW.recorded_at
    WHERE family_id=NEW.family_id AND book_id=NEW.book_id AND id=NEW.item_id
      AND revision=NEW.version-1 AND archived_at IS NULL;
  SELECT RAISE(ABORT,'INVENTORY_CONFLICT') WHERE changes()<>1;
END;
CREATE TRIGGER service_price_keep BEFORE DELETE ON service_prices BEGIN SELECT RAISE(ABORT,'PRICE_HISTORY'); END;
CREATE TRIGGER service_price_fixed BEFORE UPDATE ON service_prices BEGIN SELECT RAISE(ABORT,'PRICE_HISTORY'); END;
CREATE TRIGGER service_unit_guard BEFORE UPDATE OF unit ON inventory_items
WHEN OLD.unit<>NEW.unit AND (SELECT unit_cost FROM service_prices WHERE family_id=OLD.family_id
  AND book_id=OLD.book_id AND item_id=OLD.id ORDER BY version DESC LIMIT 1) IS NOT NULL
BEGIN SELECT RAISE(ABORT,'INVENTORY_UNIT_LOCKED'); END;

CREATE TABLE service_supplies (
  family_id TEXT NOT NULL, book_id TEXT NOT NULL, entry_id TEXT NOT NULL, item_id TEXT NOT NULL,
  quantity_milli INTEGER NOT NULL CHECK(quantity_milli BETWEEN 1 AND 1000000000000),
  version INTEGER NOT NULL, unit_cost INTEGER NOT NULL,
  name TEXT NOT NULL, sku TEXT NOT NULL, unit TEXT NOT NULL,
  PRIMARY KEY(family_id,book_id,entry_id,item_id),
  FOREIGN KEY(family_id,book_id,entry_id) REFERENCES journal_entries(family_id,book_id,id),
  FOREIGN KEY(family_id,book_id,item_id,version) REFERENCES service_prices(family_id,book_id,item_id,version)
) STRICT;
-- A correction of the payment method changes the receipt, never the physical consumption.
CREATE INDEX visit_replacement ON visit_adjustments(family_id,book_id,replacement_id) WHERE replacement_id IS NOT NULL;
CREATE TRIGGER service_supply_post AFTER INSERT ON service_supplies BEGIN
  SELECT RAISE(ABORT,'SUPPLY_CONFLICT') WHERE NEW.unit_cost>1000000000000000/NEW.quantity_milli;
  INSERT INTO inventory_movements
    SELECT i.family_id,i.book_id,i.id,'use:'||e.id||':'||i.id,i.revision+1,'out',NEW.quantity_milli,
      e.effective_date,'Atención · '||e.id,e.actor_id,e.created_at,'use:'||e.id||':'||i.id
    FROM inventory_items i JOIN journal_entries e ON e.family_id=i.family_id AND e.book_id=i.book_id
      AND e.id=NEW.entry_id AND e.kind='income' AND e.attendance_record=1 AND e.reversal_of_entry_id IS NULL
    JOIN service_prices p ON p.family_id=i.family_id AND p.book_id=i.book_id AND p.item_id=i.id
      AND p.version=NEW.version AND p.unit_cost=NEW.unit_cost
    WHERE i.family_id=NEW.family_id AND i.book_id=NEW.book_id AND i.id=NEW.item_id AND i.archived_at IS NULL
      AND p.version=(SELECT max(version) FROM service_prices WHERE family_id=i.family_id AND book_id=i.book_id
        AND item_id=i.id AND effective_day<=e.effective_date)
      AND (SELECT unit_cost FROM service_prices WHERE family_id=i.family_id AND book_id=i.book_id
        AND item_id=i.id ORDER BY version DESC LIMIT 1) IS NOT NULL;
  SELECT RAISE(ABORT,'SUPPLY_CONFLICT') WHERE changes()<>1;
END;
CREATE TRIGGER service_supply_keep BEFORE DELETE ON service_supplies BEGIN SELECT RAISE(ABORT,'SUPPLY_HISTORY'); END;
CREATE TRIGGER service_supply_fixed BEFORE UPDATE ON service_supplies BEGIN SELECT RAISE(ABORT,'SUPPLY_HISTORY'); END;

-- Purchasing stock is a cash expense. Only the consumed units enter a settlement.
CREATE TRIGGER fee_no_bulk_purchase BEFORE INSERT ON fee_cost_links
WHEN EXISTS(SELECT 1 FROM purchase_receipts WHERE family_id=NEW.family_id
  AND book_id=NEW.book_id AND entry_id=NEW.source_id)
BEGIN SELECT RAISE(ABORT,'FEE_COST'); END;
CREATE TRIGGER fee_no_purchase_payment BEFORE INSERT ON fee_events
WHEN NEW.action='link' AND EXISTS(SELECT 1 FROM purchase_receipts WHERE family_id=NEW.family_id
  AND book_id=NEW.book_id AND entry_id=NEW.payment_id)
BEGIN SELECT RAISE(ABORT,'FEE_COST'); END;

-- Home looks up only the first few active alerts. Synchronization reuses its existing request.
CREATE INDEX inventory_restock ON inventory_items(family_id,book_id,(stock_milli=0) DESC,sku)
  WHERE archived_at IS NULL AND stock_milli<=minimum_milli;
CREATE INDEX inventory_updated ON inventory_items(family_id,book_id,updated_at DESC);
