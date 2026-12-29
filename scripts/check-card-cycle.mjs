import {strict as assert} from "node:assert";
import {purchaseDue,suggestedDue,cutoff,cardDates,summarize,urgency} from "../public/card-cycle.js";
const card={cutDay:15,dueDay:30};
assert.equal(purchaseDue("2026-12-15",card),"2026-12-30");
assert.equal(purchaseDue("2026-12-20",card),"2027-01-30");
assert.equal(suggestedDue("2026-12-29","2026-12-20",1,card),"2027-02-28");
assert.equal(purchaseDue("2024-01-31",{cutDay:31,dueDay:8}),"2024-02-08");
assert.equal(cutoff("2024-03-08",{cutDay:31,dueDay:8}),"2024-02-29");
assert.equal(urgency("2027-01-01","2026-12-25"),"soon");
assert.equal(urgency("2027-01-01","2026-12-24"),"future");
const terms={firstDue:"2024-01-30",remaining:3,installmentMinor:"5000",paid:9,name:"Plan"};
const dates=cardDates({...terms,remainingNow:3,balanceMinor:"11700",paidSinceMinor:"2000"},card);
assert.deepEqual(dates.map(row=>[row.number,row.due,row.amount]),[
  [10,"2024-01-30",3000n],[11,"2024-02-29",5000n],[12,"2024-03-30",3700n]
]);
const plan={...card,id:"a",name:"A",kind:"plan",terms:JSON.stringify(terms),paid:"2000",amount:"11700"};
const bill={...card,id:"b",name:"B",kind:"regular",day:"2024-02-01",amount:"7500"};
const credit={...bill,day:null,amount:"-5000"};
const result=summarize([plan,bill,credit],"2024-02-23");
assert.deepEqual([result.prior,result.overdue,result.month,result.soon],[3000n,3000n,7500n,7500n]);
const manual={...bill,kind:"manual",paid:"500",amount:"500",day:"2024-02-28"};
assert.equal(summarize([manual,bill,credit],"2024-02-23").month,500n);
assert.equal(summarize([credit,bill,{...bill,day:"2024-01-04",amount:"5000"}],"2024-02-23").month,7500n);
assert.equal(summarize([bill,{...credit,amount:"-7500"}],"2024-02-23").items.length,0);
console.log("Card cycles, leap day, partial payments, alerts, manual priority and monthly totals OK");

import {loanDates,loanProgress} from "../public/loan-cycle.js";
const loan={firstDue:"2024-02-29",dueDay:31,remaining:3,paid:25,name:"Test loan",installmentMinor:"3500",
  rateUnits:120000,insuranceMinor:"50",adminMinor:"25",balanceMinor:"10000"};
const forecast=loanDates(loan);
assert.deepEqual(forecast.map(r=>r.due),["2024-02-29","2024-03-31","2024-04-30"]);
assert.deepEqual(forecast.map(r=>r.number),[26,27,28]);
assert.deepEqual([forecast[0].amount,forecast[0].interest,forecast[0].principal,forecast[0].fees],[3500n,100n,3325n,75n]);
assert.equal(forecast.reduce((n,r)=>n+r.principal,0n),10000n);
assert.equal(forecast.at(-1).balance,0n);
const payments=[[3,"reduce",3000,500],[2,null,null,3500]];
const progress=loanProgress(loan,payments,"6175");
assert.deepEqual([progress.done,progress.unit],[1,"3000"]);
const schedule=summarize([
  {kind:"loan",name:"Banco",amount:"6175",terms:JSON.stringify(loan),paid:JSON.stringify(payments)},
  {kind:"bill",day:"2024-03-15",name:"Luz",amount:"650",paid:"200"},
  {kind:"loanBill",day:"2024-03-30",name:"Caja",amount:"125",paid:"0"},
  {...bill,day:"2024-03-15"}, {kind:"paid",amount:"4000",day:"2024-03"},
  {kind:"unscheduled",name:"Sin plazo",amount:"5000"}
],"2024-03-28");
assert.deepEqual(schedule.totals,{card:7500n,loan:3125n,bill:650n});
assert.deepEqual([schedule.month,schedule.overdue,schedule.soon,schedule.paidThisMonth],[11275n,650n,10625n,4000n]);
assert.equal(schedule.unscheduled.length,1);
const zero={...loan,rateUnits:0,insuranceMinor:"0",adminMinor:"0",installmentMinor:"5000"};
const partial=loanProgress(zero,[[2,null,null,2000]],"13000");
const prepaid=loanProgress(zero,[[3,"shorten",null,5000]],"8000",partial);
assert.deepEqual(loanDates({...zero,progress:prepaid,balanceMinor:"8000"}).map(x=>[x.number,x.amount]),[[26,3000n],[27,5000n]]);
assert.deepEqual(loanDates({...loan,balanceMinor:"0"}),[]);
console.log("Loan dates, allocation, amortization, prepayment and combined commitments OK");
