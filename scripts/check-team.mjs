import assert from "node:assert/strict";
export async function checkTeam(page) {
  assert.equal(new URL(page.url()).hostname,"127.0.0.1");
  const team=page.locator("#cashier-access");
  assert.ok(await team.isHidden());
  await page.selectOption("#books","synthetic-family:synthetic-shop");
  await team.locator("summary").click();
  await team.locator("[name=username]").fill("caja-piloto");
  await team.locator('[value="shop-cash"]').check();
  await team.locator("form button").click();
  await team.getByText(/Elige una caja y un rubro/).waitFor();
  await team.locator('[value="shop-income"]').check();
  await team.locator("form button").click();
  const user=team.locator("li").filter({hasText:"caja-piloto"});
  await user.waitFor();
  assert.match(await user.innerText(),/Efectivo de caja/);
  assert.match(await user.innerText(),/Ingresos de caja/);
  assert.doesNotMatch(await user.innerText(),/Gastos de caja/);
  await user.getByText("Retirar acceso").click();
  await user.getByText("Cancelar").click();
  assert.ok(await user.isVisible());
  await user.getByText("Retirar acceso").click();
  await user.getByText("Retirar acceso").click();
  await team.getByText("Acceso retirado.").waitFor();
  assert.ok(await user.isHidden());
  await page.selectOption("#books","synthetic-family:synthetic-home");
  assert.ok(await team.isHidden());
  assert.doesNotMatch(await team.textContent(),/caja-piloto/);
  console.log("Owner grant, scope, confirmation, cancellation, revocation and book switch verified.");
}

export async function checkFamily(page) {
  assert.equal(new URL(page.url()).hostname,"127.0.0.1");
  const panel=page.locator("#new-family");
  const count=await page.locator("#books option").count();
  await panel.locator("summary").click();
  await panel.locator('[name=familyName]').fill("Nuevo hogar independiente");
  await panel.locator('[name=currency]').selectOption("PEN");
  await panel.locator('[name=zone]').selectOption("America/Lima");
  page.once("dialog",async dialog=>{assert.match(dialog.message(),/PEN · America\/Lima/);await dialog.dismiss();});
  await panel.locator("button").click();
  assert.equal(await page.locator("#books option").count(),count);
  page.once("dialog",dialog=>dialog.accept());
  await panel.locator("button").click();
  await page.waitForFunction(()=>document.querySelector("#books option:checked")?.textContent==="Nuevo hogar independiente · PEN" && !document.querySelector("#books").disabled);
  assert.equal(await page.locator("#books option").count(),count+1);
  assert.equal(await page.locator("#books option:checked").evaluate(el=>el.parentElement.label),"Nuevo hogar independiente");
  assert.ok(await page.isHidden("#cashier-access"));
  assert.equal(await page.locator("#entry [name=cash] option").count(),0);
  const excess=await page.evaluate(()=>Array.from(document.querySelectorAll("body *")).filter(node=>!node.closest(".table-scroll") && node.getBoundingClientRect().right>innerWidth+1).slice(0,8).map(node=>[node.tagName,node.id,node.className,Math.round(node.getBoundingClientRect().right)]));
  assert.deepEqual(excess,[]);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  console.log("New household confirmed with independent currency, no previous cash accounts or project controls.");
}
