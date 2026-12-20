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
  const started = performance.now();
  const response = await fetch(url, {
    headers: { accept: "application/json", cookie: `__Host-finansas_session=${session}` },
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const body = await response.text();
  let data;
  try { data = JSON.parse(body); } catch { data = undefined; }
  const elapsedMs = Math.round((performance.now() - started) * 100) / 100;
  return { response, body, data, elapsedMs };
}

try {
  const session = required("FINANSAS_TEST_SESSION", /^[A-Za-z0-9_-]{32,256}$/);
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
  const to = process.env.FINANSAS_TEST_TO ?? new Date().toISOString().slice(0, 10);
  if (!date(to)) throw new Error("FINANSAS_TEST_TO must be an ISO date");

  const results = [];
  for (const days of [1, 31, 93, 366]) {
    const from = new Date(Date.parse(to) - (days - 1) * 86_400_000).toISOString().slice(0, 10);
    const { response, body, data, elapsedMs } = await requestReport({
      origin: origin.origin, session, familyId, bookId, accountId, from, to,
    });
    if (!response.ok || !data || !Array.isArray(data.days) || !Array.isArray(data.attendances)) {
      results.push({ days, status: response.status, elapsedMs, code: data?.code ?? "INVALID_RESPONSE" });
      continue;
    }
    if (data.attendances.some(item => Object.hasOwn(item, "note") || Object.hasOwn(item, "lateReason"))) {
      throw new Error("Privacy contract failed: attendance response contains free-text fields");
    }
    results.push({ days, status: response.status, elapsedMs, responseBytes: Buffer.byteLength(body),
      dayRows: data.days.length, attendanceRows: data.attendances.length });
  }

  let scopeCheck;
  if (deniedAccountId) {
    const { response } = await requestReport({ origin: origin.origin, session, familyId, bookId,
      accountId: deniedAccountId, from: to, to });
    scopeCheck = response.status === 404;
    if (!scopeCheck) results.push({ deniedAccountStatus: response.status });
  }
  console.log(JSON.stringify({ readOnly: true, requestedDays: [1, 31, 93, 366], results,
    ...(scopeCheck === undefined ? {} : { deniedAccountHidden: scopeCheck }) }, null, 2));
  if (results.some(result => result.status !== 200) || scopeCheck === false) process.exitCode = 1;
} catch (error) {
  fail(error instanceof Error ? error.message : "Cash-cut smoke failed");
}
