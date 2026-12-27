import {test} from "node:test";
import assert from "node:assert/strict";
import {financingEntry,financingEffects} from "../src/domain/financing.ts";
const {impact}=await import("../public/finance-events.js" as string);

test("browser confirmation agrees with ledger effects, including reversals",()=>{
  const scope={familyId:"f",bookId:"b",currency:"USD"};
  for(const kind of ["borrowed","lent","card"] as const) {
    const category=kind==="lent"?"income":"expense";
    const account=(id:string,type:"income"|"expense"|"cash")=>({...scope,id,kind:type});
    for(const operation of ["payment","disbursement","charge","purchase","refund"] as const) {
      if(kind==="card"?operation==="disbursement":!["payment","disbursement"].includes(operation)) continue;
      const costs=operation==="charge" || (kind!=="card" && operation==="payment");
      const principal=operation==="charge"?0n:400n,interest=costs?50n:0n,fee=costs?10n:0n;
      const entry=financingEntry({...scope,id:"contract",kind},{operation,principal,interest,fee,
        cash:["payment","disbursement"].includes(operation)?account("cash","cash"):undefined,
        purchase:["purchase","refund"].includes(operation)?account("purchase","expense"):undefined,
        interestCategory:costs?account("interest",category):undefined,feeCategory:costs?account("fee",category):undefined});
      for(const reverse of [false,true]) {
        const posted=financingEffects(entry,reverse);
        assert.deepEqual(impact(kind,{operation,principalMinor:String(principal),interestMinor:String(interest),feeMinor:String(fee)},reverse),
          {total:principal+interest+fee,balance:posted.payable+posted.receivable,cash:posted.cash,result:posted.result});
      }
    }
  }
});
