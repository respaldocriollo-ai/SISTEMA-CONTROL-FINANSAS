-- A cash account identifies the professional, not the user taking payments.
CREATE TABLE fee_agreements(
 family_id TEXT NOT NULL, book_id TEXT NOT NULL, cash_id TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(revision>0), since TEXT NOT NULL,
 terms TEXT NOT NULL CHECK(json_valid(terms)), actor_id TEXT NOT NULL REFERENCES users(id),
 recorded_at INTEGER NOT NULL,
 PRIMARY KEY(family_id,book_id,cash_id,revision),
 FOREIGN KEY(family_id,book_id,cash_id) REFERENCES ledger_accounts(family_id,book_id,id)
) STRICT;
CREATE INDEX fee_terms_by_month ON fee_agreements(family_id,book_id,cash_id,since DESC,revision DESC);
CREATE TRIGGER fee_terms_immutable BEFORE UPDATE ON fee_agreements BEGIN SELECT RAISE(ABORT,'IMMUTABLE'); END;
CREATE TRIGGER fee_terms_permanent BEFORE DELETE ON fee_agreements BEGIN SELECT RAISE(ABORT,'IMMUTABLE'); END;
