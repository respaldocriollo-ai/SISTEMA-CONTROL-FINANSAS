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
  await page.selectOption("#locale","en");
  await panel.getByText("Debits and credits match.",{exact:true}).waitFor();
  await panel.locator("[name=from]").fill("2000-01-01");
  assert.ok(await panel.locator("table").isHidden());
  assert.ok(await panel.locator(".trial-actions").isHidden());
  await page.selectOption("#locale","es");
  await panel.locator("summary").click();
  console.log("Trial balance totals, exports, languages, small screens and stale results verified.");
}
