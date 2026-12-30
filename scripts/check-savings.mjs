import {visitScreen} from "./visit-screen.mjs";
import {setPreference} from "./preference-control.mjs";
import assert from "node:assert/strict";

// Run after the USD 12.34 expense on the isolated local "Efectivo" account.
export async function checkSavings(page,today) {
  assert.equal(new URL(page.url()).hostname,"127.0.0.1");
  const goals = page.locator("#savings");
  const card = goals.locator("article");
  const form = goals.locator("form:visible");
  const field = name => form.locator("[name="+name+"]");
  const status = goals.locator("[role=status]");
  await visitScreen(page,"savings");
  await goals.getByText("Crear meta",{exact:true}).click();
  await field("account").selectOption("test-cash");
  await field("name").fill("Fondo familiar");
  await field("target").fill("1.234");
  await form.locator("button").click();
  assert.equal(await field("target").evaluate(el=>el.validity.customError),true);
  await field("target").fill("100,25");
  await field("due").fill("2000-01-01");
  await form.locator("button").click();
  await card.getByText("Fondo familiar",{exact:true}).waitFor();
  assert.match(await card.innerText(),/Saldo contable.*12,34/);
  assert.match(await card.innerText(),/Falta.*112,59/);
  assert.match(await card.innerText(),/Fecha superada/);
  assert.equal(await card.locator("progress").evaluate(el=>el.value),0);
  await card.locator("summary").click();
  assert.equal(await field("target").inputValue(),"100.25");
  await field("kind").selectOption("investment");
  await field("value").fill("0");
  assert.equal(await field("valuedOn").evaluate(el=>el.validity.valueMissing),true);
  await field("valuedOn").fill(today);
  await form.locator("button").click();
  await card.locator("aside").waitFor();
  assert.match(await card.locator("aside").innerText(),/0,00/);
  await card.locator("summary").click();
  await field("value").fill("175.85");
  await form.locator("button").click();
  await card.locator("aside").filter({hasText:"175,85"}).waitFor();
  assert.match(await card.innerText(),/Falta.*112,59/);
  await setPreference(page,"#locale","en");
  await card.getByText("Edit goal",{exact:true}).click();
  assert.equal(await field("value").inputValue(),"175.85");
  assert.equal(await field("valuedOn").inputValue(),today);
  for (const width of [320,390,768,1440,390]) {
    await page.setViewportSize({width,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Goals overflow at "+width);
  }
  await setPreference(page,"#locale","es");
  page.once("dialog",dialog=>dialog.accept());
  await card.getByText("Quitar meta",{exact:true}).click();
  await status.filter({hasText:"Meta retirada."}).waitFor();
  assert.equal(await card.count(),0);
  await goals.locator(":scope > summary").click();
  console.log("Savings, negative balance, manual valuations, removal, locales and responsive layout verified.");
}
