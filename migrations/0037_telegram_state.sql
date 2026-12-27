-- At most one current draft or in-flight financial action per verified link.
CREATE TABLE telegram_state (
  link_id TEXT PRIMARY KEY REFERENCES telegram_links(id),
  revision INTEGER NOT NULL CHECK(revision>0),
  state_json TEXT NOT NULL CHECK(json_valid(state_json) AND length(state_json)<=32768),
  pending_json TEXT CHECK(json_valid(pending_json) AND length(pending_json)<=8192),
  expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX telegram_state_expiry ON telegram_state(expires_at);
CREATE TRIGGER telegram_state_reset AFTER UPDATE OF scope_version,revoked_at ON telegram_links
WHEN NEW.scope_version<>OLD.scope_version OR NEW.revoked_at IS NOT NULL
BEGIN DELETE FROM telegram_state WHERE link_id=NEW.id; END;
-- Remove idle drafts in bounded batches as traffic continues. The deadline
-- applies when reading, independently of whether physical cleanup has run.
CREATE TRIGGER telegram_state_idle_purge AFTER INSERT ON telegram_state
BEGIN DELETE FROM telegram_state WHERE link_id IN
  (SELECT link_id FROM telegram_state WHERE expires_at<=unixepoch('subsec')*1000 ORDER BY expires_at LIMIT 8);
END;
CREATE TRIGGER telegram_state_idle_purge_update AFTER UPDATE OF expires_at ON telegram_state
BEGIN DELETE FROM telegram_state WHERE link_id IN
  (SELECT link_id FROM telegram_state WHERE expires_at<=unixepoch('subsec')*1000 ORDER BY expires_at LIMIT 8);
END;
