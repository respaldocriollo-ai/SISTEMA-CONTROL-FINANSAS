-- Separate grants keep previous shifts, reports and after-close checks tied to their original scope.
CREATE TABLE cashier_scope_changes (
  new_grant_id TEXT PRIMARY KEY,
  previous_grant_id TEXT NOT NULL UNIQUE,
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  changed_by TEXT NOT NULL REFERENCES users(id),
  recorded_at INTEGER NOT NULL,
  account_ids TEXT NOT NULL CHECK(json_valid(account_ids) AND json_type(account_ids)='array'
    AND json_array_length(account_ids) BETWEEN 2 AND 20),
  FOREIGN KEY (previous_grant_id,family_id,book_id) REFERENCES cashier_grants(id,family_id,book_id),
  FOREIGN KEY (new_grant_id,family_id,book_id) REFERENCES cashier_grants(id,family_id,book_id),
  CHECK(previous_grant_id<>new_grant_id)
) STRICT;
CREATE INDEX cashier_changes_by_project ON cashier_scope_changes(family_id,book_id,recorded_at DESC,new_grant_id DESC);

CREATE TRIGGER cashier_scope_replace BEFORE INSERT ON cashier_scope_changes
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM cashier_grants g JOIN books b ON b.family_id=g.family_id AND b.id=g.book_id
    JOIN users employee ON employee.id=g.user_id AND employee.disabled_at IS NULL
    JOIN family_memberships manager ON manager.family_id=g.family_id AND manager.user_id=NEW.changed_by
    JOIN users actor ON actor.id=manager.user_id AND actor.disabled_at IS NULL
    WHERE g.id=NEW.previous_grant_id AND g.family_id=NEW.family_id AND g.book_id=NEW.book_id
      AND g.revoked_at IS NULL AND b.kind='project' AND b.archived_at IS NULL
      AND manager.role IN ('owner','administrator') AND manager.revoked_at IS NULL
      AND NOT EXISTS(SELECT 1 FROM family_memberships other
        WHERE other.family_id=g.family_id AND other.user_id=g.user_id AND other.revoked_at IS NULL)
  ) THEN RAISE(ABORT,'CASHIER_GRANT_CHANGED') END;
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM ledger_accounts a WHERE a.family_id=NEW.family_id AND a.book_id=NEW.book_id
      AND a.id IN (SELECT value FROM json_each(NEW.account_ids) WHERE type='text')
      AND a.archived_at IS NULL AND a.kind IN ('cash','income','expense')
    GROUP BY a.family_id,a.book_id
    HAVING COUNT(*)=json_array_length(NEW.account_ids) AND SUM(a.kind='cash')>0 AND SUM(a.kind<>'cash')>0
  ) THEN RAISE(ABORT,'CASHIER_SCOPE_INVALID') END;
  SELECT CASE WHEN (SELECT COUNT(*) FROM cashier_accounts WHERE grant_id=NEW.previous_grant_id)=json_array_length(NEW.account_ids)
    AND NOT EXISTS (SELECT 1 FROM cashier_accounts WHERE grant_id=NEW.previous_grant_id
      AND account_id NOT IN (SELECT value FROM json_each(NEW.account_ids)))
    THEN RAISE(ABORT,'CASHIER_SCOPE_UNCHANGED') END;

  -- Also withdraw Telegram expense permission through 0036. Never auto-grant a new bot scope.
  UPDATE cashier_grants SET revoked_at=NEW.recorded_at WHERE id=NEW.previous_grant_id AND revoked_at IS NULL;
  SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'CASHIER_GRANT_CHANGED') END;
  INSERT INTO cashier_grants(id,family_id,book_id,user_id,granted_by,created_at)
    SELECT NEW.new_grant_id,family_id,book_id,user_id,NEW.changed_by,NEW.recorded_at
    FROM cashier_grants WHERE id=NEW.previous_grant_id;
  INSERT INTO cashier_accounts(grant_id,family_id,book_id,account_id)
    SELECT NEW.new_grant_id,NEW.family_id,NEW.book_id,value FROM json_each(NEW.account_ids);
END;
CREATE TRIGGER cashier_scope_change_no_update BEFORE UPDATE ON cashier_scope_changes
BEGIN SELECT RAISE(ABORT,'IMMUTABLE_CASHIER_CHANGE'); END;
CREATE TRIGGER cashier_scope_change_no_delete BEFORE DELETE ON cashier_scope_changes
BEGIN SELECT RAISE(ABORT,'IMMUTABLE_CASHIER_CHANGE'); END;

-- Read the account names once at edit time. Renaming or archiving an account later
-- must not alter either list displayed in the change history.
CREATE TABLE cashier_scope_snapshots (
  change_id TEXT PRIMARY KEY REFERENCES cashier_scope_changes(new_grant_id),
  employee TEXT NOT NULL,
  manager TEXT NOT NULL,
  previous_accounts TEXT NOT NULL CHECK(json_valid(previous_accounts)),
  new_accounts TEXT NOT NULL CHECK(json_valid(new_accounts))
) STRICT;
CREATE TRIGGER cashier_scope_snapshot AFTER INSERT ON cashier_scope_changes
BEGIN
  INSERT INTO cashier_scope_snapshots(change_id,employee,manager,previous_accounts,new_accounts)
  SELECT NEW.new_grant_id,employee.username,manager.username,
    (SELECT json_group_array(json_object('name',a.name,'kind',a.kind,
      'archived',a.archived_at IS NOT NULL,'removed',NOT EXISTS(
        SELECT 1 FROM cashier_accounts b WHERE b.grant_id=NEW.new_grant_id AND b.account_id=s.account_id)))
      FROM cashier_accounts s JOIN ledger_accounts a ON a.family_id=s.family_id AND a.book_id=s.book_id AND a.id=s.account_id
      WHERE s.grant_id=NEW.previous_grant_id AND s.family_id=NEW.family_id AND s.book_id=NEW.book_id),
    (SELECT json_group_array(json_object('name',a.name,'kind',a.kind,'added',NOT EXISTS(
        SELECT 1 FROM cashier_accounts b WHERE b.grant_id=NEW.previous_grant_id AND b.account_id=s.account_id)))
      FROM cashier_accounts s JOIN ledger_accounts a ON a.family_id=s.family_id AND a.book_id=s.book_id AND a.id=s.account_id
      WHERE s.grant_id=NEW.new_grant_id AND s.family_id=NEW.family_id AND s.book_id=NEW.book_id)
  FROM cashier_grants g JOIN users employee ON employee.id=g.user_id JOIN users manager ON manager.id=NEW.changed_by
  WHERE g.id=NEW.new_grant_id AND g.family_id=NEW.family_id AND g.book_id=NEW.book_id;
  SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'CASHIER_SNAPSHOT_FAILED') END;
END;
CREATE TRIGGER cashier_scope_snapshot_no_update BEFORE UPDATE ON cashier_scope_snapshots
BEGIN SELECT RAISE(ABORT,'IMMUTABLE_CASHIER_HISTORY'); END;
CREATE TRIGGER cashier_scope_snapshot_no_delete BEFORE DELETE ON cashier_scope_snapshots
BEGIN SELECT RAISE(ABORT,'IMMUTABLE_CASHIER_HISTORY'); END;
