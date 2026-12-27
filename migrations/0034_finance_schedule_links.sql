-- A link adds attribution only. No second amount or balance is stored.
CREATE TABLE finance_schedule_links (
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  obligation_id TEXT NOT NULL,
  contract_id TEXT NOT NULL,
  PRIMARY KEY(family_id,book_id,obligation_id),
  FOREIGN KEY(family_id,book_id,obligation_id) REFERENCES obligations(family_id,book_id,id),
  FOREIGN KEY(family_id,book_id,contract_id) REFERENCES finance_contracts(family_id,book_id,id)
) STRICT;

CREATE INDEX schedule_by_contract ON finance_schedule_links(family_id,book_id,contract_id,obligation_id);

CREATE TRIGGER schedule_link_active BEFORE INSERT ON finance_schedule_links
WHEN NOT EXISTS (
  SELECT 1 FROM obligations o JOIN finance_contracts c
    ON c.family_id=o.family_id AND c.book_id=o.book_id AND c.id=NEW.contract_id
  JOIN books b ON b.family_id=c.family_id AND b.id=c.book_id AND b.currency=c.currency
  WHERE o.family_id=NEW.family_id AND o.book_id=NEW.book_id AND o.id=NEW.obligation_id
    AND o.due_date>=c.start_date AND o.counterparty=c.counterparty AND b.archived_at IS NULL
    AND ((o.kind='loan' AND c.kind=CASE o.direction WHEN 'payable' THEN 'borrowed' ELSE 'lent' END)
      OR (o.kind='card' AND c.kind='card' AND o.direction='payable'))
    AND NOT EXISTS (SELECT 1 FROM finance_contract_history h WHERE h.family_id=c.family_id
      AND h.book_id=c.book_id AND h.contract_id=c.id AND h.revision=2)
)
BEGIN SELECT RAISE(ABORT,'FINANCE_LINK_CONFLICT'); END;

CREATE TRIGGER finance_contract_open_schedule BEFORE INSERT ON finance_contract_history
WHEN NEW.action='archive' AND EXISTS (
  SELECT 1 FROM finance_schedule_links l
  WHERE l.family_id=NEW.family_id AND l.book_id=NEW.book_id AND l.contract_id=NEW.contract_id
  AND NOT EXISTS (SELECT 1 FROM obligation_events e
    WHERE e.family_id=l.family_id AND e.book_id=l.book_id AND e.obligation_id=l.obligation_id AND e.action='cancel')
)
BEGIN SELECT RAISE(ABORT,'FINANCE_OPEN_SCHEDULE'); END;

CREATE TRIGGER finance_link_no_update BEFORE UPDATE ON finance_schedule_links
BEGIN SELECT RAISE(ABORT,'IMMUTABLE_FINANCE_LINK'); END;
CREATE TRIGGER finance_link_no_delete BEFORE DELETE ON finance_schedule_links
BEGIN SELECT RAISE(ABORT,'IMMUTABLE_FINANCE_LINK'); END;
