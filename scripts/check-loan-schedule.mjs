import {visitScreen} from "./visit-screen.mjs";
import {setPreference} from "./preference-control.mjs";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

export async function checkLoanSchedule(page,today) {
  assert.equal(new URL(page.url()).hostname,"127.0.0.1");
  assert.equal(await page.inputValue("#books"),"synthetic-family:synthetic-home");
  const panel=page.locator("#loan-schedule");
  const toggle=panel.locator(":scope > summary");
  const field=name=>panel.locator('[name="'+name+'"]');
  const button=name=>panel.getByRole("button",{name,exact:true});
  const calculate=()=>panel.locator("button[type=submit]").click();
  const metric=async key=>(await panel.locator('[data-loan-total="'+key+'"] strong').innerText()).replace(/\s+/g," ");
  const rows=panel.locator("tbody tr");
  async function download(type,label) {
    const file=page.waitForEvent("download");
    await button(label).click();
    const downloaded=await file;
    try {
      assert.equal(downloaded.suggestedFilename(),"Finansas-USD-2028-01-31."+type);
      return readFileSync(await downloaded.path());
    } finally {await downloaded.delete();}
  }
  const writes=[];
  const track=request=>{if(request.method()!=="GET") writes.push(request.method());};
  page.on("request",track);
  try {
    await visitScreen(page,"loan-schedule");
    assert.equal(await field("firstDueDate").inputValue(),today);
    await field("principal").fill("1000");
    await field("annualRate").fill("12,0000");
    await field("firstDueDate").fill("2028-01-31");
    await calculate();
    assert.equal(await metric("first"),"88,85 USD");
    assert.equal(await metric("last"),"88,84 USD");
    assert.equal(await metric("totalInterestMinor"),"66,19 USD");
    assert.equal(await rows.count(),12);
    assert.match(await rows.nth(1).innerText(),/2028-02-29/);
    assert.match(await rows.nth(2).innerText(),/2028-03-31/);
    await field("principal").fill("300");
    assert.equal(await rows.count(),0);
    assert.equal(await button("Descargar Excel").count(),0);
    await field("method").selectOption("fixed_principal");
    await field("fee").fill("0,50");
    await field("months").fill("3");
    await calculate();
    assert.equal(await metric("totalPaymentMinor"),"307,50 USD");
    assert.equal(await metric("totalFeeMinor"),"1,50 USD");
    const excel=await download("xlsx","Descargar Excel");
    assert.equal(excel.subarray(0,2).toString(),"PK");
    assert.ok(excel.includes("2028-02-29") && excel.includes("<v>307.50</v>") && excel.includes("<v>103.50</v>"));
    await setPreference(page,"#locale","en");
    assert.equal(await metric("totalPaymentMinor"),"USD 307.50");
    await field("months").fill("600");
    await field("annualRate").fill("0");
    await calculate();
    assert.equal(await metric("totalPaymentMinor"),"USD 600.00");
    assert.equal(await rows.count(),12);
    await button("Next").click();
    assert.match(await rows.first().innerText(),/2029-01-31/);
    await button("Previous").click();
    assert.match(await rows.first().innerText(),/2028-01-31/);
    const pdf=await download("pdf","Download PDF");
    assert.equal(pdf.subarray(0,5).toString(),"%PDF-");
    assert.ok(pdf.includes(Buffer.from("2077-12-31").toString("hex")),"Last installment missing in PDF");
    for(const width of [320,390,768,1440,390]) {
      await page.setViewportSize({width,height:844});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Loan schedule overflow at "+width);
    }
    await field("annualRate").fill("100.0001");
    await calculate();
    assert.equal(await field("annualRate").getAttribute("aria-invalid"),"true");
    assert.equal(await rows.count(),0);
    await field("annualRate").fill("1");
    await field("principal").fill("0.01");
    await calculate();
    assert.match(await panel.locator("[role=status]").innerText(),/smallest currency unit/);
    await button("Clear").click();
    assert.equal(await field("principal").inputValue(),"");
    assert.equal(await field("firstDueDate").inputValue(),today);
    await setPreference(page,"#locale","es");
    await toggle.click();
    assert.deepEqual(writes,[]);
  } finally {page.off("request",track);}
  console.log("Local loan schedule, rounding, 600 installments, complete downloads, errors, layouts and zero writes verified.");
}
