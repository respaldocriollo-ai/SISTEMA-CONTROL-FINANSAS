// Local-only deterministic annual cash-cut benchmark. This measures Node + SQLite,
// not Cloudflare CPU or D1 billing. A/B compares the current 14-day UI chunks with
// one annual API request on identical data; use only to evaluate the request shape.
import assert from "node:assert/strict";
import { fixture } from "../tests/planning-fixture.ts";
import { cashCutReportRoute } from "../src/cash-cut-report.ts";
import { loadCashCutRange } from "../public/cash-cut.js";

const rounds = Number(process.env.FINANSAS_BENCH_ROUNDS ?? 5);
const dailyAttendances = 6;
const extraAccounts = 7;
assert.ok(Number.isInteger(rounds) && rounds >= 3 && rounds <= 30);

const dayMs = 86_400_000;
const startMs = Date.parse("2024-01-01T00:00:00.000Z");
const days = 366;
const dateAt = index => new Date(startMs + index * dayMs).toISOString().slice(0, 10);
const from = dateAt(0);
const to = dateAt(days - 1);

function label(query) {
  if (/FROM sessions\b/i.test(query)) return "authentication";
  if (/WITH permitted AS/i.test(query)) return "annual-days-and-closures";
  if (/FROM journal_entries entry\b/i.test(query)) return "attendance-export-rows";
  if (/FROM finance_events event JOIN finance_postings/i.test(query)) return "finance-export-rows";
  return "other-select";
}

function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)];
}

function summarize(values) {
  return { median: percentile(values, 0.5), p95: percentile(values, 0.95), max: Math.max(...values) };
}

async function makeScenario(accountCount, printPlan) {
  const { sql } = await fixture();
  const seenPlans = new Set();
  const queryCalls = [];
  const db = {
    prepare(query) {
      const statement = sql.prepare(query);
      let params = [];
      const queryLabel = label(query);
      const maybePlan = () => {
        if (!printPlan || seenPlans.has(queryLabel)) return;
        seenPlans.add(queryLabel);
        const explain = sql.prepare(`EXPLAIN QUERY PLAN ${query}`).all(...params);
        console.log(JSON.stringify({ case: accountCount === 1 ? "A-one-account" : "B-eight-accounts",
          query: queryLabel, plan: explain.map(row => row.detail) }));
      };
      const wrap = {
        bind(...values) { params = values; return wrap; },
        async first() {
          maybePlan();
          const start = performance.now();
          const row = statement.get(...params) ?? null;
          queryCalls.push({ query: queryLabel, ms: performance.now() - start, returnedRows: row ? 1 : 0 });
          return row;
        },
        async all() {
          maybePlan();
          const start = performance.now();
          const results = statement.all(...params);
          queryCalls.push({ query: queryLabel, ms: performance.now() - start, returnedRows: results.length });
          return { results };
        },
        async run() { return { meta: { changes: Number(statement.run(...params).changes) } }; },
      };
      return wrap;
    },
    async batch() { throw new Error("Benchmark does not use batch writes"); },
  };

  try {
    const accounts = Array.from({ length: accountCount }, (_, index) => `box-${index}`);
    const addAccount = sql.prepare("INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES ('home','one',?,?,'cash')");
    const addActivity = sql.prepare(`INSERT INTO cash_activity
      (family_id,book_id,account_id,effective_date,revision,attention_count,detail,reason,actor_id,recorded_at)
      VALUES ('home','one',?,?,1,?,'benchmark','', 'a',?)`);
    const addClosure = sql.prepare(`INSERT INTO cash_account_closures
      (family_id,book_id,account_id,effective_date,id,closed_by,closed_at,currency,
       opening_cash_minor,counted_cash_minor,cash_net_minor,transfer_net_minor,card_net_minor,other_net_minor,
       deposit_net_minor,credit_card_net_minor,debit_card_net_minor,internal_cash_net_minor,unspecified_count,late_reason,note)
      VALUES ('home','one',?,?,?,?,?,'USD',0,0,0,0,0,0,0,0,0,0,0,NULL,'')`);
    const addAttendance = sql.prepare(`INSERT INTO journal_entries
      (family_id,book_id,id,actor_id,effective_date,created_at,currency,amount_minor,kind,cash_account_id,
       category_account_id,idempotency_key,request_hash,payment_lines,attendance_record)
      VALUES ('home','one',?,'a',?,?,'USD',1400,'income',?,'fees',?,'benchmark-hash',?,1)`);

    sql.exec("BEGIN");
    sql.prepare("INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES ('home','one','fees','Fees','income')").run();
    for (let accountIndex = 0; accountIndex < accountCount; accountIndex++) {
      const account = accounts[accountIndex];
      addAccount.run(account, account);
      for (let index = 0; index < days; index++) {
        const date = dateAt(index);
        const base = startMs + index * dayMs;
        addActivity.run(account, date, dailyAttendances, base + 1);
        addClosure.run(account, date, `close-${account}-${date}`, "a", base + 10);
        const payments = JSON.stringify([
          { accountId: account, method: "cash", amountMinor: 900 },
          { accountId: account, method: "transfer", amountMinor: 500 },
        ]);
        for (let visit = 0; visit < dailyAttendances; visit++) {
          const id = `${account}-${date}-${visit}`;
          addAttendance.run(id, date, base + 20 + visit, account, id, payments);
        }
      }
    }
    sql.exec("COMMIT");

    let httpRequests = 0;
    return {
      sql,
      queryCalls,
      async read(mode) {
        queryCalls.length = 0;
        httpRequests = 0;
        const beforeCpu = process.cpuUsage();
        const start = performance.now();
        const controller = new AbortController();
        const readRange = async range => {
          httpRequests++;
          const params = new URLSearchParams({ ...range, accountId: accounts[0], familyId: "home" });
          const request = new Request(`https://app.test/api/v1/books/one/cash-cut-report?${params}`, {
            headers: { cookie: `__Host-finansas_session=${"a".repeat(64)}` },
          });
          const response = await cashCutReportRoute(request, db, new Headers());
          const payload = await response.json();
          assert.equal(response.status, 200, JSON.stringify(payload));
          return payload;
        };
        const data = mode === "chunked"
          ? await loadCashCutRange(from, to, readRange, controller.signal)
          : await readRange({ from, to });
        const elapsedMs = performance.now() - start;
        const cpu = process.cpuUsage(beforeCpu);
        assert.equal(data.days.length, days);
        assert.equal(data.attendances.length, days * dailyAttendances);
        assert.ok(data.days.every(row => row.changed === 1));
        assert.ok(data.attendances.every(row => row.id.startsWith("box-0-")));
        assert.equal(data.financeMovements.length, 0);
        const byQuery = Object.groupBy(queryCalls, item => item.query);
        const profile = Object.fromEntries(Object.entries(byQuery).map(([key, items]) => [key, {
          calls: items.length,
          returnedRows: items.reduce((sum, item) => sum + item.returnedRows, 0),
          sqlMs: Number(items.reduce((sum, item) => sum + item.ms, 0).toFixed(3)),
        }]));
        return { data, sample: { elapsedMs, cpuUs: cpu.user + cpu.system, httpRequests,
          returnedRows: queryCalls.reduce((n, item) => n + item.returnedRows, 0), profile } };
      },
    };
  } catch (error) {
    sql.close();
    throw error;
  }
}

