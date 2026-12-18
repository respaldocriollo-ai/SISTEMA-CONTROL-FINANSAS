CREATE TABLE login_limits (
  scope_hash TEXT PRIMARY KEY NOT NULL,
  window_start INTEGER NOT NULL,
  attempts INTEGER NOT NULL CHECK (attempts > 0)
) STRICT;
CREATE INDEX login_limits_window ON login_limits(window_start);
