-- Non-monetary activity. Never post a zero to the money journal.
CREATE TABLE free_visits (
  family_id TEXT NOT NULL, book_id TEXT NOT NULL, account_id TEXT NOT NULL,
  id TEXT NOT NULL, effective_date TEXT NOT NULL,
  category_id TEXT NOT NULL, category_name TEXT NOT NULL,
  reason TEXT NOT NULL CHECK(reason IN ('control','staff','family','courtesy','authorized','prepaid')),
  reference TEXT NOT NULL, authorized_by TEXT NOT NULL, note TEXT NOT NULL,
  late_reason TEXT NOT NULL, actor_id TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL, cancelled_at INTEGER, cancelled_by TEXT REFERENCES users(id), cancel_reason TEXT,
  PRIMARY KEY(family_id,book_id,id),
  FOREIGN KEY(family_id,book_id,account_id) REFERENCES ledger_accounts(family_id,book_id,id),
  FOREIGN KEY(family_id,book_id,category_id) REFERENCES ledger_accounts(family_id,book_id,id)
) STRICT;
CREATE INDEX free_visits_day ON free_visits(family_id,book_id,account_id,effective_date);
CREATE TRIGGER free_visits_keep BEFORE DELETE ON free_visits BEGIN
  SELECT RAISE(ABORT,'VISIT_HISTORY');
END;
CREATE TRIGGER free_visits_immutable BEFORE UPDATE OF family_id,book_id,account_id,id,effective_date,category_id,
  category_name,reason,reference,authorized_by,note,late_reason,actor_id,created_at ON free_visits BEGIN
  SELECT RAISE(ABORT,'VISIT_HISTORY');
END;
CREATE TRIGGER free_visits_cancel BEFORE UPDATE ON free_visits
WHEN OLD.cancelled_at IS NOT NULL OR NEW.cancelled_at IS NULL OR NEW.cancelled_by IS NULL OR
  length(trim(coalesce(NEW.cancel_reason,'')))=0 BEGIN
  SELECT RAISE(ABORT,'VISIT_HISTORY');
END;
