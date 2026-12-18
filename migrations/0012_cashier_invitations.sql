ALTER TABLE invitations ADD COLUMN cashier_book_id TEXT;

CREATE TABLE invitation_accounts (
  invite_hash TEXT NOT NULL REFERENCES invitations(token_hash),
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  PRIMARY KEY (invite_hash, account_id),
  FOREIGN KEY (family_id, book_id, account_id) REFERENCES ledger_accounts(family_id, book_id, id)
) STRICT;

CREATE VIEW available_invitations AS
SELECT invite.* FROM invitations invite
JOIN family_memberships issuer ON issuer.family_id = invite.family_id AND issuer.user_id = invite.created_by
JOIN users ON users.id = invite.created_by
WHERE invite.consumed_at IS NULL AND invite.expires_at > unixepoch('subsec') * 1000
  AND issuer.role = 'owner' AND issuer.revoked_at IS NULL AND users.disabled_at IS NULL
  AND (invite.cashier_book_id IS NULL OR (
    EXISTS (SELECT 1 FROM books WHERE family_id = invite.family_id AND id = invite.cashier_book_id
      AND kind = 'project' AND archived_at IS NULL)
    AND EXISTS (SELECT 1 FROM invitation_accounts WHERE invite_hash = invite.token_hash)
    AND NOT EXISTS (
      SELECT 1 FROM invitation_accounts scope JOIN ledger_accounts account
        ON account.family_id = scope.family_id AND account.book_id = scope.book_id AND account.id = scope.account_id
      WHERE scope.invite_hash = invite.token_hash AND (scope.family_id <> invite.family_id
        OR scope.book_id <> invite.cashier_book_id OR account.archived_at IS NOT NULL)
    )
  ));
