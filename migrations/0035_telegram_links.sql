-- Pending challenges never grant access. A newly linked profile has no financial permissions.
CREATE TABLE telegram_links (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  chat_id INTEGER CHECK(chat_id BETWEEN 1 AND 9007199254740991),
  language TEXT NOT NULL CHECK(language IN ('es','en')),
  scope_version INTEGER NOT NULL DEFAULT 1 CHECK(scope_version>=1),
  created_at INTEGER NOT NULL,
  challenge_expires_at INTEGER NOT NULL CHECK(challenge_expires_at=created_at+300000),
  challenge_hash TEXT UNIQUE CHECK(length(challenge_hash)=64),
  code_hash TEXT CHECK(length(code_hash)=64),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
  start_update_id INTEGER UNIQUE CHECK(start_update_id>0),
  linked_at INTEGER,
  expires_at INTEGER,
  revoked_at INTEGER,
  UNIQUE(id,user_id),
  CHECK(linked_at IS NULL OR (linked_at>=created_at AND linked_at<challenge_expires_at)),
  CHECK(expires_at IS NULL OR (linked_at IS NOT NULL AND expires_at>linked_at)),
  CHECK(
    (revoked_at IS NOT NULL AND chat_id IS NULL AND challenge_hash IS NULL AND code_hash IS NULL)
    OR (revoked_at IS NULL AND linked_at IS NULL AND attempts<5 AND (
      (challenge_hash IS NOT NULL AND chat_id IS NULL AND code_hash IS NULL AND start_update_id IS NULL)
      OR (challenge_hash IS NULL AND chat_id IS NOT NULL AND code_hash IS NOT NULL AND start_update_id IS NOT NULL)))
    OR (revoked_at IS NULL AND linked_at IS NOT NULL AND attempts<5 AND
      chat_id IS NOT NULL AND code_hash IS NULL AND challenge_hash IS NULL AND start_update_id IS NOT NULL)
  )
) STRICT;
CREATE UNIQUE INDEX telegram_current_profile ON telegram_links(user_id) WHERE revoked_at IS NULL;
CREATE UNIQUE INDEX telegram_current_chat ON telegram_links(chat_id)
  WHERE revoked_at IS NULL AND linked_at IS NOT NULL;
CREATE INDEX telegram_issue_window ON telegram_links(user_id,created_at);

-- Bounded work per accepted private /start. Never store usernames, text or raw chat IDs here.
CREATE TABLE telegram_start_limits (
  scope_hash TEXT PRIMARY KEY,
  reset_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL CHECK(attempts BETWEEN 1 AND 10)
) STRICT;
CREATE INDEX telegram_limits_reset ON telegram_start_limits(reset_at);
CREATE TRIGGER telegram_purge_limits AFTER INSERT ON telegram_start_limits BEGIN
  DELETE FROM telegram_start_limits WHERE scope_hash IN (
    SELECT scope_hash FROM telegram_start_limits WHERE reset_at<=NEW.reset_at-60000
    ORDER BY reset_at LIMIT 16
  );
END;
