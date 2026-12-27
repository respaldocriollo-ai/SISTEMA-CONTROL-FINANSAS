import {authenticatedUserSql} from "./identity/routes.ts";

// One snapshot for the category and detail totals. Keep JSON groups small enough
// for D1 even with multi-byte notes. Only SQLite encoders handle user content.
// A single authorized scope supplies both indexed scans. No cashier grants.
// The totals row exists even for an empty period and carries both access flags.
export const reportSql=`WITH actor AS MATERIALIZED (${authenticatedUserSql}),
scope AS MATERIALIZED (
  SELECT b.family_id,b.id,b.currency FROM actor
  JOIN family_memberships m ON m.user_id=actor.id AND m.family_id=? AND m.revoked_at IS NULL
  JOIN books b ON b.family_id=m.family_id AND b.id=?
), movements AS MATERIALIZED (
        SELECT entry.id AS id, entry.effective_date AS effectiveDate,
          CASE WHEN original.id IS NULL THEN entry.kind ELSE original.kind END AS kind,
          CAST(entry.amount_minor AS TEXT) AS amountMinor,
          CAST(CASE WHEN original.id IS NULL THEN entry.amount_minor ELSE -entry.amount_minor END AS TEXT) AS signedMinor,
          entry.supplier_id AS supplierId, entry.supplier_name AS supplierName,
          entry.note, entry.late_reason AS lateReason, entry.created_at AS createdAt,
          entry.reversal_of_entry_id AS reversalOfEntryId, entry.reversal_reason AS reversalReason,
          entry.import_batch_id AS importBatchId, entry.import_row_number AS importRowNumber,
          CASE WHEN original.id IS NULL THEN entry.attendance_record ELSE original.attendance_record END AS attendanceRecord,
          (SELECT reversal.id FROM journal_entries reversal WHERE reversal.family_id = entry.family_id
            AND reversal.book_id = entry.book_id AND reversal.reversal_of_entry_id = entry.id LIMIT 1) AS reversedByEntryId,
          category.id AS accountId,category.name AS categoryName, entry.payment_lines AS paymentsJson, NULL AS financeOperation
        FROM journal_entries entry LEFT JOIN journal_entries original
          ON original.family_id = entry.family_id AND original.book_id = entry.book_id
          AND original.id = entry.reversal_of_entry_id
        JOIN ledger_accounts category ON category.family_id = entry.family_id AND category.book_id = entry.book_id
          AND category.id = entry.category_account_id
        WHERE (entry.family_id,entry.book_id)=(SELECT family_id,id FROM scope) AND entry.effective_date BETWEEN ? AND ?
        UNION ALL
        SELECT 'finance:'||f.id||':'||p.ordinal, f.effective_date, a.kind,
          CAST(p.amount_minor AS TEXT),
          CAST(CASE WHEN (p.side='debit')=(a.kind='expense') THEN p.amount_minor ELSE -p.amount_minor END AS TEXT),
          NULL,NULL,c.name,CASE WHEN f.reversal_of_event_id IS NULL THEN f.reason END,f.recorded_at,
          'finance:'||f.reversal_of_event_id||':'||p.ordinal,CASE WHEN f.reversal_of_event_id IS NOT NULL THEN f.reason END,
          NULL,NULL,NULL,'finance:'||r.id||':'||p.ordinal,a.id,a.name,
          json_array(json_object('method',COALESCE(f.method,'own_card_accrual'),'amountMinor',CAST(p.amount_minor AS TEXT))),
          f.operation
        FROM finance_events f JOIN finance_postings p ON p.family_id=f.family_id AND p.book_id=f.book_id AND p.event_id=f.id
        JOIN ledger_accounts a ON a.family_id=p.family_id AND a.book_id=p.book_id AND a.id=p.account_id
          AND a.kind IN ('income','expense')
        JOIN finance_contracts c ON c.family_id=f.family_id AND c.book_id=f.book_id AND c.id=f.contract_id
        LEFT JOIN finance_events r ON r.family_id=f.family_id AND r.book_id=f.book_id AND r.reversal_of_event_id=f.id
        WHERE (f.family_id,f.book_id)=(SELECT family_id,id FROM scope) AND f.effective_date BETWEEN ? AND ?
        ORDER BY effectiveDate,createdAt,id LIMIT 1001
), totals AS (
  SELECT accountId,categoryName AS name,kind,
    SUM(CASE WHEN kind='income' THEN CAST(signedMinor AS INTEGER) ELSE 0 END) AS income,
    SUM(CASE WHEN kind='expense' THEN CAST(signedMinor AS INTEGER) ELSE 0 END) AS expense,
    COUNT(*) AS n
  FROM movements GROUP BY accountId,categoryName,kind
  ORDER BY categoryName COLLATE NOCASE,accountId
), details AS (
  SELECT *,ROW_NUMBER() OVER (ORDER BY effectiveDate,createdAt,id) AS position
  FROM movements ORDER BY effectiveDate,createdAt,id
)
SELECT 0 AS part,COUNT(*) AS n,EXISTS(SELECT 1 FROM actor) AS authenticated,
  (SELECT currency FROM scope) AS currency,CAST(COALESCE(SUM(income),0) AS TEXT) AS incomeMinor,
  CAST(COALESCE(SUM(expense),0) AS TEXT) AS expenseMinor,
  json_group_array(json_object('accountId',accountId,'name',name,'kind',kind,
    'incomeMinor',CAST(income AS TEXT),'expenseMinor',CAST(expense AS TEXT),
    'entryCount',CAST(n AS TEXT),'netMinor',CAST(income-expense AS TEXT))) AS payload
FROM totals
UNION ALL
SELECT 1+(position-1)/100 AS part,COUNT(*),NULL,NULL,NULL,NULL,
  json_group_array(json_object(
    'id',id,'effectiveDate',effectiveDate,'kind',kind,'amountMinor',amountMinor,'signedMinor',signedMinor,
    'supplierId',supplierId,'supplierName',supplierName,'note',note,'lateReason',lateReason,
    'reversalOfEntryId',reversalOfEntryId,'reversalReason',reversalReason,'importBatchId',importBatchId,
    'importRowNumber',importRowNumber,'attendanceRecord',attendanceRecord,'reversedByEntryId',reversedByEntryId,
    'categoryName',categoryName,'financeOperation',financeOperation,
    'createdAt',strftime('%Y-%m-%dT%H:%M:%fZ',createdAt/1000.0,'unixepoch'),
    'isReversal',json(CASE WHEN reversalOfEntryId IS NULL THEN 'false' ELSE 'true' END),
    'isReversed',json(CASE WHEN reversedByEntryId IS NULL THEN 'false' ELSE 'true' END),
    'payments',json((SELECT json_group_array(json_object('method',json_extract(value,'$.method'),
      'amountMinor',CAST(json_extract(value,'$.amountMinor') AS TEXT),
      'signedMinor',(CASE WHEN substr(d.signedMinor,1,1)='-' THEN '-' ELSE '' END)||json_extract(value,'$.amountMinor')))
      FROM json_each(COALESCE(d.paymentsJson,json_array(json_object('method','unspecified','amountMinor',d.amountMinor))))))
  ))
FROM details d GROUP BY (position-1)/100 ORDER BY part`;
