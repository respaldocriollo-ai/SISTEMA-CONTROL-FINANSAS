import {visitScreen} from "./visit-screen.mjs";
import {setPreference} from "./preference-control.mjs";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {projectInvoiceBatch} from "../src/integrations/invoice.ts";

// The shared smoke uses local responses so it does not alter the synthetic household.
// A second run can use an isolated Worker with a fresh USD project assigned to TEST-001.
export async function checkInvoiceInbox(page,today,{isolatedProject=false}={}) {
  const origin = new URL(page.url()).origin;
  assert.equal(new URL(origin).hostname,"127.0.0.1");
  const [familyId,bookId] = (await page.inputValue("#books")).split(":");
  assert.equal(familyId,"synthetic-family");
  const scope = {enabled:true,connectionId:"manual",legalEntityId:"sample",familyId,bookId,today,
    issuerTaxId:"TEST-001",currency:"USD",establishment:"001",pointOfSale:"002"};
  const api = origin+"/api/v1/books/"+bookId+"/invoice-inbox";
  const addresses = api+"**";
  let ready=false, stored=[], conflict=true;
  const calls = [];
  function track(request) {
    if (request.url().startsWith(api) && request.method()==="POST") calls.push(request);
  }
  const mock = route=>{
    const req = route.request(), url = new URL(req.url());
    assert.equal(url.searchParams.get("familyId"),familyId);
    if (req.method()==="GET") return route.fulfill({json:{
      ready,issuerTaxId:ready?scope.issuerTaxId:null,holderName:ready?"Pruebas":null,currency:"USD",
      invoices:stored,nextOffset:null,reviewRequired:true,
    }});
    const {events,pointOfSale,establishment,previewHash} = req.postDataJSON();
    assert.equal(pointOfSale,scope.pointOfSale);
    assert.equal(establishment,scope.establishment);
    const {invoices} = projectInvoiceBatch(scope,events);
    const result = {reviewRequired:true,invoices,accepted:stored.length?0:events.length,
      duplicates:stored.length?events.length:0,previewHash:"a".repeat(64)};
    if (url.pathname.endsWith("/preview")) {
      assert.equal(previewHash,undefined);
      return route.fulfill({json:result});
    }
    assert.equal(previewHash,result.previewHash);
    assert.ok(req.headers()["idempotency-key"]);
    if (conflict) {
      conflict = false;
      return route.fulfill({status:409,json:{code:"INBOX_PREVIEW_CHANGED"}});
    }
    stored = invoices.map(row=>({...row,pointOfSale,establishment,receivedAt:Date.now()}));
    return route.fulfill({status:201,json:result});
  };
  const panel = page.locator("#invoice-inbox");
  const toggle = panel.locator(":scope > summary");
  const action = key=>panel.locator('[data-inbox="'+key+'"]');
  const status = text=>panel.locator("[role=status]").filter({hasText:text}).waitFor();
  const field = name=>panel.locator('[name="'+name+'"]');
  const preview = panel.locator(".invoice-preview");
  const upload = value=>field("file").setInputFiles({name:"ejemplo.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(value))});
  const review = async () => {
    await action("preview").click();
    await preview.waitFor();
    assert.ok(await action("save").isDisabled());
  };
  const submit = async () => {
    await field("reviewed").check();
    await action("save").click();
  };
  if (!isolatedProject) await page.route(addresses,mock);
  page.on("request",track);
  try {
    await visitScreen(page,"invoice-inbox");
    if (!isolatedProject) {
      await action("manage").waitFor();
      assert.ok(await panel.locator(":scope > form").isHidden());
      ready = true;
      await action("reload").click();
    }
    const download = page.waitForEvent("download");
    await action("sample").click();
    const events = JSON.parse(readFileSync(await (await download).path(),"utf8"));
    assert.equal(events[0].date,today);
    await field("establishment").fill("001");
    await field("pointOfSale").fill("002");
    const csvDownload=page.waitForEvent("download");
    await action("csv").click();
    const badCsv=readFileSync(await (await csvDownload).path(),"utf8")
      .replace("10000,1500","10000,500").replace("e2,","=PRIVATE,");
    await field("file").setInputFiles({name:"PRIVATE.csv",mimeType:"text/csv",buffer:Buffer.from(badCsv)});
    await action("preview").click();
    await status("Filas por corregir");
    const issues=panel.locator(".invoice-issues");
    assert.equal(await issues.locator("li").count(),2);
    assert.doesNotMatch(await issues.innerText(),/PRIVATE|DEMO|TEST-001/);
    await setPreference(page,"#locale","en");
    await status("Rows to correct");
    const downloadIssues=page.waitForEvent("download");
    await issues.locator("button").click();
    const report=readFileSync(await (await downloadIssues).path(),"utf8");
    assert.match(report,/"3","eventId","value"/);
    assert.doesNotMatch(report,/PRIVATE|DEMO|TEST-001/);
    await setPreference(page,"#locale","es");
    await upload([{...events[0],customer:"No enviar"}]);
    await action("preview").click();
    await status("Hay campos");
    assert.ok(await issues.isHidden());
    await upload([{...events[0],issuerTaxId:"OTHER"}]);
    await action("preview").click();
    await status("no coinciden");
    await upload(Array(21).fill(events[0]));
    await action("preview").click();
    await status("límite");
    assert.equal(calls.length,0);
    await upload(events);
    await review();
    assert.match(await preview.innerText(),/Por devolver\s+2,50/);
    await field("pointOfSale").fill("003");
    assert.ok(await preview.isHidden());
    await field("pointOfSale").fill("002");
    await review();
    assert.ok(calls.every(req=>req.url().includes("/preview?")));
    await setPreference(page,"#locale","en");
    await preview.locator("summary").click();
    assert.match(await preview.innerText(),/Net tax\s+USD\s+7\.50/);
    for (const width of [320,390,768,1440,390]) {
      await page.setViewportSize({width,height:844});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Inbox overflow at "+width);
    }
    await setPreference(page,"#locale","es");
    if (!isolatedProject) {
      await submit();
      await status("Hay datos en conflicto");
      assert.ok(await preview.isHidden());
      await review();
    }
    // Lose the confirmation only, after the server has already accepted the batch.
    await page.evaluate(path=>{
      const original = window.fetch;
      window.fetch = async (url,options)=>{
        if (options?.method!=="POST" || !String(url).startsWith(path+"?")) return original(url,options);
        window.fetch = original;
        const response = await original(url,options);
        if (response.status===201) throw new TypeError("Lost confirmation");
        return response;
      };
    },new URL(api).pathname);
    await submit();
    await status("No se pudo confirmar");
    await action("save").click();
    await status("Guardado para revisión.");
    assert.ok(calls.at(-1).headers()["idempotency-key"]);
    assert.equal(calls.at(-1).headers()["idempotency-key"],calls.at(-2).headers()["idempotency-key"]);
    assert.equal(await panel.locator(".invoice-history article").count(),1);
    assert.equal(await field("file").inputValue(),"");
    await field("establishment").fill("001");
    await field("pointOfSale").fill("002");
    await upload(events);
    await review();
    await status("ya estaban registrados");
    await action("cancel").click();
    assert.equal(await field("file").inputValue(),"");
    await toggle.click();
    console.log("Invoice inbox verified with "+(isolatedProject?"isolated D1":"local mocks")+": local rejection, review, replay, duplicates and responsive layout.");
  } finally {
    page.off("request",track);
    if (!isolatedProject) await page.unroute(addresses,mock);
  }
}
