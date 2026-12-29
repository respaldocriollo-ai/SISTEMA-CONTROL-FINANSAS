// Shared by the API and the UI. Replay only active receipts in ledger order.
// A principal prepayment does not consume a monthly installment.
export function loanProgress(plan,receipts,balance,prior=plan.progress){
  let unit=BigInt(prior?.unit??plan.installmentMinor),current=BigInt(prior?.current??unit);
  let partial=BigInt(prior?.partial??0),done=prior?.done??0,shorter=prior?.shorter??false;
  let feesPaid=BigInt(prior?.feesPaid??0),interestPaid=BigInt(prior?.interestPaid??0);
  for(const [,action,revised,total,interest=0,fees=0] of [...receipts].sort((a,b)=>a[0]-b[0])){
    if(action==="shorten")shorter=true;
    if(action==="reduce"){
      unit=BigInt(revised);
      // An installment already in progress retains its agreed amount.
      if(!partial)current=unit;
      shorter=false;
    }
    if(action)continue;
    partial+=BigInt(total);
    interestPaid+=BigInt(interest);
    feesPaid+=BigInt(fees);
    if(partial>=current && done<plan.remaining-1){
      partial-=current;
      done++;
      current=unit;
      const covered=Math.min(plan.remaining-1-done,Number(partial/unit));
      done+=covered;
      partial-=BigInt(covered)*unit;
      interestPaid=feesPaid=0n;
    }
  }
  if(!BigInt(balance))done=plan.remaining;
  return {done,shorter,unit:String(unit),current:String(current),partial:String(partial),
    interestPaid:String(interestPaid),feesPaid:String(feesPaid)};
}

export function projectedCosts(plan,balance){
  const interest=(BigInt(balance)*BigInt(plan.rateUnits??0)+6000000n)/12000000n;
  return interest+BigInt(plan.adminMinor??0)+BigInt(plan.insuranceMinor??0);
}

export function loanDate(plan,i){
  if(!i)return plan.firstDue;
  const [y,m,d]=plan.firstDue.split("-").map(Number);
  const last=new Date(Date.UTC(y,m+i,0));
  last.setUTCDate(Math.min(plan.dueDay??d,last.getUTCDate()));
  return last.toISOString().slice(0,10);
}

// Amounts are integer minor units. An unknown interest rate stays unknown.
// Only project the future. Actual debt always comes from posted principal.
export function loanDates(plan){
  const {done,shorter,unit,current,partial,feesPaid,interestPaid}=plan.progress??loanProgress(plan,[],plan.balanceMinor);
  const insurance=BigInt(plan.insuranceMinor??0),admin=BigInt(plan.adminMinor??0);
  const rows=[];
  let balance=BigInt(plan.balanceMinor);
  if(!balance)return rows;
  for(let i=done;i<plan.remaining;i++){
    const part=i===done?BigInt(partial):0n;
    const due=loanDate(plan,i);
    const number=(plan.paid??0)+i+1;
    const reference=BigInt(i===done?current:unit)-part;
    const feesAlready=i===done?BigInt(feesPaid):0n;
    const interestAlready=i===done?BigInt(interestPaid):0n;
    const fees=insurance+admin>feesAlready?insurance+admin-feesAlready:0n;
    const last=i===plan.remaining-1;
    if(plan.rateUnits==null){
      // Without terms the bank's monthly amount is the only reliable estimate.
      // The remaining principal supplies a lower bound, not an inferred rate.
      const floor=balance+fees;
      const amount=(last && reference<floor)||(shorter && reference>=floor)?floor:reference;
      rows.push({number,due,part,amount});
      if(shorter && reference>=floor)break;
      balance=floor>amount?floor-amount:0n;
      continue;
    }
    const opening=balance+part-feesAlready-interestAlready;
    const accrued=(opening*BigInt(plan.rateUnits)+6000000n)/12000000n;
    const interest=accrued>interestAlready?accrued-interestAlready:0n;
    const capacity=reference-interest-fees;
    const principal=last||capacity>=balance?balance:capacity>0n?capacity:0n;
    balance-=principal;
    rows.push({number,due,part,amount:principal+interest+fees,principal,interest,fees,balance});
    if(!balance)break;
  }
  return rows;
}
