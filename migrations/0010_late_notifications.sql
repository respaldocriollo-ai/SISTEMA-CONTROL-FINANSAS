CREATE TABLE journal_notifications (
  family_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  entry_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind = 'late_entry'),
  PRIMARY KEY (family_id, book_id, entry_id),
  FOREIGN KEY (family_id, book_id, entry_id) REFERENCES journal_entries(family_id, book_id, id)
) STRICT;
CREATE INDEX journal_notifications_feed ON journal_notifications(family_id, book_id, created_at DESC, entry_id DESC);

CREATE TRIGGER notify_late_entry AFTER INSERT ON journal_entries
WHEN NEW.late_reason IS NOT NULL
BEGIN
  INSERT INTO journal_notifications VALUES (NEW.family_id, NEW.book_id, NEW.id, NEW.created_at, 'late_entry');
END;
