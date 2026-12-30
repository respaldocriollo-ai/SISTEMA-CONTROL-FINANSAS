import {visitScreen, selectBook} from "./visit-screen.mjs";
import assert from "node:assert/strict";
export async function checkImportRefresh(page,today) {
  assert.equal(new URL(page.url()).hostname,"127.0.0.1");
  await selectBook(page,"synthetic-family:synthetic-shop");
  await page.waitForFunction(()=>document.querySelector("#net-total").textContent.includes("0,00"));
  await visitScreen(page,"history-import-panel");
  const previous=new Date(Date.parse(today)-86400000).toISOString().slice(0,10);
  const upload=async amount=>{
    const csv="date;kind;amount;currency;cash_account;category;payment_method;note;late_reason\n"+
      previous+";expense;"+amount+";USD;Efectivo de caja;Gastos de caja;transfer;Prueba histórica;Carga inicial";
    await page.setInputFiles("#import-file",{name:"test.csv",mimeType:"text/csv",buffer:Buffer.from(csv)});
    await page.click("#import-preview-button");
    await page.locator("#import-confirm-button:enabled").waitFor();
  };
  await upload("1,25");
  let respond;
  const gate=new Promise(resolve=>{respond=resolve;});
  const summary="**/synthetic-shop/summary?*";
  await page.route(summary,async route=>{await gate;await route.continue();},{times:1});
  const request=page.waitForRequest(summary);
  await page.click("#import-confirm-button");
  await request;
  try {
    assert.ok(await page.isDisabled("#import-file"));
    assert.doesNotMatch(await page.innerText("#import-status"),/Se importaron/);
    assert.ok(await page.locator("#overview").evaluate(node=>node.hidden));
  } finally {respond();}
  await page.locator("#import-status").filter({hasText:"Se importaron"}).waitFor();
  assert.match(await page.innerText("#net-total"),/1,25/);
  await upload("2,75");
  await page.route(summary,r=>r.fulfill({status:503,json:{code:"TEMPORARY"}}),{times:1});
  await page.click("#import-confirm-button");
  await page.locator("#import-status").filter({hasText:"ya se importó"}).waitFor();
  assert.ok(await page.locator("#overview").evaluate(node=>node.hidden));
  assert.ok(await page.isDisabled("#import-confirm-button"));
  await selectBook(page,"synthetic-family:synthetic-home");
  assert.equal(await page.inputValue("#import-file"),"");
  await selectBook(page,"synthetic-family:synthetic-shop");
  await visitScreen(page,"overview");
  await page.locator("#net-total").filter({hasText:/4,00/}).waitFor();
  await selectBook(page,"synthetic-family:synthetic-home");
  console.log("Import success waits for refreshed totals. A failed read preserves the committed expense and the file resets on book change.");
}
