-- Approved items and disbursements are immutable. Drafts never post to the journal.
CREATE TABLE fee_events(
  family_id TEXT NOT NULL, book_id TEXT NOT NULL, cash_id TEXT NOT NULL,
  id TEXT NOT NULL, actor_id TEXT NOT NULL REFERENCES users(id), created_at INTEGER NOT NULL,
  action TEXT NOT NULL CHECK(action IN ('draft','review','approve','advance','pay','link')),
  from_day TEXT NOT NULL, to_day TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>=0),
  payload TEXT NOT NULL CHECK(json_valid(payload)), fingerprint TEXT NOT NULL,
  payment_id TEXT, payment_category TEXT, method TEXT, note TEXT NOT NULL,
  PRIMARY KEY(family_id,book_id,id),
  UNIQUE(family_id,book_id,payment_id),
  FOREIGN KEY(family_id,book_id,cash_id) REFERENCES ledger_accounts(family_id,book_id,id)
) STRICT;
CREATE INDEX fee_event_history ON fee_events(family_id,book_id,cash_id,created_at DESC);
CREATE TABLE fee_items(
  family_id TEXT NOT NULL,book_id TEXT NOT NULL,cash_id TEXT NOT NULL,
  entry_id TEXT NOT NULL,event_id TEXT NOT NULL,day TEXT NOT NULL,earned INTEGER NOT NULL,
  PRIMARY KEY(family_id,book_id,entry_id),
  FOREIGN KEY(family_id,book_id,entry_id) REFERENCES journal_entries(family_id,book_id,id),
  FOREIGN KEY(family_id,book_id,event_id) REFERENCES fee_events(family_id,book_id,id)
) STRICT;
CREATE INDEX fee_items_cash ON fee_items(family_id,book_id,cash_id,day);
CREATE TABLE fee_cost_links(
  family_id TEXT NOT NULL,book_id TEXT NOT NULL,event_id TEXT NOT NULL,
  source_id TEXT NOT NULL,amount INTEGER NOT NULL CHECK(amount>0),
  FOREIGN KEY(family_id,book_id,event_id) REFERENCES fee_events(family_id,book_id,id),
  FOREIGN KEY(family_id,book_id,source_id) REFERENCES journal_entries(family_id,book_id,id)
) STRICT;
CREATE INDEX fee_cost_source ON fee_cost_links(family_id,book_id,source_id);
CREATE VIEW fee_active_items AS
 SELECT i.family_id,i.book_id,i.cash_id,i.entry_id,i.event_id,coalesce(f.effective_date,i.day) day,i.earned
 FROM fee_items i LEFT JOIN visit_adjustments v ON v.family_id=i.family_id AND v.book_id=i.book_id
   AND v.entry_id=i.entry_id AND v.operation='defer'
 LEFT JOIN free_visits f ON f.family_id=i.family_id AND f.book_id=i.book_id AND f.prepaid_entry=i.entry_id AND f.cancelled_at IS NULL
 WHERE (v.entry_id IS NULL OR f.id IS NOT NULL) AND NOT EXISTS(SELECT 1 FROM journal_entries r
 WHERE r.family_id=i.family_id AND r.book_id=i.book_id AND r.reversal_of_entry_id=i.entry_id);
CREATE VIEW fee_active_payments AS
 SELECT e.* FROM fee_events e WHERE e.payment_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM journal_entries r
 WHERE r.family_id=e.family_id AND r.book_id=e.book_id AND r.reversal_of_entry_id=e.payment_id);

