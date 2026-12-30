-- A free visit has no journal entry. Its normalized request is kept for safe offline retries.
ALTER TABLE free_visits ADD COLUMN supplies_json TEXT
  CHECK (supplies_json IS NULL OR (json_type(supplies_json)='array' AND json_array_length(supplies_json) BETWEEN 1 AND 12));
CREATE TRIGGER free_supply_request_fixed BEFORE UPDATE OF supplies_json ON free_visits BEGIN
  SELECT RAISE(ABORT,'VISIT_HISTORY');
END;

CREATE TABLE free_visit_supplies (
  family_id TEXT NOT NULL, book_id TEXT NOT NULL, visit_id TEXT NOT NULL, item_id TEXT NOT NULL,
  quantity_milli INTEGER NOT NULL CHECK(quantity_milli BETWEEN 1 AND 1000000000000),
  version INTEGER NOT NULL, unit_cost INTEGER NOT NULL,
  name TEXT NOT NULL, sku TEXT NOT NULL, unit TEXT NOT NULL,
  PRIMARY KEY(family_id,book_id,visit_id,item_id),
  FOREIGN KEY(family_id,book_id,visit_id) REFERENCES free_visits(family_id,book_id,id),
  FOREIGN KEY(family_id,book_id,item_id,version) REFERENCES service_prices(family_id,book_id,item_id,version)
) STRICT;
CREATE TRIGGER free_supply_keep BEFORE DELETE ON free_visit_supplies BEGIN SELECT RAISE(ABORT,'SUPPLY_HISTORY'); END;
CREATE TRIGGER free_supply_fixed BEFORE UPDATE ON free_visit_supplies BEGIN SELECT RAISE(ABORT,'SUPPLY_HISTORY'); END;

-- Only the winning insert can consume stock. Missing, archived or repriced items abort
-- the whole visit, including redemption. inventory_post also checks historical balances.
CREATE TRIGGER free_supply_post AFTER INSERT ON free_visits WHEN NEW.supplies_json IS NOT NULL BEGIN
  INSERT INTO free_visit_supplies
    SELECT i.family_id,i.book_id,NEW.id,i.id,json_extract(line.value,'$.quantityMilli'),
      p.version,p.unit_cost,i.name,i.sku,i.unit
    FROM json_each(NEW.supplies_json) line JOIN inventory_items i ON i.family_id=NEW.family_id
      AND i.book_id=NEW.book_id AND i.id=json_extract(line.value,'$.itemId')
    JOIN service_prices p ON p.family_id=i.family_id AND p.book_id=i.book_id AND p.item_id=i.id
      AND p.version=json_extract(line.value,'$.version')
    WHERE i.archived_at IS NULL AND p.unit_cost<=1000000000000000/json_extract(line.value,'$.quantityMilli')
      AND p.version=(SELECT max(version) FROM service_prices WHERE family_id=i.family_id AND book_id=i.book_id
        AND item_id=i.id AND effective_day<=NEW.effective_date)
      AND (SELECT unit_cost FROM service_prices WHERE family_id=i.family_id AND book_id=i.book_id
        AND item_id=i.id ORDER BY version DESC LIMIT 1) IS NOT NULL;
  SELECT RAISE(ABORT,'SUPPLY_CONFLICT') WHERE changes()<>json_array_length(NEW.supplies_json);
  INSERT INTO inventory_movements
    SELECT i.family_id,i.book_id,i.id,'free:'||NEW.id||':'||i.id,i.revision+1,'out',s.quantity_milli,
      NEW.effective_date,'Sin cobro · '||NEW.id,NEW.actor_id,NEW.created_at,'free:'||NEW.id||':'||i.id
    FROM free_visit_supplies s JOIN inventory_items i ON i.family_id=s.family_id AND i.book_id=s.book_id AND i.id=s.item_id
    WHERE s.family_id=NEW.family_id AND s.book_id=NEW.book_id AND s.visit_id=NEW.id;
  SELECT RAISE(ABORT,'SUPPLY_CONFLICT') WHERE changes()<>json_array_length(NEW.supplies_json);
END;

-- Existing device sync reads one revision or the operator's own ten recent rows.
CREATE INDEX free_visit_revision ON free_visits(family_id,book_id,coalesce(cancelled_at,created_at) DESC);
CREATE INDEX free_visit_sync ON free_visits(family_id,book_id,actor_id,effective_date,created_at DESC);
