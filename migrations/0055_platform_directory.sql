-- A logical deletion keeps the ledger intact. Snapshot only active permissions.
CREATE TABLE platform_actions(
 id TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES users(id),
 family_id TEXT NOT NULL REFERENCES families(id), target TEXT REFERENCES users(id),
 action TEXT NOT NULL CHECK(action IN ('archive','restore','remove')),
 at_ms INTEGER NOT NULL, step INTEGER NOT NULL,
 CHECK((action='remove')=(target IS NOT NULL))
) STRICT;
CREATE INDEX platform_family_history ON platform_actions(family_id,at_ms DESC);
CREATE TABLE platform_archives(
 family_id TEXT PRIMARY KEY REFERENCES families(id),
 action_id TEXT NOT NULL UNIQUE REFERENCES platform_actions(id)
) STRICT;
CREATE TABLE platform_access_snapshot(
 action_id TEXT NOT NULL REFERENCES platform_actions(id),
 kind TEXT NOT NULL CHECK(kind IN ('member','cashier')),
 access_id TEXT NOT NULL,
 PRIMARY KEY(action_id,kind,access_id)
) STRICT;
CREATE INDEX platform_grant_directory ON cashier_grants(family_id,user_id) WHERE revoked_at IS NULL;

CREATE TRIGGER platform_action_check BEFORE INSERT ON platform_actions BEGIN
 SELECT CASE WHEN (NEW.action='restore')<>EXISTS(
   SELECT 1 FROM platform_archives WHERE family_id=NEW.family_id)
   THEN RAISE(ABORT,'STALE_ACCESS') END;
 SELECT CASE WHEN NEW.target IS NOT NULL AND (
   NEW.target=NEW.actor OR EXISTS(SELECT 1 FROM family_memberships WHERE family_id=NEW.family_id
    AND user_id=NEW.target AND role='owner' AND revoked_at IS NULL) OR NOT EXISTS(
    SELECT 1 FROM family_memberships WHERE family_id=NEW.family_id AND user_id=NEW.target AND revoked_at IS NULL
    UNION ALL SELECT 1 FROM cashier_grants WHERE family_id=NEW.family_id AND user_id=NEW.target AND revoked_at IS NULL))
   THEN RAISE(ABORT,'STALE_ACCESS') END;
 UPDATE totp_credentials SET last_accepted_step=NEW.step WHERE user_id=NEW.actor
  AND verified_at IS NOT NULL AND key_version='1' AND ABS(NEW.step-unixepoch()/30)<=1
  AND (last_accepted_step IS NULL OR last_accepted_step<NEW.step);
 SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'INVALID_TOTP') END;
END;

CREATE TRIGGER platform_withdraw AFTER INSERT ON platform_actions WHEN NEW.action<>'restore' BEGIN
 INSERT INTO platform_archives SELECT NEW.family_id,NEW.id WHERE NEW.action='archive';
 INSERT INTO platform_access_snapshot
   SELECT NEW.id,'member',user_id FROM family_memberships WHERE family_id=NEW.family_id
   AND revoked_at IS NULL AND (NEW.target IS NULL OR user_id=NEW.target);
 INSERT INTO platform_access_snapshot
   SELECT NEW.id,'cashier',id FROM cashier_grants WHERE family_id=NEW.family_id
   AND revoked_at IS NULL AND (NEW.target IS NULL OR user_id=NEW.target);
 -- Never reactivate an outstanding team link on restoration.
 DELETE FROM enrollments WHERE invite_hash IN (SELECT token_hash FROM invitations
   WHERE family_id=NEW.family_id AND (NEW.target IS NULL OR created_by=NEW.target)
   AND revoked_at IS NULL AND consumed_at IS NULL);
 UPDATE invitations SET expires_at=max(created_at+1,NEW.at_ms)
   WHERE family_id=NEW.family_id AND (NEW.target IS NULL OR created_by=NEW.target)
   AND revoked_at IS NULL AND consumed_at IS NULL AND expires_at>NEW.at_ms;
 UPDATE cashier_grants SET revoked_at=NEW.at_ms WHERE family_id=NEW.family_id
   AND revoked_at IS NULL AND (NEW.target IS NULL OR user_id=NEW.target);
 UPDATE family_memberships SET revoked_at=NEW.at_ms WHERE family_id=NEW.family_id
   AND revoked_at IS NULL AND (NEW.target IS NULL OR user_id=NEW.target);
END;

CREATE TRIGGER platform_restore AFTER INSERT ON platform_actions WHEN NEW.action='restore' BEGIN
 UPDATE family_memberships SET revoked_at=NULL WHERE family_id=NEW.family_id
 AND user_id IN (SELECT s.access_id FROM platform_access_snapshot s JOIN platform_archives a ON a.action_id=s.action_id
   JOIN platform_actions p ON p.id=a.action_id WHERE a.family_id=NEW.family_id AND s.kind='member'
   AND p.at_ms=family_memberships.revoked_at);
 UPDATE cashier_grants SET revoked_at=NULL WHERE family_id=NEW.family_id
 AND id IN (SELECT s.access_id FROM platform_access_snapshot s JOIN platform_archives a ON a.action_id=s.action_id
   JOIN platform_actions p ON p.id=a.action_id WHERE a.family_id=NEW.family_id AND s.kind='cashier'
   AND p.at_ms=cashier_grants.revoked_at);
 DELETE FROM platform_archives WHERE family_id=NEW.family_id;
END;
