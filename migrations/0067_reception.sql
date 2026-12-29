-- Physical custody is independent of revenue attribution and the chart of accounts.
-- First account in the snapshot is the dedicated general expenses account.
CREATE TABLE reception_events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  family_id TEXT NOT NULL, book_id TEXT NOT NULL,
  effective_date TEXT NOT NULL, recorded_at INTEGER NOT NULL,
  actor TEXT NOT NULL REFERENCES users(id),
  action TEXT NOT NULL CHECK(action IN ('configure','open','fund','deliver','handover','close','confirm')),
  accounts TEXT NOT NULL CHECK(json_valid(accounts) AND json_array_length(accounts) BETWEEN 1 AND 20),
  amount INTEGER NOT NULL CHECK(amount BETWEEN 0 AND 1000000000000),
  opening_reason TEXT,
  expected INTEGER, note TEXT NOT NULL, snapshot TEXT,
  delivery INTEGER UNIQUE REFERENCES reception_events(seq),
  CHECK(CASE WHEN action='open' AND expected IS NOT NULL AND amount<>expected THEN
    opening_reason IS NOT NULL AND (
      (amount>expected AND opening_reason IN ('owner_fund','surplus')) OR
      (amount<expected AND opening_reason IN ('owner_withdrawal','deposit','shortage')) OR
      opening_reason='transfer' OR (opening_reason='other' AND length(trim(note))>0))
    ELSE opening_reason IS NULL END),
  CHECK((action='confirm')=(delivery IS NOT NULL)),
  CHECK((action='close')=(snapshot IS NOT NULL)),
  FOREIGN KEY(family_id,book_id) REFERENCES books(family_id,id)
) STRICT;
CREATE INDEX reception_latest ON reception_events(family_id,book_id,seq DESC);
CREATE INDEX reception_history ON reception_events(family_id,book_id,effective_date,seq);
CREATE UNIQUE INDEX reception_once ON reception_events(family_id,book_id,effective_date,action)
  WHERE action IN ('open','close');
CREATE INDEX reception_days ON reception_events(family_id,book_id,seq DESC)
  WHERE action IN ('open','close');
CREATE INDEX reception_pending ON reception_events(family_id,book_id,seq DESC) WHERE action='deliver';
CREATE TRIGGER reception_immutable BEFORE UPDATE ON reception_events BEGIN
  SELECT RAISE(ABORT,'RECEPTION_IMMUTABLE');
END;
CREATE TRIGGER reception_keep BEFORE DELETE ON reception_events BEGIN
  SELECT RAISE(ABORT,'RECEPTION_IMMUTABLE');
END;
CREATE TRIGGER reception_account BEFORE UPDATE OF archived_at ON ledger_accounts
WHEN NEW.archived_at IS NOT NULL AND NEW.id IN (
  SELECT value FROM json_each((SELECT accounts FROM reception_events
    WHERE family_id=NEW.family_id AND book_id=NEW.book_id AND action!='confirm' ORDER BY seq DESC LIMIT 1))
) BEGIN SELECT RAISE(ABORT,'RECEPTION_ACCOUNT'); END;
CREATE TRIGGER reception_keep_account BEFORE DELETE ON ledger_accounts
WHEN OLD.id IN (
  SELECT value FROM json_each((SELECT accounts FROM reception_events
    WHERE family_id=OLD.family_id AND book_id=OLD.book_id AND action!='confirm' ORDER BY seq DESC LIMIT 1))
) BEGIN SELECT RAISE(ABORT,'RECEPTION_ACCOUNT'); END;
CREATE INDEX reception_alerts ON reception_events(family_id,book_id,recorded_at DESC,seq DESC)
  WHERE action='deliver' OR expected<>amount;