CREATE TRIGGER fee_event_guard BEFORE INSERT ON fee_events BEGIN
 SELECT RAISE(ABORT,'FEE_CONFLICT') WHERE NOT EXISTS (
  SELECT 1 FROM family_memberships m JOIN books b ON b.family_id=m.family_id
  JOIN ledger_accounts a ON a.family_id=b.family_id AND a.book_id=b.id
  WHERE b.family_id=NEW.family_id AND b.id=NEW.book_id AND b.kind='project' AND b.archived_at IS NULL
   AND a.id=NEW.cash_id AND a.archived_at IS NULL AND a.kind='cash'
   AND m.user_id=NEW.actor_id AND m.role IN ('owner','administrator') AND m.revoked_at IS NULL
 );
 SELECT RAISE(ABORT,'FEE_CONFLICT') WHERE NEW.action='pay' AND NEW.amount>
   (SELECT coalesce(sum(earned),0) FROM fee_active_items WHERE family_id=NEW.family_id AND book_id=NEW.book_id AND cash_id=NEW.cash_id)-
   (SELECT coalesce(sum(amount),0) FROM fee_active_payments WHERE family_id=NEW.family_id AND book_id=NEW.book_id AND cash_id=NEW.cash_id);
 SELECT RAISE(ABORT,'FEE_CONFLICT') WHERE NEW.action IN ('advance','pay') AND (
   EXISTS(SELECT 1 FROM cash_closures WHERE family_id=NEW.family_id AND book_id=NEW.book_id AND effective_date=NEW.to_day)
   OR EXISTS(SELECT 1 FROM cash_account_closures WHERE family_id=NEW.family_id AND book_id=NEW.book_id AND account_id=NEW.cash_id AND effective_date=NEW.to_day)
   OR EXISTS(SELECT 1 FROM reception_events WHERE family_id=NEW.family_id AND book_id=NEW.book_id AND action='close'
     AND effective_date=NEW.to_day AND NEW.cash_id IN (SELECT value FROM json_each(accounts)))
 );
 SELECT RAISE(ABORT,'FEE_CONFLICT') WHERE NEW.action='link' AND (
  NOT EXISTS(SELECT 1 FROM journal_entries j WHERE j.family_id=NEW.family_id AND j.book_id=NEW.book_id
   AND j.id=NEW.payment_id AND j.kind='expense' AND j.reversal_of_entry_id IS NULL AND j.cash_account_id=NEW.cash_id
   AND j.category_account_id=NEW.payment_category AND j.effective_date=NEW.to_day AND j.amount_minor=NEW.amount)
  OR EXISTS(SELECT 1 FROM journal_entries WHERE family_id=NEW.family_id AND book_id=NEW.book_id AND reversal_of_entry_id=NEW.payment_id)
  OR EXISTS(SELECT 1 FROM fee_cost_links WHERE family_id=NEW.family_id AND book_id=NEW.book_id AND source_id=NEW.payment_id)
 );
END;
CREATE TRIGGER fee_disburse AFTER INSERT ON fee_events WHEN NEW.action IN ('pay','advance') BEGIN
 INSERT INTO journal_entries(family_id,book_id,id,actor_id,effective_date,created_at,currency,amount_minor,kind,
   cash_account_id,category_account_id,note,late_reason,idempotency_key,request_hash,payment_lines)
 SELECT NEW.family_id,NEW.book_id,NEW.payment_id,NEW.actor_id,NEW.to_day,NEW.created_at,b.currency,NEW.amount,'expense',
  NEW.cash_id,NEW.payment_category,NEW.note,json_extract(NEW.payload,'$.late'),NEW.payment_id,NEW.fingerprint,
  json_array(json_object('method',NEW.method,'accountId',NEW.cash_id,'amountMinor',NEW.amount))
 FROM books b WHERE b.family_id=NEW.family_id AND b.id=NEW.book_id;
END;
CREATE TRIGGER fee_item_guard BEFORE INSERT ON fee_items BEGIN
 SELECT RAISE(ABORT,'FEE_CONFLICT') WHERE EXISTS(
   SELECT 1 FROM journal_entries WHERE family_id=NEW.family_id AND book_id=NEW.book_id AND reversal_of_entry_id=NEW.entry_id)
  OR EXISTS(SELECT 1 FROM visit_adjustments v WHERE v.family_id=NEW.family_id AND v.book_id=NEW.book_id
    AND v.entry_id=NEW.entry_id AND v.operation='defer' AND NOT EXISTS(SELECT 1 FROM free_visits f WHERE
      f.family_id=v.family_id AND f.book_id=v.book_id AND f.prepaid_entry=v.entry_id AND f.cancelled_at IS NULL AND f.effective_date=NEW.day));
