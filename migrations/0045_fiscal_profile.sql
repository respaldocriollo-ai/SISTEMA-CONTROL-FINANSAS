-- User-reviewed Ecuador configuration. No tax calculations, returns or journal postings.
-- The latest legal-entity event identifies a particular reviewed version of the holder.
CREATE INDEX fiscal_holder_version ON legal_entity_events(family_id,legal_entity_id);

CREATE TABLE fiscal_profile_events (
  family_id TEXT NOT NULL,
  legal_entity_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision>0),
  holder_version TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES users(id),
  reviewed INTEGER NOT NULL CHECK(reviewed=1),
  reviewed_at INTEGER NOT NULL CHECK(reviewed_at>0),
  enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
  effective_date TEXT NOT NULL CHECK(effective_date>='1900-01-01' AND length(effective_date)=10
    AND date(effective_date,'+0 days') IS effective_date),
  reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 3 AND 180),
  regime TEXT,
  activity TEXT,
  obligations TEXT,
  source_url TEXT,
  idempotency_key TEXT NOT NULL CHECK(length(idempotency_key) BETWEEN 1 AND 128),
  fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64),
  PRIMARY KEY(family_id,legal_entity_id,revision),
  UNIQUE(family_id,legal_entity_id,actor_id,idempotency_key),
  FOREIGN KEY(family_id,legal_entity_id,holder_version) REFERENCES legal_entity_events(family_id,legal_entity_id,id),
  CHECK((enabled=0 AND regime IS NULL AND activity IS NULL AND obligations IS NULL AND source_url IS NULL) OR
    (enabled=1 AND regime IS NOT NULL AND length(trim(regime)) BETWEEN 2 AND 100
      AND activity IS NOT NULL AND length(trim(activity)) BETWEEN 2 AND 160
      AND obligations IS NOT NULL AND json_valid(obligations) AND json_type(obligations)='array'
      AND json_array_length(obligations)<=4
      AND source_url IS NOT NULL AND length(source_url)<=300
      AND source_url GLOB 'https://www.sri.gob.ec/*'
      AND substr(source_url,length('https://www.sri.gob.ec/')+1) NOT GLOB '*[^A-Za-z0-9_/-]*'
      AND instr(substr(source_url,length('https://www.sri.gob.ec/')),'//')=0))
) STRICT;

CREATE TRIGGER fiscal_profile_validate BEFORE INSERT ON fiscal_profile_events BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM legal_entities l JOIN family_memberships m ON m.family_id=l.family_id
    JOIN users u ON u.id=m.user_id
    WHERE l.family_id=NEW.family_id AND l.id=NEW.legal_entity_id AND l.archived_at IS NULL
      AND l.country='EC' AND length(l.tax_identifier)=13 AND l.tax_identifier NOT GLOB '*[^0-9]*'
      AND m.user_id=NEW.actor_id AND m.role IN ('owner','administrator')
      AND m.revoked_at IS NULL AND u.disabled_at IS NULL
      AND NEW.holder_version=(SELECT h.id FROM legal_entity_events h
        WHERE h.family_id=l.family_id AND h.legal_entity_id=l.id ORDER BY h.rowid DESC LIMIT 1)
  ) OR NEW.revision<>COALESCE((SELECT MAX(revision) FROM fiscal_profile_events
      WHERE family_id=NEW.family_id AND legal_entity_id=NEW.legal_entity_id),0)+1
    OR EXISTS (SELECT 1 FROM fiscal_profile_events WHERE family_id=NEW.family_id AND legal_entity_id=NEW.legal_entity_id
      AND actor_id=NEW.actor_id AND idempotency_key=NEW.idempotency_key)
    OR NEW.effective_date>date('now','-5 hours')
    OR EXISTS (SELECT 1 FROM fiscal_profile_events WHERE family_id=NEW.family_id AND legal_entity_id=NEW.legal_entity_id
      AND revision=NEW.revision-1 AND holder_version=NEW.holder_version AND effective_date>NEW.effective_date)
    OR (NEW.enabled=0 AND NOT EXISTS (SELECT 1 FROM fiscal_profile_events
      WHERE family_id=NEW.family_id AND legal_entity_id=NEW.legal_entity_id
        AND revision=NEW.revision-1 AND holder_version=NEW.holder_version AND enabled=1))
  THEN RAISE(ABORT,'FISCAL_PROFILE_CONFLICT') END;
  SELECT CASE WHEN NEW.enabled=1 AND (
    EXISTS (SELECT 1 FROM json_each(NEW.obligations)
      WHERE type<>'text' OR value NOT IN ('vat','income','withholding','ats'))
    OR (SELECT COUNT(DISTINCT value) FROM json_each(NEW.obligations))<>json_array_length(NEW.obligations)
  ) THEN RAISE(ABORT,'FISCAL_PROFILE_CONFLICT') END;
END;
CREATE TRIGGER fiscal_profile_no_update BEFORE UPDATE ON fiscal_profile_events BEGIN
  SELECT RAISE(ABORT,'IMMUTABLE_FISCAL_PROFILE');
END;
CREATE TRIGGER fiscal_profile_no_delete BEFORE DELETE ON fiscal_profile_events BEGIN
  SELECT RAISE(ABORT,'IMMUTABLE_FISCAL_PROFILE');
END;
