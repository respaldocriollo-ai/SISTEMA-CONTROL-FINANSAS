import assert from "node:assert/strict";
import { test } from "node:test";
import { assertBalanced, recordLoan, type Account } from "../src/domain/journal.ts";
const {simulateFinance} = await import("../public/finance-model.js" as string);
const date="2024-02-29";
const base={today:date,currency:"USD",type:"borrowed"};
const card={...base,type:"card",limitMinor:"20000",openingCashMinor:"20000"};
const loan={id:"loan",date,kind:"disbursement",principalMinor:"100000"};
const pay={id:"pay",date,kind:"payment",principalMinor:"10000",interestMinor:"1000"};
const buy={id:"buy",date,kind:"purchase",principalMinor:"6000"};
const charge={id:"charge",date,kind:"charge",interestMinor:"400",feeMinor:"100"};
const reverse=(originalId:string,id="rev")=>({id,kind:"reverse",date,originalId});
type Line={account:string;side:"debit"|"credit";amountMinor:string};
const kinds:Record<string,Account["kind"]>={cash:"asset",receivable:"asset",payable:"liability",card:"liability",
  purchases:"expense",interestExpense:"expense",feeExpense:"expense",interestIncome:"income",feeIncome:"income"};
function checkBalances(simulation:{currency:string;rows:Array<{postings:Line[]}>}) {
  for(const row of simulation.rows) {
    const currency=simulation.currency;
    const postings=row.postings.map(line=>{
      assert.ok(kinds[line.account]);
      return {account:{id:line.account,bookId:"test",currency,kind:kinds[line.account]},
        side:line.side,minor:BigInt(line.amountMinor)};
    });
    assertBalanced({bookId:"test",currency,postings});
  }
}

test("borrowed funds match journal postings and a 110 installment expenses only 10",()=>{
  const result=simulateFinance({...base,events:[loan,pay]});
  assert.equal(result.simulation,true);
  assert.deepEqual([result.cashMinor,result.balanceMinor,result.expenseMinor,result.incomeMinor,result.resultMinor],
    ["89000","90000","1000","0","-1000"]);
  assert.equal(result.availableCreditMinor,null);
  assert.equal(result.rows[0].resultMinor,"0");
  assert.equal(result.rows[1].cashDeltaMinor,"-11000");
  const cash:Account={id:"cash",bookId:"test",currency:"USD",kind:"asset"};
  const original=recordLoan(cash,{...cash,id:"payable",kind:"liability"},100000n);
  assert.deepEqual(result.rows[0].postings,original.postings.map(p=>({account:p.account.id,side:p.side,amountMinor:String(p.minor)})));
  checkBalances(result);
  const undone=simulateFinance({...base,events:[loan,pay,reverse("pay"),reverse("loan","undo")]});
  assert.deepEqual([undone.balanceMinor,undone.cashMinor,undone.expenseMinor],["0","0","0"]);
  checkBalances(undone);
});

test("a loan receivable earns only collected interest and fees, with zero-principal payments allowed",()=>{
  const events=[loan,{...pay,feeMinor:"17"},{id:"fees",date,kind:"payment",feeMinor:"9"}];
  const result=simulateFinance({...base,type:"lent",openingCashMinor:"100000",events});
  assert.deepEqual([result.cashMinor,result.principalMinor,result.interestMinor,result.feeMinor,result.incomeMinor,result.expenseMinor],
    ["11026","90000","1000","26","1026","0"]);
  checkBalances(result);
  assert.throws(()=>simulateFinance({...base,type:"lent",events}),/CASH_OVERDRAFT/);
  assert.throws(()=>simulateFinance({...base,events:[loan,{...pay,principalMinor:"100001"}]}),/BALANCE_EXCEEDED/);
  assert.throws(()=>simulateFinance({...base,events:[loan,{...pay,principalMinor:"100000"}]}),/CASH_OVERDRAFT/);
});

test("card payments reduce billed interest, then fees, then principal without repeating expenses",()=>{
  const part={id:"part",date,kind:"payment",principalMinor:"450"};
  const partial=simulateFinance({...card,events:[buy,charge,part]});
  assert.deepEqual([partial.balanceMinor,partial.principalMinor,partial.outstandingInterestMinor,
    partial.outstandingFeeMinor,partial.expenseMinor,partial.cashDeltaMinor,partial.availableCreditMinor],
    ["6050","6000","0","50","6500","-450","13950"]);
  const end={id:"end",date,kind:"payment",principalMinor:"6050"};
  const full=simulateFinance({...card,events:[buy,charge,part,end]});
  assert.deepEqual([full.expenseMinor,full.balanceMinor,full.cashDeltaMinor,full.availableCreditMinor],["6500","0","-6500","20000"]);
  assert.equal(full.rows[0].cashDeltaMinor,"0");
  assert.equal(full.rows[3].resultDeltaMinor,"0");
  checkBalances(full);
  const restored=simulateFinance({...card,events:[buy,charge,part,end,reverse("end")]});
  assert.equal(restored.balanceMinor,partial.balanceMinor);
  assert.equal(restored.outstandingFeeMinor,"50");
  assert.throws(()=>simulateFinance({...card,events:[buy,charge,part,reverse("charge")]}),/BALANCE_EXCEEDED/);
  assert.throws(()=>simulateFinance({...card,events:[buy,{...buy,id:"extra",principalMinor:"14001"}]}),/CREDIT_LIMIT/);
});