END;
CREATE TRIGGER fee_cost_guard BEFORE INSERT ON fee_cost_links BEGIN
 SELECT RAISE(ABORT,'FEE_COST') WHERE NOT EXISTS(
  SELECT 1 FROM journal_entries j WHERE j.family_id=NEW.family_id AND j.book_id=NEW.book_id AND j.id=NEW.source_id
   AND j.kind='expense' AND j.reversal_of_entry_id IS NULL
   AND NOT EXISTS(SELECT 1 FROM journal_entries r WHERE r.family_id=j.family_id AND r.book_id=j.book_id AND r.reversal_of_entry_id=j.id)
   AND NOT EXISTS(SELECT 1 FROM fee_events e WHERE e.family_id=j.family_id AND e.book_id=j.book_id AND e.payment_id=j.id)
   AND EXISTS(SELECT 1 FROM fee_events e WHERE e.family_id=NEW.family_id AND e.book_id=NEW.book_id
     AND e.id=NEW.event_id AND j.effective_date BETWEEN e.from_day AND e.to_day
     AND NOT EXISTS(SELECT 1 FROM fee_agreements a WHERE a.family_id=e.family_id AND a.book_id=e.book_id
       AND a.cash_id=e.cash_id AND json_extract(a.terms,'$.payment')=j.category_account_id
       AND a.revision=(SELECT max(b.revision) FROM fee_agreements b WHERE b.family_id=a.family_id AND b.book_id=a.book_id
         AND b.cash_id=a.cash_id AND b.since=a.since)))
   AND j.amount_minor>=NEW.amount+(SELECT coalesce(sum(amount),0) FROM fee_cost_links
     WHERE family_id=NEW.family_id AND book_id=NEW.book_id AND source_id=NEW.source_id)
 );
END;
CREATE TRIGGER fee_post_items AFTER INSERT ON fee_events WHEN NEW.action='approve' BEGIN
 INSERT INTO fee_items SELECT NEW.family_id,NEW.book_id,NEW.cash_id,json_extract(value,'$.id'),NEW.id,
   json_extract(value,'$.day'),CAST(json_extract(value,'$.fee') AS INTEGER) FROM json_each(NEW.payload,'$.items');
 INSERT INTO fee_cost_links SELECT NEW.family_id,NEW.book_id,NEW.id,json_extract(c.value,'$.source'),
   CAST(json_extract(c.value,'$.amount') AS INTEGER)
   FROM json_each(NEW.payload,'$.items') i,json_each(i.value,'$.costs') c WHERE json_extract(c.value,'$.source') IS NOT NULL;
END;
CREATE TRIGGER fee_event_keep BEFORE DELETE ON fee_events BEGIN SELECT RAISE(ABORT,'IMMUTABLE'); END;
CREATE TRIGGER fee_event_fixed BEFORE UPDATE ON fee_events BEGIN SELECT RAISE(ABORT,'IMMUTABLE'); END;

-- Apply active payments oldest approval first, including any advance credit.
-- Derive allocations so a journal reversal automatically updates the balance.
CREATE VIEW fee_approval_ranges AS
WITH totals AS (
  SELECT e.family_id,e.book_id,e.cash_id,e.id,e.rowid seq,coalesce(sum(i.earned),0) amount
    FROM fee_events e LEFT JOIN fee_active_items i ON i.family_id=e.family_id AND i.book_id=e.book_id AND i.event_id=e.id
    WHERE e.action='approve' GROUP BY e.rowid
)
SELECT *,sum(amount) OVER (PARTITION BY family_id,book_id,cash_id ORDER BY seq) finish FROM totals;

CREATE VIEW fee_payment_ranges AS
SELECT e.family_id,e.book_id,e.cash_id,e.to_day day,e.method,e.id,e.payment_id,e.amount,e.action,
 sum(e.amount) OVER(PARTITION BY e.family_id,e.book_id,e.cash_id ORDER BY e.rowid) finish
 FROM fee_events e WHERE e.payment_id IS NOT NULL AND NOT EXISTS(
 SELECT 1 FROM journal_entries r WHERE r.family_id=e.family_id AND r.book_id=e.book_id AND r.reversal_of_entry_id=e.payment_id);

CREATE INDEX fee_items_by_event ON fee_items(family_id,book_id,event_id);
