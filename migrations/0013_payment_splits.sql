ALTER TABLE journal_entries ADD COLUMN payment_lines TEXT
  CHECK (payment_lines IS NULL OR json_valid(payment_lines));

CREATE TABLE journal_payments (
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  entry_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL,
  account_id TEXT NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('cash','transfer','card','other','unspecified')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor BETWEEN 1 AND 1000000000000),
  PRIMARY KEY (family_id, book_id, entry_id, ordinal),
  FOREIGN KEY (family_id, book_id, entry_id) REFERENCES journal_entries(family_id, book_id, id),
  FOREIGN KEY (family_id, book_id, account_id) REFERENCES ledger_accounts(family_id, book_id, id)
) STRICT;

CREATE INDEX journal_payments_by_account ON journal_payments(family_id, book_id, account_id, entry_id);

INSERT INTO journal_payments
SELECT family_id, book_id, id, 0, cash_account_id, 'unspecified', amount_minor FROM journal_entries;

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

DROP VIEW journal_postings;
CREATE VIEW journal_postings AS
SELECT entry.family_id, entry.book_id, entry.id AS entry_id, payment.account_id, payment.amount_minor,
  CASE entry.kind WHEN 'income' THEN 'debit' ELSE 'credit' END AS side
FROM journal_entries entry JOIN journal_payments payment ON payment.family_id = entry.family_id
  AND payment.book_id = entry.book_id AND payment.entry_id = entry.id
UNION ALL
SELECT family_id, book_id, id, category_account_id, amount_minor,
  CASE kind WHEN 'income' THEN 'credit' ELSE 'debit' END
FROM journal_entries;
