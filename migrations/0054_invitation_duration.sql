-- Rebuild both sides of the FK before dropping the old tables. Preserve receipts.
DROP VIEW available_platform_invitations;
DROP TRIGGER platform_invitation_admin_disabled;
DROP TRIGGER platform_invitation_totp_changed;
DROP TRIGGER platform_invitation_totp_deleted;
DROP TRIGGER platform_invitation_issue;
DROP TRIGGER platform_invitation_end;
DROP TRIGGER platform_invitation_cleanup;
DROP TRIGGER platform_invitation_keep;
DROP INDEX platform_invites_pending;
DROP INDEX platform_enrollment_invite;
DROP INDEX platform_enrollment_expiry;
ALTER TABLE platform_enrollments RENAME TO old_platform_enrollments;
ALTER TABLE platform_invitations RENAME TO old_platform_invitations;
CREATE TABLE platform_invitations (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE CHECK(length(token_hash)=64),
  issuer_id TEXT NOT NULL REFERENCES users(id),
  scope_hash TEXT NOT NULL CHECK(length(scope_hash)=64),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK(expires_at>created_at AND expires_at<=created_at+691200000),
  issued_step INTEGER NOT NULL,
  revoked_at INTEGER,
  revoked_step INTEGER,
  revoked_reason TEXT CHECK(revoked_reason IN ('admin','disabled','credential')),
  consumed_at INTEGER,
  receipt_nonce TEXT UNIQUE,
  CHECK((revoked_at IS NULL AND revoked_step IS NULL AND revoked_reason IS NULL) OR
    (revoked_at IS NOT NULL AND revoked_reason IS NOT NULL AND consumed_at IS NULL AND
      ((revoked_reason='admin' AND revoked_step IS NOT NULL) OR (revoked_reason<>'admin' AND revoked_step IS NULL)))),
  CHECK((consumed_at IS NULL AND receipt_nonce IS NULL) OR
    (consumed_at IS NOT NULL AND consumed_at<expires_at AND receipt_nonce IS NOT NULL))
) STRICT;
CREATE INDEX platform_invites_pending ON platform_invitations(issuer_id,scope_hash,expires_at,id)
  WHERE revoked_at IS NULL AND consumed_at IS NULL;

CREATE TABLE platform_enrollments (
  token_hash TEXT PRIMARY KEY CHECK(length(token_hash)=64),
  invitation_id TEXT NOT NULL REFERENCES platform_invitations(id),
  user_id TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL,
  password_verifier TEXT NOT NULL,
  encrypted_secret TEXT NOT NULL,
  family_name TEXT NOT NULL CHECK(length(trim(family_name)) BETWEEN 1 AND 120),
  home_name TEXT NOT NULL CHECK(length(trim(home_name)) BETWEEN 1 AND 120),
  currency TEXT NOT NULL CHECK(currency GLOB '[A-Z][A-Z][A-Z]'),
  time_zone TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5)
) STRICT;
CREATE INDEX platform_enrollment_invite ON platform_enrollments(invitation_id,expires_at);
CREATE INDEX platform_enrollment_expiry ON platform_enrollments(expires_at);


INSERT INTO platform_invitations SELECT * FROM old_platform_invitations;
INSERT INTO platform_enrollments SELECT * FROM old_platform_enrollments;
DROP TABLE old_platform_enrollments;
DROP TABLE old_platform_invitations;
UPDATE platform_invitations SET expires_at=created_at+691200000
 WHERE revoked_at IS NULL AND consumed_at IS NULL AND expires_at>unixepoch('subsec')*1000;
UPDATE invitations SET expires_at=created_at+691200000
 WHERE revoked_at IS NULL AND consumed_at IS NULL AND expires_at>unixepoch('subsec')*1000 AND expires_at<created_at+691200000;
CREATE VIEW available_platform_invitations AS
SELECT p.* FROM platform_invitations p JOIN users u ON u.id=p.issuer_id AND u.disabled_at IS NULL
JOIN totp_credentials t ON t.user_id=p.issuer_id AND t.verified_at IS NOT NULL AND t.key_version='1'
WHERE p.consumed_at IS NULL AND p.revoked_at IS NULL AND p.expires_at>unixepoch('subsec')*1000;

