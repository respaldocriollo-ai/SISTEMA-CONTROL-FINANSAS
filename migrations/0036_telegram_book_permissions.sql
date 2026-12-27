-- Consent is tied to one user, one verified chat and one existing book.
CREATE TABLE telegram_book_permissions (
  link_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  alias TEXT NOT NULL CHECK(length(alias) BETWEEN 1 AND 32 AND alias NOT GLOB '*[^a-z0-9_-]*'),
  role TEXT NOT NULL CHECK(role IN ('owner','administrator','reader','cashier')),
  grant_id TEXT,
  expense INTEGER NOT NULL CHECK(expense IN (0,1)),
  report INTEGER NOT NULL CHECK(report IN (0,1)),
  updated_at INTEGER NOT NULL,
  CHECK ((role='cashier' AND grant_id IS NOT NULL AND report=0) OR
         (role<>'cashier' AND grant_id IS NULL AND (role<>'reader' OR expense=0))),
  FOREIGN KEY (link_id,user_id) REFERENCES telegram_links(id,user_id),
  FOREIGN KEY (family_id,book_id) REFERENCES books(family_id,id),
  FOREIGN KEY (grant_id,family_id,book_id) REFERENCES cashier_grants(id,family_id,book_id),
  PRIMARY KEY(link_id,family_id,book_id),
  UNIQUE(link_id,alias)
) STRICT;

CREATE TRIGGER telegram_book_permissions_create AFTER INSERT ON telegram_book_permissions
BEGIN UPDATE telegram_links SET scope_version=scope_version+1 WHERE id=NEW.link_id; END;
CREATE TRIGGER telegram_book_permissions_edit AFTER UPDATE ON telegram_book_permissions
BEGIN UPDATE telegram_links SET scope_version=scope_version+1 WHERE id=NEW.link_id; END;

-- A revoked grant or family membership never silently resumes bot access.
CREATE TRIGGER telegram_grant_withdrawn AFTER UPDATE OF revoked_at ON cashier_grants
WHEN NEW.revoked_at IS NOT NULL
BEGIN
  UPDATE telegram_book_permissions SET expense=0,report=0,updated_at=CAST(unixepoch('subsec')*1000 AS INTEGER)
    WHERE user_id=NEW.user_id AND grant_id=NEW.id AND expense=1;
END;
CREATE TRIGGER telegram_membership_changed AFTER UPDATE OF revoked_at,role ON family_memberships
WHEN NEW.revoked_at IS NOT NULL OR NEW.role<>OLD.role
BEGIN
  UPDATE telegram_book_permissions SET expense=0,report=0,updated_at=unixepoch('subsec')*1000
    WHERE user_id=NEW.user_id AND family_id=NEW.family_id AND (expense=1 OR report=1);
END;
CREATE TRIGGER telegram_book_archived AFTER UPDATE OF archived_at ON books
WHEN NEW.archived_at IS NOT NULL
BEGIN
  UPDATE telegram_book_permissions SET expense=0,report=0,updated_at=CAST(unixepoch('subsec')*1000 AS INTEGER)
    WHERE family_id=NEW.family_id AND book_id=NEW.id AND (expense=1 OR report=1);
END;
CREATE INDEX telegram_scope_by_user ON telegram_book_permissions(user_id,family_id,book_id);
CREATE INDEX telegram_scope_by_book ON telegram_book_permissions(family_id,book_id);

-- Stable surrogates survive VACUUM and archiving. No external alias uses SQLite rowid.
CREATE TABLE telegram_account_aliases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  UNIQUE(family_id,book_id,account_id),
  FOREIGN KEY(family_id,book_id,account_id) REFERENCES ledger_accounts(family_id,book_id,id)
) STRICT;
INSERT INTO telegram_account_aliases(family_id,book_id,account_id)
 SELECT family_id,book_id,id FROM ledger_accounts WHERE kind IN ('cash','expense') ORDER BY family_id,book_id,id;
CREATE TRIGGER telegram_account_alias AFTER INSERT ON ledger_accounts
WHEN NEW.kind IN ('cash','expense')
BEGIN
  INSERT INTO telegram_account_aliases(family_id,book_id,account_id) VALUES(NEW.family_id,NEW.book_id,NEW.id);
END;
