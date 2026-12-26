import { currencyDigits } from "./currency-catalog.js";

/**
 * A what-if scenario for one contract. No API, persistence or implicit currency conversion.
 * Dates are civil dates (YYYY-MM-DD) in the book's zone, including caller-supplied today.
 * All amounts are decimal integer strings in that currency's minor units.
 *
 * @typedef {object} FinanceEvent
 * @property {string} id Unique inside the scenario. Same-day events follow input order.
 * @property {"disbursement"|"purchase"|"payment"|"charge"|"refund"|"reverse"} kind
 * @property {string} date
 * @property {string} [currency] Must match the scenario if supplied.
 * @property {string} [principalMinor] Card payments specify the entire payment here.
 * @property {string} [interestMinor] Loan interest paid/received or interest billed on a card.
 * @property {string} [feeMinor] Loan fees paid/received or fees billed on a card.
 * @property {string} [originalId] Mandatory for a partial purchase refund or complete reversal.
 *
 * @typedef {object} FinanceScenario
 * @property {"borrowed"|"lent"|"card"} type
 * @property {string} currency
 * @property {string} today
 * @property {string} [openingCashMinor] Cash available before this scenario.
 * @property {string} [limitMinor] Mandatory positive credit limit for cards only.
 * @property {boolean} [allowFuture] Include projections after today, default false.
 * @property {FinanceEvent[]} events
 *
 * @typedef {{account:string,side:"debit"|"credit",amountMinor:string}} FinancePosting
 * @typedef {{kind:string,originalId?:string,principal:bigint,lines:Record<string,bigint>,
 * interestChange:bigint,feeChange:bigint,refunded:bigint,reversed:boolean}} FinanceHistory
 * @typedef {{id:string,kind:string,date:string,projected:boolean,originalId:string|null,
 * cashMinor:string,cashDeltaMinor:string,balanceMinor:string,resultMinor:string,
 * resultDeltaMinor:string,postings:FinancePosting[]}} FinanceRow
 * @typedef {{cashMinor:string,cashDeltaMinor:string,principalMinor:string,balanceMinor:string,
 * interestMinor:string,feeMinor:string,outstandingInterestMinor:string,outstandingFeeMinor:string,
 * incomeMinor:string,expenseMinor:string,resultMinor:string,availableCreditMinor:string|null}} FinanceTotals
 * @typedef {FinanceTotals & {simulation:true,currency:string,type:string,today:string,
 * asOfToday:FinanceTotals,rows:FinanceRow[]}} FinanceResult
 */

const maxAmount = 1_000_000_000_000n;
const maxEvents = 10_000;
const validDate = date=>typeof date==="string" && /^[1-9]\d{3}-\d\d-\d\d$/.test(date) &&
  Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10)===date;
const validId = id=>typeof id==="string" && /^[\w-]{1,128}$/.test(id);

/** @param {string} code @param {string} [eventId] @returns {never} */
function fail(code,eventId) {
  throw Object.assign(new Error(code),{eventId});
}

function amount(raw="0",id) {
  if (typeof raw!=="string" || !/^(0|[1-9]\d{0,12})$/.test(raw) || BigInt(raw)>maxAmount) fail("INVALID_AMOUNT",id);
  return BigInt(raw);
}

/** Positive internal values are debits. A credit is negative until serialized for display. */
function serialize(lines,id) {
  /** @type {FinancePosting[]} */
  const postings = [];
  let net = 0n;
  for (const [account,value] of Object.entries(lines)) {
    if (value===0n) continue;
    net += value;
    postings.push({account,side:value>0n ? "debit" : "credit",amountMinor:String(value>0n ? value : -value)});
  }
  if (net!==0n || postings.length<2) fail("INVALID_EVENT",id);
  return postings;
}

/** @param {Record<string,bigint>} original */
function invert(original) {
  return Object.fromEntries(Object.entries(original).map(([account,value])=>[account,-value]));
}

/**
 * Build a balanced, read-only estimate. Never use a browser estimate as an authorized journal entry.
 * Loan interest and fees are recognized with each payment. A card recognizes them when billed.
 * Card payments apply to interest, fees, then principal. This is a scenario assumption, not a bank rule.
 * A reversal restores the original allocation exactly, even when the balance has since changed.
 * @param {FinanceScenario} scenario
 * @returns {FinanceResult} Final totals, a separate asOfToday snapshot and ordered rows with balanced postings.
 *   interestMinor and feeMinor are net recognized amounts. outstandingInterestMinor and
 *   outstandingFeeMinor are unpaid card charges. resultMinor is cumulative income minus expense.
 * @throws {Error} A validation code in message and, for event errors, the triggering eventId.
 */
