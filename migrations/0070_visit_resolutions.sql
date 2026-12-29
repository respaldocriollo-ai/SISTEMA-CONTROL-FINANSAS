-- Close unused services explicitly. A later refund after a dismissal is
-- permitted, but never a second refund or a fulfillment after either event.
CREATE TABLE visit_resolutions (
  family_id TEXT NOT NULL, book_id TEXT NOT NULL, entry_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK(action IN ('discard','refund')),
  effective_date TEXT NOT NULL, recorded_at INTEGER NOT NULL, actor_id TEXT NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 3 AND 240),
  evidence TEXT NOT NULL, reversal_id TEXT, late INTEGER NOT NULL CHECK(late IN (0,1)),
  request_key TEXT NOT NULL, fingerprint TEXT NOT NULL,
  PRIMARY KEY(family_id,book_id,entry_id,action),
  UNIQUE(family_id,book_id,actor_id,request_key),
  FOREIGN KEY(family_id,book_id,entry_id) REFERENCES visit_adjustments(family_id,book_id,entry_id),
  CHECK((action='refund')=(reversal_id IS NOT NULL))
) STRICT;
CREATE INDEX visit_resolution_feed ON visit_resolutions(family_id,book_id,recorded_at DESC);
CREATE TRIGGER visit_resolution_keep BEFORE DELETE ON visit_resolutions BEGIN SELECT RAISE(ABORT,'VISIT_HISTORY'); END;
CREATE TRIGGER visit_resolution_immutable BEFORE UPDATE ON visit_resolutions BEGIN SELECT RAISE(ABORT,'VISIT_HISTORY'); END;
CREATE VIEW open_visit_tickets AS SELECT v.* FROM visit_adjustments v WHERE v.operation='defer'
  AND NOT EXISTS (SELECT 1 FROM visit_resolutions r WHERE r.family_id=v.family_id AND r.book_id=v.book_id AND r.entry_id=v.entry_id)
  AND NOT EXISTS (SELECT 1 FROM free_visits f WHERE f.family_id=v.family_id AND f.book_id=v.book_id
    AND f.prepaid_entry=v.entry_id AND f.cancelled_at IS NULL);

CREATE TRIGGER visit_resolution_guard BEFORE INSERT ON visit_resolutions BEGIN
  SELECT RAISE(ABORT,'VISIT_PROTECTED') WHERE NOT EXISTS (
    SELECT 1 FROM visit_adjustments v JOIN journal_entries j ON j.family_id=v.family_id AND j.book_id=v.book_id AND j.id=v.entry_id
    WHERE v.family_id=NEW.family_id AND v.book_id=NEW.book_id AND v.entry_id=NEW.entry_id AND v.operation='defer'
    AND j.effective_date<=NEW.effective_date
    AND NOT EXISTS (SELECT 1 FROM free_visits f WHERE f.family_id=v.family_id AND f.book_id=v.book_id
      AND f.prepaid_entry=v.entry_id AND f.cancelled_at IS NULL)
    AND NOT EXISTS (SELECT 1 FROM visit_resolutions r WHERE r.family_id=v.family_id AND r.book_id=v.book_id
      AND r.entry_id=v.entry_id AND (r.action='refund' OR r.effective_date>NEW.effective_date))
    AND EXISTS (SELECT 1 FROM family_memberships m WHERE m.family_id=v.family_id AND m.user_id=NEW.actor_id
      AND m.revoked_at IS NULL AND m.role IN ('owner','administrator'))
  );
END;

CREATE TRIGGER visit_resolution_no_reuse BEFORE INSERT ON free_visits WHEN NEW.prepaid_entry IS NOT NULL BEGIN
  SELECT RAISE(ABORT,'VISIT_PROTECTED') WHERE EXISTS (
    SELECT 1 FROM visit_resolutions r WHERE r.family_id=NEW.family_id AND r.book_id=NEW.book_id AND r.entry_id=NEW.prepaid_entry
  );
END;

DROP TRIGGER visit_keep_service;
CREATE TRIGGER visit_keep_service BEFORE UPDATE OF archived_at ON ledger_accounts
WHEN NEW.archived_at IS NOT NULL AND OLD.kind IN ('cash','income') BEGIN
  SELECT RAISE(ABORT,'VISIT_PENDING') WHERE EXISTS (
    SELECT 1 FROM open_visit_tickets v JOIN journal_entries j
      ON j.family_id=v.family_id AND j.book_id=v.book_id AND j.id=v.entry_id
    WHERE v.family_id=OLD.family_id AND v.book_id=OLD.book_id AND OLD.id IN (j.cash_account_id,j.category_account_id)
  );
END;

-- Never allow an arbitrary journal reversal to bypass the refund workflow.
DROP TRIGGER visit_protected;
CREATE TRIGGER visit_protected BEFORE INSERT ON journal_entries
WHEN NEW.reversal_of_entry_id IS NOT NULL AND EXISTS (
  SELECT 1 FROM journal_entries j WHERE j.family_id=NEW.family_id AND j.book_id=NEW.book_id
    AND j.id=NEW.reversal_of_entry_id AND j.attendance_record=1
    AND (EXISTS (SELECT 1 FROM visit_adjustments v WHERE v.family_id=j.family_id AND v.book_id=j.book_id
       AND v.entry_id=j.id AND v.operation='defer')
      OR EXISTS (SELECT 1 FROM invoice_match_current i WHERE i.family_id=j.family_id AND i.book_id=j.book_id
       AND i.entry_id=j.id AND i.state='matched'))
    AND NOT EXISTS (SELECT 1 FROM visit_resolutions r WHERE r.family_id=j.family_id AND r.book_id=j.book_id
      AND r.entry_id=j.id AND r.action='refund' AND r.reversal_id=NEW.id AND r.actor_id=NEW.actor_id
      AND r.effective_date=NEW.effective_date)
) BEGIN SELECT RAISE(ABORT,'VISIT_PROTECTED'); END;

CREATE TRIGGER visit_resolution_refund AFTER INSERT ON visit_resolutions WHEN NEW.action='refund' BEGIN
  INSERT INTO journal_entries(family_id,book_id,id,actor_id,effective_date,created_at,currency,amount_minor,kind,
    cash_account_id,category_account_id,note,late_reason,idempotency_key,request_hash,payment_lines,
    reversal_of_entry_id,reversal_reason)
    SELECT j.family_id,j.book_id,NEW.reversal_id,NEW.actor_id,NEW.effective_date,NEW.recorded_at,j.currency,j.amount_minor,
      'expense',j.cash_account_id,j.category_account_id,NEW.reason,CASE WHEN NEW.late=1 THEN NEW.reason END,
      NEW.reversal_id,NEW.fingerprint,j.payment_lines,j.id,NEW.reason
    FROM journal_entries j WHERE j.family_id=NEW.family_id AND j.book_id=NEW.book_id AND j.id=NEW.entry_id;
END;
