// End-to-end local HTTP concurrency check for journal retries and cash closures.
// Wrangler is forced to local D1 and all persistence is isolated under /tmp.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { tokenHash } from "../src/identity/crypto.ts";

const execFileAsync = promisify(execFile);
const root = new URL("../", import.meta.url).pathname;
const wrangler = join(root, "node_modules/wrangler/bin/wrangler.js");
const baseEnv = {
  ...process.env,
  WRANGLER_HIDE_BANNER: "true",
  WRANGLER_SEND_METRICS: "false",
};

function sqlText(value) {
  return "'" + String(value).replaceAll("'", "''") + "'";
}

async function availableLoopbackPort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const port = address.port;
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return port;
}

async function runWrangler(args, env, label) {
  const result = await execFileAsync(process.execPath, [wrangler, ...args], {
    cwd: root,
    env,
    maxBuffer: 16 * 1024 * 1024,
    timeout: 120_000,
  }).catch(error => {
    const detail = String(error.stderr ?? error.stdout ?? error.message).slice(-2500);
    throw new Error(`${label} failed locally: ${detail}`);
  });
  return result.stdout;
}

async function waitForWorker(child, origin) {
  let lastStatus = "not started";
  for (let attempt = 0; attempt < 180; attempt++) {
    if (child.exitCode !== null) throw new Error(`Wrangler dev exited early (${child.exitCode})`);
    try {
      const response = await fetch(origin + "/api/v1/health", { signal: AbortSignal.timeout(1_000) });
      lastStatus = `HTTP ${response.status}`;
      if (response.ok) return;
    } catch (error) {
      lastStatus = error instanceof Error ? error.message : "fetch failed";
    }
    await delay(250);
  }
  throw new Error(`Local Wrangler did not become ready (${lastStatus})`);
}

async function requestJson(url, init = {}) {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
  const body = await response.json().catch(() => ({}));
  return { status: response.status, body };
}

const isolated = await mkdtemp(join(tmpdir(), "finansas-cash-concurrency-"));
const persist = join(isolated, "d1");
const env = { ...baseEnv, XDG_CONFIG_HOME: join(isolated, "wrangler-config") };
let worker;
let workerExit;

