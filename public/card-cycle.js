import {loanDates,loanProgress} from "./loan-cycle.js";
// Civil dates only. Clamp a short month without losing the contractual day in March.
export function inMonth(date,offset,day){
  const [y,m]=date.split("-").map(Number);
  const last=new Date(Date.UTC(y,m+offset,0));
  last.setUTCDate(Math.min(day,last.getUTCDate()));
  return last.toISOString().slice(0,10);
}
export function purchaseDue(date,card){
  const close=inMonth(date,date>inMonth(date,0,card.cutDay)?1:0,card.cutDay);
  const due=inMonth(close,0,card.dueDay);
  return due>close?due:inMonth(close,1,card.dueDay);
}
export function cutoff(due,card){
  const current=inMonth(due,0,card.cutDay);
  return current<due?current:inMonth(due,-1,card.cutDay);
}
export function suggestedDue(asOf,purchase,paid,card){
  if(purchase){
    const first=purchaseDue(purchase,card);
    return paid?inMonth(first,paid,card.dueDay):first;
  }
  const next=inMonth(asOf,0,card.dueDay);
  return next>=asOf?next:inMonth(asOf,1,card.dueDay);
}
export function cardDates(plan,card){return [...installments(plan,card)];}
function* installments(plan,card){
  const unit=BigInt(plan.installmentMinor),paid=BigInt(plan.paidSinceMinor);
  let balance=BigInt(plan.balanceMinor);
  for(let i=plan.remaining-plan.remainingNow;i<plan.remaining && balance>0n;i++){
    const due=i?inMonth(plan.firstDue,i,card.dueDay):plan.firstDue;
    const part=paid>BigInt(i)*unit?paid-BigInt(i)*unit:0n;
    const amount=i===plan.remaining-1 || unit-part>balance?balance:unit-part;
    yield {due,amount,part,number:(plan.paid??0)+i+1,cut:cutoff(due,card)};
    balance-=amount;
  }
}
export function urgency(due,today){
  const days=(Date.parse(due)-Date.parse(today))/86400000;
  return days<0?"overdue":days===0?"today":days<=7?"soon":"future";
}
export function summarize(facts,today) {
  const cards=new Map(),items=[];
  let paidThisMonth=0n;
  const unscheduled=[];
  for(const fact of facts){
    if(fact.kind==="paid"){
      if(fact.day!==today.slice(0,7))throw Error("Period changed");
      paidThisMonth=BigInt(fact.amount);
      continue;
    }
    if(fact.kind==="unscheduled"){unscheduled.push(fact);continue;}
    if(fact.kind==="loan"){
      const plan=JSON.parse(fact.terms);
      const progress=loanProgress(plan,JSON.parse(fact.paid),fact.amount);
      for(const row of loanDates({...plan,progress,balanceMinor:fact.amount})){
        items.push({...row,card:fact.name,plan:plan.name,group:"loan"});
        if(row.due.slice(0,7)>today.slice(0,7) && urgency(row.due,today)==="future")break;
      }
      continue;
    }
    if(fact.kind==="bill"||fact.kind==="loanBill"){
      items.push({card:fact.name,due:fact.day,amount:BigInt(fact.amount),part:BigInt(fact.paid),
        group:fact.kind==="bill"?"bill":"loan",manual:true});
      continue;
    }
    if(!cards.has(fact.id)) cards.set(fact.id,{card:fact,regular:[],manual:false,credit:0n});
    const group=cards.get(fact.id);
    const amount=BigInt(fact.amount);
    if(fact.kind==="plan"){
      const plan=JSON.parse(fact.terms);
      const remainingNow=Math.max(1,plan.remaining-Number(BigInt(fact.paid)/BigInt(plan.installmentMinor)));
      for(const row of installments({...plan,remainingNow,balanceMinor:amount,paidSinceMinor:fact.paid},fact)){
        if(row.due.slice(0,7)>today.slice(0,7) && urgency(row.due,today)==="future"){
          // Keep the first later installment for a preview even across a year boundary.
          items.push({...row,card:fact.name,plan:plan.name});
          break;
        }
        items.push({...row,card:fact.name,plan:plan.name});
      }
    }else if(fact.kind==="manual"){
      group.manual=true;
      items.push({card:fact.name,due:fact.day,amount,part:BigInt(fact.paid),manual:true});
    }else if(!fact.day)group.credit-=amount;
    else group.regular.push({day:fact.day,amount});
  }
  for(const {card,regular,manual,credit} of cards.values()){
    // Linked manual bills replace the estimate for ordinary purchases on this card.
    if(manual)continue;
    let available=credit;
    const cycles=new Map();
    for(const {day,amount} of regular){
      const due=purchaseDue(day,card);
      cycles.set(due,(cycles.get(due)??0n)+amount);
    }
    for(const due of [...cycles.keys()].sort()){
      const gross=cycles.get(due),part=available<gross?available:gross;
      available-=part;
      if(gross>part)items.push({card:card.name,due,cut:cutoff(due,card),amount:gross-part,part});
    }
  }
  items.sort((a,b)=>a.due.localeCompare(b.due));
  const totals={loan:0n,card:0n,bill:0n};
  let month=0n,prior=0n,overdue=0n,soon=0n;
  const period=today.slice(0,7);
  for(const item of items){
    const date=item.due.slice(0,7);
    if(date===period){month+=item.amount;totals[item.group??"card"]+=item.amount;}
    if(date<period)prior+=item.amount;
    item.state=urgency(item.due,today);
    if(item.state==="overdue")overdue+=item.amount;
    if(item.state==="soon"||item.state==="today")soon+=item.amount;
  }
  return {month,prior,overdue,soon,items,totals,paidThisMonth,unscheduled};
}
