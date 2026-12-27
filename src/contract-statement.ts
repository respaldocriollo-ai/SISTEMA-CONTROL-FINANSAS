import type {Database} from "./database.ts";

// Contract debt follows effective dates, unlike the latest snapshot ordered by sequence.
// Principal moves the loan balance. Card fees accrue until the actual card payment.
export const contractStatementSql=`WITH movements AS MATERIALIZED (
  SELECT id,sequence,effective_date,recorded_at,method,operation,reversal_of_event_id,
    principal_minor,interest_minor,fee_minor,delta_minor,effect_sign,contract_kind
  FROM finance_event_deltas
  WHERE family_id=? AND book_id=? AND contract_id=? AND effective_date<=?
  LIMIT 20001
), opening AS (
  SELECT COUNT(*) AS n,CAST(COALESCE(SUM(delta_minor) FILTER(WHERE effective_date<?),0) AS TEXT) AS balance,
    COALESCE(MAX(sequence),0) AS lastSequence
  FROM movements
)
SELECT o.n,o.balance,o.lastSequence,m.id,m.sequence,m.effective_date AS effectiveDate,m.recorded_at AS recordedAt,
  m.method,m.operation,m.reversal_of_event_id AS reversalOf,
  CAST(m.delta_minor AS TEXT) AS deltaMinor,
  CAST(m.effect_sign*m.principal_minor AS TEXT) AS principalMinor,
  CAST(m.effect_sign*m.interest_minor AS TEXT) AS interestMinor,
  CAST(m.effect_sign*m.fee_minor AS TEXT) AS feeMinor,
  CAST(CASE WHEN m.method IS NULL THEN 0 ELSE m.effect_sign*
    (CASE WHEN m.contract_kind='lent' THEN -1 ELSE 1 END)*
    (CASE WHEN m.operation='payment' THEN -1 ELSE 1 END)*
    (m.principal_minor+m.interest_minor+m.fee_minor) END AS TEXT) AS cashMinor
FROM opening o LEFT JOIN movements m ON m.effective_date>=?
ORDER BY m.effective_date,m.sequence LIMIT 1001`;

type StatementRow={
  n:number;balance:string;lastSequence:number;id:string|null;sequence:number;operation:string;
  effectiveDate:string;recordedAt:number;method:string|null;reversalOf:string|null;
  deltaMinor:string;principalMinor:string;interestMinor:string;feeMinor:string;cashMinor:string;
};
export async function contractStatement(db:Database,scope:string[],from:string,to:string,currency:string){
  const {results}=await db.prepare(contractStatementSql).bind(...scope,to,from,from).all<StatementRow>();
  if(results.length>1000 || results[0].n>20000) return;
  const {balance:openingMinor,lastSequence}=results[0];
  let balance=BigInt(openingMinor),increases=0n,decreases=0n,cash=0n;
  const lines=[];
  for(const {balance:_,lastSequence:__,n:___,...entry} of results){
    if(!entry.id) continue;
    const delta=BigInt(entry.deltaMinor);
    if(delta>0n) increases+=delta;
    else decreases-=delta;
    balance+=delta;
    cash+=BigInt(entry.cashMinor);
    lines.push({...entry,balanceMinor:String(balance)});
  }
  return {currency,from,to,lastSequence,openingMinor,increasesMinor:String(increases),decreasesMinor:String(decreases),
    closingMinor:String(balance),cashMinor:String(cash),lines};
}
