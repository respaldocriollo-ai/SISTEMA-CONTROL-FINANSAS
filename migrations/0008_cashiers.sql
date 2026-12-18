CREATE TABLE cashier_grants (
  id TEXT PRIMARY KEY NOT NULL,
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  granted_by TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  revoked_at INTEGER,
  UNIQUE(id, family_id, book_id),
  FOREIGN KEY (family_id, book_id) REFERENCES books(family_id, id)
) STRICT;
CREATE UNIQUE INDEX one_active_cashier_grant
  ON cashier_grants(family_id, book_id, user_id) WHERE revoked_at IS NULL;
CREATE INDEX cashier_books_by_user ON cashier_grants(user_id, family_id, book_id) WHERE revoked_at IS NULL;

CREATE TABLE cashier_accounts (
  grant_id TEXT NOT NULL,
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  PRIMARY KEY (grant_id, account_id),
  FOREIGN KEY (grant_id, family_id, book_id) REFERENCES cashier_grants(id, family_id, book_id),
  FOREIGN KEY (family_id, book_id, account_id) REFERENCES ledger_accounts(family_id, book_id, id)
) STRICT;
