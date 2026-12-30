import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const [origin, expectedSha] = process.argv.slice(2);
const url = new URL(origin);
if (url.protocol !== "https:" || !url.hostname.startsWith("sistema-control-finansas-piloto.") ||
    !url.hostname.endsWith(".workers.dev") || url.origin !== origin ||
    !/^[a-f0-9]{40}$/.test(expectedSha ?? "")) {
  throw new Error("Expected the Finansas pilot workers.dev origin and full Git SHA");
}

async function get(path) {
  return fetch(new URL(path, url), { redirect: "error", signal: AbortSignal.timeout(10_000) });
}

// During propagation an edge can still serve the previous healthy release.
// Wait only for a version mismatch. Never mask a dependency or HTTP failure.
for (let attempt = 0; ; attempt++) {
  const health = await get("/api/v1/health");
  assert.equal(health.status, 200);
  assert.equal(health.headers.get("cache-control"), "no-store");
  const state = await health.json();
  assert.deepEqual(state, { status: "ok", version: state.version, dependencies: { d1: "ok" } });
  if (state.version === expectedSha) break;
  if (attempt >= 24) assert.equal(state.version, expectedSha, "Unexpected deployed version");
  console.log("Esperando la propagación de la versión del piloto.");
  await new Promise(resolve=>setTimeout(resolve, 5000));
}

const home = await get("/");
assert.equal(home.status, 200);
const html = await home.text();
assert.match(html, /Sistema Control Finansas/);
assert.match(html, /report-panel/);
assert.match(html, /report-transaction-panel/);
assert.match(html, /history-import-panel/);
assert.match(html, /import-history-panel/);
assert.match(html, /import-history-list/);
assert.match(html, /report-download-xlsx/);
assert.match(html, /report-download-pdf/);
assert.match(html, /install-panel/);
assert.match(html, /id="install-welcome"/);
assert.match(html, /id="stable-login-link" href="\/"/);
assert.match(html, /id="workspace-help"/);
const workspaceHelp = await get("/help.js");
assert.equal(workspaceHelp.status, 200);
assert.match(await workspaceHelp.text(), /createHelp/);
assert.match(html, /id="fees"/);
assert.equal((await get("/api/v1/books/synthetic/fees?familyId=example&cashId=test&month=2026-02")).status,401);
assert.match(html, /id="cash-notebook"/);
assert.equal((await get("/api/v1/books/synthetic/cash-notebook?familyId=example&date=2026-02-01")).status,401);
assert.match(html, /id="cash-cut-form"/);
assert.match(html, /data-cut-format="pdf"/);
assert.match(html, /data-cut-format="xlsx"/);
const cashCut = await get("/cash-cut.js");
assert.equal(cashCut.status, 200);
assert.match(await cashCut.text(), /buildCashCutFile/);
const privateCashCut = await get("/api/v1/books/synthetic-home/cash-cut-report?familyId=synthetic-family&accountId=example&from=2026-01-01&to=2026-01-31");
assert.equal(privateCashCut.status, 401);
assert.match(html, /install-button/);
assert.match(html, /catalog-panel/);
assert.match(html, /category-template-panel/);
assert.match(html, /project-currency-help/);
const currencyCatalog = await get("/currency-catalog.js");
assert.equal(currencyCatalog.status, 200);
const currencySource = await currencyCatalog.text();
assert.match(currencySource, /"code":"XCG"/);
assert.match(currencySource, /"code":"CLF"/);
assert.match(currencySource, /UNSUPPORTED_CURRENCY/);
const management = await get("/management.js");
assert.equal(management.status, 200);
assert.match(await management.text(), /localizedCurrencyName/);
const exporter = await get("/report-export.js");
assert.equal(exporter.status, 200);
const exporterSource = await exporter.text();
assert.match(exporterSource, /buildXlsx/);
assert.match(exporterSource, /buildPdf/);
const journal = await get("/journal.js");
assert.equal(journal.status, 200);
const journalSource = await journal.text();
assert.match(journalSource, /report-transaction-rows/);
assert.match(journalSource, /importHistoryAppliedBy/);
const imports = await get("/imports.js");
assert.equal(imports.status, 200);
assert.match(await imports.text(), /parseImportCsv/);
const manifest = await get("/manifest.webmanifest");
assert.equal(manifest.status, 200);
const manifestData = await manifest.json();
assert.equal(manifestData.name, "Sistema Control Finansas");
assert.equal(manifestData.short_name, "Sistema Control Finansas");
assert.ok(manifestData.icons.some(icon => icon.sizes === "192x192"));
assert.ok(manifestData.icons.some(icon => icon.sizes === "512x512" && icon.purpose.includes("maskable")));
const icon = await get("/icon-512.png");
assert.equal(icon.status, 200);
const app = await get("/app.js");
assert.equal(app.status, 200);
assert.match(await app.text(), /beforeinstallprompt/);
assert.equal((await get("/api/v1/families/synthetic-family/members")).status,401);
assert.equal((await get("/api/v1/invitations?familyId=synthetic-family")).status,401);
assert.equal((await get("/api/v1/platform/invitations")).status,401);
assert.equal((await get("/api/v1/platform/invitations/directory")).status,401);
assert.equal((await get("/api/v1/families")).status,401);
const privateRoute = await get("/api/v1/books");
assert.equal(privateRoute.status, 401);
assert.equal((await privateRoute.json()).code, "AUTH_REQUIRED");
const privateReport = await get("/api/v1/books/synthetic-home/report?familyId=synthetic-family&from=2026-01-01&to=2026-01-31");
assert.equal(privateReport.status, 401);
assert.equal((await privateReport.json()).code, "AUTH_REQUIRED");
const privateImports = await get("/api/v1/books/synthetic-home/imports?familyId=synthetic-family");
assert.equal(privateImports.status, 401);
assert.equal((await privateImports.json()).code, "AUTH_REQUIRED");
const privateEntities = await get("/api/v1/families/synthetic-family/legal-entities");
assert.equal(privateEntities.status, 401);
assert.equal((await privateEntities.json()).code, "AUTH_REQUIRED");
const privateEntityHistory = await get("/api/v1/books/synthetic-home/legal-entity-events?familyId=synthetic-family");
assert.equal(privateEntityHistory.status, 401);
assert.equal((await privateEntityHistory.json()).code, "AUTH_REQUIRED");
const privateCategoryTemplates = await get("/api/v1/books/synthetic-home/category-templates?familyId=synthetic-family&locale=en");
assert.equal(privateCategoryTemplates.status, 401);
assert.equal((await privateCategoryTemplates.json()).code, "AUTH_REQUIRED");
assert.match(html, /id="money-calendar"/);
assert.match(html, /id="suppliers-panel"/);
for (const resource of ["invoice-inbox","invoice-portfolio","invoice-matches","invoice-deliveries","cashiers", "inventory", "outlook", "obligations", "plans", "budgets", "calendar", "suppliers", "notes"]) {
  const blocked = await get("/api/v1/books/synthetic-home/"+resource+"?familyId=synthetic-family&month=2026-01");
  assert.equal(blocked.status,401);
}
for (const resource of ["fiscal-workpaper","fiscal-profile","fiscal-filings"]) {
  const blocked=await get("/api/v1/families/synthetic-family/legal-entities/synthetic-entity/"+resource);
  assert.equal(blocked.status,401);
  assert.equal((await blocked.json()).code,"AUTH_REQUIRED");
}
// Providers must never be able to submit unsigned payloads.
const connector=await fetch(new URL("/api/v1/integrations/invoices/v1",url),{
  method:"POST",redirect:"error",signal:AbortSignal.timeout(10000),
  headers:{"content-type":"application/json"},body:"{}"
});
assert.ok([401,403,404].includes(connector.status));
assert.match(html, /id="financial-monitor"/);
assert.match(html, /id="small-expenses"/);
assert.equal((await get("/api/v1/platform/invitations/usage")).status,401);
const privateMonitor = await get("/api/v1/reports/summary?monitor=1&familyId=synthetic-family&from=2026-01-01&to=2026-01-31");
assert.equal(privateMonitor.status, 401);
assert.equal((await privateMonitor.json()).code, "AUTH_REQUIRED");
// Compare against the deployed commit even if the checkout has newer documentation.
const files = execFileSync("git",["ls-tree","-r","--name-only","-z",expectedSha,"--","public/"],{encoding:"utf8"})
  .split("\0").filter(path=>/^public\/[a-zA-Z0-9_-]+\.(js|css|png|webp|webmanifest|html|json)$/.test(path))
  .map(path=>path.slice(7));
