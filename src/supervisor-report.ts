import type {Database} from "./database.ts";

type Method = {method:string; incomeMinor:string; expenseMinor:string};
type Turnover = {
  date:string; incomeMinor:string; expenseMinor:string; cashIncomeMinor:string; cashExpenseMinor:string;
  methods:Method[];
};
type Shift = {
  date:string; closedAt:number; opening:string; counted:string; cash:string; transfer:string;
  deposit:string; creditCard:string; debitCard:string; legacyCard:string; other:string; incomplete:number; changed:number;
};

type Scope = {familyId:string; bookId:string; accountId:string; userId:string; grantId:string;
  from:string; to:string; currency:string; session:string};

// The view is authoritative for both scope discovery and consumption. Re-check
// the same grant and session after loading all sections, even if the user has
// since been granted the same cash account under a different assignment.
const permitted = `SELECT a.family_id,a.book_id,a.account_id FROM active_supervisor_accounts a
  JOIN sessions s ON s.user_id=a.user_id AND s.token_hash=? AND s.revoked_at IS NULL
    AND s.expires_at>unixepoch('subsec')*1000
  WHERE a.family_id=? AND a.book_id=? AND a.account_id=? AND a.user_id=? AND a.grant_id=?`;

export async function supervisorReport(db:Database,scope:Scope) {
  const {session,familyId,bookId,accountId,userId,grantId,from,to,currency}=scope;
  const params=[session,familyId,bookId,accountId,userId,grantId];
  // Only the payment lines paid to this account, even on a split-account sale.
  // A refund subtracts from collections on the refund date. Reversing an
  // expense likewise lowers expenses instead of inflating sales.
  const {results:payments}=await db.prepare(`WITH allowed AS MATERIALIZED (${permitted})
    SELECT e.effective_date AS date,p.method,
      CAST(SUM(CASE WHEN credit.delta_minor IS NULL THEN 0
        WHEN e.reversal_of_entry_id IS NULL THEN -credit.delta_minor ELSE credit.delta_minor END) AS TEXT) AS applied,
      CAST(SUM(CASE WHEN e.kind='income' AND e.reversal_of_entry_id IS NULL THEN p.amount_minor
                    WHEN e.kind='expense' AND e.reversal_of_entry_id IS NOT NULL THEN -p.amount_minor ELSE 0 END) AS TEXT) AS incomeMinor,
      CAST(SUM(CASE WHEN e.kind='expense' AND e.reversal_of_entry_id IS NULL THEN p.amount_minor
                    WHEN e.kind='income' AND e.reversal_of_entry_id IS NOT NULL THEN -p.amount_minor ELSE 0 END) AS TEXT) AS expenseMinor
    FROM allowed a CROSS JOIN journal_entries e ON e.family_id=a.family_id AND e.book_id=a.book_id
      CROSS JOIN journal_payments p ON p.family_id=e.family_id AND p.book_id=e.book_id
        AND p.entry_id=e.id AND p.account_id=a.account_id
      LEFT JOIN change_events credit ON credit.family_id=e.family_id AND credit.book_id=e.book_id
        AND credit.account_id=p.account_id AND p.method='cash' AND credit.kind='apply'
        AND credit.entry_id=COALESCE(e.reversal_of_entry_id,e.id)
    WHERE e.effective_date BETWEEN ? AND ?
    GROUP BY e.effective_date,p.method ORDER BY e.effective_date,p.method`)
    .bind(...params,from,to).all<Method & {date:string;applied:string}>();
  const days=new Map<string,Turnover>();
  for(const {date,applied,...line} of payments) {
    const row:Turnover=days.get(date)??{date,incomeMinor:"0",expenseMinor:"0",cashIncomeMinor:"0",cashExpenseMinor:"0",methods:[]};
    row.incomeMinor=String(BigInt(row.incomeMinor)+BigInt(line.incomeMinor));
    row.expenseMinor=String(BigInt(row.expenseMinor)+BigInt(line.expenseMinor));
    if(line.method==="cash"){
      // A credit settles part of today's price without adding cash again.
      if(applied!=="0"){
        row.methods.push({method:"credit_applied",incomeMinor:applied,expenseMinor:"0"});
        line.incomeMinor=String(BigInt(line.incomeMinor)-BigInt(applied));
      }
      row.cashIncomeMinor=line.incomeMinor;
      row.cashExpenseMinor=line.expenseMinor;
    }
    row.methods.push(line);
    days.set(date,row);
  }
  // A shift spans its cashier's historical grant. Never expose an aggregate
  // that also includes another cash account, even one that is now archived.
  const {results:shifts}=await db.prepare(`WITH allowed AS MATERIALIZED (${permitted})
    SELECT c.effective_date AS date,c.closed_at AS closedAt,c.unspecified_count AS incomplete,
      CAST(c.opening_cash_minor AS TEXT) AS opening,CAST(c.counted_cash_minor AS TEXT) AS counted,
      CAST(c.cash_net_minor AS TEXT) AS cash,CAST(c.transfer_net_minor AS TEXT) AS transfer,
      CAST(c.deposit_net_minor AS TEXT) AS deposit,CAST(c.credit_card_net_minor AS TEXT) AS creditCard,
      CAST(c.debit_card_net_minor AS TEXT) AS debitCard,CAST(c.card_net_minor AS TEXT) AS legacyCard,
      CAST(c.other_net_minor AS TEXT) AS other,
      CASE WHEN EXISTS (
        SELECT 1 FROM journal_entries e WHERE e.family_id=c.family_id AND e.book_id=c.book_id
          AND e.cashier_grant_id=c.grant_id AND e.effective_date=c.effective_date AND e.created_at>c.closed_at
      ) OR EXISTS (
        SELECT 1 FROM finance_events f WHERE f.family_id=c.family_id AND f.book_id=c.book_id
          AND f.cash_account_id=a.account_id AND f.effective_date=c.effective_date AND f.recorded_at>=c.closed_at
      ) OR EXISTS (
        SELECT 1 FROM change_events x WHERE x.family_id=c.family_id AND x.book_id=c.book_id
          AND x.account_id=a.account_id AND x.effective_date=c.effective_date AND x.grant_id=c.grant_id
          AND x.created_at>=c.closed_at
      ) THEN 1 ELSE 0 END AS changed
    FROM allowed a CROSS JOIN cashier_shift_closures c ON c.family_id=a.family_id AND c.book_id=a.book_id
      JOIN cashier_accounts ca ON ca.grant_id=c.grant_id AND ca.family_id=c.family_id AND ca.book_id=c.book_id
        AND ca.account_id=a.account_id
    WHERE c.effective_date BETWEEN ? AND ?
      AND NOT EXISTS (SELECT 1 FROM cashier_accounts other JOIN ledger_accounts l ON l.family_id=other.family_id
        AND l.book_id=other.book_id AND l.id=other.account_id AND l.kind='cash'
        WHERE other.grant_id=c.grant_id AND other.account_id<>a.account_id)
    ORDER BY c.effective_date,c.closed_at,c.id LIMIT 5001`).bind(...params,from,to).all<Shift>();
  if(!await db.prepare(permitted).bind(...params).first())return;
  if(shifts.length>5000)return {overflow:true as const};
  return {familyId,bookId,accountId,grantId,currency,days:[...days.values()],shifts:shifts.map(row=>{
    const expected=BigInt(row.opening)+BigInt(row.cash);
    return {...row,expected:String(expected),difference:String(BigInt(row.counted)-expected)};
  })};
}
