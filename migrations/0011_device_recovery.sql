ALTER TABLE trusted_devices ADD COLUMN label TEXT NOT NULL DEFAULT 'Dispositivo sin nombre';
ALTER TABLE sessions ADD COLUMN device_hash TEXT REFERENCES trusted_devices(token_hash);
CREATE INDEX sessions_by_device ON sessions(device_hash) WHERE revoked_at IS NULL;

CREATE TRIGGER close_revoked_device_sessions AFTER UPDATE OF revoked_at ON trusted_devices
WHEN OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL
BEGIN
  UPDATE sessions SET revoked_at = NEW.revoked_at
  WHERE device_hash = NEW.token_hash AND revoked_at IS NULL;
END;

ALTER TABLE recovery_codes ADD COLUMN issued_by TEXT REFERENCES users(id);
ALTER TABLE recovery_codes ADD COLUMN family_id TEXT REFERENCES families(id);
ALTER TABLE recovery_codes ADD COLUMN expires_at INTEGER;

CREATE VIEW device_supervisors AS
SELECT owner.user_id AS owner_id, owner.family_id, member.user_id AS target_id
FROM family_memberships owner
JOIN users issuer ON issuer.id = owner.user_id AND issuer.disabled_at IS NULL
JOIN family_memberships member ON owner.family_id = member.family_id
WHERE owner.role = 'owner' AND owner.revoked_at IS NULL AND member.revoked_at IS NULL
  AND owner.user_id <> member.user_id
UNION
SELECT owner.user_id, owner.family_id, cashier.user_id
FROM family_memberships owner
JOIN users issuer ON issuer.id = owner.user_id AND issuer.disabled_at IS NULL
JOIN cashier_grants cashier ON cashier.family_id = owner.family_id
WHERE owner.role = 'owner' AND owner.revoked_at IS NULL AND cashier.revoked_at IS NULL
  AND owner.user_id <> cashier.user_id;

CREATE VIEW available_recovery_codes AS
SELECT recovery_codes.* FROM recovery_codes
WHERE consumed_at IS NULL AND (issued_by IS NULL OR (
  expires_at > unixepoch('subsec') * 1000 AND EXISTS (
    SELECT 1 FROM device_supervisors scope WHERE scope.owner_id = recovery_codes.issued_by
      AND scope.family_id = recovery_codes.family_id AND scope.target_id = recovery_codes.user_id
  )
));
