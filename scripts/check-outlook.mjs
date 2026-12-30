import {visitScreen} from "./visit-screen.mjs";
import {setPreference} from "./preference-control.mjs";
import assert from "node:assert/strict";
import {analyzeOutlook} from "../public/outlook.js";

const zero = {count:0,totalMinor:"0",overdueMinor:"0",todayMinor:"0",upcomingMinor:"0",loanMinor:"0",cardMinor:"0"};

function synthetic(today) {
  const through = new Date(Date.parse(today)+30*86400000).toISOString().slice(0,10);
  return {currency:"USD",today,through,days:30,postingCount:0,ledgerMinor:"0",reservedMinor:"0",
    archivedMinor:"0",availableMinor:"0",afterPaymentsMinor:"-5000",receivable:zero,
    payable:{...zero,count:1,overdueMinor:"5000",totalMinor:"5000",cardMinor:"5000"}};
}

// Local only. Uses the USD 12.34 expense and the cancellation from checkObligations.
export async function checkOutlook(page,today) {
  assert.equal(new URL(page.url()).hostname,"127.0.0.1");
  const missing = synthetic(today);
  assert.equal(analyzeOutlook(missing,"USD",30).state,"missing");
  assert.throws(()=>analyzeOutlook({...missing,afterPaymentsMinor:"0"},"USD",30),/INVALID_OUTLOOK/);
  const projection = {...missing,postingCount:2,ledgerMinor:"10000",reservedMinor:"3000",archivedMinor:"1000",
    availableMinor:"6000",afterPaymentsMinor:"1000",receivable:{...zero,count:1,todayMinor:"700",totalMinor:"700"}};
  assert.deepEqual(analyzeOutlook(projection,"USD",30),{state:"covered",after:1000n,ifCollected:1700n});
  const panel = page.locator("#outlook");
  const toggle = panel.locator(":scope > summary");
  const reload = panel.locator(".outlook-controls button");
  const select = panel.locator("select");
  const active = loc=>loc.evaluate(el=>el===document.activeElement);
  const state = key=>panel.locator('[data-capacity="'+key+'"]');
  await visitScreen(page,"outlook");
  await state("negative").waitFor();
  await panel.getByText("Revisar obligaciones",{exact:true}).click();
  const obligations = page.locator("#obligations");
  assert.ok(await active(obligations.locator(":scope > summary")));
  await obligations.getByText("Registrar obligación",{exact:true}).click();
  const form = obligations.locator(".obligation-create");
  await form.locator("[name=kind]").selectOption("card");
  await form.locator("[name=counterparty]").fill("Tarjeta de prueba");
  await form.locator("[name=amount]").fill("25");
  await form.locator("[name=minimumMinor]").fill("5");
  await form.locator("[name=statementMinor]").fill("20");
  await form.locator(":scope > button").click();
  assert.ok(await form.locator("[name=statementMinor]").evaluate(el=>!el.validity.valid));
  await form.locator("[name=statementMinor]").fill("100");
  await form.locator("[name=dueDate]").fill(new Date(Date.parse(today)+8*86400000).toISOString().slice(0,10));
  await form.locator(":scope > button").click();
  await obligations.getByText(/Saldo al corte después.*75,00/).waitFor();
  assert.ok(await panel.evaluate(el=>!el.open));
  await visitScreen(page,"outlook");
  await state("short").waitFor();
  assert.match(await state("short").innerText(),/37,34/);
  assert.match(await panel.locator(".outlook-payable").innerText(),/Tarjetas\s+25,00/);
  await select.focus();
  await select.selectOption("7");
  await state("negative").waitFor();
  assert.ok(await active(select));
  assert.doesNotMatch(await panel.locator(".outlook-payable").innerText(),/Tarjetas/);
  await select.selectOption("90");
  await state("short").waitFor();
  await setPreference(page,"#locale","en");
  await panel.getByText("Payment shortfall",{exact:true}).waitFor();
  await panel.locator("details summary").click();
  for (const width of [320,390,768,1440,390]) {
    await page.setViewportSize({width,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Outlook overflow at "+width);
  }
  await setPreference(page,"#locale","es");
  await panel.getByText("Revisar obligaciones",{exact:true}).click();
  const card = obligations.locator("article").filter({hasText:"Tarjeta de prueba"});
  await card.getByText("Cancelar obligación",{exact:true}).click();
  await card.locator("textarea:visible").fill("Fin de la prueba");
  await card.locator("button:visible").click();
  await card.waitFor({state:"hidden"});
  await visitScreen(page,"outlook");
  await state("negative").waitFor();

  // Intercept only the next local read for each fallback, then restore real data.
  const pattern = "**/outlook?*";
  await page.route(pattern,r=>r.fulfill({json:missing}),{times:1});
  await select.selectOption("30");
  await state("missing").waitFor();
  assert.doesNotMatch(await state("missing").innerText(),/Saldo tras los pagos/);
  await page.route(pattern,r=>r.fulfill({json:projection}),{times:1});
  await reload.click();
  await state("covered").waitFor();
  assert.match(await state("covered").innerText(),/17,00/);
  assert.match(await state("covered").innerText(),/Hay pagos vencidos/);
  const simulation = panel.locator(".outlook-scenario");
  const reserve = simulation.locator("input[type=text]");
  const share = simulation.locator("input[type=range]");
  await reserve.fill("15,00");
  assert.match(await simulation.innerText(),/Faltante para pagos y reserva\s+5,00/);
  await share.press("End");
  assert.match(await simulation.innerText(),/Margen tras pagos y reserva\s+2,00/);
  await setPreference(page,"#locale","en");
  assert.equal(await reserve.inputValue(),"15,00");
  assert.equal(await share.inputValue(),"100");
  await reserve.fill("2.001");
  assert.equal(await reserve.getAttribute("aria-invalid"),"true");
  assert.equal(await simulation.locator("dd").count(),0);
  await simulation.locator("button").click();
  assert.equal(await share.inputValue(),"0");
  assert.ok(await active(reserve));
  await setPreference(page,"#locale","es");
  await page.route(pattern,r=>r.fulfill({status:503,body:""}),{times:1});
  await reload.click();
  await panel.getByText("Reintentar",{exact:true}).waitFor();
  assert.equal(await panel.locator("article").count(),0);
  assert.ok(await active(reload));
  await reload.click();
  await state("negative").waitFor();
  await toggle.click();
  console.log("Payment capacity, card forecast, time windows, focus, insufficient data, retry and mobile layout verified.");
}
