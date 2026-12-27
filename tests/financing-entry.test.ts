import assert from "node:assert/strict";
import {test} from "node:test";
import {financingEntry,financingEffects} from "../src/domain/financing.ts";
const scope={familyId:"f",bookId:"b",currency:"USD"};
const cash={...scope,id:"x",kind:"cash"} as const;
const expense={...scope,id:"cost",kind:"expense"} as const;
const income={...scope,id:"earned",kind:"income"} as const;
const loan={...scope,id:"x",kind:"borrowed"} as const;
const card={...loan,kind:"card"} as const;
const base={operation:"disbursement",principal:100000n,interest:0n,fee:0n,cash} as const;

test("debt templates reconcile cash, principal and cost across currency scales",()=>{
  for(const [currency,unit] of [["USD",100n],["JPY",1n],["KWD",1000n],["CLF",10000n]] as const) {
    const contract={...loan,currency};
    const first=financingEffects(financingEntry(contract,{...base,cash:{...cash,currency},principal:1000n*unit}));
    const payment=financingEntry(contract,{...base,cash:{...cash,currency},operation:"payment",principal:100n*unit,
      interest:8n*unit,fee:2n*unit,interestCategory:{...expense,currency},feeCategory:{...expense,currency,id:"fee"}});
    const second=financingEffects(payment);
    assert.equal(first.cash+second.cash,890n*unit);
    assert.equal(first.payable+second.payable,900n*unit);
    assert.equal(first.income+second.income,0n);
    assert.equal(first.result+second.result,-10n*unit);
    const reversal=financingEffects(payment,true);
    assert.equal(second.cash+reversal.cash,0n);
    assert.equal(second.payable+reversal.payable,0n);
    assert.equal(second.expense+reversal.expense,0n);
  }
});
test("lent capital is an asset distinct from cash, even for equal ids",()=>{
  const lent={...loan,kind:"lent"} as const;
  const a=financingEffects(financingEntry(lent,{...base,principal:50000n}));
  const b=financingEffects(financingEntry(lent,{...base,operation:"payment",principal:5000n,interest:500n,interestCategory:income}));
  assert.equal(a.receivable+b.receivable,45000n);
  assert.equal(a.cash+b.cash,-44500n);
  assert.equal(a.income+b.income,500n);
  const c=financingEffects(financingEntry(lent,{...base,operation:"payment",principal:0n,interest:300n,interestCategory:income}));
  assert.equal(c.receivable,0n);
  assert.equal(c.income,300n);
});
test("card purchase, statement fees, partial refund and payment recognize each cost once",()=>{
  const purchase={operation:"purchase",principal:6000n,interest:0n,fee:0n,purchase:expense} as const;
  const a=financingEffects(financingEntry(card,purchase));
  const b=financingEffects(financingEntry(card,{operation:"charge",principal:0n,interest:400n,fee:0n,interestCategory:expense}));
  const c=financingEffects(financingEntry(card,{...purchase,operation:"refund",principal:1200n}));
  const d=financingEffects(financingEntry(card,{...base,operation:"payment",principal:5200n}));
  assert.equal(a.cash+b.cash+c.cash,0n);
  assert.equal(a.payable+b.payable+c.payable+d.payable,0n);
  assert.equal(a.expense+b.expense+c.expense,5200n);
  assert.equal(d.result,0n);
  assert.equal(d.cash,-5200n);
});
test("financing rejects mismatched scope, unassigned costs and malformed operations",()=>{
  for(const change of [{cash:income},{cash:{...cash,familyId:"other"}},{cash:{...cash,bookId:"other"}},
    {cash:{...cash,currency:"PEN"}},{principal:-1n},{principal:0n},{principal:1000000000001n},
    {fee:1n},{purchase:expense},{interestCategory:income}]) assert.throws(()=>financingEntry(loan,{...base,...change}));
  assert.throws(()=>financingEntry(card,base));
  assert.throws(()=>financingEntry(loan,{...base,operation:"payment",interest:10n}));
  assert.throws(()=>financingEntry(loan,{...base,operation:"payment",fee:10n,feeCategory:income}));
});
