-- The current plan is the latest revision per account. A null kind retires it.
-- Values are observations only. Money moves through journal_postings.
CREATE TABLE account_plans (
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision >= 1),
  kind TEXT CHECK(kind IN ('saving','investment')),
  name TEXT CHECK(length(trim(name)) BETWEEN 1 AND 100),
  target_minor INTEGER CHECK(target_minor BETWEEN 1 AND 1000000000000),
  due_date TEXT CHECK(due_date IS NULL OR date(due_date,'+0 days') IS due_date),
  value_minor INTEGER CHECK(value_minor BETWEEN 0 AND 1000000000000),
  valued_on TEXT CHECK(valued_on IS NULL OR date(valued_on,'+0 days') IS valued_on),
  actor_id TEXT NOT NULL REFERENCES users(id),
  recorded_at INTEGER NOT NULL,
  PRIMARY KEY(family_id,book_id,account_id,revision),
  FOREIGN KEY(family_id,book_id,account_id) REFERENCES ledger_accounts(family_id,book_id,id),
  CHECK((kind IS NULL AND name IS NULL AND target_minor IS NULL AND due_date IS NULL)
     OR (kind IS NOT NULL AND name IS NOT NULL AND target_minor IS NOT NULL)),
  CHECK((value_minor IS NULL AND valued_on IS NULL)
     OR (kind IS 'investment' AND value_minor IS NOT NULL AND valued_on IS NOT NULL))
) STRICT;
CREATE TRIGGER account_plans_immutable BEFORE UPDATE ON account_plans BEGIN
  SELECT RAISE(ABORT,'PLAN_REVISION_IMMUTABLE');
END;
CREATE TRIGGER account_plans_keep_history BEFORE DELETE ON account_plans BEGIN
  SELECT RAISE(ABORT,'PLAN_REVISION_IMMUTABLE');
END;
