import {setPreference} from "./preference-control.mjs";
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
  assert.deepEqual((await box.locator("[data-companion-topic=activity] > summary").allTextContents()).sort(),[
    "¿Cómo separo las atenciones de cada profesional?",
    "¿El conteo modifica el dinero de caja?",
    "¿Cómo registro un control sin costo?"
  ].sort());
  assert.equal(await box.locator("[data-companion-topic=cut]").count(),2);
  for(const key of ["calendar","obligations","finance","contracts"])
    assert.equal(await box.locator("[data-companion-topic="+key+"]").count(),1);
  assert.equal(await box.locator("[data-companion-topic=transactions]").count(),0);
  const search=box.getByRole("searchbox",{name:"Buscar en preguntas y respuestas"});
  await search.fill("ATENCION");
  assert.ok(await box.locator("[data-companion-topic=activity]:visible").count()>0);
  await search.fill("sin_coincidencia");
  assert.equal(await box.locator("details details:visible").count(),0);
  assert.match(await box.innerText(),/Sin resultados/);
  await search.fill("");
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
  const size=box.locator(".companion-size");
  const font=()=>box.evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
  const regular=await font();
  await size.click();
  assert.ok(await font()>regular*1.15);
  await page.keyboard.press("Escape");
  await trigger.click();
  assert.equal(await size.getAttribute("aria-pressed"),"true");
  assert.equal(await box.evaluate(()=>localStorage.getItem("finansas.guide.large")),"1");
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
  assert.equal(await box.evaluate(el=>getComputedStyle(el).animationName),"none");
  await size.click();
  assert.equal(await font(),regular);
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
  await setPreference(page,"#locale","en");
  await trigger.click();
  assert.match(await box.innerText(),/Available tours/);
  await box.getByText("Frequently asked questions").click();
  await box.getByRole("searchbox",{name:"Search questions and answers"}).fill("payment");
  assert.match(await box.innerText(),/Matches: [1-9]/);
  await page.keyboard.press("Escape");
  await setPreference(page,"#locale","es");
  console.log("Companion avatars, positions, tours, validation, restoration and locale verified.");
}

// Run against a synthetic owner workspace with at least one active contract.
// The local driver supplies the EC holder and feature flag combination.
export async function checkFinanceGuide(page,{ecuador,enabled}) {
  assert.equal(new URL(page.url()).hostname,"127.0.0.1");
  const box=page.locator("#companion-panel"),trigger=page.locator("#companion-toggle");
  const topic=key=>box.locator("[data-companion-topic="+key+"]");
  const contracts=page.locator("#finance-contracts");
  const fiscal=page.locator("#fiscal-workpaper");
  const open=async()=>{
    await trigger.click();
    await box.getByText("Preguntas frecuentes",{exact:true}).click();
  };
  await setPreference(page,"#locale","es");
  if(ecuador) await fiscal.locator("select[name=holder] option").first().waitFor({state:"attached"});
  await open();
  assert.equal(await topic("fiscal").count(),ecuador?1:0);
  assert.equal(await topic("transactions").count(),0);
  await topic("calendar").locator("summary").click();
  await topic("calendar").locator("button").click();
  await page.locator("#money-calendar #guided-tour").waitFor();
  await page.keyboard.press("Escape");
  if(!await contracts.evaluate(el=>el.open)) await contracts.locator(":scope > summary").click();
  await contracts.locator(".contract-list article").first().waitFor();
  const transactions=contracts.locator('[aria-controls="finance-events"]');
  assert.equal((await transactions.count())>0,enabled);
  if(enabled) {
    await transactions.first().click();
    await page.locator("#finance-events > .contract-tools ~ .contract-tools button").first().waitFor();
    await open();
    await box.getByText("Revisar movimientos de financiación",{exact:true}).first().waitFor();
    assert.equal(await topic("transactions").count(),2);
    const partial=topic("transactions").filter({hasText:"abono parcial"});
    await partial.locator("summary").click();
    await partial.locator("button").click();
    await page.locator("#finance-contracts #guided-tour").waitFor();
    await page.keyboard.press("Escape");
    await page.locator("#finance-events").getByText("Cerrar movimientos",{exact:true}).click();
  }
  await open();
  assert.equal(await topic("transactions").count(),0);
  if(ecuador) {
    await topic("fiscal").locator("summary").click();
    await topic("fiscal").locator("button").click();
    await fiscal.locator("#guided-tour").waitFor();
    await fiscal.getByRole("button",{name:"Siguiente"}).click();
    await fiscal.getByRole("button",{name:"Siguiente"}).click();
    assert.match(await fiscal.locator("#tour-description").innerText(),/no calcula impuestos/);
  }
  await page.keyboard.press("Escape");
  await setPreference(page,"#locale","en");
  await trigger.click();
  assert.equal(await topic("fiscal").count(),ecuador?1:0);
  assert.match(await topic("obligations").locator("summary").textContent(),/left to pay/);
  await page.keyboard.press("Escape");
  await setPreference(page,"#locale","es");
  console.log("Contextual finance, calendar and Ecuador tours verified.");
}

