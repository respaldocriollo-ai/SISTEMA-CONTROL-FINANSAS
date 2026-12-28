-- Distinct from delegated device management. No financial or device-list access.
ALTER TABLE recovery_codes ADD COLUMN platform_scope TEXT;
ALTER TABLE recovery_codes ADD COLUMN platform_step INTEGER;
CREATE VIEW platform_recovery_targets AS
SELECT family_id,user_id FROM family_memberships WHERE revoked_at IS NULL
UNION ALL SELECT family_id,user_id FROM cashier_grants WHERE revoked_at IS NULL;

CREATE TRIGGER platform_recovery_issue BEFORE INSERT ON recovery_codes
WHEN NEW.platform_scope IS NOT NULL
BEGIN
 SELECT CASE WHEN NEW.issued_by IS NULL OR NEW.user_id=NEW.issued_by OR
   NOT EXISTS(SELECT 1 FROM platform_recovery_targets WHERE family_id=NEW.family_id AND user_id=NEW.user_id)
   OR EXISTS(SELECT 1 FROM platform_archives WHERE family_id=NEW.family_id)
   THEN RAISE(ABORT,'STALE_ACCESS') END;
 UPDATE totp_credentials SET last_accepted_step=NEW.platform_step
 WHERE user_id=NEW.issued_by AND verified_at IS NOT NULL AND key_version='1'
 AND (last_accepted_step IS NULL OR last_accepted_step<NEW.platform_step)
 AND abs(NEW.platform_step-unixepoch()/30)<=1;
 SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'INVALID_TOTP') END;
 UPDATE recovery_codes SET consumed_at=CAST(unixepoch('subsec')*1000 AS INTEGER)
 WHERE user_id=NEW.user_id AND platform_scope IS NOT NULL AND consumed_at IS NULL;
END;
CREATE TRIGGER platform_recovery_membership AFTER UPDATE OF revoked_at,role ON family_memberships
WHEN NEW.revoked_at IS NOT NULL OR NEW.role<>OLD.role
BEGIN
 UPDATE recovery_codes SET consumed_at=CAST(unixepoch('subsec')*1000 AS INTEGER)
 WHERE family_id=OLD.family_id AND user_id=OLD.user_id AND platform_scope IS NOT NULL AND consumed_at IS NULL;
END;
CREATE TRIGGER platform_recovery_cashier AFTER UPDATE OF revoked_at ON cashier_grants
WHEN NEW.revoked_at IS NOT NULL
BEGIN
 UPDATE recovery_codes SET consumed_at=CAST(unixepoch('subsec')*1000 AS INTEGER)
 WHERE family_id=OLD.family_id AND user_id=OLD.user_id AND platform_scope IS NOT NULL AND consumed_at IS NULL;
END;

DROP VIEW available_recovery_codes;
CREATE VIEW available_recovery_codes AS
SELECT c.* FROM recovery_codes c WHERE c.consumed_at IS NULL AND
(c.issued_by IS NULL OR (c.expires_at>unixepoch('subsec')*1000 AND
 CASE WHEN c.platform_scope IS NULL THEN EXISTS(
   SELECT 1 FROM device_supervisors s WHERE s.owner_id=c.issued_by AND s.family_id=c.family_id AND s.target_id=c.user_id)
 ELSE EXISTS(SELECT 1 FROM users u WHERE u.id=c.issued_by AND u.disabled_at IS NULL)
 AND NOT EXISTS(SELECT 1 FROM platform_archives WHERE family_id=c.family_id)
 AND EXISTS(SELECT 1 FROM platform_recovery_targets t WHERE t.family_id=c.family_id AND t.user_id=c.user_id)
 END));
