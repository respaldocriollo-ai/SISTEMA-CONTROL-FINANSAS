import {loanProgress,loanDate} from "../public/loan-cycle.js";
import type {Database} from "./database.ts";

type Plan={
  name:string;remaining:number;total?:number;paid?:number;
  loanDate?:string;dueDay?:number;rateUnits?:number;insuranceMinor?:string;adminMinor?:string;
  purchaseDate?:string;paidMinor?:string;originalMinor?:string;firstDue:string;installmentMinor:string;
};

function due(first:string,offset:number,day?:number){
  const [y,m,d]=first.split("-").map(Number);
  const end=new Date(Date.UTC(y,m+offset,0));
  end.setUTCDate(Math.min(offset && day ? day : d,end.getUTCDate()));
  return end.toISOString().split("T")[0];
}

const minor=(n:unknown,allowZero=false)=>typeof n==="string" &&
  /^(0|[1-9]\d{0,12})$/.test(n) && Number(n)<=1e12 && (allowZero || Number(n)>0);
const count=(n:unknown):n is number=>typeof n==="number" && Number.isInteger(n) && n>=0 && n<=600;

export function readOpening(value:unknown,cutoff:string,loanOriginal?:string):Plan|undefined{
  if(!value || typeof value!=="object" || Array.isArray(value))return;
  const plan=value as Plan;
  const {name,firstDue,purchaseDate,installmentMinor,remaining,paidMinor,originalMinor}=plan;
  if(Object.keys(plan).some(k=>!["name","purchaseDate",...(loanOriginal===undefined?[]:["loanDate","dueDay","rateUnits","insuranceMinor","adminMinor"]),"firstDue","installmentMinor","remaining","paid","total","paidMinor","originalMinor"].includes(k))
    || typeof name!=="string" || !name.trim() || name.length>80 || /[\p{Cc}\p{Cf}]|(?:\p{Nd}[ ./-]*){12}/u.test(name.normalize("NFKC"))
    || !count(remaining) || !remaining || !minor(installmentMinor)
    || typeof firstDue!=="string" || !/^[1-9]\d{3}-\d\d-\d\d$/.test(firstDue)
    || (purchaseDate!==undefined && (loanOriginal!==undefined || typeof purchaseDate!=="string"
      || !/^[1-9]\d{3}-\d\d-\d\d$/.test(purchaseDate) || !Number.isFinite(Date.parse(purchaseDate))
      || new Date(purchaseDate).toISOString().slice(0,10)!==purchaseDate || purchaseDate>cutoff || purchaseDate>firstDue))
    || !Number.isFinite(Date.parse(firstDue)) || new Date(firstDue).toISOString().slice(0,10)!==firstDue
    || due(firstDue,remaining-1).length!==10
    || (paidMinor!==undefined && !minor(paidMinor,true))
    || (originalMinor!==undefined && (!minor(originalMinor) || (loanOriginal && originalMinor!==loanOriginal))))return;
  if(plan.loanDate!==undefined){
    const d=plan.loanDate;
    if(typeof d!=="string" || !/^[1-9]\d{3}-\d\d-\d\d$/.test(d) || !Number.isFinite(Date.parse(d))
      || new Date(d).toISOString().slice(0,10)!==d || d>cutoff || d>firstDue)return;
  }
  if(plan.dueDay!==undefined && (!count(plan.dueDay)||plan.dueDay<1||plan.dueDay>31))return;
  if(plan.rateUnits!==undefined && (!Number.isSafeInteger(plan.rateUnits)||plan.rateUnits<0||plan.rateUnits>1000000))return;
  for(const cost of [plan.insuranceMinor,plan.adminMinor])if(cost!==undefined && !minor(cost,true))return;
  if(BigInt(plan.insuranceMinor??0)+BigInt(plan.adminMinor??0)>=BigInt(installmentMinor))return;
  if(plan.total!==undefined || plan.paid!==undefined){
    if((plan.total!==undefined && !count(plan.total)) || (plan.paid!==undefined && !count(plan.paid)))return;
    const total=plan.total??(remaining+plan.paid!);
    const paid=plan.paid??(total-remaining);
    if(!count(total) || !count(paid) || paid+remaining!==total)return;
    return {...plan,name:name.trim(),originalMinor:loanOriginal??originalMinor,paid,total};
  }
  return {...plan,name:name.trim(),originalMinor:loanOriginal??originalMinor};
}

