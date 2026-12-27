-- Manual review only. Never creates journal entries or external communications.
-- Preserve continuity on renames and reactivation, but never cross an identity change.
CREATE INDEX fiscal_identity_events ON legal_entity_events(family_id,legal_entity_id)
  WHERE previous_country IS NOT country OR previous_tax_identifier IS NOT tax_identifier;

CREATE VIEW fiscal_filing_scope AS
SELECT l.family_id,l.id AS legal_entity_id,l.country,l.tax_identifier,
  p.revision AS profile_revision,p.holder_version,p.obligations,
  (SELECT h.id FROM legal_entity_events h WHERE h.family_id=l.family_id AND h.legal_entity_id=l.id
    AND (h.previous_country IS NOT h.country OR h.previous_tax_identifier IS NOT h.tax_identifier)
    ORDER BY h.rowid DESC LIMIT 1) AS identity_version
FROM legal_entities l LEFT JOIN fiscal_profile_events p
  ON p.family_id=l.family_id AND p.legal_entity_id=l.id AND p.enabled=1
  AND p.revision=(SELECT MAX(revision) FROM fiscal_profile_events latest
    WHERE latest.family_id=l.family_id AND latest.legal_entity_id=l.id)
  AND p.holder_version=(SELECT id FROM legal_entity_events h WHERE h.family_id=l.family_id
    AND h.legal_entity_id=l.id ORDER BY h.rowid DESC LIMIT 1)
WHERE l.archived_at IS NULL;

CREATE TABLE fiscal_filing_events (
  family_id TEXT NOT NULL,
  legal_entity_id TEXT NOT NULL,
  identity_version TEXT NOT NULL,
  profile_revision INTEGER NOT NULL,
  obligation TEXT NOT NULL CHECK(obligation IN ('vat','income','withholding','ats')),
  period TEXT NOT NULL CHECK(substr(period,1,4) GLOB '[0-9][0-9][0-9][0-9]' AND substr(period,1,4)>='1900'
    AND substr(period,5) IN ('','-S1','-S2','-01','-02','-03','-04','-05','-06','-07','-08','-09','-10','-11','-12')),
  revision INTEGER NOT NULL CHECK(revision>0),
  state TEXT NOT NULL CHECK(state IN ('pending','prepared','submitted','paid','correction')),
  status_date TEXT NOT NULL CHECK(length(status_date)=10 AND date(status_date,'+0 days') IS status_date
    AND status_date>=CASE WHEN length(period)=4 OR substr(period,6)='S1' THEN substr(period,1,4)||'-01-01'
      WHEN substr(period,6)='S2' THEN substr(period,1,4)||'-07-01' ELSE period||'-01' END),
  -- Normalize digits before checking runs. D1 rejects GLOB patterns over 50 bytes.
  reference TEXT CHECK(reference IS NULL OR (length(reference) BETWEEN 3 AND 40 AND reference NOT GLOB '*[^A-Za-z0-9_-]*'
    AND instr(replace(replace(replace(replace(replace(replace(replace(replace(replace(reference,'1','0'),'2','0'),'3','0'),'4','0'),'5','0'),'6','0'),'7','0'),'8','0'),'9','0'),'0000000000')=0)),
  amount_minor INTEGER CHECK(amount_minor IS NULL OR amount_minor BETWEEN 0 AND 1000000000000),
  actor_id TEXT NOT NULL REFERENCES users(id),
  reviewed INTEGER NOT NULL CHECK(reviewed=1),
  recorded_at INTEGER NOT NULL CHECK(recorded_at>0),
  idempotency_key TEXT NOT NULL CHECK(length(idempotency_key) BETWEEN 1 AND 128),
  fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64),
  PRIMARY KEY(family_id,legal_entity_id,identity_version,obligation,period,revision),
  UNIQUE(family_id,legal_entity_id,actor_id,idempotency_key),
  FOREIGN KEY(family_id,legal_entity_id,profile_revision) REFERENCES fiscal_profile_events(family_id,legal_entity_id,revision),
  FOREIGN KEY(family_id,legal_entity_id,identity_version) REFERENCES legal_entity_events(family_id,legal_entity_id,id),
  CHECK(state IN ('pending','prepared') OR (reference IS NOT NULL AND (amount_minor IS NOT NULL OR obligation='ats'))),
  CHECK(state<>'paid' OR amount_minor>0),
  CHECK(obligation<>'ats' OR (state<>'paid' AND amount_minor IS NULL))
) STRICT;

CREATE TRIGGER fiscal_filing_validate BEFORE INSERT ON fiscal_filing_events BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM fiscal_filing_scope h JOIN family_memberships m ON m.family_id=h.family_id
      JOIN users u ON u.id=m.user_id
    WHERE h.family_id=NEW.family_id AND h.legal_entity_id=NEW.legal_entity_id
      AND h.identity_version=NEW.identity_version AND h.profile_revision=NEW.profile_revision
      AND h.country='EC' AND length(h.tax_identifier)=13 AND h.tax_identifier NOT GLOB '*[^0-9]*'
      AND m.user_id=NEW.actor_id AND m.role IN ('owner','administrator') AND m.revoked_at IS NULL AND u.disabled_at IS NULL
      AND EXISTS (SELECT 1 FROM json_each(h.obligations) WHERE value=NEW.obligation)
  ) OR NEW.status_date>date('now','-5 hours')
    OR NEW.revision<>COALESCE((SELECT MAX(revision) FROM fiscal_filing_events
      WHERE family_id=NEW.family_id AND legal_entity_id=NEW.legal_entity_id AND identity_version=NEW.identity_version
      AND obligation=NEW.obligation AND period=NEW.period),0)+1
    OR EXISTS (SELECT 1 FROM fiscal_filing_events WHERE family_id=NEW.family_id AND legal_entity_id=NEW.legal_entity_id
      AND actor_id=NEW.actor_id AND idempotency_key=NEW.idempotency_key)
    THEN RAISE(ABORT,'FISCAL_FILING_CONFLICT') END;
  SELECT CASE WHEN (NEW.revision=1 AND NEW.state NOT IN ('pending','prepared','submitted'))
    OR (NEW.revision>1 AND NOT EXISTS (
      SELECT 1 FROM fiscal_filing_events p WHERE p.family_id=NEW.family_id AND p.legal_entity_id=NEW.legal_entity_id
        AND p.identity_version=NEW.identity_version AND p.obligation=NEW.obligation AND p.period=NEW.period
        AND p.revision=NEW.revision-1 AND NEW.status_date>=p.status_date AND (
          (p.state='pending' AND NEW.state IN ('prepared','submitted')) OR
          (p.state='prepared' AND NEW.state IN ('pending','submitted')) OR
          (p.state IN ('submitted','correction') AND NEW.state='paid' AND NEW.amount_minor=p.amount_minor
            AND NEW.reference<>p.reference) OR
          (p.state IN ('submitted','paid','correction') AND NEW.state='correction' AND NEW.reference<>p.reference)
        )
    )) THEN RAISE(ABORT,'FISCAL_FILING_CONFLICT') END;
END;
CREATE TRIGGER fiscal_filing_no_update BEFORE UPDATE ON fiscal_filing_events BEGIN
  SELECT RAISE(ABORT,'IMMUTABLE_FISCAL_FILING');
END;
CREATE TRIGGER fiscal_filing_no_delete BEFORE DELETE ON fiscal_filing_events BEGIN
  SELECT RAISE(ABORT,'IMMUTABLE_FISCAL_FILING');
END;
