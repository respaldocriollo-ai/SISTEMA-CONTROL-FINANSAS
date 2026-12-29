// Both preflight and the UPDATE itself must check the same sources. All table
// names and aliases here are fixed by the application, never taken from a URL.
const activityTables = [
  "journal_entries", "journal_transfers", "cash_closures", "cashier_shift_closures",
  "cash_account_closures", "reception_events", "cash_activity", "free_visits",
  "account_reconciliations", "finance_events", "invoice_inbox_batches", "inventory_movements",
];

export function bookHasActivity(alias:"book"|"books") {
  return "(" + activityTables.map(table=>
    `EXISTS (SELECT 1 FROM ${table} activity WHERE activity.family_id=${alias}.family_id AND activity.book_id=${alias}.id)`
  ).join(" OR ") + ")";
}
