import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

export async function checkFiscal(page){
  assert.equal(new URL(page.url()).hostname,"127.0.0.1");
  const open=async selector=>{
    if(!await page.locator(selector).evaluate(el=>el.open)) await page.click(selector+" > summary");
  };
  await page.selectOption("#locale","es");
  await open("#manage-panel");
  await open("#legal-entity-panel");
  const form=page.locator("#legal-entity-create");
  await form.locator("[name=name]").fill("Titular sintético");
  await form.locator("[name=country]").fill("EC");
  await form.locator("[name=taxIdentifier]").fill("0000000000001");
  await form.locator("button").click();
  const panel=page.locator("#fiscal-workpaper");
  await panel.waitFor();
  await page.fill("#project-create [name=name]","Proyecto fiscal");
  await page.selectOption("#project-create [name=currency]","USD");
  const id=await panel.locator("select").inputValue();
  assert.ok(id);
  await page.selectOption("#project-create-entity",id);
  await page.click("#project-create-button");
  await page.waitForFunction(()=>document.querySelector("#books option:checked")?.textContent==="Proyecto fiscal · USD");
  for(const [lang,width] of [["es",320],["en",1024]]){
    await page.setViewportSize({width,height:768});
    await page.selectOption("#locale",lang);
    await open("#manage-panel");
    await open("#fiscal-workpaper");
    await panel.locator('input[type="month"]').fill("2024-02");
    const response=page.waitForResponse(r=>r.url().includes("/fiscal-workpaper?"));
    await panel.locator("form button").click();
    assert.equal((await response).status(),200);
    await panel.locator("table").first().waitFor();
    assert.equal(await panel.locator("table").count(),2);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    const pending=page.waitForEvent("download");
    await panel.locator("button[type=button]").click();
    const file=await pending;
    const data=readFileSync(await file.path());
    assert.equal(file.suggestedFilename(),"EC-2024-02.xlsx");
    for(const marker of ["0000000000001","Proyecto fiscal","sheet3.xml","2024-02"]) assert.ok(data.includes(marker));
    await file.delete();
    await panel.locator('input[type="month"]').fill("2024-03");
    assert.equal(await panel.locator("table").count(),0);
    assert.ok(await panel.locator("button[type=button]").isHidden());
  }
  console.log("Local D1 Ecuador workpaper verified at 320 and 1024 px, both languages, 3 Excel sheets and period change.");
}
