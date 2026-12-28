import {setPreference} from "./preference-control.mjs";
import assert from "node:assert/strict";

// Run on the isolated synthetic USD household. No changes to balances are expected.
export async function checkFinanceContracts(page,today) {
  assert.equal(new URL(page.url()).hostname,"127.0.0.1");
  assert.equal(await page.inputValue("#books"),"synthetic-family:synthetic-home");
  const summary = () => page.evaluate(async day=>{
    const response = await fetch("/api/v1/books/synthetic-home/summary?familyId=synthetic-family&from="+day+"&to="+day);
    if (!response.ok) throw new Error("Missing journal summary");
    return response.json();
  },today);
  const before = await summary();
  const panel = page.locator("#finance-contracts");
  const toggle = panel.locator(":scope > summary");
  const status = panel.locator(":scope > [role=status]");
  const form = panel.locator(".contract-create");
  const field = name=>form.locator('[name="'+name+'"]');
  const save = form.locator("button");
  const create = panel.getByText("Nuevo contrato",{exact:true});
  const filters = panel.locator("[name=status]");
  const card = panel.locator("article").filter({hasText:"Tarjeta local"});
  await toggle.click();
  await create.click();
  assert.equal(await field("startDate").inputValue(),today);
  assert.ok(await field("cutDay").isHidden());
  await field("kind").selectOption("card");
  await field("cutDay").fill("10");
  await field("dueDay").fill("25");
  await field("last4").fill("0012");
  await field("name").fill("0000-0000-0000-0000");
  await field("counterparty").fill("Entidad de prueba");
  await field("principal").fill("999,123");
  await save.click();
  assert.ok(await field("name").evaluate(el=>el.validity.customError));
  await field("name").fill("Tarjeta local");
  await save.click();
  assert.ok(await field("principal").evaluate(el=>el.validity.customError));
  await field("principal").fill("999,12");
  // Simulate loss of the first reply after a successful commit.
  await page.evaluate(()=>{
    const original = window.fetch;
    window.fetch = async (url,options)=>{
      if (options?.method!=="POST" || !String(url).includes("/finance/contracts?")) return original(url,options);
      window.fetch = original;
      const response = await original(url,options);
      if (response.status===201) throw new TypeError("Lost confirmation");
      return response;
    };
  });
  await save.click();
  await status.filter({hasText:"No se pudo confirmar"}).waitFor();
  await save.click();
  await status.filter({hasText:"Contrato guardado."}).waitFor();
  assert.equal(await card.count(),1);
  assert.match(await card.innerText(),/•••• 0012/);
  assert.match(await card.innerText(),/Cupo de crédito.*999,12/);
  await create.click();
  await field("kind").selectOption("lent");
  await field("name").fill("Préstamo de prueba");
  await field("counterparty").fill("Entidad B");
  await field("principal").fill("100.50");
  await save.click();
  await panel.getByText("Préstamo de prueba",{exact:true}).waitFor();
  await setPreference(page,"#locale","en");
  assert.match(await panel.innerText(),/Agreed principal.*100\.50/);
  await card.getByText("Archive contract",{exact:true}).click();
  for (const width of [320,390,768,1440,390]) {
    await page.setViewportSize({width,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Contracts overflow at "+width);
  }
  await card.locator("[name=reason]").fill("Prueba de archivo");
  await card.getByText("Confirm archive",{exact:true}).click();
  await status.filter({hasText:"Contract archived."}).waitFor();
  assert.match(await card.innerText(),/Prueba de archivo/);
  assert.equal(await card.locator("form").count(),0);
  await setPreference(page,"#locale","es");
  await filters.selectOption("active");
  const loan = panel.locator("article").filter({hasText:"Préstamo de prueba"});
  await loan.waitFor();
  assert.equal(await card.count(),0);
  await loan.getByText("Archivar contrato",{exact:true}).click();
  await loan.locator("[name=reason]").fill("Prueba de préstamo");
  const bills=page.locator("#obligations");
  if (!await bills.evaluate(el=>el.open)) await bills.locator(":scope > summary").click();
  await bills.getByText("Registrar obligación",{exact:true}).click();
  const bill=bills.locator(".obligation-create");
  await bill.locator("[name=direction]").selectOption("receivable");
  await bill.locator("[name=kind]").selectOption("loan");
  await bill.getByText("Buscar contratos compatibles",{exact:true}).click();
  await bill.locator("[name=contractId] option").nth(1).waitFor({state:"attached"});
  await bill.locator("[name=contractId]").selectOption({index:1});
  assert.equal(await bill.locator("[name=counterparty]").inputValue(),"Entidad B");
  assert.ok(await bill.locator("[name=counterparty]").evaluate(el=>el.readOnly));
  for (const [name,value] of Object.entries({amount:"11",principalMinor:"10",interestMinor:"1",feeMinor:"0"}))
    await bill.locator("[name="+name+"]").fill(value);
  await bill.locator(":scope > button").click();
  const installment=bills.locator("article").filter({hasText:"Contrato · Préstamo de prueba"});
  await installment.waitFor();
  assert.match(await installment.innerText(),/Capital.*10,00/);
  await loan.locator("form button").click();
  await status.filter({hasText:"Hay vencimientos pendientes"}).waitFor();
  await installment.getByText("Cancelar obligación",{exact:true}).click();
  await installment.locator("textarea:visible").fill("Fin de prueba");
  await installment.locator("button:visible").click();
  await installment.waitFor({state:"hidden"});
  await loan.locator("form button").click();
  await status.filter({hasText:"Contrato archivado."}).waitFor();
  await filters.selectOption("all");
  await card.waitFor();
  assert.equal(await card.count(),1);
  assert.deepEqual(await summary(),before);
  await toggle.click();
  console.log("Contract terms, privacy, decimal validation, replay, archive, languages, layout and unchanged journal totals verified.");
}
