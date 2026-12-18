CREATE TABLE families (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120)
) STRICT;

CREATE TABLE legal_entities (
  family_id TEXT NOT NULL REFERENCES families(id),
  id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
  country TEXT NOT NULL CHECK (country GLOB '[A-Z][A-Z]'),
  tax_identifier TEXT,
  PRIMARY KEY (family_id, id),
  UNIQUE (family_id, country, tax_identifier)
) STRICT;

CREATE TABLE books (
  family_id TEXT NOT NULL REFERENCES families(id),
  id TEXT NOT NULL,
  legal_entity_id TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('household', 'project')),
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
  currency TEXT NOT NULL CHECK (currency GLOB '[A-Z][A-Z][A-Z]'),
  time_zone TEXT NOT NULL,
  archived_at TEXT,
  PRIMARY KEY (family_id, id),
  FOREIGN KEY (family_id, legal_entity_id) REFERENCES legal_entities(family_id, id),
  CHECK (kind <> 'household' OR legal_entity_id IS NULL)
) STRICT;