test("refunds and reversals are linked, partial and bounded by the original purchase",()=>{
  const refund={id:"refund",date,kind:"refund",principalMinor:"1200",originalId:"buy"};
  const refunded=simulateFinance({...card,events:[buy,refund]});
  assert.deepEqual([refunded.balanceMinor,refunded.expenseMinor,refunded.incomeMinor,refunded.cashDeltaMinor],["4800","4800","0","0"]);
  const undone=simulateFinance({...card,events:[buy,refund,reverse("refund"),reverse("buy","undo")]});
  assert.equal(undone.balanceMinor,"0");
  assert.equal(undone.expenseMinor,"0");
  checkBalances(undone);
  assert.throws(()=>simulateFinance({...card,events:[buy,refund,{...buy,id:"extra"},
    {...refund,id:"duplicate",principalMinor:"4801"}]}),/BALANCE_EXCEEDED/);
  assert.throws(()=>simulateFinance({...card,events:[buy,refund,reverse("buy")]}),/INVALID_REFERENCE/);
  assert.throws(()=>simulateFinance({...base,events:[loan,pay,reverse("loan")]}),/BALANCE_EXCEEDED/);
  assert.throws(()=>simulateFinance({...base,events:[loan,reverse("loan"),reverse("loan","again")]}),/ALREADY_REVERSED/);
  assert.throws(()=>simulateFinance({...base,events:[loan,reverse("loan"),reverse("rev","again")]}),/INVALID_REFERENCE/);
});

test("civil dates order the scenario without mutating input and projected amounts never affect today's snapshot",()=>{
  const next=Object.freeze({...pay,date:"2024-03-01"});
  const events=Object.freeze([next,Object.freeze({...loan})]);
  assert.throws(()=>simulateFinance({...base,events}),/FUTURE_DATE/);
  const result=simulateFinance({...base,events,allowFuture:true});
  assert.equal(result.rows[0].id,"loan");
  assert.equal(result.rows[1].projected,true);
  assert.equal(result.asOfToday.expenseMinor,"0");
  assert.equal(result.asOfToday.balanceMinor,"100000");
  assert.equal(result.balanceMinor,"90000");
  assert.equal(events[0].id,"pay");
  assert.throws(()=>simulateFinance({...base,events:[pay,loan]}),/BALANCE_EXCEEDED/);
  assert.throws(()=>simulateFinance({...base,events:[{...loan,date:"2023-02-29"}]}),/INVALID_DATE/);
  assert.throws(()=>simulateFinance({...base,events:[loan,{...reverse("loan"),date:"2024-02-28"}]}),/INVALID_REFERENCE/);
});

test("input rejects mixed currencies, imprecise amounts, duplicate IDs and incompatible event kinds",()=>{
  for (const currency of ["JPY","USD","KWD","CLF"]) {
    const scenario=simulateFinance({...base,currency,events:[loan,pay]});
    assert.equal(scenario.cashMinor,"89000");
    checkBalances(scenario);
  }
  for(const value of ["","00","0.1"," 1","1e2",1,null,"-3","1000000000001"]) {
    assert.throws(()=>simulateFinance({...base,events:[{...loan,principalMinor:value}]}),/INVALID_AMOUNT/);
  }
  assert.throws(()=>simulateFinance({...base,currency:"BAD",events:[]}),/INVALID_CURRENCY/);
  assert.throws(()=>simulateFinance({...base,events:[loan,{...pay,currency:"PEN"}]}),{message:"INVALID_CURRENCY",eventId:"pay"});
  assert.throws(()=>simulateFinance({...base,events:[loan,loan]}),/DUPLICATE_ID/);
  assert.throws(()=>simulateFinance({...base,events:[buy]}),/INVALID_EVENT/);
  assert.throws(()=>simulateFinance({...base,events:[{...loan,feeMinor:"1"}]}),/INVALID_EVENT/);
  assert.throws(()=>simulateFinance({...card,events:[loan]}),/INVALID_EVENT/);
  assert.throws(()=>simulateFinance({...card,events:[buy,pay]}),/INVALID_EVENT/);
  assert.throws(()=>simulateFinance({...base,events:[loan,{...pay,principalMinor:"1000000000000"}]}),/INVALID_AMOUNT/);
});

test("10,000 exact disbursements exceed JS safe integer totals without losing a single minor unit",t=>{
  const events=Array.from({length:10_000},(_,i)=>({...loan,id:"loan-"+i,
    principalMinor:i===0 ? "999999999999" : "1000000000000"}));
  const start=performance.now();
  const result=simulateFinance({...base,events});
  t.diagnostic("10,000 simulated events in Node: "+(performance.now()-start).toFixed(1)+" ms");
  assert.equal(result.balanceMinor,"9999999999999999");
  assert.equal(result.cashMinor,result.balanceMinor);
  assert.equal(result.resultMinor,"0");
  checkBalances(result);
  assert.throws(()=>simulateFinance({...base,events:[...events,loan]}),/EVENT_LIMIT/);
});
