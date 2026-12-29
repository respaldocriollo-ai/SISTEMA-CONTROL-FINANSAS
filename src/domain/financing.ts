import { assertBalanced, reverseEntry } from "./journal.ts";
import type { Account, JournalEntry, Posting } from "./journal.ts";
import { currencyInfo } from "../currency.ts";

type Scope = {familyId:string; bookId:string; currency:string};
type Contract = Scope & {id:string; kind:"borrowed"|"lent"|"card"};
type Ordinary = Scope & {id:string;kind:"cash"|"income"|"expense"};
type Command = {
  operation:"opening"|"disbursement"|"payment"|"purchase"|"charge"|"refund";
  principal:bigint; interest:bigint; fee:bigint;
  cash?:Ordinary; purchase?:Ordinary; interestCategory?:Ordinary; feeCategory?:Ordinary;
};
const limit=1_000_000_000_000n;

// Pure template. Account identities and the original purchase for a refund must
// come from scoped server reads. This function does not authorize or persist.
export function financingEntry(contract:Contract, input:Command):JournalEntry {
  const {kind,familyId,bookId,currency}=contract;
  if(!familyId || !bookId || !contract.id || !currencyInfo(currency) ||
     !["borrowed","lent","card"].includes(kind)) throw Error("INVALID_CONTRACT");
  const {principal,interest,fee,operation}=input;
  if ([principal,interest,fee].some(n=>typeof n!=="bigint" || n<0n || n>limit))
    throw Error("INVALID_COMPONENT");
  const total=principal+interest+fee;
  if(total===0n || total>limit) throw Error("INVALID_TOTAL");
  const card=kind==="card", lent=kind==="lent";
  const sub:Account={id:"contract:"+contract.id,kind:lent?"asset":"liability",bookId,currency};
  const postings:Posting[]=[];
  const used=new Set<string>();
  function line(account:Account, signed:bigint) {
    if(signed) postings.push({account,side:signed>0n?"debit":"credit",minor:signed>0n?signed:-signed});
  }
  function ordinary(key:"cash"|"purchase"|"interestCategory"|"feeCategory", signed:bigint) {
    if(!signed) return;
    const account=input[key];
    const expected=key==="cash"?"cash":lent?"income":"expense";
    if(!account?.id || account.kind!==expected || account.currency!==currency ||
       account.familyId!==familyId || account.bookId!==bookId) throw Error("FINANCE_SCOPE_MISMATCH");
    used.add(key);
    line({bookId,currency,id:"ledger:"+account.id,kind:expected==="cash"?"asset":expected},signed);
  }
  if(operation==="opening" && !lent && principal===total) {
    line({id:"equity:opening",bookId,currency,kind:"equity"},total);
    line(sub,-total);
  } else if(operation==="disbursement" && !card && principal===total) {
    ordinary("cash",lent?-total:total);
    line(sub,lent?total:-total);
  } else if (operation==="payment" && (!card || principal===total)) {
    line(sub,lent?-principal:principal);
    ordinary("interestCategory",lent?-interest:interest);
    ordinary("feeCategory",lent?-fee:fee);
    ordinary("cash",lent?total:-total);
  } else if(card && (operation==="purchase" || operation==="refund") && principal===total) {
    ordinary("purchase",operation==="purchase"?total:-total);
    line(sub,operation==="purchase"?-total:total);
  } else if(card && operation==="charge" && !principal) {
    ordinary("interestCategory",interest);
    ordinary("feeCategory",fee);
    line(sub,-total);
  } else throw Error("INCOMPATIBLE_OPERATION");
  for (const key of ["cash","purchase","interestCategory","feeCategory"] as const)
    if(input[key] && !used.has(key)) throw Error("UNEXPECTED_ACCOUNT");
  const entry={bookId,currency,postings};
  assertBalanced(entry);
  return entry;
}

export function financingEffects(entry:JournalEntry, reverse=false) {
  assertBalanced(entry);
  let cash=0n, payable=0n, receivable=0n, income=0n, expense=0n;
  for(const {account,minor,side} of (reverse?reverseEntry(entry):entry).postings) {
    const signed=side==="debit"?minor:-minor;
    if (account.id.startsWith("contract:")) {
      if(account.kind==="liability") payable-=signed;
      else if(account.kind==="asset") receivable+=signed;
      else throw Error("INVALID_CONTRACT_ACCOUNT");
    } else if(account.id.startsWith("ledger:")) {
      if(account.kind==="asset") cash+=signed;
      else if(account.kind==="income") income-=signed;
      else if(account.kind==="expense") expense+=signed;
      else throw Error("INVALID_LEDGER_ACCOUNT");
    } else if(account.kind!=="equity" || account.id!=="equity:opening") throw Error("UNKNOWN_ACCOUNT_NAMESPACE");
  }
  return {cash,payable,receivable,income,expense,result:income-expense};
}
