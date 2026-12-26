-- Each change is a new revision. A null limit retires the previous allocation.
CREATE TABLE monthly_budgets (
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  month TEXT NOT NULL CHECK(length(month)=7 AND date(month||'-01','+0 days') IS (month||'-01')),
  category_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision >= 1),
  limit_minor INTEGER CHECK(limit_minor IS NULL OR limit_minor BETWEEN 1 AND 1000000000000),
  actor_id TEXT NOT NULL REFERENCES users(id),
  recorded_at INTEGER NOT NULL,
  PRIMARY KEY(family_id,book_id,month,category_id,revision),
  FOREIGN KEY(family_id,book_id,category_id) REFERENCES ledger_accounts(family_id,book_id,id)
) STRICT;
CREATE TRIGGER monthly_budgets_immutable BEFORE UPDATE ON monthly_budgets BEGIN
  SELECT RAISE(ABORT,'BUDGET_REVISION_IMMUTABLE');
END;
CREATE TRIGGER monthly_budgets_keep_history BEFORE DELETE ON monthly_budgets BEGIN
  SELECT RAISE(ABORT,'BUDGET_REVISION_IMMUTABLE');
END;
