-- Physical cash held for a customer is not revenue. Applying credit offsets the
-- nominal cash leg of a later service. Refunds do not create an expense.
CREATE TABLE change_events (
  family_id TEXT NOT NULL, book_id TEXT NOT NULL, account_id TEXT NOT NULL,
  id TEXT NOT NULL, effective_date TEXT NOT NULL, reference TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('hold','apply','refund','undo')),
  delta_minor INTEGER NOT NULL CHECK(delta_minor<>0 AND abs(delta_minor)<=1000000000000),
  entry_id TEXT, actor_id TEXT NOT NULL REFERENCES users(id), grant_id TEXT, created_at INTEGER NOT NULL,
  PRIMARY KEY(family_id,book_id,id),
  UNIQUE(family_id,book_id,entry_id),
  FOREIGN KEY(family_id,book_id,account_id) REFERENCES ledger_accounts(family_id,book_id,id),
  FOREIGN KEY(family_id,book_id,entry_id) REFERENCES journal_entries(family_id,book_id,id),
  CHECK((kind='refund')=(entry_id IS NULL))
) STRICT;
CREATE INDEX change_day ON change_events(family_id,book_id,effective_date,account_id);
CREATE INDEX change_balance ON change_events(family_id,book_id,account_id,reference,effective_date);
CREATE UNIQUE INDEX change_ticket ON change_events(family_id,book_id,account_id,reference) WHERE kind='hold';
CREATE TRIGGER change_events_validate BEFORE INSERT ON change_events BEGIN
  SELECT RAISE(ABORT,'CHANGE_CONFLICT') WHERE NEW.kind='hold' AND NEW.delta_minor<=0;
  SELECT RAISE(ABORT,'CHANGE_CONFLICT') WHERE NEW.kind IN ('apply','refund') AND NEW.delta_minor>=0;
  SELECT RAISE(ABORT,'CHANGE_CONFLICT') WHERE NEW.kind<>'hold' AND
    (NOT EXISTS(SELECT 1 FROM change_events WHERE family_id=NEW.family_id AND book_id=NEW.book_id
      AND account_id=NEW.account_id AND reference=NEW.reference AND kind='hold' AND effective_date<=NEW.effective_date)
    OR EXISTS (
      SELECT 1 FROM (
        SELECT SUM(amount) OVER (ORDER BY day) AS balance FROM (
          SELECT effective_date day,delta_minor amount FROM change_events
          WHERE family_id=NEW.family_id AND book_id=NEW.book_id
            AND account_id=NEW.account_id AND reference=NEW.reference
          UNION ALL SELECT NEW.effective_date,NEW.delta_minor
        )
      ) WHERE balance<0
    ));
END;
-- Keep outstanding tickets accessible until their owner has received the money.
CREATE TRIGGER change_keep_drawer BEFORE UPDATE OF archived_at ON ledger_accounts
WHEN NEW.archived_at IS NOT NULL AND OLD.kind='cash' BEGIN
  SELECT RAISE(ABORT,'CHANGE_STILL_OWED') WHERE EXISTS(
    SELECT 1 FROM change_events WHERE family_id=OLD.family_id AND book_id=OLD.book_id
      AND account_id=OLD.id GROUP BY reference HAVING SUM(delta_minor)>0
  );
END;
CREATE TRIGGER change_events_keep BEFORE DELETE ON change_events BEGIN
  SELECT RAISE(ABORT,'CHANGE_HISTORY');
END;
CREATE TRIGGER change_events_lock BEFORE UPDATE ON change_events BEGIN
  SELECT RAISE(ABORT,'CHANGE_HISTORY');
