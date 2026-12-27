-- No duplicate inbox rows. Include historical entries that already have an audit trail.
CREATE INDEX finance_notice_feed ON finance_events(family_id,book_id,recorded_at DESC,id DESC)
WHERE effective_date<local_today OR reversal_of_event_id IS NOT NULL;
