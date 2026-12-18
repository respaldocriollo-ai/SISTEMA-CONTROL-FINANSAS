DROP VIEW journal_postings;
DROP TRIGGER populate_journal_payments;
DROP INDEX journal_payments_by_account;
ALTER TABLE journal_payments RENAME TO journal_payments_legacy;

CREATE TABLE journal_payments (
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  entry_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL,
  account_id TEXT NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('cash','transfer','card','deposit','credit_card','debit_card','other','unspecified')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor BETWEEN 1 AND 1000000000000),
  PRIMARY KEY (family_id, book_id, entry_id, ordinal),
  FOREIGN KEY (family_id, book_id, entry_id) REFERENCES journal_entries(family_id, book_id, id),
  FOREIGN KEY (family_id, book_id, account_id) REFERENCES ledger_accounts(family_id, book_id, id)
) STRICT;

INSERT INTO journal_payments SELECT * FROM journal_payments_legacy;
DROP TABLE journal_payments_legacy;
CREATE INDEX journal_payments_by_account ON journal_payments(family_id, book_id, account_id, entry_id);

CREATE TRIGGER populate_journal_payments AFTER INSERT ON journal_entries
BEGIN
  INSERT INTO journal_payments
  SELECT NEW.family_id, NEW.book_id, NEW.id, line.key,
    json_extract(line.value, '$.accountId'), json_extract(line.value, '$.method'),
    json_extract(line.value, '$.amountMinor')
  FROM json_each(NEW.payment_lines) line;
  INSERT INTO journal_payments
  SELECT NEW.family_id, NEW.book_id, NEW.id, 0, NEW.cash_account_id, 'unspecified', NEW.amount_minor
  WHERE NEW.payment_lines IS NULL;
  SELECT CASE WHEN
    (SELECT COALESCE(SUM(amount_minor),0) FROM journal_payments
     WHERE family_id = NEW.family_id AND book_id = NEW.book_id AND entry_id = NEW.id) <> NEW.amount_minor
    THEN RAISE(ABORT, 'PAYMENT_TOTAL_MISMATCH') END;
END;

CREATE VIEW journal_postings AS
SELECT entry.family_id, entry.book_id, entry.id AS entry_id, payment.account_id, payment.amount_minor,
  CASE entry.kind WHEN 'income' THEN 'debit' ELSE 'credit' END AS side,
  entry.effective_date, entry.created_at, 'entry' AS source_kind
FROM journal_entries entry JOIN journal_payments payment ON payment.family_id = entry.family_id
  AND payment.book_id = entry.book_id AND payment.entry_id = entry.id
UNION ALL
SELECT family_id, book_id, id, category_account_id, amount_minor,
  CASE kind WHEN 'income' THEN 'credit' ELSE 'debit' END,
  effective_date, created_at, 'entry'
FROM journal_entries
UNION ALL
SELECT family_id, book_id, id, from_account_id, amount_minor, 'credit', effective_date, created_at, 'transfer'
FROM journal_transfers
UNION ALL
SELECT family_id, book_id, id, to_account_id, amount_minor, 'debit', effective_date, created_at, 'transfer'
FROM journal_transfers;

ALTER TABLE cash_closures ADD COLUMN deposit_net_minor INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cash_closures ADD COLUMN credit_card_net_minor INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cash_closures ADD COLUMN debit_card_net_minor INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cashier_shift_closures ADD COLUMN deposit_net_minor INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cashier_shift_closures ADD COLUMN credit_card_net_minor INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cashier_shift_closures ADD COLUMN debit_card_net_minor INTEGER NOT NULL DEFAULT 0;
