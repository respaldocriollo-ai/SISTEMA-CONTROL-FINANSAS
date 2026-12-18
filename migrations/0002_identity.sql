CREATE TABLE users (
  id TEXT PRIMARY KEY NOT NULL,
  username TEXT NOT NULL UNIQUE,
  password_verifier TEXT NOT NULL,
  disabled_at INTEGER
) STRICT;

CREATE TABLE family_memberships (
  family_id TEXT NOT NULL REFERENCES families(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  role TEXT NOT NULL CHECK (role IN ('owner', 'administrator', 'reader')),
  revoked_at INTEGER,
  PRIMARY KEY (family_id, user_id)
) STRICT;

CREATE TABLE totp_credentials (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id),
  encrypted_secret TEXT NOT NULL,
  key_version TEXT NOT NULL,
  verified_at INTEGER,
  last_accepted_step INTEGER
) STRICT;

CREATE TABLE recovery_codes (
  code_hash TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  consumed_at INTEGER
) STRICT;

CREATE INDEX recovery_codes_by_user ON recovery_codes(user_id);

CREATE TABLE trusted_devices (
  token_hash TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK (expires_at > created_at),
  revoked_at INTEGER
) STRICT;

CREATE INDEX trusted_devices_by_user ON trusted_devices(user_id);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK (expires_at > created_at),
  revoked_at INTEGER
) STRICT;

CREATE INDEX sessions_by_user ON sessions(user_id);
