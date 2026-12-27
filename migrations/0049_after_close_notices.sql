-- Minimal source references. Trigger order records whether a closure was already
-- present at insertion, even when the two timestamps are equal.
CREATE TABLE transfer_after_close (
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  transfer_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(family_id,book_id,transfer_id),
  FOREIGN KEY(family_id,book_id,transfer_id) REFERENCES journal_transfers(family_id,book_id,id)
) STRICT;
CREATE INDEX transfer_after_close_feed ON transfer_after_close(family_id,book_id,created_at DESC,transfer_id DESC);

-- An internal transfer can affect both closed accounts. Emit a single notice,
-- even if both accounts and the project have already closed.
CREATE TRIGGER notify_transfer_after_close AFTER INSERT ON journal_transfers
WHEN EXISTS(SELECT 1 FROM cash_closures c WHERE c.family_id=NEW.family_id AND c.book_id=NEW.book_id
  AND c.effective_date=NEW.effective_date)
  OR EXISTS(SELECT 1 FROM cash_account_closures c WHERE c.family_id=NEW.family_id AND c.book_id=NEW.book_id
    AND c.account_id IN (NEW.from_account_id,NEW.to_account_id) AND c.effective_date=NEW.effective_date)
BEGIN
  INSERT INTO transfer_after_close VALUES(NEW.family_id,NEW.book_id,NEW.id,NEW.created_at);
END;
CREATE TRIGGER transfer_after_close_no_delete BEFORE DELETE ON transfer_after_close BEGIN
  SELECT RAISE(ABORT,'TRANSFER_AFTER_CLOSE_IMMUTABLE');
END;
CREATE TRIGGER transfer_after_close_no_update BEFORE UPDATE ON transfer_after_close BEGIN
  SELECT RAISE(ABORT,'TRANSFER_AFTER_CLOSE_IMMUTABLE');
END;

CREATE TABLE finance_after_close (
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  recorded_at INTEGER NOT NULL,
  PRIMARY KEY(family_id,book_id,event_id),
  FOREIGN KEY(family_id,book_id,event_id) REFERENCES finance_events(family_id,book_id,id)
) STRICT;
CREATE INDEX finance_after_close_feed ON finance_after_close(family_id,book_id,recorded_at DESC,event_id DESC);

-- Late financing and reversals already appear in the existing feed. Count
-- only same-day cash flows that change a project, account or saved shift.
CREATE TRIGGER notify_finance_after_close AFTER INSERT ON finance_events
WHEN NEW.cash_account_id IS NOT NULL AND NEW.effective_date=NEW.local_today
  AND NEW.reversal_of_event_id IS NULL AND (
    EXISTS(SELECT 1 FROM cash_closures c WHERE c.family_id=NEW.family_id AND c.book_id=NEW.book_id
      AND c.effective_date=NEW.effective_date)
    OR EXISTS(SELECT 1 FROM cash_account_closures c WHERE c.family_id=NEW.family_id AND c.book_id=NEW.book_id
      AND c.account_id=NEW.cash_account_id AND c.effective_date=NEW.effective_date)
    OR EXISTS(SELECT 1 FROM cashier_accounts a JOIN cashier_shift_closures c
      ON c.grant_id=a.grant_id AND c.family_id=a.family_id AND c.book_id=a.book_id
      WHERE a.family_id=NEW.family_id AND a.book_id=NEW.book_id AND a.account_id=NEW.cash_account_id
        AND c.effective_date=NEW.effective_date)
  )
BEGIN
  INSERT INTO finance_after_close VALUES(NEW.family_id,NEW.book_id,NEW.id,NEW.recorded_at);
END;
CREATE TRIGGER finance_after_close_no_delete BEFORE DELETE ON finance_after_close BEGIN
  SELECT RAISE(ABORT,'FINANCE_AFTER_CLOSE_IMMUTABLE');
END;
CREATE TRIGGER finance_after_close_no_update BEFORE UPDATE ON finance_after_close BEGIN
  SELECT RAISE(ABORT,'FINANCE_AFTER_CLOSE_IMMUTABLE');
END;
