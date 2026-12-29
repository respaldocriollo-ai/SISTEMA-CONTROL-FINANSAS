-- Immutable reviews reuse the unique delivery reference and the same revision
-- as the shift. NULL on older closes means the entire count carried over.
ALTER TABLE reception_events ADD COLUMN reserve INTEGER
  CHECK(reserve IS NULL OR (action='close' AND reserve BETWEEN 0 AND amount));
ALTER TABLE reception_events ADD COLUMN decision TEXT
  CHECK(decision IS NULL OR (action='confirm' AND decision IN ('accepted','disputed','adjusted')));
ALTER TABLE reception_events ADD COLUMN received INTEGER
  CHECK(received IS NULL OR (action='confirm' AND received BETWEEN 0 AND 1000000000000));

-- Only ids of outstanding reviews. Avoid scanning every historical shift
-- each time a manager opens a project without any pending items.
CREATE TABLE reception_inbox (
  seq INTEGER PRIMARY KEY REFERENCES reception_events(seq),
  family_id TEXT NOT NULL, book_id TEXT NOT NULL, actor TEXT NOT NULL
) STRICT;
CREATE INDEX reception_unread ON reception_inbox(family_id, book_id, seq DESC);
INSERT INTO reception_inbox
  SELECT r.seq,r.family_id,r.book_id,r.actor FROM reception_events r
  WHERE r.action IN ('open','fund','deliver','close')
    AND NOT EXISTS(SELECT 1 FROM reception_events x WHERE x.delivery=r.seq);
CREATE TRIGGER reception_queue AFTER INSERT ON reception_events
WHEN NEW.action IN ('open','fund','deliver','close') BEGIN
  INSERT INTO reception_inbox VALUES(NEW.seq,NEW.family_id,NEW.book_id,NEW.actor);
END;
CREATE TRIGGER reception_reviewed AFTER INSERT ON reception_events
WHEN NEW.action='confirm' BEGIN
  DELETE FROM reception_inbox WHERE seq=NEW.delivery;
END;

-- Only an explicit owner's withdrawal at opening is a payout. A missing
-- amount or a bank deposit is never treated as cash handed to a manager.
CREATE VIEW reception_review_amounts AS
  SELECT r.*,
    CASE WHEN action='deliver' THEN amount
         WHEN action='close' THEN amount-COALESCE(reserve,amount)
         WHEN action='open' AND opening_reason='owner_withdrawal' THEN expected-amount
    END AS due
  FROM reception_events r WHERE action IN ('open','fund','deliver','close');

CREATE TRIGGER reception_review_guard BEFORE INSERT ON reception_events
WHEN NEW.action='confirm' AND NOT EXISTS (
  SELECT 1 FROM reception_review_amounts r
  WHERE r.seq=NEW.delivery AND r.family_id=NEW.family_id AND r.book_id=NEW.book_id
    AND r.actor<>NEW.actor AND r.effective_date=NEW.effective_date
    AND (NEW.decision='accepted' OR (NEW.decision IN ('disputed','adjusted') AND length(trim(NEW.note))>0))
    AND CASE
      WHEN r.due IS NULL THEN NEW.decision<>'adjusted' AND NEW.received IS NULL
      WHEN NEW.decision='accepted' THEN NEW.received=r.due
      WHEN NEW.decision='disputed' THEN NEW.received=0
      WHEN r.action='close' THEN NEW.received BETWEEN 0 AND r.amount AND NEW.received<>r.due
      ELSE NEW.received>0 AND NEW.received<r.due
    END
) BEGIN SELECT RAISE(ABORT,'INVALID_RECEPTION_REVIEW'); END;