// Local fixture: select an owner of an assigned EC project or a restricted reader.
export async function checkBillingGuide(page,manager=true){
  assert.equal(new URL(page.url()).hostname,"127.0.0.1");
  const topics=[
    ["fiscalProfile","fiscal-profile","Configurar el perfil fiscal","Configure the Ecuador tax profile"],
    ["fiscalPeriod","fiscal-period","Comparar meses","Compare months"],
    ["filings","fiscal-filings","Registrar declaraciones","Record returns"],
    ["deliveries","invoice-deliveries","Revisar entregas","Review billing provider"],
    ["matches","invoice-matches","Conciliar cobros","Match payments"]
  ];
  const trigger=page.locator("#companion-toggle"),box=page.locator("#companion-panel");
  const list=page.locator("#workspace-help-topics");
  for(const lang of ["es","en"]){
    await setPreference(page,"#locale",lang);
    const titles=topics.map(row=>row[lang==="es"?2:3]);
    const inbox=page.locator("#invoice-inbox");
    if(manager && !await inbox.evaluate(el=>el.open)){
      await trigger.click();
      await box.getByText(lang==="es"?"Recorridos disponibles":"Available tours",{exact:true}).click();
      await box.getByRole("button",{name:lang==="es"?"Revisar comprobantes":"Review invoices",exact:true}).click();
      await page.locator("#invoice-deliveries:not([hidden])").waitFor({state:"attached"});
      await inbox.locator(":scope > #guided-tour").waitFor();
      await page.keyboard.press("Escape");
    }
    if(manager) for(const title of titles) await list.locator("summary").filter({hasText:title}).waitFor({state:"attached"});
    await trigger.click();
    for(const [key] of topics){
      assert.equal(await box.locator('[data-companion-topic="'+key+'"]').count(),manager?1:0,key);
    }
    if(!manager) for(const title of titles) assert.ok(!(await list.textContent()).includes(title));
    await page.keyboard.press("Escape");
    if(!manager) continue;
    for(const [key,id,es,en] of topics){
      const title=lang==="es"?es:en;
      await trigger.click();
      await box.getByText(lang==="es"?"Preguntas frecuentes":"Frequently asked questions",{exact:true}).click();
      const question=box.locator('[data-companion-topic="'+key+'"]');
      await question.locator("summary").click();
      await question.locator("button").click();
      const target=page.locator("#"+id);
      const guide=target.locator(":scope > #guided-tour");
      await guide.waitFor();
      assert.ok((await guide.locator("#tour-heading").innerText()).startsWith(title));
      await guide.getByRole("button",{name:lang==="es"?"Siguiente":"Next",exact:true}).click();
      assert.match(await guide.locator("#tour-heading").innerText(),/2 \/ 3/);
      await page.keyboard.press("Escape");
      await target.locator(":scope > summary").focus();
      await trigger.click();
      assert.ok((await box.locator(":scope > strong").innerText()).startsWith(title),id);
      await page.keyboard.press("Escape");
      await target.locator(":scope > summary").click();
    }
    await inbox.locator(":scope > summary").click();
    await list.locator("summary").filter({hasText:titles[3]}).waitFor({state:"detached"});
  }
  await setPreference(page,"#locale","es");
  console.log("Ecuador and billing guide scope checked",manager?"manager":"reader");
}
