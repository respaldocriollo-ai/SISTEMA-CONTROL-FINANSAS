CREATE TRIGGER book_currency_immutable
BEFORE UPDATE OF currency ON books
WHEN NEW.currency <> OLD.currency
BEGIN
  SELECT RAISE(ABORT, 'BOOK_CURRENCY_IMMUTABLE');
END;

CREATE TRIGGER journal_entry_book_currency
BEFORE INSERT ON journal_entries
WHEN EXISTS (
  SELECT 1 FROM books
  WHERE family_id = NEW.family_id AND id = NEW.book_id
    AND currency <> NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'CURRENCY_MISMATCH');
END;

CREATE TRIGGER journal_entry_updated_book_currency
BEFORE UPDATE OF family_id, book_id, currency ON journal_entries
WHEN EXISTS (
  SELECT 1 FROM books
  WHERE family_id = NEW.family_id AND id = NEW.book_id
    AND currency <> NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'CURRENCY_MISMATCH');
END;
