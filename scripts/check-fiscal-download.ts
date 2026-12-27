import assert from "node:assert/strict";
import {createServer} from "node:http";
import {execFileSync} from "node:child_process";
import {existsSync,readFileSync} from "node:fs";
import {readFile} from "node:fs/promises";
import path from "node:path";
import {test} from "node:test";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";
const {chromium}=createRequire(import.meta.url)("playwright-core");

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const browserPath=process.env.CHROMIUM_PATH??"/usr/bin/chromium";
const hasPdfText=existsSync("/usr/bin/pdftotext");
const holder={country:"EC",name:"Example",id:"holder",taxIdentifier:"0000000000001",archived:false};
const row={currency:"USD",invoiceCount:1,incomeMinor:"550",expenseMinor:"50",netMinor:"500",
  issuedMinor:"700",creditedMinor:"120",voidedMinor:"0",documentNetMinor:"580",collectedMinor:"400",refundedMinor:"10"};
const report={month:"2024-02",holder,reviewRequired:true,projects:[
  {...row,bookId:"one",bookName:"Clinic",archived:false}],
  totals:[{...row,bookCount:1}]};
const pageHtml=`<!doctype html><html><body><details id="legal-entity-panel"><summary>Legal entities</summary></details>
<script type="module">
  import {createFiscalPanel} from "/public/fiscal-workpaper.js";
  window.__initialReport=${JSON.stringify(report)};
  window.__nextReport=null;
  window.__denyNext=false;
  window.__apiDelay=0;
  window.__apiCalls=0;
  const book={familyId:"home",role:"owner"};
  const update=createFiscalPanel(async path=>{
    if(!path.includes("/fiscal-workpaper?month=")) throw Error("Unexpected route");
    window.__apiCalls++;
    if(window.__apiDelay) await new Promise(resolve=>setTimeout(resolve,window.__apiDelay));
    if(window.__denyNext){window.__denyNext=false;throw Error("Not authorized");}
    return structuredClone(window.__nextReport??window.__initialReport);
  });
  update(book,[${JSON.stringify(holder)}],"es");
  window.__fiscalReady=true;
</script></body></html>`;

test("fiscal PDF downloads after fresh revalidation and stale or revoked exports are cleared",{
  skip:!existsSync(browserPath)||!hasPdfText
},async()=>{
  const server=createServer(async(request,response)=>{
    try{
      const pathname=new URL(request.url??"/","http://127.0.0.1").pathname;
      if(pathname==="/"){
        response.writeHead(200,{"content-type":"text/html; charset=utf-8"});
        response.end(pageHtml);
        return;
      }
      const target=path.resolve(root,"."+decodeURIComponent(pathname));
      if(!target.startsWith(path.join(root,"public")+path.sep)) throw Error("path escape");
      const body=await readFile(target);
      response.writeHead(200,{"content-type":target.endsWith(".js")?"text/javascript; charset=utf-8":"application/octet-stream"});
      response.end(body);
    }catch{
      response.writeHead(404);
      response.end("Not found");
    }
  });
  await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));
  const address=server.address();
  assert.ok(address && typeof address!=="string");
  const browser=await chromium.launch({executablePath:browserPath,headless:true,
    args:["--no-sandbox","--disable-dev-shm-usage"]});
  try{
    const context=await browser.newContext({acceptDownloads:true,viewport:{width:390,height:844}});
    const page=await context.newPage();
    await page.goto(`http://127.0.0.1:${address.port}/`);
    await page.waitForFunction(()=>window.__fiscalReady===true);
    const panel=page.locator("#fiscal-workpaper");
    await panel.evaluate(element=>element.open=true);
    await panel.locator('input[name="month"]').fill("2024-02");
    await panel.locator(":scope > form button[type=submit]").click();
    await panel.locator("[role=status]").filter({hasText:"Revisión lista"}).waitFor();
    assert.equal(await page.evaluate(()=>window.__apiCalls),1);

    const pdfPromise=page.waitForEvent("download");
    await panel.getByRole("button",{name:"Descargar PDF"}).click();
    const pdf=await pdfPromise;
    assert.equal(pdf.suggestedFilename(),"EC-2024-02.pdf");
    const extracted=execFileSync("pdftotext",["-layout",await pdf.path(),"-"],{encoding:"utf8"});
    for(const marker of ["No es un documento oficial", "0000000000001", "5.50", "0.50", "5.00", "5.80", "Diario", "Documentos"])
      assert.ok(extracted.includes(marker),marker);
    assert.equal(await page.evaluate(()=>window.__apiCalls),2,"PDF export re-reads the report");

    await page.evaluate(()=>{window.__apiDelay=250;});
    const noContextRaceDownload=page.waitForEvent("download",{timeout:600}).then(()=>false,()=>true);
    await panel.getByRole("button",{name:"Descargar Excel"}).click();
    await panel.locator("[role=status]").filter({hasText:"Comprobando de nuevo"}).waitFor();
    await panel.locator('input[name="month"]').fill("2024-03");
    assert.equal(await noContextRaceDownload,true,"a month change during revalidation must cancel the pending export");
    assert.equal(await panel.locator("table").count(),0,"changing the period removes stale rows before the response returns");
    await page.evaluate(()=>{window.__apiDelay=0;});
    await panel.locator('input[name="month"]').fill("2024-02");
    await panel.locator(":scope > form button[type=submit]").click();
    await panel.locator("[role=status]").filter({hasText:"Revisión lista"}).waitFor();

    const changed=structuredClone(report);
    changed.projects[0].incomeMinor="600";
    changed.projects[0].netMinor="550";
    changed.totals[0].incomeMinor="600";
    changed.totals[0].netMinor="550";
    await page.evaluate(data=>window.__nextReport=data,changed);
    const noStaleDownload=page.waitForEvent("download",{timeout:500}).then(()=>false,()=>true);
    await panel.getByRole("button",{name:"Descargar Excel"}).click();
    await panel.locator("[role=status]").filter({hasText:"La autorización o las cifras cambiaron"}).waitFor();
    assert.equal(await noStaleDownload,true,"changed figures must prevent an Excel download");
    assert.equal(await panel.locator("table").count(),0,"stale figures are removed from the interface");

    await page.evaluate(()=>{window.__nextReport=null;});
    await panel.locator(":scope > form button[type=submit]").click();
    await panel.locator("[role=status]").filter({hasText:"Revisión lista"}).waitFor();
    await page.evaluate(()=>{window.__denyNext=true;});
    const noRevokedDownload=page.waitForEvent("download",{timeout:500}).then(()=>false,()=>true);
    await panel.getByRole("button",{name:"Descargar PDF"}).click();
    await panel.locator("[role=status]").filter({hasText:"La autorización o las cifras cambiaron"}).waitFor();
    assert.equal(await noRevokedDownload,true,"revoked authorization must prevent a PDF download");
    assert.equal(await panel.locator("table").count(),0,"revoked report data is cleared");
    await context.close();
  }finally{
    await browser.close();
    await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
  }
});
