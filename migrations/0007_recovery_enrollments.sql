CREATE TABLE recovery_enrollments (
  token_hash TEXT PRIMARY KEY NOT NULL,
  code_hash TEXT NOT NULL REFERENCES recovery_codes(code_hash),
  user_id TEXT NOT NULL REFERENCES users(id),
  password_verifier TEXT NOT NULL,
  encrypted_secret TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE INDEX recovery_enrollments_by_user ON recovery_enrollments(user_id);