// The sequence cut applies to receipts and their reversals, including when
// the plan spans more than one page of account history.
export function loanReceipts(at:string){
  return `(SELECT json_group_array(json_array(x.sequence,x.loan_action,x.revised_minor,
    x.principal_minor+x.interest_minor+x.fee_minor,x.interest_minor,x.fee_minor))
    FROM finance_events x WHERE x.family_id=p.family_id AND x.book_id=p.book_id
      AND x.contract_id=p.contract_id AND x.plan_id=p.id AND x.operation='payment'
      AND x.reversal_of_event_id IS NULL AND x.sequence<=${at}
      AND NOT EXISTS(SELECT 1 FROM finance_events r WHERE r.family_id=x.family_id AND r.book_id=x.book_id
        AND r.reversal_of_event_id=x.id AND r.sequence<=${at}))`;
}

// Use the sequence from page one for all sums and reversals. A concurrent
// payment belongs to the next refresh, never to only one side of the summary.
export async function openingPlans(db:Database,scope:string[],sequence:number,dueDay?:number){
  const {results}=await db.prepare(`SELECT p.id,p.plan_terms terms,
      ${dueDay===undefined?loanReceipts("?"):"NULL"} receipts,CAST(p.principal_minor AS TEXT) principalMinor,
      CAST(SUM(CASE WHEN m.operation IN ('opening','disbursement') THEN m.principal_minor
        WHEN m.reversal_of_event_id IS NULL THEN -m.principal_minor ELSE m.principal_minor END) AS TEXT) balanceMinor,
      CAST(SUM(CASE WHEN m.operation IN ('opening','disbursement') THEN 0 ELSE
        (CASE WHEN m.reversal_of_event_id IS NULL THEN 1 ELSE -1 END)*
        (m.principal_minor+m.interest_minor+m.fee_minor) END) AS TEXT) paidSinceMinor
    FROM finance_events p CROSS JOIN finance_events m ON m.family_id=p.family_id AND m.book_id=p.book_id
      AND m.contract_id=p.contract_id AND m.plan_id=p.id AND m.sequence<=?
    WHERE p.family_id=? AND p.book_id=? AND p.contract_id=? AND p.operation IN ('opening','disbursement') AND p.plan_terms IS NOT NULL
      AND p.reversal_of_event_id IS NULL AND p.sequence<=?
      AND NOT EXISTS(SELECT 1 FROM finance_events r WHERE r.family_id=p.family_id AND r.book_id=p.book_id
        AND r.reversal_of_event_id=p.id AND r.sequence<=?)
    GROUP BY p.id ORDER BY p.sequence`).bind(...(dueDay===undefined?[sequence,sequence]:[]),sequence,...scope,sequence,sequence)
    .all<{receipts:string|null;terms:string;id:string;principalMinor:string;balanceMinor:string;paidSinceMinor:string}>();
  return results.map(({terms,receipts,...row})=>{
    const plan=JSON.parse(terms) as Plan;
    if(receipts){
      const progress=loanProgress(plan,JSON.parse(receipts),row.balanceMinor);
      const remainingNow=plan.remaining-progress.done;
      return {...plan,...row,progress,remainingNow,paidNow:plan.paid===undefined?null:plan.paid+progress.done,
        nextDue:remainingNow?loanDate(plan,progress.done):null};
    }
    const covered=BigInt(row.paidSinceMinor)/BigInt(plan.installmentMinor);
    const remainingNow=row.balanceMinor==="0"?0:Math.max(1,plan.remaining-Number(covered));
    const done=plan.remaining-remainingNow;
    return {...plan,...row,remainingNow,paidNow:plan.paid===undefined?null:plan.paid+done,
      nextDue:remainingNow?due(plan.firstDue,done,dueDay):null};
  });
}
