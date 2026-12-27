-- Revocation is scoped to one family. It never disables a global user or a session.
CREATE TABLE family_member_withdrawals (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id),
  owner_id TEXT NOT NULL REFERENCES users(id),
  member_id TEXT NOT NULL REFERENCES users(id),
  member_role TEXT NOT NULL CHECK(member_role IN ('reader','administrator')),
  recorded_at INTEGER NOT NULL,
  verified_step INTEGER NOT NULL,
  CHECK(owner_id<>member_id),
  UNIQUE(owner_id,verified_step)
) STRICT;
CREATE INDEX family_member_history ON family_member_withdrawals(family_id,recorded_at DESC,id DESC);
CREATE INDEX pending_by_issuer ON invitations(family_id,created_by,expires_at)
  WHERE consumed_at IS NULL AND revoked_at IS NULL;
CREATE INDEX active_cashier_by_member ON cashier_grants(family_id,user_id) WHERE revoked_at IS NULL;

CREATE TRIGGER family_member_withdraw_validate BEFORE INSERT ON family_member_withdrawals
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM family_memberships o JOIN users u ON u.id=o.user_id AND u.disabled_at IS NULL
    JOIN family_memberships m ON m.family_id=o.family_id AND m.user_id=NEW.member_id
    WHERE o.family_id=NEW.family_id AND o.user_id=NEW.owner_id AND o.role='owner'
      AND o.revoked_at IS NULL AND m.revoked_at IS NULL AND m.role=NEW.member_role
      AND m.role IN ('reader','administrator')
  ) THEN RAISE(ABORT,'MEMBERSHIP_CHANGED') END;
  UPDATE totp_credentials SET last_accepted_step=NEW.verified_step
    WHERE user_id=NEW.owner_id AND verified_at IS NOT NULL AND key_version='1'
      AND (last_accepted_step IS NULL OR last_accepted_step<NEW.verified_step)
      AND ABS(NEW.verified_step-unixepoch()/30)<=1;
  SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'INVALID_TOTP') END;
END;

CREATE TRIGGER family_member_withdraw_apply AFTER INSERT ON family_member_withdrawals
BEGIN
  UPDATE invitations SET revoked_at=NEW.recorded_at,revoked_by=NEW.owner_id
    WHERE family_id=NEW.family_id AND created_by=NEW.member_id AND consumed_at IS NULL
      AND revoked_at IS NULL AND expires_at>NEW.recorded_at;
  -- A dormant cash grant must never resume when family-wide access ends.
  UPDATE cashier_grants SET revoked_at=NEW.recorded_at
    WHERE family_id=NEW.family_id AND user_id=NEW.member_id AND revoked_at IS NULL;
  UPDATE recovery_codes SET consumed_at=NEW.recorded_at
    WHERE family_id=NEW.family_id AND consumed_at IS NULL
      AND (issued_by=NEW.member_id OR user_id=NEW.member_id);
  -- Existing triggers withdraw Telegram permissions and device delegations.
  UPDATE family_memberships SET revoked_at=NEW.recorded_at
    WHERE family_id=NEW.family_id AND user_id=NEW.member_id
      AND role=NEW.member_role AND revoked_at IS NULL;
  SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'MEMBERSHIP_CHANGED') END;
END;
CREATE TRIGGER family_member_history_no_update BEFORE UPDATE ON family_member_withdrawals
BEGIN SELECT RAISE(ABORT,'IMMUTABLE_WITHDRAWAL'); END;
CREATE TRIGGER family_member_history_no_delete BEFORE DELETE ON family_member_withdrawals
BEGIN SELECT RAISE(ABORT,'IMMUTABLE_WITHDRAWAL'); END;
