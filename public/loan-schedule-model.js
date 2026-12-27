import {currencyDigits} from "./currency-catalog.js";

const limit=1_000_000_000_000n;
const scale=12_000_000n; // percent with four decimals / 100 / 12
const fields=new Set(["currency","principalMinor","annualRate","months","firstDueDate","method","feeMinor"]);

function invalid(code){ throw new RangeError(code); }

function minor(raw,minimum,code){
  if(typeof raw!=="string" || !/^(0|[1-9]\d{0,12})$/.test(raw)) invalid(code);
  const value=BigInt(raw);
  if(value<minimum || value>limit) invalid(code);
  return value;
}

// All arguments are nonnegative. Exact halves round up to one minor unit.
function round(numerator,denominator){ return (2n*numerator+denominator)/(2n*denominator); }

function monthlyRate(raw){
  if(typeof raw!=="string" || !/^\d{1,3}([.,]\d{1,4})?$/.test(raw)) invalid("INVALID_RATE");
  const [whole,fraction=""]=raw.split(/[.,]/);
  const units=BigInt(whole)*10000n+BigInt(fraction.padEnd(4,"0"));
  if(units>1_000_000n) invalid("INVALID_RATE");
  return units;
}

function dueDates(start,months){
  if(typeof start!=="string" || !/^[1-9]\d{3}-\d\d-\d\d$/.test(start) ||
      !Number.isFinite(Date.parse(start)) || new Date(start).toISOString().slice(0,10)!==start)
    invalid("INVALID_FIRST_DUE_DATE");
  const [year,month,day]=start.split("-").map(Number);
  if(year+Math.floor((month+months-2)/12)>9999) invalid("INVALID_FIRST_DUE_DATE");
  return Array.from({length:months},(_,i)=>{
    // Always anchor to the original day. A short February must not shift March.
    const last=new Date(Date.UTC(year,month+i,0));
    last.setUTCDate(Math.min(day,last.getUTCDate()));
    return last.toISOString().slice(0,10);
  });
}

function annuity(principal,rate,n){
  if(rate===0n) return round(principal,n);
  const factor=(scale+rate)**n;
  return round(principal*rate*factor,scale*(factor-scale**n));
}

/**
 * Local simulation only. Input/output amounts use the selected ISO currency's
 * integer minor units as decimal strings. annualRate is a nominal annual percent.
 * firstDueDate is the end of the first full month. feeMinor is charged each month.
 * @param {{currency:string, principalMinor:string, annualRate:string, months:number,
 * firstDueDate:string, method:"fixed_payment"|"fixed_principal", feeMinor?:string}} input
 */
export function loanSchedule(input){
  if(!input || typeof input!=="object" || Array.isArray(input) ||
      Object.keys(input).some(key=>!fields.has(key))) invalid("INVALID_INPUT");
  const {currency,principalMinor,annualRate,months,firstDueDate,method,feeMinor="0"}=input;
  try { currencyDigits(currency); } catch { invalid("INVALID_CURRENCY"); }
  const principal=minor(principalMinor,1n,"INVALID_PRINCIPAL");
  const fee=minor(feeMinor,0n,"INVALID_FEE");
  const rate=monthlyRate(annualRate);
  if(!Number.isInteger(months) || months<1 || months>600) invalid("INVALID_MONTHS");
  if(method!=="fixed_payment" && method!=="fixed_principal") invalid("INVALID_METHOD");
  const dates=dueDates(firstDueDate,months);
  const n=BigInt(months);
  if(principal<n) invalid("INSUFFICIENT_PRECISION");
  const payment=method==="fixed_payment"?annuity(principal,rate,n):null;
  let balance=principal,totalInterest=0n;
  const rows=dates.map((dueDate,i)=>{
    const opening=balance;
    const interest=round(opening*rate,scale);
    // Constant principal uses rounded cumulative targets so that rounding
    // never piles up into an artificially large last installment.
    const paid=i===months-1?opening:payment===null
      ? round(principal*BigInt(i+1),n)-(principal-opening)
      : payment-interest;
    if(paid<=0n || (i<months-1 && paid>=opening)) invalid("INSUFFICIENT_PRECISION");
    balance-=paid;
    totalInterest+=interest;
    return {number:i+1,dueDate,openingMinor:String(opening),principalMinor:String(paid),
      interestMinor:String(interest),feeMinor,paymentMinor:String(paid+interest+fee),balanceMinor:String(balance)};
  });
  const totalFee=fee*n;
  return {currency,principalMinor,annualRate,months,firstDueDate,method,feeMinor,
    totalInterestMinor:String(totalInterest),totalFeeMinor:String(totalFee),
    totalPaymentMinor:String(principal+totalInterest+totalFee),rows};
}
