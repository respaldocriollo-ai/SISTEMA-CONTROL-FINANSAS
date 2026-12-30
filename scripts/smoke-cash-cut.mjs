import {loadCashCutRange, buildCashCutFile} from "../public/cash-cut.js";
import { setTimeout as delay } from "node:timers/promises";

const pilotOrigin = "https://sistema-control-finansas-piloto.mundo-aventuras-saber.workers.dev";

function fail(message) {
  console.error(message);
  process.exitCode = 1;
}

function required(name, pattern) {
  const value = process.env[name] ?? "";
  if (!pattern.test(value)) throw new Error(`Invalid or missing ${name}`);
  return value;
}

function date(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;
}

async function requestReport({ origin, session, familyId, bookId, accountId, from, to }) {
  const query = new URLSearchParams({ familyId, accountId, from, to });
  const url = `${origin}/api/v1/books/${encodeURIComponent(bookId)}/cash-cut-report?${query}`;
  const requestStartedAtUtc = new Date().toISOString();
  const started = performance.now();
  const response = await fetch(url, {
    headers: { accept: "application/json", cookie: `__Host-finansas_session=${session}` },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
  });
  const body = await response.text();
  let data;
  try { data = JSON.parse(body); } catch { data = undefined; }
  const elapsedMs = Math.round((performance.now() - started) * 100) / 100;
  return { response, body, data, elapsedMs, requestStartedAtUtc, requestFinishedAtUtc: new Date().toISOString() };
}

