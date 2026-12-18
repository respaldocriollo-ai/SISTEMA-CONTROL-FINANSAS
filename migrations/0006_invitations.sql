CREATE TABLE invitations (
  token_hash TEXT PRIMARY KEY NOT NULL,
  family_id TEXT NOT NULL REFERENCES families(id),
  created_by TEXT NOT NULL REFERENCES users(id),
  role TEXT NOT NULL CHECK (role IN ('administrator','reader')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK (expires_at > created_at),
  consumed_at INTEGER,
  consumed_by TEXT
) STRICT;

CREATE TABLE enrollments (
  token_hash TEXT PRIMARY KEY NOT NULL,
  invite_hash TEXT NOT NULL REFERENCES invitations(token_hash),
  user_id TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL,
  password_verifier TEXT NOT NULL,
  encrypted_secret TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE INDEX enrollments_by_invitation ON enrollments(invite_hash);