export function simulateFinance(scenario) {
  if (!scenario || typeof scenario!=="object") fail("INVALID_INPUT");
  const {type,currency,today,allowFuture=false,events} = scenario;
  if (!["borrowed","lent","card"].includes(type) || !Array.isArray(events) || typeof allowFuture!=="boolean")
    fail("INVALID_INPUT");
  if (events.length>maxEvents) fail("EVENT_LIMIT");
  if (!validDate(today)) fail("INVALID_DATE");
  try { currencyDigits(currency); } catch { fail("INVALID_CURRENCY"); }
  const card = type==="card";
  const lent = type==="lent";
  const limit = amount(scenario.limitMinor);
  const opening = amount(scenario.openingCashMinor);
  if (card ? limit===0n : limit!==0n) fail("INVALID_AMOUNT");
  const seen = new Set();
  for (const event of events) {
    if (!event || !validId(event.id)) fail("INVALID_EVENT");
    if (seen.has(event.id)) fail("DUPLICATE_ID",event.id);
    seen.add(event.id);
    if (!validDate(event.date)) fail("INVALID_DATE",event.id);
    if (event.date>today && !allowFuture) fail("FUTURE_DATE",event.id);
    if (event.currency!==undefined && event.currency!==currency) fail("INVALID_CURRENCY",event.id);
  }
  const ordered = [...events].sort((a,b)=>a.date<b.date ? -1 : a.date>b.date ? 1 : 0);
  /** @type {Map<string,FinanceHistory>} */
  const history = new Map();
  /** @type {FinanceRow[]} */
  const rows = [];
  const totals = {cash:opening,payable:0n,receivable:0n,card:0n,purchases:0n,
    interestExpense:0n,feeExpense:0n,interestIncome:0n,feeIncome:0n};
  let unpaidInterest = 0n, unpaidFees = 0n;
  const balance = ()=>lent ? totals.receivable : card ? -totals.card : -totals.payable;
  const result = ()=>-totals.interestIncome-totals.feeIncome-totals.interestExpense-totals.feeExpense-totals.purchases;
  function snapshot() {
    return {
      cashMinor:String(totals.cash),cashDeltaMinor:String(totals.cash-opening),
      principalMinor:String(balance()-unpaidInterest-unpaidFees),balanceMinor:String(balance()),
      interestMinor:String(totals.interestExpense-totals.interestIncome),
      feeMinor:String(totals.feeExpense-totals.feeIncome),
      outstandingInterestMinor:String(unpaidInterest),outstandingFeeMinor:String(unpaidFees),
      incomeMinor:String(-totals.interestIncome-totals.feeIncome),
      expenseMinor:String(totals.interestExpense+totals.feeExpense+totals.purchases),
      resultMinor:String(result()),availableCreditMinor:card ? String(limit-balance()) : null,
    };
  }
  let asOfToday;
  for (const event of ordered) {
    const {id,kind,date,originalId} = event;
    const projected = date>today;
    if (projected && !asOfToday) asOfToday = snapshot();
    const principal = amount(event.principalMinor,id);
    const interest = amount(event.interestMinor,id);
    const fees = amount(event.feeMinor,id);
    const sum = principal+interest+fees;
    if (sum>maxAmount || (kind==="reverse" ? sum!==0n : sum===0n)) fail("INVALID_AMOUNT",id);
    const linked = kind==="reverse" || kind==="refund";
    if (linked ? !validId(originalId) : originalId!=null && originalId!=="") fail("INVALID_REFERENCE",id);
    const original = history.get(originalId);
    if (linked && (!original || original.kind==="reverse")) fail("INVALID_REFERENCE",id);
    if (linked && original.reversed) fail("ALREADY_REVERSED",id);
    const previous = result();
    let lines;
    let interestChange = 0n, feeChange = 0n;
    if (kind==="reverse") {
      if (original.refunded>0n) fail("INVALID_REFERENCE",id);
      lines = invert(original.lines);
      interestChange = -original.interestChange;
      feeChange = -original.feeChange;
      if (original.kind==="refund") history.get(original.originalId).refunded -= original.principal;
      original.reversed = true;
    } else if (card) {
      if (kind==="purchase" && sum===principal) {
        lines = {purchases:principal,card:-principal};
      } else if (kind==="refund" && sum===principal) {
        if (original.kind!=="purchase") fail("INVALID_REFERENCE",id);
        if (principal+original.refunded>original.principal) fail("BALANCE_EXCEEDED",id);
        original.refunded += principal;
        lines = {card:principal,purchases:-principal};
      } else if (kind==="charge" && principal===0n) {
        lines = {interestExpense:interest,feeExpense:fees,card:-sum};
        interestChange = interest;
        feeChange = fees;
      } else if (kind==="payment" && sum===principal) {
        const toInterest = principal<unpaidInterest ? principal : unpaidInterest;
        const left = principal-toInterest;
        interestChange = -toInterest;
        feeChange = -(left<unpaidFees ? left : unpaidFees);
        lines = {card:principal,cash:-principal};
      } else fail("INVALID_EVENT",id);
    } else if (kind==="disbursement" && sum===principal) {
      lines = lent ? {receivable:principal,cash:-principal} : {cash:principal,payable:-principal};
    } else if (kind==="payment") {
      if (balance()===0n || principal>balance()) fail("BALANCE_EXCEEDED",id);
      lines = lent ? {cash:sum,receivable:-principal,interestIncome:-interest,feeIncome:-fees}
        : {payable:principal,interestExpense:interest,feeExpense:fees,cash:-sum};
    } else fail("INVALID_EVENT",id);
    const postings = serialize(lines,id);
    for (const [account,value] of Object.entries(lines)) totals[account]+=value;
    unpaidInterest+=interestChange;
    unpaidFees+=feeChange;
    if (unpaidInterest<0n || unpaidFees<0n || balance()<unpaidInterest+unpaidFees) fail("BALANCE_EXCEEDED",id);
    if (card && balance()>limit) fail("CREDIT_LIMIT",id);
    if (totals.cash<0n) fail("CASH_OVERDRAFT",id);
    history.set(id,{kind,principal,lines,interestChange,feeChange,originalId,refunded:0n,reversed:false});
    rows.push({id,kind,date,projected,originalId:originalId || null,cashMinor:String(totals.cash),
      cashDeltaMinor:String(lines.cash??0n),balanceMinor:String(balance()),resultMinor:String(result()),
      resultDeltaMinor:String(result()-previous),postings});
  }
  return {simulation:true,currency,type,today,...snapshot(),asOfToday:asOfToday??snapshot(),rows};
}
