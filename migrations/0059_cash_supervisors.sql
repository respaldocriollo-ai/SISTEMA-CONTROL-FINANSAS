-- Dedicated accounts only. No supervisor is a member of the family or an
-- operational cashier, even if their last assignment has been withdrawn.
CREATE TABLE supervisor_grants (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  granted_by TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  account_ids TEXT NOT NULL CHECK(json_valid(account_ids) AND json_type(account_ids)='array'
    AND json_array_length(account_ids) BETWEEN 1 AND 20),
  revoked_at INTEGER,
  revoked_by TEXT REFERENCES users(id),
  replaces TEXT UNIQUE REFERENCES supervisor_grants(id),
  FOREIGN KEY (family_id,book_id) REFERENCES books(family_id,id),
  CHECK ((revoked_at IS NULL)=(revoked_by IS NULL))
) STRICT;
CREATE UNIQUE INDEX supervisor_live_grant ON supervisor_grants(family_id,book_id,user_id) WHERE revoked_at IS NULL;
CREATE INDEX supervisor_list ON supervisor_grants(family_id,book_id,id) WHERE revoked_at IS NULL;
CREATE INDEX supervisor_identity ON supervisor_grants(user_id,family_id);

-- The same view gates discovery, queries and exports. Match composite keys
-- even if account identifiers recur in other households or projects.
CREATE VIEW active_supervisor_accounts AS
SELECT g.family_id,g.book_id,g.user_id,a.id AS account_id,g.id AS grant_id
FROM supervisor_grants g
JOIN users u ON u.id=g.user_id AND u.disabled_at IS NULL
JOIN books b ON b.id=g.book_id AND b.family_id=g.family_id AND b.archived_at IS NULL AND b.kind='project'
JOIN json_each(g.account_ids) scope
JOIN ledger_accounts a ON a.family_id=g.family_id AND a.book_id=g.book_id AND a.id=scope.value
  AND a.kind='cash' AND a.archived_at IS NULL
WHERE g.revoked_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM platform_archives p WHERE p.family_id=g.family_id);

CREATE TRIGGER supervisor_issue BEFORE INSERT ON supervisor_grants BEGIN
  SELECT CASE WHEN NEW.revoked_at IS NOT NULL
    OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.user_id AND disabled_at IS NULL)
    OR EXISTS(SELECT 1 FROM supervisor_grants WHERE user_id=NEW.user_id AND family_id<>NEW.family_id)
    OR EXISTS(SELECT 1 FROM family_memberships WHERE user_id=NEW.user_id)
    OR EXISTS(SELECT 1 FROM cashier_grants WHERE user_id=NEW.user_id)
    OR NOT EXISTS(SELECT 1 FROM family_memberships m JOIN users u ON u.id=m.user_id
      JOIN books b ON b.family_id=m.family_id AND b.id=NEW.book_id AND b.kind='project' AND b.archived_at IS NULL
      WHERE m.family_id=NEW.family_id AND m.user_id=NEW.granted_by AND m.role='owner'
        AND m.revoked_at IS NULL AND u.disabled_at IS NULL
        AND NOT EXISTS(SELECT 1 FROM platform_archives WHERE family_id=m.family_id))
    OR (SELECT count(DISTINCT a.id) FROM json_each(NEW.account_ids) j JOIN ledger_accounts a
          ON a.family_id=NEW.family_id AND a.book_id=NEW.book_id AND a.id=j.value
          AND j.type='text' AND a.kind='cash' AND a.archived_at IS NULL)<>json_array_length(NEW.account_ids)
    THEN RAISE(ABORT,'SUPERVISOR_SCOPE_INVALID') END;
  -- Compare-and-swap. Validation and withdrawal roll back together on error.
  UPDATE supervisor_grants SET revoked_at=NEW.created_at, revoked_by=NEW.granted_by
    WHERE id=NEW.replaces AND user_id=NEW.user_id AND family_id=NEW.family_id AND book_id=NEW.book_id
    AND revoked_at IS NULL AND account_ids<>NEW.account_ids;
  SELECT CASE WHEN NEW.replaces IS NOT NULL AND changes()<>1
    THEN RAISE(ABORT,'SUPERVISOR_GRANT_CHANGED') END;
END;