const printPlan = process.env.FINANSAS_BENCH_PLAN === "1";
const scenario = await makeScenario(1 + extraAccounts, printPlan);
try {
  await scenario.read("chunked"); // warm-up
  await scenario.read("annual"); // warm-up
  const a = { samples: [], stable: null };
  const b = { samples: [], stable: null };
  for (let index = 0; index < rounds; index++) {
    const order = index % 2 ? [["annual", b], ["chunked", a]] : [["chunked", a], ["annual", b]];
    for (const [mode, target] of order) {
      const { data, sample } = await scenario.read(mode);
      const { generatedAt: _generatedAt, ...stable } = data;
      target.stable = stable;
      target.samples.push(sample);
    }
  }
  assert.deepEqual(a.stable, b.stable, "annual single-request result must equal the current chunked report");
  const aggregateProfile = samples => {
    const queryNames = new Set(samples.flatMap(sample => Object.keys(sample.profile)));
    return Object.fromEntries([...queryNames].map(query => {
      const entries = samples.map(sample => sample.profile[query] ?? { calls: 0, returnedRows: 0, sqlMs: 0 });
      return [query, {
        callsPerAnnualReport: entries[0].calls,
        returnedRows: entries[0].returnedRows,
        medianSqlMs: Number(percentile(entries.map(entry => entry.sqlMs), 0.5).toFixed(3)),
      }];
    }));
  };
  const report = {
    environment: "Node + in-memory SQLite; not Cloudflare CPU or D1 billed-read measurement",
    dateRange: { from, to, inclusiveDays: days },
    targetAccount: { dailyAttendances, annualAttendances: days * dailyAttendances },
    comparison: {
      A: { strategy: "current 14-day chunks", unrelatedAccounts: extraAccounts,
        elapsedMs: summarize(a.samples.map(sample => sample.elapsedMs)),
        cpuUs: summarize(a.samples.map(sample => sample.cpuUs)), returnedRows: a.samples[0].returnedRows,
        httpRequestsPerAnnualReport: a.samples[0].httpRequests, queryProfile: aggregateProfile(a.samples) },
      B: { strategy: "one annual API request", unrelatedAccounts: extraAccounts,
        elapsedMs: summarize(b.samples.map(sample => sample.elapsedMs)),
        cpuUs: summarize(b.samples.map(sample => sample.cpuUs)), returnedRows: b.samples[0].returnedRows,
        httpRequestsPerAnnualReport: b.samples[0].httpRequests, queryProfile: aggregateProfile(b.samples) },
    },
  };
  const aMedian = report.comparison.A.elapsedMs.median;
  const bMedian = report.comparison.B.elapsedMs.median;
  report.singleAnnualToChunkedElapsedRatio = aMedian === 0 ? null : Number((bMedian / aMedian).toFixed(2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  scenario.sql.close();
}
