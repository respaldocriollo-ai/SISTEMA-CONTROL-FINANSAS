-- Append-only, per-owner delegations. A role change never resurrects a previous grant.
CREATE TABLE device_delegation_events (
  family_id TEXT NOT NULL REFERENCES families(id),
  owner_id TEXT NOT NULL REFERENCES users(id),
  delegate_id TEXT NOT NULL REFERENCES users(id),
  revision INTEGER NOT NULL CHECK(revision>0),
  enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
  cause TEXT NOT NULL CHECK(cause IN ('owner','membership','disabled')),
  recorded_at INTEGER NOT NULL,
  verified_step INTEGER,
  PRIMARY KEY(family_id,owner_id,delegate_id,revision),
  CHECK(owner_id<>delegate_id),
  CHECK((cause='owner' AND verified_step IS NOT NULL) OR (cause<>'owner' AND enabled=0 AND verified_step IS NULL))
) STRICT;
CREATE INDEX device_delegates_by_admin ON device_delegation_events(delegate_id,family_id,owner_id,revision);
CREATE INDEX device_delegates_by_owner ON device_delegation_events(owner_id,family_id,delegate_id,revision);
CREATE INDEX assisted_recovery_by_pair ON recovery_codes(family_id,issued_by,user_id) WHERE consumed_at IS NULL;

CREATE VIEW current_device_delegations AS
SELECT d.* FROM device_delegation_events d
WHERE NOT EXISTS(SELECT 1 FROM device_delegation_events n
  WHERE n.family_id=d.family_id AND n.owner_id=d.owner_id AND n.delegate_id=d.delegate_id AND n.revision>d.revision);

CREATE VIEW eligible_device_delegations AS
SELECT o.family_id,o.user_id AS owner_id,a.user_id AS delegate_id
FROM family_memberships o JOIN family_memberships a ON o.family_id=a.family_id
JOIN users u ON u.id=o.user_id AND u.disabled_at IS NULL
JOIN users v ON v.id=a.user_id AND v.disabled_at IS NULL
WHERE o.role='owner' AND a.role='administrator' AND o.revoked_at IS NULL AND a.revoked_at IS NULL;

CREATE TRIGGER device_delegation_validate BEFORE INSERT ON device_delegation_events
BEGIN
  SELECT CASE WHEN NEW.revision<>1+COALESCE((SELECT MAX(revision) FROM device_delegation_events
    WHERE family_id=NEW.family_id AND owner_id=NEW.owner_id AND delegate_id=NEW.delegate_id),0)
    OR NEW.enabled<>(NEW.revision%2) THEN RAISE(ABORT,'DELEGATION_CONFLICT') END;
  SELECT CASE WHEN NEW.cause='owner' AND NOT EXISTS(SELECT 1 FROM eligible_device_delegations
    WHERE family_id=NEW.family_id AND owner_id=NEW.owner_id AND delegate_id=NEW.delegate_id)
    THEN RAISE(ABORT,'DELEGATION_CONFLICT') END;
  UPDATE totp_credentials SET last_accepted_step=NEW.verified_step
    WHERE NEW.cause='owner' AND user_id=NEW.owner_id AND verified_at IS NOT NULL AND key_version='1'
      AND (last_accepted_step IS NULL OR last_accepted_step<NEW.verified_step)
      AND ABS(NEW.verified_step-unixepoch()/30)<=1;
  SELECT CASE WHEN NEW.cause='owner' AND changes()<>1 THEN RAISE(ABORT,'INVALID_TOTP') END;
END;
CREATE TRIGGER device_delegation_expire_links AFTER INSERT ON device_delegation_events
BEGIN
  UPDATE recovery_codes SET consumed_at=NEW.recorded_at
  WHERE family_id=NEW.family_id AND user_id=NEW.owner_id AND issued_by=NEW.delegate_id AND consumed_at IS NULL;
