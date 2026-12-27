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
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
    Object.defineProperty(navigator, "canShare", { configurable: true, value: undefined });
  });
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

  assert.equal(await page.locator("#cash-cut-share").isVisible(), true, "share fallback remains available when Web Share is absent");
  assert.match(await page.locator("#cash-cut-share").innerText(), /Compartir reporte de actividades/);
  const shareFallbackPromise = page.waitForEvent("download");
  await page.locator("#cash-cut-share").click();
  const shareFallback = await shareFallbackPromise;
  assert.equal(shareFallback.suggestedFilename(), "actividades-2024-03-01-2024-03-03.pdf");
  await shareFallback.saveAs(path.join(artifactDir, "shared-fallback.pdf"));
  assert.match(await page.locator("#cash-cut-status").innerText(), /Este navegador o permiso/);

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
  async function testShareMode(mode, language) {
    const sharePage = await context.newPage();
    sharePage.on("pageerror", error => pageErrors.push(error.message));
    await sharePage.addInitScript(({mode}) => {
      window.__shareCalled = false;
      window.__sharedFile = null;
      if (mode === "unsupported") {
        Object.defineProperty(navigator, "share", {configurable:true,value:undefined});
        Object.defineProperty(navigator, "canShare", {configurable:true,value:undefined});
        return;
      }
      Object.defineProperty(navigator, "canShare", {configurable:true,value:({files}) =>
        Array.isArray(files) && files.length === 1 && files[0].type === "application/pdf" && files[0].size > 0});
      Object.defineProperty(navigator, "share", {configurable:true,value:async ({files}) => {
        window.__shareCalled = true;
        const file = files[0];
        window.__sharedFile = {name:file.name,type:file.type,size:file.size,text:await file.text()};
        if (mode === "cancel") throw new DOMException("User canceled", "AbortError");
        if (mode === "stale") {
          await new Promise(resolve => { window.__finishShare = resolve; });
          throw new DOMException("No longer permitted","NotAllowedError");
        }
        if (mode === "permission") throw new DOMException("Share permission blocked", "NotAllowedError");
      }});
    }, {mode});
    const seenDownloads = [];
    sharePage.on("download", download => seenDownloads.push(download));
    await sharePage.goto(`http://127.0.0.1:${address.port}/tests/fixtures/cash-cut-chromium.html?lang=${language}`);
    await sharePage.waitForSelector("#cash-cut-days tr", {timeout:10_000});
    assert.equal(await sharePage.locator("#cash-cut-share").isVisible(), true);
    if (mode === "permission") {
      const downloadPromise = sharePage.waitForEvent("download");
      await sharePage.locator("#cash-cut-share").click();
      const download = await downloadPromise;
      assert.match(await sharePage.locator("#cash-cut-status").innerText(), /This browser or permission/);
      await download.saveAs(path.join(artifactDir, "permission-fallback.pdf"));
      assert.equal(await sharePage.evaluate(() => window.__shareCalled), true);
    } else {
      let downloadPromise;
      if (mode === "unsupported") downloadPromise = sharePage.waitForEvent("download");
      await sharePage.locator("#cash-cut-share").click();
      if (mode === "unsupported") {
        const download = await downloadPromise;
        assert.match(download.suggestedFilename(), /^actividades-.*\.pdf$/);
        await download.saveAs(path.join(artifactDir, "unsupported-fallback.pdf"));
      } else {
        await sharePage.waitForFunction(() => window.__shareCalled === true);
        if (mode === "stale") {
          await sharePage.waitForFunction(() => typeof window.__finishShare === "function");
          await sharePage.locator("#cash-cut-export-scope").selectOption("selected");
          await sharePage.evaluate(() => window.__finishShare());
        }
        await sharePage.waitForTimeout(50);
        assert.equal(seenDownloads.length, 0, `${mode} must not trigger a fallback download`);
        if (mode === "supported") {
          const payload = await sharePage.evaluate(() => window.__sharedFile);
          assert.equal(payload.name, "activities-2024-03-01-2024-03-03.pdf");
          assert.equal(payload.type, "application/pdf");
          assert.ok(payload.size > 0);
          assert.ok(payload.text.includes(Buffer.from("Activity details").toString("hex")));
          assert.ok(!payload.text.includes(Buffer.from("visit-1").toString("hex")), "native share must receive the privacy-safe PDF");
        } else {
          assert.equal(await sharePage.locator("#cash-cut-status").innerText(), "", "canceling the native share must not download or report an error");
        }
      }
    }
    await sharePage.close();
  }
  await testShareMode("supported", "en");
  await testShareMode("cancel", "en");
  await testShareMode("stale", "en");
  await testShareMode("permission", "en");
  await testShareMode("unsupported", "es");
  assert.deepEqual(pageErrors, [], `browser runtime errors: ${pageErrors.join(" | ")}`);
  execFileSync("python3", [path.join(projectDir, "scripts", "verify-cash-cut-browser-downloads.py"), artifactDir], { stdio: "inherit" });
  console.log(`PASS: Chromium filter/review/selection and Web Share native/cancel/fallback at 390×844; one permitted report read; ${xlsx.suggestedFilename()}, ${pdf.suggestedFilename()}`);
  await context.close();
} finally {
  await browser.close();
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}
