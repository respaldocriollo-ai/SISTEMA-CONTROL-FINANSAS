-- Existing closure rows and activity revisions already carry the actor, timestamp and reason.
-- Read them directly, including prior dates, without making a second copy of free text.
CREATE TRIGGER cash_closure_is_immutable_delete BEFORE DELETE ON cash_closures BEGIN
  SELECT RAISE(ABORT, 'CASH_CLOSURE_IMMUTABLE');
END;
CREATE TRIGGER cashier_shift_is_immutable_delete BEFORE DELETE ON cashier_shift_closures BEGIN
  SELECT RAISE(ABORT, 'CASHIER_SHIFT_IMMUTABLE');
END;

CREATE INDEX cash_shift_history ON cashier_shift_closures(family_id,book_id,effective_date,closed_at DESC,id DESC);
CREATE INDEX cash_shift_notice ON cashier_shift_closures(family_id,book_id,closed_at DESC,id DESC)
  WHERE late_reason IS NOT NULL;
CREATE INDEX cash_book_notice ON cash_closures(family_id,book_id,closed_at DESC,id DESC)
  WHERE late_reason IS NOT NULL;
CREATE INDEX cash_account_notice ON cash_account_closures(family_id,book_id,closed_at DESC,id DESC)
  WHERE late_reason IS NOT NULL;
CREATE INDEX cash_activity_notice ON cash_activity(family_id,book_id,recorded_at DESC,account_id,effective_date,revision)
  WHERE revision>1 OR reason<>'';

-- A same-day entry might be posted after a closure even though its effective
-- date is not late. Capture insertion order without relying on millisecond ties.
CREATE TABLE journal_after_close (
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  entry_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(family_id,book_id,entry_id),
  FOREIGN KEY(family_id,book_id,entry_id) REFERENCES journal_entries(family_id,book_id,id)
) STRICT;
CREATE INDEX journal_after_close_feed ON journal_after_close(family_id,book_id,created_at DESC,entry_id DESC);
CREATE TRIGGER journal_notice_after_close AFTER INSERT ON journal_entries
WHEN NEW.late_reason IS NULL AND (
  EXISTS(SELECT 1 FROM cash_closures c WHERE c.family_id=NEW.family_id AND c.book_id=NEW.book_id
    AND c.effective_date=NEW.effective_date)
  OR EXISTS(SELECT 1 FROM cashier_shift_closures s WHERE s.grant_id=NEW.cashier_grant_id
    AND s.effective_date=NEW.effective_date)
  OR EXISTS(SELECT 1 FROM cash_account_closures a WHERE a.family_id=NEW.family_id AND a.book_id=NEW.book_id
    AND a.account_id=NEW.cash_account_id AND a.effective_date=NEW.effective_date)
  OR EXISTS(SELECT 1 FROM json_each(NEW.payment_lines) p JOIN cash_account_closures a
    ON a.family_id=NEW.family_id AND a.book_id=NEW.book_id AND a.account_id=json_extract(p.value,'$.accountId')
    AND a.effective_date=NEW.effective_date)
)
BEGIN
  INSERT INTO journal_after_close VALUES(NEW.family_id,NEW.book_id,NEW.id,NEW.created_at);
END;
CREATE TRIGGER journal_after_close_no_delete BEFORE DELETE ON journal_after_close BEGIN
  SELECT RAISE(ABORT, 'JOURNAL_AFTER_CLOSE_IMMUTABLE');
END;
CREATE TRIGGER journal_after_close_no_update BEFORE UPDATE ON journal_after_close BEGIN
  SELECT RAISE(ABORT, 'JOURNAL_AFTER_CLOSE_IMMUTABLE');
END;
