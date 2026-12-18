CREATE TABLE consolidation_snapshots (
  family_id TEXT NOT NULL REFERENCES families(id),
  id TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  fingerprint TEXT NOT NULL,
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  PRIMARY KEY (family_id, id),
  UNIQUE (family_id, fingerprint)
) STRICT;

CREATE INDEX consolidation_snapshots_recent ON consolidation_snapshots(family_id, created_at DESC, id DESC);

CREATE TRIGGER consolidation_snapshots_no_update BEFORE UPDATE ON consolidation_snapshots BEGIN
  SELECT RAISE(ABORT, 'CONSOLIDATION_SNAPSHOT_IMMUTABLE');
END;
CREATE TRIGGER consolidation_snapshots_no_delete BEFORE DELETE ON consolidation_snapshots BEGIN
  SELECT RAISE(ABORT, 'CONSOLIDATION_SNAPSHOT_IMMUTABLE');
END;
