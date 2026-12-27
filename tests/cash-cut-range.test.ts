import assert from "node:assert/strict";
import { test } from "node:test";

type Range = { from: string; to: string };
type Row = { date: string };
const { loadCashCutRange } = await import("../public/cash-cut.js" as string) as {
  loadCashCutRange(from: string, to: string, read: (range: Range) => Promise<unknown>,
    signal: AbortSignal): Promise<{days: Row[]; attendances: Row[]; financeMovements: Row[]}>;
};
const day = 86_400_000;
function sample(range: Range) {
  const days = [];
  for (let t = Date.parse(range.from); t <= Date.parse(range.to); t += day) {
    days.push({ currency: "USD", date: new Date(t).toISOString().slice(0, 10) });
  }
  return { ...range, days, financeMovements: [], attendances: days.map(row => ({ ...row, id: row.date, isReversal: false,
    amountMinor: "100", signedMinor: "100", payments: [
      {method: "cash", amountMinor: "60", signedMinor: "60"},
      {method: "transfer", amountMinor: "40", signedMinor: "40"}] })) };
}

test("leap-year cuts cover each day once in order with two concurrent reads at most", async () => {
  let active = 0, peak = 0, count = 0;
  const year = { from: "2024-01-01", to: "2024-12-31" };
  const result = await loadCashCutRange(year.from, year.to, async range => {
    count++;
    peak = Math.max(peak, ++active);
    await new Promise(resolve => setTimeout(resolve, count % 2 ? 5 : 0));
    active--;
    const data = sample(range);
    assert.ok(data.days.length <= 14);
    return data;
  }, new AbortController().signal);
  assert.equal(peak, 2);
  assert.equal(count, 27);
  assert.deepEqual(result.days, sample(year).days);
  assert.deepEqual(result.attendances, sample(year).attendances);
});

const limit = Object.assign(new Error("limit"), {code: "ATTENDANCE_REPORT_LIMIT"});
test("dense ranges split recursively without dropping visits or repeating days", async () => {
  const range = { from: "2026-12-30", to: "2027-01-02" };
  const result = await loadCashCutRange(range.from, range.to, async part => {
    if (part.from !== part.to) throw limit;
    return sample(part);
  }, new AbortController().signal);
  assert.deepEqual(result.attendances, sample(range).attendances);
  await assert.rejects(loadCashCutRange(range.from, range.from, async () => { throw limit; },
    new AbortController().signal), /limit/);
});

test("abort, invalid dates, changed scope and permission failures prevent partial reports", async () => {
  const start = "2026-01-01";
  const end = "2026-02-02";
  const controller = new AbortController();
  const signal = controller.signal;
  let calls = 0;
  const denied = async () => { calls++; throw new Error("denied"); };
  for (const date of ["2026-02-30", "2027-01-03", "2025-12-31"]) {
    await assert.rejects(loadCashCutRange(start, date, denied, signal), /INVALID_REPORT_RANGE/);
  }
  assert.equal(calls, 0);
  await assert.rejects(loadCashCutRange(start, end, async part =>
    ({ ...sample(part), account: part.from }), signal), /INVALID_REPORT_RESPONSE/);
  await assert.rejects(loadCashCutRange(start, "2026-01-14", denied, signal), /denied/);
  assert.equal(calls, 1);
  await assert.rejects(loadCashCutRange(start, "2026-01-14", async () => {
    calls++;
    controller.abort();
    throw limit;
  }, signal), /AbortError/);
  assert.equal(calls, 2);
});

test("prevent duplicate days, duplicate visits across chunks and unbalanced mixed payments", async () => {
  const from = "2026-01-01";
  const to = "2026-02-01";
  for (const corrupt of [
    (data: ReturnType<typeof sample>) => data.days.push(data.days[0]),
    (data: ReturnType<typeof sample>) => { data.attendances[0].id = from; },
    (data: ReturnType<typeof sample>) => { data.attendances[0].currency = "PEN"; },
    (data: ReturnType<typeof sample>) => { data.attendances[0].payments.pop(); },
    (data: ReturnType<typeof sample>) => { data.attendances[0].isReversal = true; },
    (data: ReturnType<typeof sample>) => { data.attendances[0].payments[0].method = "unknown"; },
  ]) {
    await assert.rejects(loadCashCutRange(from, to, async part => {
      const data = sample(part);
      if (part.to === to) corrupt(data);
      return data;
    }, new AbortController().signal), /INVALID_REPORT_RESPONSE/);
  }
});

test("accept a balanced reversal of a mixed payment", async () => {
  const date = "2026-01-01";
  const report = await loadCashCutRange(date, date, async part => {
    const data = sample(part);
    const visit = data.attendances[0];
    visit.isReversal = true;
    Object.assign(visit, {originalId:"prior-period", isReversed:true});
    for (const line of [visit, ...visit.payments]) line.signedMinor = "-" + line.amountMinor;
    return data;
  }, new AbortController().signal);
  assert.equal(report.attendances.length, 1);
});

test("financial detail checks currency, components and unique event references across segments",async()=>{
  const from="2024-02-01",to="2024-02-16";
  const movement={date:from,id:"finance-one",originalId:"finance-one",operation:"payment",method:"deposit",
    currency:"USD",recordedAt:10,isReversal:false,isReversed:false,principalMinor:"-900",interestMinor:"-80",feeMinor:"-20",signedMinor:"-1000"};
  const read=(change:Partial<typeof movement>,repeat=false)=>loadCashCutRange(from,to,async(range:Range)=>({
    ...sample(range),financeMovements:range.from===from || repeat?[{...movement,date:range.from,...change}]:[],
  }),new AbortController().signal);
  assert.equal((await read({})).financeMovements.length,1);
  for(const change of [{method:"debit_card"},{currency:"PEN"},{feeMinor:"-21"},{id:""},{operation:"charge"},{date:"2024-01-01"}]){
    await assert.rejects(read(change),/INVALID_REPORT_RESPONSE/);
  }
  await assert.rejects(read({},true),/INVALID_REPORT_RESPONSE/);
});
