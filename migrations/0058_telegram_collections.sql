-- Separate opt-ins. Existing links have neither capability.
ALTER TABLE telegram_book_permissions ADD COLUMN income INTEGER NOT NULL DEFAULT 0
 CHECK(income IN (0,1) AND (income=0 OR role<>'reader'));
ALTER TABLE telegram_book_permissions ADD COLUMN shift INTEGER NOT NULL DEFAULT 0
 CHECK(shift IN (0,1) AND (shift=0 OR role<>'reader'));

CREATE TRIGGER telegram_collections_grant AFTER UPDATE OF revoked_at ON cashier_grants
WHEN NEW.revoked_at IS NOT NULL
BEGIN
 UPDATE telegram_book_permissions SET income=0,shift=0,updated_at=CAST(unixepoch('subsec')*1000 AS INTEGER)
 WHERE user_id=NEW.user_id AND grant_id=NEW.id AND (income=1 OR shift=1);
END;
CREATE TRIGGER telegram_collections_member AFTER UPDATE OF revoked_at,role ON family_memberships
WHEN NEW.revoked_at IS NOT NULL OR NEW.role<>OLD.role
BEGIN
 UPDATE telegram_book_permissions SET income=0,shift=0,updated_at=CAST(unixepoch('subsec')*1000 AS INTEGER)
 WHERE user_id=NEW.user_id AND family_id=NEW.family_id AND (income=1 OR shift=1);
END;
CREATE TRIGGER telegram_collections_archive AFTER UPDATE OF archived_at ON books
WHEN NEW.archived_at IS NOT NULL
BEGIN
 UPDATE telegram_book_permissions SET income=0,shift=0,updated_at=CAST(unixepoch('subsec')*1000 AS INTEGER)
 WHERE family_id=NEW.family_id AND book_id=NEW.id AND (income=1 OR shift=1);
END;
INSERT INTO telegram_account_aliases(family_id,book_id,account_id)
 SELECT family_id,book_id,id FROM ledger_accounts WHERE kind='income' ORDER BY family_id,book_id,id;
CREATE TRIGGER telegram_income_alias AFTER INSERT ON ledger_accounts WHEN NEW.kind='income'
BEGIN
 INSERT INTO telegram_account_aliases(family_id,book_id,account_id) VALUES(NEW.family_id,NEW.book_id,NEW.id);
END;
