import assert from "node:assert/strict";

export async function checkCompanion(page) {
  const trigger=page.locator("#companion-toggle");
  const box=page.locator("#companion-panel");
  const amount=page.locator('#entry [name=amount]');
  await amount.focus();
  await trigger.click();
  assert.match(await box.innerText(),/Registrar un cobro o egreso/);
  await box.getByText("Elegir personaje").click();
  const options=box.locator(".characters button");
  assert.equal(await options.count(),8);
  for(const option of await options.all()) {
    await option.click();
    assert.equal(await option.getAttribute("aria-pressed"),"true");
    assert.equal(await trigger.locator("svg").count(),1);
  }
  for (const corner of ["1","2","3","0"]) {
    await box.locator("select").selectOption(corner);
    const rect=await box.boundingBox();
    assert.ok(rect.x>=0 && rect.y>=0 && rect.x+rect.width<=page.viewportSize().width+1 && rect.y+rect.height<=page.viewportSize().height+1);
  }
  await box.getByText("Iniciar recorrido",{exact:true}).click();
  await page.locator("#guided-tour").waitFor();
  await page.keyboard.press("Escape");
  assert.ok(await page.locator("#guided-tour").isHidden());
  await amount.evaluate(input=>input.checkValidity());
  await trigger.click();
  await box.getByText("Volver al campo").click();
  assert.equal(await amount.evaluate(input=>input===document.activeElement),true);
  await amount.fill("1");
  await page.check("#entry [name=mixed]");
  await page.fill("#entry [name=secondAmount]","2");
  await page.click("#entry-button");
  await trigger.click();
  await box.getByText(/segundo pago debe ser mayor/).waitFor();
  await box.getByText("Volver al campo").click();
  assert.equal(await page.evaluate(()=>document.activeElement.name),"secondAmount");
  await page.fill("#entry [name=secondAmount]","");
  await page.uncheck("#entry [name=mixed]");
  await amount.fill("");
  await trigger.click();
  await box.getByText("Ocultar hasta reactivar desde Ayuda").click();
  assert.ok(await trigger.isHidden());
  await page.click("#workspace-help > summary");
  await page.click("#companion-reset");
  assert.match(await box.innerText(),/Teo/);
  await page.keyboard.press("Escape");
  await page.click("#workspace-help > summary");
  await page.selectOption("#locale","en");
  await trigger.click();
  assert.match(await box.innerText(),/Available tours/);
  await page.keyboard.press("Escape");
  await page.selectOption("#locale","es");
  console.log("Companion avatars, positions, tours, validation, restoration and locale verified.");
}
