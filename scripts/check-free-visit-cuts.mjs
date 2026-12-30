// Reuse the local Chromium fixture without mounting the real application or making network requests.
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";

const {chromium}=createRequire(import.meta.url)("playwright-core");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH ?? "/usr/bin/chromium"});
try {
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const data=readFileSync(new URL("../tests/fixtures/cash-cut-chromium.html",import.meta.url),"utf8")
    .replace("window.__cashCutFetchCalls = 0;",`
      cashCutFixture.days[0].freeVisits={control:1,staff:2,family:1,courtesy:0,authorized:0,prepaid:1};
      cashCutFixture.days[0].changeNet="300";
      cashCutFixture.visitNotes.push({kind:"control",entryId:null,date:"2024-03-01",recordedAt:1709310000001,
        category:"Seguimiento",note:"Control incluido junto al pago"});
      window.__cashCutFetchCalls = 0;`);
  await page.route("**/*", route=>{
    const {origin,pathname}=new URL(route.request().url());
    if(origin!=="http://127.0.0.1")return route.abort();
    if(pathname==="/") return route.fulfill({contentType:"text/html",body:data});
    if(pathname.startsWith("/public/"))return route.fulfill({path:new URL(".."+pathname,import.meta.url).pathname});
    return route.abort();
  });
  await page.goto("http://127.0.0.1/");
  page.setDefaultTimeout(10000);
  await page.locator("#cash-cut-days tr").first().waitFor();
  await page.click('[data-review-date="2024-03-01"]');
  const detail=await page.innerText("#cash-cut-attendances");
  for (const term of ["Turno A-042","Control incluido junto al pago","Sin cobro nuevo"]) assert.ok(detail.includes(term),term);
  assert.ok(!detail.includes("UNSELECTED_NOTE"));
  const label=await page.innerText("#cash-cut-visit-counts");
  for(const text of ["Total con detalle: 6","Personal: 2","Familiares: 1","Sin costo: 4","Pagadas antes: 1",
    "Cambio neto incluido en efectivo: 3.00 USD","Revisar conteo"]) assert.ok(label.includes(text),text);
  await page.click('[data-review-date="2024-03-02"]');
  assert.ok(await page.locator("#cash-cut-visit-counts").isHidden());
  await page.click("#cash-cut-review-clear");
  await page.locator("#cash-cut-export-scope").selectOption("selected");
  const choice=page.locator('input[aria-label="Incluir fecha 2024-03-01"]');
  await choice.check();
  assert.ok(await page.locator("#cash-cut-visit-counts").isVisible());
  await choice.uncheck();
  assert.ok(await page.locator("#cash-cut-visit-counts").isHidden());
  assert.equal(await page.evaluate(()=>window.__cashCutFetchCalls),1);
  console.log("PASS: mobile free visit totals, discrepancies, net change, date review and selection.");
} finally {await browser.close();}
