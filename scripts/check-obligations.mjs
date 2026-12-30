import {visitScreen} from "./visit-screen.mjs";
import {setPreference} from "./preference-control.mjs";
import assert from "node:assert/strict";

// Requires the synthetic "Efectivo" expense of USD 12.34 from smoke-agenda.
export async function checkObligations(page,today) {
  assert.equal(new URL(page.url()).hostname,"127.0.0.1");
  const panel = page.locator("#obligations");
  const toggle = panel.locator(":scope > summary");
  const status = panel.locator("[role=status]");
  const form = panel.locator(".obligation-create");
  const filters = panel.locator(".obligation-filters");
  const row = panel.locator("article").filter({hasText:"Papelería de prueba"});
  const exact = (target,text) => target.getByText(text,{exact:true});
  const field = name => form.locator("[name="+name+"]");
  await visitScreen(page,"obligations");
  await exact(panel,"Registrar obligación").click();
  await field("kind").selectOption("card");
  assert.equal(await form.locator(":scope > p").isVisible(),true);
  await field("direction").selectOption("receivable");
  assert.equal(await field("kind").inputValue(),"invoice");
  // Playwright can retarget an option inside a label to its enabled select.
  const cardOption=field("kind").locator("option[value=card]");
  assert.equal(await cardOption.evaluate(option=>option.disabled && option.matches(":disabled")),true);
  await field("direction").selectOption("payable");
  assert.equal(await cardOption.evaluate(option=>option.disabled),false);
  await field("counterparty").fill("Papelería de prueba");
  await field("amount").fill("20,00");
  await field("dueDate").fill("2000-01-01");
  await field("note").fill("Saldo de factura");
  await form.locator(":scope > button").click();
  await row.waitFor();
  assert.equal(await row.getAttribute("data-state"),"overdue");
  assert.match(await row.innerText(),/Pendiente.*20,00/);
  await exact(row,"Vincular movimiento").click();
  await row.locator("input[name=day]").fill(today);
  await exact(row,"Buscar").click();
  const candidate = row.locator(".obligation-candidates p").filter({hasText:"Detalle exportado de prueba"});
  await candidate.waitFor();
  assert.match(await candidate.innerText(),/12,34/);
  page.once("dialog",dialog=>dialog.accept());
  await exact(candidate,"Aplicar abono").click();
  await status.filter({hasText:"Movimiento vinculado."}).waitFor();
  assert.match(await row.innerText(),/Pendiente.*7,66/);
  assert.match(await panel.locator(".totals").innerText(),/7,66/);
  assert.equal(await exact(row,"Cancelar obligación").count(),0);
  await filters.locator("[name=direction]").selectOption("receivable");
  await exact(panel,"No hay obligaciones con estos filtros.").waitFor();
  assert.match(await panel.locator(".totals").innerText(),/7,66/);
  await filters.locator("[name=direction]").selectOption("both");
  await exact(row,"Historial de abonos").click();
  await exact(row,"Desvincular").click();
  const unlink = row.locator("li form:visible");
  await unlink.locator("textarea").fill("Corregir el vínculo");
  await unlink.locator("button").click();
  await status.filter({hasText:"Vínculo retirado."}).waitFor();
  assert.match(await row.innerText(),/Pendiente.*20,00/);
  await exact(row,"Cancelar obligación").click();
  await row.locator("textarea:visible").fill("Prueba terminada");
  await row.locator("button:visible").click();
  await status.filter({hasText:"Cancelada"}).waitFor();
  assert.equal(await row.count(),0);
  await filters.locator("[name=state]").selectOption("closed");
  await row.waitFor();
  assert.match(await row.innerText(),/Prueba terminada/);
  await setPreference(page,"#locale","en");
  await exact(row,"Payment history").click();
  assert.match(await row.innerText(),/Unlinked.*Corregir el vínculo/);
  await exact(panel,"Record obligation").click();
  for (const width of [320,390,768,1440,390]) {
    await page.setViewportSize({width,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Obligations overflow at "+width);
  }
  await setPreference(page,"#locale","es");
  await toggle.click();
  console.log("Payables, due dates, journal matching, partial amount, unlink, cancellation, filters and responsive layout verified.");
}
