-- A lookup by original id cannot efficiently find all reversals made in a period.
-- Keep ordinary postings out of the index and preserve the one-reversal constraint.
CREATE INDEX journal_reversals_by_date
  ON journal_entries(family_id,book_id,effective_date,created_at,id,reversal_of_entry_id)
  WHERE reversal_of_entry_id IS NOT NULL;
