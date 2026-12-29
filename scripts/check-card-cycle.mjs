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