END;
CREATE TRIGGER device_delegation_no_update BEFORE UPDATE ON device_delegation_events
BEGIN SELECT RAISE(ABORT,'IMMUTABLE_DELEGATION'); END;
CREATE TRIGGER device_delegation_no_delete BEFORE DELETE ON device_delegation_events
BEGIN SELECT RAISE(ABORT,'IMMUTABLE_DELEGATION'); END;

CREATE TRIGGER device_delegation_member_change AFTER UPDATE OF role,revoked_at,user_id,family_id ON family_memberships
WHEN NEW.role<>OLD.role OR NEW.revoked_at IS NOT OLD.revoked_at OR NEW.user_id<>OLD.user_id OR NEW.family_id<>OLD.family_id
BEGIN
  INSERT INTO device_delegation_events
  SELECT family_id,owner_id,delegate_id,revision+1,0,'membership',CAST(unixepoch('subsec')*1000 AS INTEGER),NULL
  FROM current_device_delegations WHERE enabled=1 AND family_id=OLD.family_id AND OLD.user_id IN (owner_id,delegate_id);
END;
CREATE TRIGGER device_delegation_member_deleted AFTER DELETE ON family_memberships
BEGIN
  INSERT INTO device_delegation_events
  SELECT family_id,owner_id,delegate_id,revision+1,0,'membership',CAST(unixepoch('subsec')*1000 AS INTEGER),NULL
  FROM current_device_delegations WHERE enabled=1 AND family_id=OLD.family_id AND OLD.user_id IN (owner_id,delegate_id);
END;
CREATE TRIGGER device_delegation_user_disabled AFTER UPDATE OF disabled_at ON users
WHEN NEW.disabled_at IS NOT NULL
BEGIN
  INSERT INTO device_delegation_events
  SELECT family_id,owner_id,delegate_id,revision+1,0,'disabled',CAST(unixepoch('subsec')*1000 AS INTEGER),NULL
  FROM current_device_delegations WHERE enabled=1 AND (owner_id=NEW.id OR delegate_id=NEW.id);
END;

-- Preserve the original owner-to-member and owner-to-cashier authority.
-- The legacy owner_id column in this view denotes the acting supervisor.
DROP VIEW available_recovery_codes;
DROP VIEW device_supervisors;
CREATE VIEW device_supervisors AS
SELECT owner.user_id AS owner_id,owner.family_id,member.user_id AS target_id
FROM family_memberships owner
JOIN users issuer ON issuer.id=owner.user_id AND issuer.disabled_at IS NULL
JOIN family_memberships member ON owner.family_id=member.family_id
WHERE owner.role='owner' AND owner.revoked_at IS NULL AND member.revoked_at IS NULL
  AND owner.user_id<>member.user_id
UNION
SELECT owner.user_id,owner.family_id,cashier.user_id
FROM family_memberships owner
JOIN users issuer ON issuer.id=owner.user_id AND issuer.disabled_at IS NULL
JOIN cashier_grants cashier ON cashier.family_id=owner.family_id
WHERE owner.role='owner' AND owner.revoked_at IS NULL AND cashier.revoked_at IS NULL
  AND owner.user_id<>cashier.user_id
UNION
SELECT grant.delegate_id,grant.family_id,grant.owner_id FROM current_device_delegations grant
JOIN eligible_device_delegations eligible USING(family_id,owner_id,delegate_id) WHERE grant.enabled=1;

CREATE VIEW available_recovery_codes AS
SELECT recovery_codes.* FROM recovery_codes
WHERE consumed_at IS NULL AND (issued_by IS NULL OR (
  expires_at>unixepoch('subsec')*1000 AND EXISTS(
    SELECT 1 FROM device_supervisors scope WHERE scope.owner_id=recovery_codes.issued_by
      AND scope.family_id=recovery_codes.family_id AND scope.target_id=recovery_codes.user_id
  )
));
