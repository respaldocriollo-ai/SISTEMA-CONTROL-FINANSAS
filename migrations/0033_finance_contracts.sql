-- Terms only. A contractual amount is neither principal outstanding nor available cash.
-- No journal entries, cash accounts or implicit links to legacy forecasts are created.
CREATE TABLE finance_contracts (
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('borrowed','lent','card')),
  name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 80),
  counterparty TEXT NOT NULL CHECK(length(trim(counterparty)) BETWEEN 1 AND 100),
  currency TEXT NOT NULL CHECK(currency GLOB '[A-Z][A-Z][A-Z]'),
  start_date TEXT NOT NULL CHECK(date(start_date,'+0 days') IS start_date),
  limit_minor INTEGER NOT NULL CHECK(limit_minor BETWEEN 1 AND 1000000000000),
  cut_day INTEGER CHECK(cut_day BETWEEN 1 AND 31),
  due_day INTEGER CHECK(due_day BETWEEN 1 AND 31),
  last4 TEXT CHECK(last4 GLOB '[0-9][0-9][0-9][0-9]'),
  actor_id TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  idempotency_key TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  PRIMARY KEY(family_id,book_id,id),
  FOREIGN KEY(family_id,book_id) REFERENCES books(family_id,id),
  CHECK((kind='card' AND cut_day IS NOT NULL AND due_day IS NOT NULL)
     OR (kind<>'card' AND cut_day IS NULL AND due_day IS NULL AND last4 IS NULL))
) STRICT;

CREATE INDEX finance_contracts_recent ON finance_contracts(family_id,book_id,created_at DESC,id DESC);

CREATE TABLE finance_contract_history (
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  contract_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  action TEXT NOT NULL,
  reason TEXT,
  actor_id TEXT NOT NULL REFERENCES users(id),
  recorded_at INTEGER NOT NULL,
  idempotency_key TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  PRIMARY KEY(family_id,book_id,contract_id,revision),
  UNIQUE(family_id,book_id,actor_id,idempotency_key),
  FOREIGN KEY(family_id,book_id,contract_id) REFERENCES finance_contracts(family_id,book_id,id),
  CHECK((revision=1 AND action='create' AND reason IS NULL)
     OR (revision=2 AND action='archive' AND reason IS NOT NULL AND length(trim(reason)) BETWEEN 1 AND 180))
) STRICT;

CREATE TRIGGER finance_contract_record AFTER INSERT ON finance_contracts BEGIN
  INSERT INTO finance_contract_history
    (family_id,book_id,contract_id,revision,action,reason,actor_id,recorded_at,idempotency_key,fingerprint)
    VALUES(NEW.family_id,NEW.book_id,NEW.id,1,'create',NULL,NEW.actor_id,NEW.created_at,NEW.idempotency_key,NEW.fingerprint);
END;

CREATE TRIGGER finance_contract_history_authorized BEFORE INSERT ON finance_contract_history
WHEN NOT EXISTS (
  SELECT 1 FROM finance_contracts c
  JOIN books b ON b.family_id=c.family_id AND b.id=c.book_id AND b.currency=c.currency
  JOIN family_memberships m ON m.family_id=b.family_id AND m.user_id=NEW.actor_id
  JOIN users u ON u.id=m.user_id
  WHERE c.family_id=NEW.family_id AND c.book_id=NEW.book_id AND c.id=NEW.contract_id
    AND b.archived_at IS NULL AND m.revoked_at IS NULL AND u.disabled_at IS NULL
    AND m.role IN ('owner','administrator')
)
BEGIN SELECT RAISE(ABORT,'FINANCE_CONTRACT_FORBIDDEN'); END;

-- Both tables are append-only. Future postings or scheduled installments must add
-- an archive guard before enabling any new source of contract balances.
CREATE TRIGGER finance_contract_no_update BEFORE UPDATE ON finance_contracts
BEGIN SELECT RAISE(ABORT,'IMMUTABLE_FINANCE_CONTRACT'); END;
CREATE TRIGGER finance_contract_no_delete BEFORE DELETE ON finance_contracts
BEGIN SELECT RAISE(ABORT,'IMMUTABLE_FINANCE_CONTRACT'); END;
CREATE TRIGGER finance_contract_history_no_update BEFORE UPDATE ON finance_contract_history
BEGIN SELECT RAISE(ABORT,'IMMUTABLE_FINANCE_CONTRACT'); END;
CREATE TRIGGER finance_contract_history_no_delete BEFORE DELETE ON finance_contract_history
BEGIN SELECT RAISE(ABORT,'IMMUTABLE_FINANCE_CONTRACT'); END;