assert.ok(files.includes("index.html") && files.includes("app.js") && files.includes("styles.css"));
const pending = new Map(files.map(asset=>[asset,execFileSync("git",["show",expectedSha+":public/"+asset])]));
// prepare-assets copies the QR renderer from the pinned dependency. It is not tracked in Git.
const lock=execFileSync("git",["show",expectedSha+":package-lock.json"]);
assert.ok(lock.equals(readFileSync(new URL("../package-lock.json",import.meta.url))),"Use the release lockfile and npm ci");
pending.set("vendor/qrcode.mjs",readFileSync(new URL("../node_modules/qrcode-generator/dist/qrcode.mjs",import.meta.url)));
const assetCount=pending.size;
// The release may propagate to the static asset network after the Worker becomes healthy.
for (let attempt=0; pending.size && attempt<7; attempt++) {
  if (attempt) await new Promise(resolve=>setTimeout(resolve,3000*attempt));
  for (const [asset,expected] of pending) {
    const response = await get(asset==="index.html"?"/":asset==="offline.html"?"/offline":"/"+asset);
    if (response.status===404) continue;
    assert.equal(response.status,200,asset);
    if (expected.equals(Buffer.from(await response.arrayBuffer()))) pending.delete(asset);
  }
  if(pending.size) console.log("Esperando archivos del piloto", [...pending.keys()]);
}
assert.deepEqual([...pending.keys()],[],"Published asset mismatch");
console.log("Piloto verificado. SHA, manifest,",assetCount,"archivos del cliente y acceso anónimo denegado en las rutas comprobadas.");
