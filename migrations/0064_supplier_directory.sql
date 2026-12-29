-- Existing records remain independent until an owner explicitly links a supplier.
-- Each local alias keeps its historical ledger identity and can be archived separately.
ALTER TABLE suppliers ADD COLUMN origin_book TEXT;
CREATE INDEX suppliers_directory ON suppliers(family_id,origin_book,book_id,id);
CREATE TRIGGER supplier_origin_check BEFORE INSERT ON suppliers WHEN NEW.origin_book IS NOT NULL BEGIN
  SELECT RAISE(ABORT,'SUPPLIER_ORIGIN') WHERE NOT EXISTS (
    SELECT 1 FROM suppliers WHERE family_id=NEW.family_id AND book_id=NEW.origin_book
      AND id=NEW.id AND origin_book IS NULL AND archived_at IS NULL);
END;
CREATE TRIGGER supplier_origin_locked BEFORE UPDATE OF origin_book ON suppliers BEGIN
  SELECT RAISE(ABORT,'SUPPLIER_ORIGIN');
END;

CREATE TABLE supplier_profiles (
  family_id TEXT NOT NULL, origin_book TEXT NOT NULL, supplier_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision>0), profile TEXT NOT NULL CHECK(json_valid(profile)),
  actor_id TEXT NOT NULL REFERENCES users(id), changed_at INTEGER NOT NULL,
  PRIMARY KEY(family_id,origin_book,supplier_id,revision),
  FOREIGN KEY(family_id,origin_book,supplier_id) REFERENCES suppliers(family_id,book_id,id)
) STRICT;
CREATE TRIGGER supplier_profiles_lock BEFORE UPDATE ON supplier_profiles BEGIN
  SELECT RAISE(ABORT,'IMMUTABLE_PROFILE');
END;
CREATE TRIGGER supplier_profiles_keep BEFORE DELETE ON supplier_profiles BEGIN
  SELECT RAISE(ABORT,'IMMUTABLE_PROFILE');
END;

-- Quotes are references, never inventory movements or payments.
CREATE TABLE supplier_quotes (
  family_id TEXT NOT NULL, book_id TEXT NOT NULL, supplier_id TEXT NOT NULL,
  product_key TEXT NOT NULL, product TEXT NOT NULL, unit TEXT NOT NULL,
  price INTEGER NOT NULL CHECK(price BETWEEN 1 AND 1000000000000),
  shipping INTEGER NOT NULL CHECK(shipping BETWEEN 0 AND 1000000000000),
  currency TEXT NOT NULL, item_id TEXT, category_id TEXT,
  revision INTEGER NOT NULL CHECK(revision>0), actor_id TEXT NOT NULL REFERENCES users(id),
  changed_at INTEGER NOT NULL, inactive INTEGER NOT NULL CHECK(inactive IN (0,1)),
  PRIMARY KEY(family_id,book_id,supplier_id,product_key,revision),
  FOREIGN KEY(family_id,book_id,supplier_id) REFERENCES suppliers(family_id,book_id,id),
  FOREIGN KEY(family_id,book_id,item_id) REFERENCES inventory_items(family_id,book_id,id),
  FOREIGN KEY(family_id,book_id,category_id) REFERENCES ledger_accounts(family_id,book_id,id)
) STRICT;
CREATE TRIGGER supplier_quotes_lock BEFORE UPDATE ON supplier_quotes BEGIN
  SELECT RAISE(ABORT,'IMMUTABLE_QUOTE');
END;
CREATE TRIGGER supplier_quotes_keep BEFORE DELETE ON supplier_quotes BEGIN
  SELECT RAISE(ABORT,'IMMUTABLE_QUOTE');
END;
CREATE INDEX supplier_quote_prices ON supplier_quotes(family_id,supplier_id,currency,product_key);
CREATE INDEX supplier_quote_history ON supplier_quotes(family_id,book_id,supplier_id,currency,changed_at DESC,revision DESC);