try {
  await runWrangler(["d1", "migrations", "apply", "DB", "--local", "--persist-to", persist, "--force"], env,
    "D1 local migrations");

  const ownerToken = randomBytes(32).toString("hex");
  const cashierToken = randomBytes(32).toString("hex");
  const now = Date.now();
  const load = process.env.FINANSAS_LOAD_BOXES ? await (await import("./multi-cash-load.mjs")).cashLoadFixture(now,Number(process.env.FINANSAS_LOAD_BOXES),Number(process.env.FINANSAS_LOAD_VISITS??48)) : null;
  const ownerHash = await tokenHash(ownerToken);
  const cashierHash = await tokenHash(cashierToken);
  const seed = `
    INSERT INTO users(id,username,password_verifier,disabled_at) VALUES
      ('cash-test-owner','cash-test-owner','fixture-verifier',NULL),
      ('cash-test-assistant','cash-test-assistant','fixture-verifier',NULL);
    INSERT INTO families(id,name) VALUES ('cash-test-family','Cash concurrency fixture');
    INSERT INTO family_memberships(family_id,user_id,role,revoked_at)
      VALUES ('cash-test-family','cash-test-owner','owner',NULL);
    INSERT INTO books(family_id,id,kind,name,currency,time_zone)
      VALUES ('cash-test-family','cash-test-book','project','Cash concurrency fixture','USD','UTC');
    INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
      ('cash-test-family','cash-test-book','cash-a','Cash A','cash'),
      ('cash-test-family','cash-test-book','cash-b','Cash B','cash'),
      ('cash-test-family','cash-test-book','fees','Fees','income');
    INSERT INTO cashier_grants(id,family_id,book_id,user_id,granted_by,created_at,revoked_at)
      VALUES ('cash-test-grant','cash-test-family','cash-test-book','cash-test-assistant','cash-test-owner',${now},NULL);
    INSERT INTO cashier_accounts(grant_id,family_id,book_id,account_id) VALUES
      ('cash-test-grant','cash-test-family','cash-test-book','cash-a'),
      ('cash-test-grant','cash-test-family','cash-test-book','fees');
    INSERT INTO sessions(token_hash,user_id,created_at,expires_at,revoked_at) VALUES
      (${sqlText(ownerHash)},'cash-test-owner',${now},${now + 3_600_000},NULL),
      (${sqlText(cashierHash)},'cash-test-assistant',${now},${now + 3_600_000},NULL);
  `;
  await runWrangler(["d1", "execute", "DB", "--local", "--persist-to", persist, "--command", seed+(load?.seed??"")], env,
    "Synthetic D1 seed");

  const port = await availableLoopbackPort();
  const origin = `http://127.0.0.1:${port}`;
  worker = spawn(process.execPath, [wrangler, "dev", "--local", "--persist-to", persist,
    "--ip", "127.0.0.1", "--port", String(port)], {
      cwd: root,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
  workerExit = new Promise(resolve => worker.once("exit", (code, signal) => resolve({ code, signal })));
  let workerLog = "";
  for (const stream of [worker.stdout, worker.stderr]) {
    stream?.on("data", chunk => { workerLog = (workerLog + chunk.toString()).slice(-6000); });
  }
  try {
    await waitForWorker(worker, origin);
  } catch (error) {
    throw new Error(`${error instanceof Error ? error.message : "Local worker startup failed"}\n${workerLog}`);
  }

  const today = new Date().toISOString().slice(0, 10);
  if(load) await load.run(origin, requestJson, today);
  const entryUrl = `${origin}/api/v1/books/cash-test-book/entries?familyId=cash-test-family`;
  const assistantCookie = `__Host-finansas_session=${cashierToken}`;
  const commonHeaders = {
    origin,
    "content-type": "application/json",
    cookie: assistantCookie,
  };

  const duplicateBody = {
    kind: "income",
    effectiveDate: today,
    currency: "USD",
    amountMinor: "1000",
    cashAccountId: "cash-a",
    categoryAccountId: "fees",
    attendanceRecord: true,
    note: "CONCURRENCY_PRIVATE_NOTE",
    payments: [
      { accountId: "cash-a", method: "cash", amountMinor: "600" },
      { accountId: "cash-a", method: "transfer", amountMinor: "400" },
    ],
  };
  const postEntry = async (idempotencyKey, body) => requestJson(entryUrl, {
    method: "POST",
    headers: { ...commonHeaders, "idempotency-key": idempotencyKey },
    body: JSON.stringify(body),
  });

  const duplicateKey = "cash-retry-same-key-001";
  const firstWave = await Promise.all(Array.from({ length: 16 }, () => postEntry(duplicateKey, duplicateBody)));
  assert.ok(firstWave.every(item => item.status === 201),
    `simultaneous same-key writes must all replay successfully: ${JSON.stringify(firstWave.map(item => [item.status,item.body.code]))}`);
  const firstWaveIds = new Set(firstWave.map(item => item.body.entry?.id));
  assert.equal(firstWaveIds.size, 1, "simultaneous retries must return one canonical entry ID");
  assert.ok([...firstWaveIds][0], "the canonical retry response must include an entry ID");

  const replayWave = await Promise.all(Array.from({ length: 8 }, () => postEntry(duplicateKey, duplicateBody)));
  assert.ok(replayWave.every(item => item.status === 201), "later simultaneous retries must remain successful");
  assert.ok(replayWave.every(item => item.body.entry?.id === [...firstWaveIds][0]),
    "later retries must point to the original entry");

  const distinctResults = await Promise.all(Array.from({ length: 8 }, (_, index) => {
    const amount = "100";
    return postEntry(`cash-unique-${String(index).padStart(3, "0")}`, {
      ...duplicateBody,
      amountMinor: amount,
      note: "",
      payments: [{ accountId: "cash-a", method: "cash", amountMinor: amount }],
    });
  }));
  assert.ok(distinctResults.every(item => item.status === 201),
    `independent simultaneous writes must commit: ${JSON.stringify(distinctResults.map(item => [item.status,item.body.code]))}`);
  const distinctIds = new Set(distinctResults.map(item => item.body.entry?.id));
  assert.equal(distinctIds.size, 8, "different idempotency keys must create eight distinct entries");

  const reportQuery = new URLSearchParams({ familyId: "cash-test-family", accountId: "cash-a", from: today, to: today });
  const report = await requestJson(`${origin}/api/v1/books/cash-test-book/cash-cut-report?${reportQuery}`, {
    headers: { cookie: assistantCookie },
  });
  assert.equal(report.status, 200, JSON.stringify(report.body));
  const attendances = report.body.attendances;
  assert.equal(attendances.length, 9, "one duplicate retry plus eight unique posts must produce nine attendances");
  assert.equal(new Set(attendances.map(row => row.id)).size, 9, "report must not contain duplicate attendance IDs");
  assert.equal(attendances.filter(row => row.id === [...firstWaveIds][0]).length, 1,
    "the retried logical entry must appear exactly once in the report");
  assert.ok(!JSON.stringify(report.body).includes("CONCURRENCY_PRIVATE_NOTE"),
    "cash report must not expose private journal notes");
  const paymentTotals = attendances.flatMap(row => row.payments).reduce((totals, payment) => {
    totals[payment.method] = (totals[payment.method] ?? 0n) + BigInt(payment.amountMinor);
    return totals;
  }, {});
  const attendanceTotal = attendances.reduce((sum, row) => sum + BigInt(row.amountMinor), 0n);
  assert.equal(String(attendanceTotal), "1800");
  assert.equal(String(paymentTotals.cash), "1400");
  assert.equal(String(paymentTotals.transfer), "400");

  const closureUrl = `${origin}/api/v1/books/cash-test-book/cash-closure?` +
    new URLSearchParams({ familyId: "cash-test-family", accountId: "cash-a", date: today });
  const closureBody = JSON.stringify({ date: today, openingCashMinor: "500", countedCashMinor: "1900",
    note: "Concurrent synthetic close" });
  const closeOnce = () => requestJson(closureUrl, {
    method: "POST",
    headers: { ...commonHeaders },
    body: closureBody,
  });
  const closureAttempts = await Promise.all(Array.from({ length: 16 }, closeOnce));
  assert.ok(closureAttempts.every(item => item.status === 201),
    `same-day close retries must return the original close: ${JSON.stringify(closureAttempts.map(item => [item.status,item.body.code]))}`);
  const closureIds = new Set(closureAttempts.map(item => item.body.closure?.id));
  assert.equal(closureIds.size, 1, "simultaneous closure retries must produce one closure ID");
  const closure = closureAttempts[0].body.closure;
  assert.equal(closure.cashNetMinor, "1400");
  assert.equal(closure.transferNetMinor, "400");
  assert.equal(closure.expectedCashMinor, "1900");
  assert.equal(closure.differenceMinor, "0");

  const closureRead = await requestJson(closureUrl, { headers: { cookie: assistantCookie } });
  assert.equal(closureRead.status, 200, JSON.stringify(closureRead.body));
  assert.equal(closureRead.body.closure.id, [...closureIds][0]);
  assert.equal(closureRead.body.closure.cashNetMinor, "1400");
  assert.equal(closureRead.body.closure.transferNetMinor, "400");
  assert.equal(closureRead.body.closure.expectedCashMinor, "1900");

  const deniedAccountQuery = new URLSearchParams({ familyId: "cash-test-family", accountId: "cash-b", from: today, to: today });
  const deniedAccount = await requestJson(`${origin}/api/v1/books/cash-test-book/cash-cut-report?${deniedAccountQuery}`, {
    headers: { cookie: assistantCookie },
  });
  assert.equal(deniedAccount.status, 404, "cashier must not read a concurrent report for another account");

  console.log(JSON.stringify({
    environment: "Wrangler local HTTP + isolated local D1",
    remoteUsed: false,
    duplicateRetryAttempts: firstWave.length,
    postCommitReplayAttempts: replayWave.length,
    uniqueConcurrentWrites: distinctResults.length,
    canonicalDuplicateEntryIds: firstWaveIds.size,
    reportAttendanceRows: attendances.length,
    reportDistinctAttendanceIds: new Set(attendances.map(row => row.id)).size,
    totalAttendanceMinor: String(attendanceTotal),
    cashMinor: String(paymentTotals.cash),
    transferMinor: String(paymentTotals.transfer),
    simultaneousCloseAttempts: closureAttempts.length,
    uniqueClosureIds: closureIds.size,
    closure: {
      cashNetMinor: closure.cashNetMinor,
      transferNetMinor: closure.transferNetMinor,
      expectedCashMinor: closure.expectedCashMinor,
      differenceMinor: closure.differenceMinor,
    },
    unauthorizedOtherAccountStatus: deniedAccount.status,
    noPrivateNoteInReport: true,
  }, null, 2));
} finally {
  if (worker && worker.exitCode === null) {
    worker.kill("SIGTERM");
    await Promise.race([workerExit, delay(4_000)]);
    if (worker.exitCode === null) worker.kill("SIGKILL");
  }
  await rm(isolated, { recursive: true, force: true });
}
