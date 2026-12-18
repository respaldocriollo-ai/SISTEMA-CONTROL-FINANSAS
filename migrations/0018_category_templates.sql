ALTER TABLE ledger_accounts ADD COLUMN template_key TEXT;
CREATE UNIQUE INDEX ledger_accounts_template_key
  ON ledger_accounts(family_id, book_id, template_key)
  WHERE template_key IS NOT NULL;