CREATE TRIGGER supervisor_history BEFORE UPDATE ON supervisor_grants
WHEN OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL OR NEW.revoked_at<OLD.created_at
  OR NEW.id<>OLD.id OR NEW.user_id<>OLD.user_id OR NEW.family_id<>OLD.family_id OR NEW.book_id<>OLD.book_id
  OR NEW.created_at<>OLD.created_at OR NEW.granted_by<>OLD.granted_by OR NEW.account_ids<>OLD.account_ids
  OR NEW.replaces IS NOT OLD.replaces
  OR NOT EXISTS(SELECT 1 FROM family_memberships m JOIN users u ON u.id=m.user_id
    WHERE m.family_id=OLD.family_id AND m.user_id=NEW.revoked_by AND m.role='owner'
      AND m.revoked_at IS NULL AND u.disabled_at IS NULL)
BEGIN SELECT RAISE(ABORT,'SUPERVISOR_GRANT_CHANGED'); END;
CREATE TRIGGER supervisor_keep_history BEFORE DELETE ON supervisor_grants
BEGIN SELECT RAISE(ABORT,'IMMUTABLE_SUPERVISOR_HISTORY'); END;
CREATE TRIGGER supervisor_no_cashier BEFORE INSERT ON cashier_grants
WHEN EXISTS(SELECT 1 FROM supervisor_grants WHERE user_id=NEW.user_id)
BEGIN SELECT RAISE(ABORT,'SUPERVISOR_ROLE_CONFLICT'); END;
CREATE TRIGGER supervisor_no_member BEFORE INSERT ON family_memberships
WHEN EXISTS(SELECT 1 FROM supervisor_grants WHERE user_id=NEW.user_id)
BEGIN SELECT RAISE(ABORT,'SUPERVISOR_ROLE_CONFLICT'); END;
CREATE TRIGGER supervisor_no_cashier_edit BEFORE UPDATE OF user_id ON cashier_grants
WHEN EXISTS(SELECT 1 FROM supervisor_grants WHERE user_id=NEW.user_id)
BEGIN SELECT RAISE(ABORT,'SUPERVISOR_ROLE_CONFLICT'); END;
CREATE TRIGGER supervisor_no_member_edit BEFORE UPDATE OF user_id ON family_memberships
WHEN EXISTS(SELECT 1 FROM supervisor_grants WHERE user_id=NEW.user_id)
BEGIN SELECT RAISE(ABORT,'SUPERVISOR_ROLE_CONFLICT'); END;

-- Older Workers must never treat an unconsumed supervisor invitation as a
-- reader or cashier invitation. Their original view explicitly excludes it.
ALTER TABLE invitations ADD COLUMN supervisor_book_id TEXT CHECK(
  supervisor_book_id IS NULL OR (cashier_book_id IS NULL AND role='reader'));
CREATE TRIGGER supervisor_invitation_scope BEFORE UPDATE OF supervisor_book_id ON invitations
WHEN NEW.supervisor_book_id IS NOT OLD.supervisor_book_id
BEGIN SELECT RAISE(ABORT,'IMMUTABLE_INVITATION_SCOPE'); END;
DROP VIEW available_invitations;
CREATE VIEW available_team_invitations AS
SELECT invite.* FROM invitations invite
JOIN family_memberships issuer ON issuer.family_id=invite.family_id AND issuer.user_id=invite.created_by
JOIN users ON users.id=invite.created_by
WHERE invite.revoked_at IS NULL AND invite.consumed_at IS NULL AND invite.expires_at>unixepoch('subsec')*1000
  AND (issuer.role='owner' OR (issuer.role='administrator' AND invite.cashier_book_id IS NOT NULL))
  AND issuer.revoked_at IS NULL AND users.disabled_at IS NULL
  AND (COALESCE(invite.cashier_book_id,invite.supervisor_book_id) IS NULL OR (
    EXISTS (SELECT 1 FROM books WHERE family_id=invite.family_id
      AND id=COALESCE(invite.cashier_book_id,invite.supervisor_book_id) AND kind='project' AND archived_at IS NULL)
    AND EXISTS (SELECT 1 FROM invitation_accounts WHERE invite_hash=invite.token_hash)
    AND NOT EXISTS (
      SELECT 1 FROM invitation_accounts scope JOIN ledger_accounts account
        ON account.family_id=scope.family_id AND account.book_id=scope.book_id AND account.id=scope.account_id
      WHERE scope.invite_hash=invite.token_hash AND (scope.family_id<>invite.family_id
        OR scope.book_id<>COALESCE(invite.cashier_book_id,invite.supervisor_book_id) OR account.archived_at IS NOT NULL
        OR (invite.supervisor_book_id IS NOT NULL AND account.kind<>'cash'))
    )
  ));
CREATE VIEW available_invitations AS SELECT * FROM available_team_invitations WHERE supervisor_book_id IS NULL;
