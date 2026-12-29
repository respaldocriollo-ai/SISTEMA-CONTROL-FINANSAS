import type {Database} from "./database.ts";

// Each source supplies at most ten indexed rows before the final merge.
// Only a manager can read the feed. The username and free-form closure note
// remain in the individual receipt, never in the general notification list.
const closures = [
  ["cash_closures","book"],
  ["cashier_shift_closures","shift"],
  ["cash_account_closures","account"],
].map(([table,scope])=>`SELECT * FROM (
  SELECT 'closure:'||c.id AS entryId,'late_closure' AS kind,c.closed_at AS createdAt,
    c.effective_date AS effectiveDate,c.late_reason AS reason,NULL AS contractName,
    c.id AS closureId,'${scope}' AS closureScope,${scope==="account"?"c.account_id":"NULL"} AS accountId
  FROM ${table} c WHERE c.family_id=? AND c.book_id=? AND c.late_reason IS NOT NULL
  ORDER BY c.closed_at DESC,c.id DESC LIMIT 10
)`);
// D1 supports five terms per compound SELECT. Group the three closure
// scopes with these two minimal post-close sources in one nested union.
const cashSources=[...closures,
  `SELECT * FROM (
    SELECT 'transfer:'||n.transfer_id,'transfer_after_close',n.created_at,t.effective_date,NULL,NULL,NULL,NULL,NULL
    FROM transfer_after_close n JOIN journal_transfers t ON t.family_id=n.family_id AND t.book_id=n.book_id AND t.id=n.transfer_id
    WHERE n.family_id=? AND n.book_id=? ORDER BY n.created_at DESC,n.transfer_id DESC LIMIT 10
  )`,
  `SELECT * FROM (
    SELECT 'finance:'||n.event_id,'finance_after_close',n.recorded_at,f.effective_date,NULL,NULL,NULL,NULL,NULL
    FROM finance_after_close n JOIN finance_events f ON f.family_id=n.family_id AND f.book_id=n.book_id AND f.id=n.event_id
    WHERE n.family_id=? AND n.book_id=? ORDER BY n.recorded_at DESC,n.event_id DESC LIMIT 10
  )`,
];
const feed=`WITH notices AS MATERIALIZED (
  SELECT * FROM (
    SELECT n.entry_id AS entryId,n.kind,n.created_at AS createdAt,j.effective_date AS effectiveDate,
      j.late_reason AS reason,NULL AS contractName,NULL AS closureId,NULL AS closureScope,NULL AS accountId
    FROM journal_notifications n JOIN journal_entries j
      ON n.family_id=j.family_id AND n.book_id=j.book_id AND n.entry_id=j.id
    WHERE n.family_id=? AND n.book_id=?
    ORDER BY n.created_at DESC,n.entry_id DESC LIMIT 10
  ) UNION ALL SELECT * FROM (
    SELECT 'finance:'||f.id,
      CASE WHEN f.reversal_of_event_id IS NULL THEN 'late_finance'
        WHEN f.effective_date<f.local_today THEN 'late_finance_reversal' ELSE 'finance_reversal' END,
      f.recorded_at,f.effective_date,f.reason,c.name,NULL,NULL,NULL
    FROM finance_events f JOIN finance_contracts c ON c.family_id=f.family_id AND c.book_id=f.book_id AND c.id=f.contract_id
    WHERE f.family_id=? AND f.book_id=? AND (f.effective_date<f.local_today OR f.reversal_of_event_id IS NOT NULL)
    ORDER BY f.recorded_at DESC,f.id DESC LIMIT 10
  ) UNION ALL SELECT * FROM (
    SELECT 'activity:'||c.account_id||':'||c.effective_date||':'||c.revision,'cash_activity',
      c.recorded_at,c.effective_date,c.reason,NULL,NULL,NULL,c.account_id
    FROM cash_activity c WHERE c.family_id=? AND c.book_id=? AND (c.revision>1 OR c.reason<>'')
    ORDER BY c.recorded_at DESC,c.account_id,c.effective_date,c.revision LIMIT 10
  ) UNION ALL SELECT * FROM (
    SELECT n.entry_id,'entry_after_close',n.created_at,j.effective_date,j.reversal_reason,NULL,NULL,NULL,NULL
    FROM journal_after_close n JOIN journal_entries j ON j.family_id=n.family_id AND j.book_id=n.book_id AND j.id=n.entry_id
    WHERE n.family_id=? AND n.book_id=? ORDER BY n.created_at DESC,n.entry_id DESC LIMIT 10
  ) UNION ALL SELECT * FROM (
    SELECT * FROM (${cashSources.join(" UNION ALL ")})
    UNION ALL SELECT * FROM (
      SELECT 'resolution:'||v.rowid,'visit_'||v.action,v.recorded_at,v.effective_date,NULL,NULL,NULL,NULL,e.cash_account_id
      FROM visit_resolutions v JOIN journal_entries e ON e.family_id=v.family_id AND e.book_id=v.book_id AND e.id=v.entry_id
      WHERE v.family_id=? AND v.book_id=? ORDER BY v.recorded_at DESC LIMIT 10
    ) UNION ALL SELECT * FROM (
      SELECT 'visit:'||v.entry_id,'visit_'||v.operation,v.recorded_at,e.effective_date,NULL,NULL,NULL,NULL,e.cash_account_id
      FROM visit_adjustments v JOIN journal_entries e ON e.family_id=v.family_id AND e.book_id=v.book_id AND e.id=v.entry_id
      WHERE v.family_id=? AND v.book_id=? ORDER BY v.recorded_at DESC LIMIT 10
    ) UNION ALL SELECT * FROM (
      SELECT 'reception:'||r.seq,CASE WHEN r.action='deliver' THEN 'cash_delivery' ELSE 'drawer_difference' END,
        r.recorded_at,r.effective_date,NULL,NULL,NULL,NULL,NULL
      FROM reception_events r WHERE r.family_id=? AND r.book_id=? AND (r.action='deliver' OR r.expected<>r.amount)
      ORDER BY r.recorded_at DESC,r.seq DESC LIMIT 10
    )
  )
)
SELECT n.*,a.name AS accountName FROM notices n
LEFT JOIN ledger_accounts a ON a.family_id=? AND a.book_id=? AND a.id=n.accountId
WHERE EXISTS (SELECT 1 FROM family_memberships m WHERE m.family_id=? AND m.user_id=?
  AND m.revoked_at IS NULL AND m.role IN ('owner','administrator'))
ORDER BY n.createdAt DESC,n.entryId DESC LIMIT 10`;

export async function journalNotices(db:Database,family:string,book:string,user:string) {
  const pairs=Array.from({length:8+cashSources.length},()=>[family,book]).flat();
  const {results}=await db.prepare(feed).bind(...pairs,family,user).all();
  return results;
}
