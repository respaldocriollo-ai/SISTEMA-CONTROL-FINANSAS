-- Corrections are events, never edits to a receipt. A deferred visit keeps its
-- original income and can be fulfilled once without collecting again.
CREATE TABLE visit_adjustments (
  family_id TEXT NOT NULL, book_id TEXT NOT NULL, entry_id TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES users(id), grant_id TEXT REFERENCES cashier_grants(id),
  operation TEXT NOT NULL CHECK(operation IN ('refund','method','defer')),
  reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 3 AND 240),
  billed INTEGER NOT NULL CHECK(billed IN (0,1) AND (billed=0 OR operation='defer')),
  recorded_at INTEGER NOT NULL, request_key TEXT NOT NULL, fingerprint TEXT NOT NULL,
  reversal_id TEXT, replacement_id TEXT, new_lines TEXT, reference TEXT, scheduled TEXT, lookup_label TEXT, search_key TEXT,
  PRIMARY KEY(family_id,book_id,entry_id),
  UNIQUE(family_id,book_id,actor_id,request_key),
  UNIQUE(family_id,book_id,reference),
  FOREIGN KEY(family_id,book_id,entry_id) REFERENCES journal_entries(family_id,book_id,id),
  CHECK((operation='defer')=(reference IS NOT NULL)),
  CHECK((operation<>'defer')=(reversal_id IS NOT NULL)),
  CHECK((operation='method')=(new_lines IS NOT NULL)),
  CHECK((operation='method')=(replacement_id IS NOT NULL)),
  CHECK(scheduled IS NULL OR operation='defer'),
  CHECK((operation='defer')=(lookup_label IS NOT NULL)),
  CHECK((operation='defer')=(search_key IS NOT NULL)),
  CHECK(length(trim(lookup_label)) BETWEEN 2 AND 80)
) STRICT;
CREATE INDEX visit_adjustments_pending ON visit_adjustments(family_id,book_id,recorded_at DESC,entry_id DESC)
  WHERE operation='defer';
CREATE INDEX visit_adjustments_feed ON visit_adjustments(family_id,book_id,recorded_at DESC);
CREATE TRIGGER visit_changes_keep BEFORE DELETE ON visit_adjustments BEGIN SELECT RAISE(ABORT,'VISIT_HISTORY'); END;
CREATE TRIGGER visit_changes_immutable BEFORE UPDATE ON visit_adjustments BEGIN SELECT RAISE(ABORT,'VISIT_HISTORY'); END;

-- This also protects the general journal reversal route, including a link
-- committed between a user's preview and confirmation.
CREATE TRIGGER visit_protected BEFORE INSERT ON journal_entries
WHEN NEW.reversal_of_entry_id IS NOT NULL AND EXISTS (
  SELECT 1 FROM journal_entries j WHERE j.family_id=NEW.family_id AND j.book_id=NEW.book_id
    AND j.id=NEW.reversal_of_entry_id AND j.attendance_record=1
    AND (EXISTS (SELECT 1 FROM visit_adjustments v WHERE v.family_id=j.family_id AND v.book_id=j.book_id
       AND v.entry_id=j.id AND v.operation='defer')
      OR EXISTS (SELECT 1 FROM invoice_match_current i WHERE i.family_id=j.family_id AND i.book_id=j.book_id
       AND i.entry_id=j.id AND i.state='matched'))
) BEGIN SELECT RAISE(ABORT,'VISIT_PROTECTED'); END;

-- Both legs of a method change are in the same SQLite statement. If any
-- payment line is invalid the adjustment and both journal entries roll back.
CREATE TRIGGER visit_post AFTER INSERT ON visit_adjustments WHEN NEW.operation<>'defer' BEGIN
  INSERT INTO journal_entries(family_id,book_id,id,actor_id,effective_date,created_at,currency,amount_minor,kind,
    cash_account_id,category_account_id,note,idempotency_key,request_hash,payment_lines,cashier_grant_id,
    reversal_of_entry_id,reversal_reason)
    SELECT j.family_id,j.book_id,NEW.reversal_id,NEW.actor_id,j.effective_date,NEW.recorded_at,j.currency,j.amount_minor,
      'expense',j.cash_account_id,j.category_account_id,NEW.reason,NEW.reversal_id,NEW.fingerprint,
      j.payment_lines,j.cashier_grant_id,j.id,NEW.reason
    FROM journal_entries j WHERE j.family_id=NEW.family_id AND j.book_id=NEW.book_id AND j.id=NEW.entry_id;
  INSERT INTO journal_entries(family_id,book_id,id,actor_id,effective_date,created_at,currency,amount_minor,kind,
    cash_account_id,category_account_id,note,idempotency_key,request_hash,payment_lines,cashier_grant_id,attendance_record)
    SELECT j.family_id,j.book_id,NEW.replacement_id,NEW.actor_id,j.effective_date,NEW.recorded_at+1,j.currency,
      j.amount_minor,'income',j.cash_account_id,j.category_account_id,NEW.reason,NEW.replacement_id,NEW.fingerprint,
      NEW.new_lines,j.cashier_grant_id,1
    FROM journal_entries j WHERE NEW.operation='method' AND j.family_id=NEW.family_id AND j.book_id=NEW.book_id AND j.id=NEW.entry_id;
END;

-- Prepaid visits use an internal link. A cancellation by a manager frees the
-- entitlement, never the money, and preserves the old visit and cancellation.
ALTER TABLE free_visits ADD COLUMN prepaid_entry TEXT;
CREATE UNIQUE INDEX visit_one_redemption ON free_visits(family_id,book_id,prepaid_entry)
  WHERE prepaid_entry IS NOT NULL AND cancelled_at IS NULL;
CREATE TRIGGER visit_prepaid_keep BEFORE UPDATE OF prepaid_entry ON free_visits BEGIN SELECT RAISE(ABORT,'VISIT_HISTORY'); END;
CREATE TRIGGER visit_prepaid_check BEFORE INSERT ON free_visits WHEN NEW.prepaid_entry IS NOT NULL BEGIN
  SELECT RAISE(ABORT,'VISIT_PROTECTED') WHERE NOT EXISTS (
    SELECT 1 FROM visit_adjustments v JOIN journal_entries j
      ON j.family_id=v.family_id AND j.book_id=v.book_id AND j.id=v.entry_id
    WHERE v.family_id=NEW.family_id AND v.book_id=NEW.book_id AND v.entry_id=NEW.prepaid_entry
      AND v.reference=NEW.reference AND v.operation='defer' AND NEW.reason='prepaid'
      AND j.cash_account_id=NEW.account_id AND j.category_account_id=NEW.category_id AND j.effective_date<=NEW.effective_date);
END;

CREATE TRIGGER visit_keep_service BEFORE UPDATE OF archived_at ON ledger_accounts
WHEN NEW.archived_at IS NOT NULL AND OLD.kind IN ('cash','income') BEGIN
  SELECT RAISE(ABORT,'VISIT_PENDING') WHERE EXISTS (
    SELECT 1 FROM visit_adjustments v JOIN journal_entries j
      ON j.family_id=v.family_id AND j.book_id=v.book_id AND j.id=v.entry_id
    WHERE v.family_id=OLD.family_id AND v.book_id=OLD.book_id AND v.operation='defer'
      AND OLD.id IN (j.cash_account_id,j.category_account_id)
      AND NOT EXISTS (SELECT 1 FROM free_visits f WHERE f.family_id=v.family_id AND f.book_id=v.book_id
        AND f.prepaid_entry=v.entry_id AND f.cancelled_at IS NULL)
  );
END;
