-- Public administration IDs are unrelated to both invitation tokens and their digests.
ALTER TABLE invitations ADD COLUMN management_id TEXT;
ALTER TABLE invitations ADD COLUMN revoked_at INTEGER;
ALTER TABLE invitations ADD COLUMN revoked_by TEXT REFERENCES users(id);

UPDATE invitations SET management_id=lower(hex(randomblob(16)))
  WHERE consumed_at IS NULL AND expires_at>unixepoch('subsec')*1000;
CREATE UNIQUE INDEX team_invitation_management ON invitations(management_id);
CREATE INDEX team_invitation_pending ON invitations(family_id,created_at DESC,management_id DESC)
  WHERE consumed_at IS NULL AND revoked_at IS NULL;
-- Keep older writers compatible while the worker is rolling out.
CREATE TRIGGER team_invitation_assign_id AFTER INSERT ON invitations WHEN NEW.management_id IS NULL
BEGIN
  UPDATE invitations SET management_id=lower(hex(randomblob(16))) WHERE token_hash=NEW.token_hash;
END;
CREATE TRIGGER team_invitation_revocation BEFORE UPDATE ON invitations
WHEN OLD.revoked_at IS NOT NULL OR NEW.revoked_by IS NOT NULL OR NEW.revoked_at IS NOT NULL
BEGIN
  SELECT CASE WHEN OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL OR NEW.revoked_by IS NULL
    OR NEW.consumed_at IS NOT NULL OR OLD.consumed_at IS NOT NULL OR NEW.revoked_at<OLD.created_at
    OR NOT EXISTS (SELECT 1 FROM family_memberships m JOIN users u ON u.id=m.user_id
      WHERE m.family_id=OLD.family_id AND m.user_id=NEW.revoked_by AND u.disabled_at IS NULL
      AND m.revoked_at IS NULL AND (m.role='owner' OR (m.role='administrator' AND OLD.cashier_book_id IS NOT NULL)))
    THEN RAISE(ABORT,'INVALID_TEAM_REVOCATION') END;
END;
CREATE TRIGGER team_invitation_clear_pending AFTER UPDATE OF revoked_at ON invitations
WHEN NEW.revoked_at IS NOT NULL
BEGIN
  DELETE FROM enrollments WHERE invite_hash=NEW.token_hash;
END;
CREATE TRIGGER team_invitation_keep_audit BEFORE DELETE ON invitations WHEN OLD.revoked_at IS NOT NULL
BEGIN
  SELECT RAISE(ABORT,'IMMUTABLE_TEAM_REVOCATION');
END;

DROP VIEW available_invitations;
CREATE VIEW available_invitations AS
SELECT invite.* FROM invitations invite
JOIN family_memberships issuer ON issuer.family_id = invite.family_id AND issuer.user_id = invite.created_by
JOIN users ON users.id = invite.created_by
WHERE invite.revoked_at IS NULL AND invite.consumed_at IS NULL AND invite.expires_at > unixepoch('subsec') * 1000
  AND (issuer.role = 'owner' OR (issuer.role = 'administrator' AND invite.cashier_book_id IS NOT NULL))
  AND issuer.revoked_at IS NULL AND users.disabled_at IS NULL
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