END;
CREATE TRIGGER change_events_reverse AFTER INSERT ON journal_entries WHEN NEW.reversal_of_entry_id IS NOT NULL BEGIN
  SELECT RAISE(ABORT,'CHANGE_CONFLICT') WHERE EXISTS(
    SELECT 1 FROM change_events WHERE family_id=NEW.family_id AND book_id=NEW.book_id
      AND entry_id=NEW.reversal_of_entry_id AND effective_date>NEW.effective_date
  );
  INSERT INTO change_events
  SELECT family_id,book_id,account_id,NEW.id,NEW.effective_date,reference,'undo',-delta_minor,
    NEW.id,NEW.actor_id,NEW.cashier_grant_id,NEW.created_at
  FROM change_events WHERE family_id=NEW.family_id AND book_id=NEW.book_id AND entry_id=NEW.reversal_of_entry_id;
END;
DROP VIEW book_postings_v2;
CREATE VIEW book_postings_v2 AS
-- D1 limits compound SELECTs to five terms. Keep the five existing legs
-- separate from the two change legs and allow filters to reach their indexes.
WITH original_postings AS NOT MATERIALIZED (
SELECT e.family_id,e.book_id,'entry' AS source_kind,e.id AS source_id,p.ordinal,
  'ledger:'||p.account_id AS account_id,'cash' AS account_kind,p.amount_minor,
  CASE e.kind WHEN 'income' THEN 'debit' ELSE 'credit' END AS side,
  e.effective_date,e.created_at,e.currency,p.method
FROM journal_entries e JOIN journal_payments p ON p.family_id=e.family_id AND p.book_id=e.book_id AND p.entry_id=e.id
UNION ALL
SELECT e.family_id,e.book_id,'entry',e.id,-1,'ledger:'||e.category_account_id,a.kind,e.amount_minor,
  CASE e.kind WHEN 'income' THEN 'credit' ELSE 'debit' END,e.effective_date,e.created_at,e.currency,NULL
FROM journal_entries e JOIN ledger_accounts a ON a.family_id=e.family_id AND a.book_id=e.book_id AND a.id=e.category_account_id
UNION ALL
SELECT family_id,book_id,'transfer',id,0,'ledger:'||from_account_id,'cash',amount_minor,'credit',
  effective_date,created_at,currency,'transfer' FROM journal_transfers
UNION ALL
SELECT family_id,book_id,'transfer',id,1,'ledger:'||to_account_id,'cash',amount_minor,'debit',
  effective_date,created_at,currency,'transfer' FROM journal_transfers
UNION ALL
SELECT p.family_id,p.book_id,'finance',p.event_id,p.ordinal,
  CASE WHEN e.operation='opening' AND p.ordinal=0 THEN 'equity:opening'
    ELSE COALESCE('ledger:'||p.account_id,'contract:'||p.contract_id) END,
  CASE WHEN e.operation='opening' AND p.ordinal=0 THEN 'equity'
    ELSE COALESCE(a.kind,CASE c.kind WHEN 'lent' THEN 'asset' ELSE 'liability' END) END,p.amount_minor,p.side,
  e.effective_date,e.recorded_at,e.currency,CASE WHEN a.kind='cash' THEN e.method END
FROM finance_postings p JOIN finance_events e ON e.family_id=p.family_id AND e.book_id=p.book_id AND e.id=p.event_id
LEFT JOIN ledger_accounts a ON a.family_id=p.family_id AND a.book_id=p.book_id AND a.id=p.account_id
LEFT JOIN finance_contracts c ON c.family_id=p.family_id AND c.book_id=p.book_id AND c.id=p.contract_id
)
SELECT * FROM original_postings
UNION ALL
SELECT x.family_id,x.book_id,'change',x.id,0,'ledger:'||x.account_id,'cash',abs(x.delta_minor),
  CASE WHEN x.delta_minor>0 THEN 'debit' ELSE 'credit' END,x.effective_date,x.created_at,b.currency,'cash'
FROM change_events x JOIN books b ON b.family_id=x.family_id AND b.id=x.book_id
UNION ALL
SELECT x.family_id,x.book_id,'change',x.id,1,'liability:change','liability',abs(x.delta_minor),
  CASE WHEN x.delta_minor>0 THEN 'credit' ELSE 'debit' END,x.effective_date,x.created_at,b.currency,NULL
FROM change_events x JOIN books b ON b.family_id=x.family_id AND b.id=x.book_id;
