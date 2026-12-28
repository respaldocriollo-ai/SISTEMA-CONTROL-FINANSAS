import {setPreference} from "./preference-control.mjs";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

export async function checkTrialBalance(page,today) {
  const panel=page.locator("#trial-balance");
  await panel.locator("summary").click();
  await panel.locator("[name=from]").fill(today);
  await panel.locator("[name=to]").fill(today);
  await panel.locator("form button").click();
  await panel.getByText("Debe y haber coinciden.",{exact:true}).waitFor();
  const totals=panel.locator("tr").last();
  for(const col of [3,4,5,6]) assert.match(await totals.locator("td").nth(col-1).innerText(),/12,34/);
  for(const width of [320,768,1440,390]){
    await page.setViewportSize({width,height:820});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  }
  for(const [label,magic] of [["PDF","%PDF-"],["Excel","PK"]]){
    const pending=page.waitForEvent("download");
    await panel.getByText(label,{exact:true}).click();
    const download=await pending;
    assert.equal(readFileSync(await download.path()).subarray(0,magic.length).toString(),magic);
  }
  await setPreference(page,"#locale","en");
  await panel.getByText("Debits and credits match.",{exact:true}).waitFor();
  await panel.locator("[name=from]").fill("2000-01-01");
  assert.ok(await panel.locator("table").isHidden());
  assert.ok(await panel.locator(".trial-actions").isHidden());
  await setPreference(page,"#locale","es");
  await panel.locator("summary").click();
  console.log("Trial balance totals, exports, languages, small screens and stale results verified.");
}

export async function checkAccountStatement(page,today){
  const panel=page.locator("#account-statement");
  await panel.locator("summary").click();
  await panel.locator("[name=account]").selectOption({label:"Efectivo"});
  await panel.locator("[name=from]").fill(today);
  await panel.locator("[name=to]").fill(today);
  await panel.locator("form button").click();
  await panel.locator("table").waitFor();
  for(const [lang,width] of [["es",320],["en",768],["es",1440]]){
    await setPreference(page,"#locale",lang);
    await page.setViewportSize({width,height:768});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    assert.ok(await panel.locator("tbody tr").count()>=1);
  }
  for(const format of ["Excel","PDF"]){
    const pending=page.waitForEvent("download");
    await panel.getByRole("button",{name:format,exact:true}).click();
    const file=await pending;
    const content=readFileSync(await file.path());
    if(format==="Excel") assert.ok(content.includes("Saldo final") && content.includes("Efectivo"));
    else assert.equal(content.subarray(0,8).toString(),"%PDF-1.4");
    await file.delete();
  }
  await panel.locator("[name=from]").fill("2020-01-01");
  assert.equal(await panel.locator("table").count(),0);
  assert.ok(await panel.locator(".trial-actions").isHidden());
  await panel.locator("summary").click();
  await page.setViewportSize({width:390,height:844});
  console.log("Account statement, multilingual layouts, scope invalidation and both downloads verified.");
}
