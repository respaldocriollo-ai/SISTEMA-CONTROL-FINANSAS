import assert from "node:assert/strict";

export async function checkCompanion(page) {
  const trigger=page.locator("#companion-toggle");
  const box=page.locator("#companion-panel");
  const amount=page.locator('#entry [name=amount]');
  const active = target=>target.evaluate(el=>el===document.activeElement);
  const inside = async locator=>{
    const r = await locator.boundingBox(), view = page.viewportSize();
    assert.ok(r && r.x>=0 && r.y>=0 && r.x+r.width<=view.width+1 && r.y+r.height<=view.height+1,
      "Guide control outside viewport: "+JSON.stringify({r,view}));
    return r;
  };
  const separate = (a,b)=>a.x+a.width<=b.x || b.x+b.width<=a.x || a.y+a.height<=b.y || b.y+b.height<=a.y;
  await trigger.focus();
  await page.keyboard.press("Enter");
  assert.ok(await active(box.locator(".companion-heading button")));
  await page.keyboard.press("Shift+Tab");
  assert.ok(await box.isHidden() && await active(trigger));
  await page.keyboard.press("Space");
  await amount.focus();
  assert.ok(await box.isHidden());
  await trigger.click();
  await page.mouse.click(2,2);
  assert.ok(await box.isHidden());
  await amount.focus();
  await trigger.click();
  assert.match(await box.innerText(),/Registrar un cobro o egreso/);
  const faq = box.getByText("Preguntas frecuentes",{exact:true});
  await faq.click();
  assert.equal(await box.locator("[data-companion-topic=activity]").count(),2);
  assert.equal(await box.locator("[data-companion-topic=cut]").count(),2);
  const question = box.getByText("¿Qué incluyo al contar el efectivo?",{exact:true});
  await question.click();
  await box.getByText(/Cuenta los billetes/).waitFor();
  await box.getByRole("button",{name:/Iniciar recorrido · Cuadrar el efectivo/}).click();
  await page.locator("#closure-panel #guided-tour").waitFor();
  await page.keyboard.press("Escape");
  assert.ok(await active(trigger));
  await page.click("#closure-panel > summary");
  await amount.focus();
  await trigger.click();
  await box.getByText("Elegir personaje").click();
  const options=box.locator(".characters button");
  assert.equal(await options.count(),8);
  await options.first().focus();
  await page.keyboard.press("End");
  assert.ok(await active(options.last()));
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowRight");
  assert.ok(await active(options.nth(1)));
  for(const option of await options.all()) {
    await option.click();
    assert.equal(await option.getAttribute("aria-pressed"),"true");
    assert.equal(await trigger.locator("svg").count(),1);
  }
  await page.emulateMedia({reducedMotion:"reduce"});
  for(const [width,height,zoom] of [[320,640,1],[780,360,1],[1024,768,1],[1440,900,2],[390,844,1]]) {
    await page.setViewportSize({width,height});
    await page.evaluate(level=>{document.documentElement.style.zoom=level===1 ? "" : String(level)},zoom);
    await page.waitForFunction(desktop=>document.querySelector("#navigation").open===desktop,width>=1152);
    if (await box.isHidden()) await trigger.click();
    for (const corner of ["1","2","3","0"]) {
      await box.locator("select").selectOption(corner);
      const avatar = await inside(trigger), popup = await inside(box);
      assert.ok(separate(avatar,popup));
      assert.ok(await box.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      const menu = page.locator("#nav-toggle");
      if (width<1152) {
        const rect = await inside(menu);
        assert.ok(separate(avatar,rect) && separate(popup,rect));
      }
    }
  }
  await page.emulateMedia({reducedMotion:"no-preference"});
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