CREATE TRIGGER platform_invitation_issue BEFORE INSERT ON platform_invitations BEGIN
  SELECT CASE WHEN EXISTS(SELECT 1 FROM platform_invitations WHERE id=NEW.id OR token_hash=NEW.token_hash)
    OR NEW.consumed_at IS NOT NULL OR NEW.revoked_at IS NOT NULL
    THEN RAISE(ABORT,'INVITATION_UNAVAILABLE') END;
  SELECT CASE WHEN EXISTS(SELECT 1 FROM available_platform_invitations
    WHERE issuer_id=NEW.issuer_id AND scope_hash=NEW.scope_hash LIMIT 1 OFFSET 29)
    THEN RAISE(ABORT,'INVITATION_CAPACITY') END;
  UPDATE totp_credentials SET last_accepted_step=NEW.issued_step
    WHERE user_id=NEW.issuer_id AND key_version='1' AND verified_at IS NOT NULL
      AND (last_accepted_step IS NULL OR last_accepted_step<NEW.issued_step)
      AND ABS(NEW.issued_step-unixepoch()/30)<=1;
  SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'INVALID_TOTP') END;
  DELETE FROM platform_enrollments WHERE token_hash IN
    (SELECT token_hash FROM platform_enrollments WHERE expires_at<=unixepoch('subsec')*1000 ORDER BY expires_at LIMIT 100);
END;
CREATE TRIGGER platform_invitation_end BEFORE UPDATE ON platform_invitations BEGIN
  SELECT CASE WHEN OLD.revoked_at IS NOT NULL OR OLD.consumed_at IS NOT NULL
    OR NEW.id<>OLD.id OR NEW.token_hash<>OLD.token_hash OR NEW.issuer_id<>OLD.issuer_id
    OR NEW.scope_hash<>OLD.scope_hash OR NEW.created_at<>OLD.created_at OR NEW.expires_at<>OLD.expires_at
    OR NEW.issued_step<>OLD.issued_step OR (NEW.consumed_at IS NULL AND NEW.revoked_at IS NULL)
    THEN RAISE(ABORT,'INVITATION_UNAVAILABLE') END;
  UPDATE totp_credentials SET last_accepted_step=NEW.revoked_step
    WHERE NEW.revoked_reason='admin' AND user_id=NEW.issuer_id AND key_version='1' AND verified_at IS NOT NULL
      AND (last_accepted_step IS NULL OR last_accepted_step<NEW.revoked_step)
      AND ABS(NEW.revoked_step-unixepoch()/30)<=1;
  SELECT CASE WHEN NEW.revoked_reason='admin' AND changes()<>1 THEN RAISE(ABORT,'INVALID_TOTP') END;
END;
CREATE TRIGGER platform_invitation_cleanup AFTER UPDATE ON platform_invitations BEGIN
  DELETE FROM platform_enrollments WHERE invitation_id=NEW.id;
END;
CREATE TRIGGER platform_invitation_keep BEFORE DELETE ON platform_invitations BEGIN
  SELECT RAISE(ABORT,'IMMUTABLE_INVITATION');
END;
CREATE TRIGGER platform_invitation_admin_disabled AFTER UPDATE OF disabled_at ON users
WHEN NEW.disabled_at IS NOT NULL BEGIN
  UPDATE platform_invitations SET revoked_at=CAST(unixepoch('subsec')*1000 AS INTEGER),revoked_reason='disabled'
    WHERE issuer_id=NEW.id AND revoked_at IS NULL AND consumed_at IS NULL AND expires_at>unixepoch('subsec')*1000;
END;
CREATE TRIGGER platform_invitation_totp_changed AFTER UPDATE OF encrypted_secret,verified_at,key_version ON totp_credentials
WHEN NEW.encrypted_secret<>OLD.encrypted_secret OR NEW.verified_at IS NOT OLD.verified_at OR NEW.key_version<>OLD.key_version
BEGIN
  UPDATE platform_invitations SET revoked_at=CAST(unixepoch('subsec')*1000 AS INTEGER),revoked_reason='credential'
    WHERE issuer_id=NEW.user_id AND revoked_at IS NULL AND consumed_at IS NULL AND expires_at>unixepoch('subsec')*1000;
END;
CREATE TRIGGER platform_invitation_totp_deleted AFTER DELETE ON totp_credentials BEGIN
  UPDATE platform_invitations SET revoked_at=CAST(unixepoch('subsec')*1000 AS INTEGER),revoked_reason='credential'
    WHERE issuer_id=OLD.user_id AND revoked_at IS NULL AND consumed_at IS NULL AND expires_at>unixepoch('subsec')*1000;
END;