async function login(origin) {
  try {
    const username = process.env.FINANSAS_TEST_USERNAME ?? "";
    const password = process.env.FINANSAS_TEST_PASSWORD ?? "";
    const code = process.env.FINANSAS_TEST_TOTP ?? "";
    if (!username && !password && !code) {
      return { session: required("FINANSAS_TEST_SESSION", /^[A-Za-z0-9_-]{32,256}$/), method: "session" };
    }
    if (!/^[a-zA-Z0-9_.-]{1,128}$/.test(username) || !password || !/^\d{6}$/.test(code)) {
      throw new Error("Provide a synthetic username, password and six-digit TOTP, or FINANSAS_TEST_SESSION");
    }
    const response = await fetch(`${origin}/api/v1/auth/login`, {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/json", origin },
      body: JSON.stringify({ username, password, code, trust: false, deviceName: "Cash-cut smoke" }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(20_000),
    });
    const result = await response.json().catch(() => ({}));
    const cookie = response.headers.get("set-cookie") ?? "";
    const session = /(?:^|,\s*)__Host-finansas_session=([^;,\s]+)/.exec(cookie)?.[1];
    if (!response.ok || !session || !/^[A-Za-z0-9_-]{32,256}$/.test(session)) {
      throw new Error(`Synthetic login failed (HTTP ${response.status}, ${result.code ?? "LOGIN_FAILED"})`);
    }
    return { session, method: "password-totp" };
  } finally {
    delete process.env.FINANSAS_TEST_USERNAME;
    delete process.env.FINANSAS_TEST_PASSWORD;
    delete process.env.FINANSAS_TEST_TOTP;
    delete process.env.FINANSAS_TEST_SESSION;
  }
}

async function revokeSession(origin, session) {
  try {
    const response = await fetch(`${origin}/api/v1/auth/logout`, {
      method: "POST",
      headers: { origin, cookie: `__Host-finansas_session=${session}` },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function main() {
  const familyId = required("FINANSAS_TEST_FAMILY", /^[A-Za-z0-9_-]{1,128}$/);
  const bookId = required("FINANSAS_TEST_BOOK", /^[A-Za-z0-9_-]{1,128}$/);
  const accountId = required("FINANSAS_TEST_ACCOUNT", /^[A-Za-z0-9_-]{1,128}$/);
  const deniedAccountId = process.env.FINANSAS_TEST_DENIED_ACCOUNT ?? "";
  if (deniedAccountId && (!/^[A-Za-z0-9_-]{1,128}$/.test(deniedAccountId) || deniedAccountId === accountId)) {
    throw new Error("Invalid FINANSAS_TEST_DENIED_ACCOUNT");
  }
  const origin = new URL(process.env.FINANSAS_PILOT_URL ?? pilotOrigin);
  if (origin.origin !== pilotOrigin || origin.pathname !== "/" || origin.search || origin.hash || origin.username || origin.password) {
    throw new Error("The report session can only be sent to the dedicated Finansas pilot origin");
  }
  const to = process.env.FINANSAS_TEST_TO ?? new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  if (!date(to)) throw new Error("FINANSAS_TEST_TO must be an ISO date");
  const requestedDays = (process.env.FINANSAS_TEST_DAYS ?? "1,31,93,366").split(",").map(Number);
  if (!requestedDays.length || requestedDays.some(days => ![1, 7, 14, 31, 93, 366].includes(days)) ||
      new Set(requestedDays).size !== requestedDays.length) {
    throw new Error("FINANSAS_TEST_DAYS must be a unique comma-separated list of 1,7,14,31,93,366");
  }
  const repetitions = Number(process.env.FINANSAS_TEST_REPEAT ?? "1");
  if (!Number.isInteger(repetitions) || repetitions < 1 || repetitions > 10 ||
      (repetitions > 1 && requestedDays.length !== 1)) {
    throw new Error("FINANSAS_TEST_REPEAT accepts 1–10 and requires a single range when repeating");
  }
  const annual = process.env.FINANSAS_TEST_ANNUAL === "1";
  if (annual && (repetitions !== 1 || requestedDays.length !== 1 || requestedDays[0] !== 366)) {
    throw Error("Annual mode requires FINANSAS_TEST_DAYS=366 and one run");
  }
  const uiRanges = process.env.FINANSAS_TEST_UI_RANGES === "1";
  if (uiRanges && (annual || repetitions!==1)) throw Error("UI ranges require one independent run");
  const split = annual || uiRanges;
  const reportWindows = repetitions === 1 ? requestedDays : Array(repetitions).fill(requestedDays[0]);
  const requireVisits = process.env.FINANSAS_TEST_REQUIRE_VISITS ?? "0";
  if (!["0", "1"].includes(requireVisits)) throw new Error("FINANSAS_TEST_REQUIRE_VISITS must be 0 or 1");
  const expectedPerDay = Number(process.env.FINANSAS_TEST_VISITS_PER_DAY ?? "0");
  if (!Number.isInteger(expectedPerDay) || expectedPerDay < 0 || expectedPerDay > 5000) {
    throw new Error("FINANSAS_TEST_VISITS_PER_DAY must be an integer from 0 to 5000");
  }
  const { session, method: authMethod } = await login(origin.origin);

  const results = [];
  let validationFailed = false;
  let observedPaidVisit = false;
  let scopeCheck;
  let reportRequestCount = 0;
  let scopeCheckRequests = 0;
  let reportStartedAtUtc;
  let reportFinishedAtUtc;
  let sessionRevoked = false;
  let notebookChecked;
  try {
    if (split || repetitions > 1) await delay(12_000);
    if (process.env.FINANSAS_TEST_NOTEBOOK === "1") {
      const query = new URLSearchParams({familyId, date:to});
      const response = await fetch(`${origin.origin}/api/v1/books/${bookId}/cash-notebook?${query}`, {
        headers: {accept:"application/json", cookie: `__Host-finansas_session=${session}`},
        cache:"no-store", redirect:"error", signal:AbortSignal.timeout(20000)
      });
      if (!response.ok || !response.headers.get("cache-control")?.includes("no-store"))
        throw Error(`Notebook or cache check failed (HTTP ${response.status})`);
      const {rows} = await response.json();
      if (!Array.isArray(rows) || rows.length>100 || rows.some(row =>
        row.accountId===deniedAccountId || !Array.isArray(row.payments) ||
        row.payments.some(payment => typeof payment.method !== "string") ||
        row.payments.reduce((sum,payment)=>sum+BigInt(payment.amountMinor),0n)!==BigInt(row.amountMinor)))
        throw Error("Notebook scope or payment detail check failed");
      notebookChecked={status:response.status, rows:rows.length, noStore:true};
    }
    reportStartedAtUtc = new Date().toISOString();
    for (const days of reportWindows) {
      const from = new Date(Date.parse(to) - (days - 1) * 86_400_000).toISOString().slice(0, 10);
      async function read(range) {
        reportRequestCount++;
        return requestReport({origin: origin.origin, session, familyId, bookId, accountId, ...range});
      }
      async function combinedReport() {
        const requestStartedAtUtc = new Date().toISOString();
        const started = performance.now();
        const data = await loadCashCutRange(from, to, async range => {
          const part = await read(range);
          if (!part.response.ok) throw Object.assign(Error("Report window failed"), {code:part.data?.code});
          return part.data;
        }, new AbortController().signal);
        return {data, response:{ok:true,status:200}, body:JSON.stringify(data),
          elapsedMs:Math.round(performance.now()-started), requestStartedAtUtc, requestFinishedAtUtc:new Date().toISOString()};
      }
      const { response, body, data, elapsedMs, requestStartedAtUtc, requestFinishedAtUtc } =
        split ? await combinedReport() : await read({from,to});
      if (!response.ok || !data || !Array.isArray(data.days) || !Array.isArray(data.attendances) || data.from !== from || data.to !== to) {
        validationFailed = true;
        results.push({ days, status: response.status, elapsedMs, requestStartedAtUtc,
          requestFinishedAtUtc, code: data?.code ?? "INVALID_RESPONSE" });
        continue;
      }
      const ids = new Set(data.attendances.map(row => row?.id));
      if (ids.size !== data.attendances.length || ids.has(undefined) || ids.has(null)) {
        throw new Error("Missing or repeated attendance identifier");
      }
      if (expectedPerDay) {
        const counts = new Map();
        for (const visit of data.attendances) counts.set(visit.date, (counts.get(visit.date) ?? 0) + 1);
        if (data.days.length !== days || counts.size !== days || data.days.some((row, index) => {
          const expectedDate = new Date(Date.parse(from) + index * 86_400_000).toISOString().slice(0, 10);
          return row.date !== expectedDate || counts.get(expectedDate) !== expectedPerDay;
        })) throw new Error("Synthetic daily attendance count or dates changed");
      }
      for (const item of data.attendances) {
        if (!item || typeof item !== "object" || !Array.isArray(item.payments) || item.payments.length === 0 ||
            ["note", "notes", "lateReason", "reason", "detail", "clinicalNotes"].some(field => Object.hasOwn(item, field))) {
          throw new Error("Privacy or attendance-detail contract failed");
        }
        const paidMinor = item.payments.reduce((total, payment) => {
          if (typeof payment.signedMinor !== "string" || typeof payment.method !== "string" ||
              ["unspecified", "card"].includes(payment.method)) throw new Error("Invalid payment detail shape");
          return total + BigInt(payment.signedMinor);
        }, 0n);
        if (paidMinor !== BigInt(item.signedMinor)) throw new Error("Attendance payment split does not balance");
        if (!item.isReversal && paidMinor > 0n) observedPaidVisit = true;
      }
      async function exportSize(format, signature) {
        const file = buildCashCutFile(data, "es", format);
        if (await file.slice(0, signature.length).text() !== signature) {
          throw Error("Invalid report file signature");
        }
        return file.size;
      }
      const sizes = split ? {
        mergedBytes: Buffer.byteLength(body),
        pdfBytes: await exportSize("pdf", "%PDF-"),
        xlsxBytes: await exportSize("xlsx", "PK"),
      } : { responseBytes: Buffer.byteLength(body) };
      results.push({ days, status: response.status, elapsedMs, requestStartedAtUtc,
        requestFinishedAtUtc, ...sizes,
        dayRows: data.days.length, attendanceRows: data.attendances.length });
    }
    reportFinishedAtUtc = annual ? results[0].requestFinishedAtUtc : new Date().toISOString();

    if (split || repetitions > 1) await delay(12_000);
    if (deniedAccountId) {
      scopeCheckRequests++;
      const { response } = await requestReport({ origin: origin.origin, session, familyId, bookId,
        accountId: deniedAccountId, from: to, to });
      scopeCheck = response.status === 404;
      if (!scopeCheck) results.push({ deniedAccountStatus: response.status });
    }
  } finally {
    sessionRevoked = await revokeSession(origin.origin, session);
  }

  const fixtureCheck = requireVisits === "1" ? observedPaidVisit : undefined;
  console.log(JSON.stringify({ financialEntriesWritten: false, notebookChecked, annual, uiRanges, authMethod, requestedDays, repetitions, reportRequestCount,
    reportStartedAtUtc, reportFinishedAtUtc, scopeCheckRequests, isolationSeconds: split || repetitions > 1 ? 12 : 0,
    ...(scopeCheck === undefined ? {} : { deniedAccountHidden: scopeCheck }),
    paidVisitFixtureVerified: fixtureCheck, sessionRevoked, results }, null, 2));
  if (validationFailed || scopeCheck === false || fixtureCheck === false || !sessionRevoked) process.exitCode = 1;
}

main().catch(error => fail(error instanceof Error ? error.message : "Cash-cut smoke failed"));
