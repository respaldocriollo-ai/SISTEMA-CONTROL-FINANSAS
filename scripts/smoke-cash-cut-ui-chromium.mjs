import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {createRequire} from "node:module";
const {chromium}=createRequire(import.meta.url)("playwright-core");

const projectDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const artifactDir = path.join(projectDir, "artifacts", "chromium");
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8" };
const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, "http://127.0.0.1").pathname).replace(/^\/+/, "");
    const target = path.resolve(projectDir, pathname);
    if (!(pathname.startsWith("public/") || pathname==="tests/fixtures/cash-cut-chromium.html") || pathname.includes("..") || !target.startsWith(projectDir + path.sep)) throw new Error("Path escape");
    const body = await readFile(target);
    response.writeHead(200, { "content-type": mime[path.extname(target)] ?? "application/octet-stream" });
    response.end(body);
  } catch {
    response.writeHead(404);
    response.end("Not found");
  }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const address = server.address();
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH ?? "/usr/bin/chromium",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.goto(`http://127.0.0.1:${address.port}/tests/fixtures/cash-cut-chromium.html`);
  await page.waitForSelector("#cash-cut-days tr", { timeout: 10_000 });
  assert.equal(await page.locator("#cash-cut-days tr").count(), 3, "all three loaded dates render initially");
  assert.equal(await page.evaluate(() => window.__cashCutFetchCalls), 1, "initial report is read once");

  await page.locator("#cash-cut-export-scope").selectOption("selected");
  await page.locator('input[aria-label="Incluir fecha 2024-03-01"]').check();
  await page.locator('input[aria-label="Incluir fecha 2024-03-03"]').check();
  assert.match(await page.locator("#cash-cut-selection").innerText(), /2$/);

  await page.locator("#cash-cut-day-filter").selectOption("mismatch");
  let dates = await page.locator("#cash-cut-days tr td:nth-child(2)").allTextContents();
  assert.deepEqual(dates, ["2024-03-01", "2024-03-03"], "mismatch filter shows both shortage and surplus");
  await page.locator("#cash-cut-day-filter").selectOption("shortage");
  dates = await page.locator("#cash-cut-days tr td:nth-child(2)").allTextContents();
  assert.deepEqual(dates, ["2024-03-01"], "shortage filter follows the signed difference");
  assert.match(await page.locator("#cash-cut-days").innerText(), /Faltante: -0\.05/);
  assert.match(await page.locator("#cash-cut-selection").innerText(), /2$/);
  await page.locator("#cash-cut-day-filter").selectOption("surplus");
  dates = await page.locator("#cash-cut-days tr td:nth-child(2)").allTextContents();
  assert.deepEqual(dates, ["2024-03-03"], "surplus filter follows the signed difference");
  assert.match(await page.locator("#cash-cut-days").innerText(), /Sobrante: 0\.07/);
  assert.match(await page.locator("#cash-cut-selection").innerText(), /2$/);

  await page.locator("#cash-cut-day-filter").selectOption("all");
  assert.equal(await page.locator("#cash-cut-days tr").count(), 3);
  assert.equal(await page.locator('input[aria-label="Incluir fecha 2024-03-01"]').isChecked(), true);
  assert.equal(await page.locator('input[aria-label="Incluir fecha 2024-03-02"]').isChecked(), false);
  assert.equal(await page.locator('input[aria-label="Incluir fecha 2024-03-03"]').isChecked(), true);

  await page.locator('button[data-review-date="2024-03-01"]').click();
  assert.match(await page.locator("#cash-cut-review-status").innerText(), /Revisando jornada: 2024-03-01/);
  assert.equal(await page.locator("#cash-cut-attendance-panel").evaluate(element => element.open), true);
  assert.match(await page.locator("#cash-cut-attendances").innerText(), /visit-1/);
  assert.doesNotMatch(await page.locator("#cash-cut-attendances").innerText(), /visit-3|visit-2/);
  assert.match(await page.locator("#cash-cut-selection").innerText(), /2$/);
  await page.locator("#cash-cut-review-clear").click();
  assert.equal(await page.locator("#cash-cut-review-status").isHidden(), true);
  assert.match(await page.locator("#cash-cut-attendances").innerText(), /visit-1/);
  assert.match(await page.locator("#cash-cut-attendances").innerText(), /visit-3/);
  assert.doesNotMatch(await page.locator("#cash-cut-attendances").innerText(), /visit-2/);
  assert.equal(await page.evaluate(() => window.__cashCutFetchCalls), 1, "filter and review use the already-loaded permitted data");

  const xlsxPromise = page.waitForEvent("download");
  await page.locator('#cash-cut-downloads [data-cut-format="xlsx"]').click();
  const xlsx = await xlsxPromise;
  assert.match(xlsx.suggestedFilename(), /-seleccion\.xlsx$/);
  await xlsx.saveAs(path.join(artifactDir, "chromium-selected.xlsx"));
  const pdfPromise = page.waitForEvent("download");
  await page.locator('#cash-cut-downloads [data-cut-format="pdf"]').click();
  const pdf = await pdfPromise;
  assert.match(pdf.suggestedFilename(), /-seleccion\.pdf$/);
  await pdf.saveAs(path.join(artifactDir, "chromium-selected.pdf"));
  assert.deepEqual(pageErrors, [], `browser runtime errors: ${pageErrors.join(" | ")}`);
  execFileSync("python3", [path.join(projectDir, "scripts", "verify-cash-cut-browser-downloads.py"), artifactDir], { stdio: "inherit" });
  console.log(`PASS: Chromium filter/review/selection/download at 390×844; one permitted data read; ${xlsx.suggestedFilename()}, ${pdf.suggestedFilename()}`);
  await context.close();
} finally {
  await browser.close();
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}
