import {visitScreen, selectBook} from "./visit-screen.mjs";
import {setPreference} from "./preference-control.mjs";
import assert from "node:assert/strict";

// Browser fixtures only. Never call a real bot or change a real Telegram link.
export async function checkTelegramProfile(page) {
  const origin = new URL(page.url()).origin;
  assert.equal(new URL(origin).hostname,"127.0.0.1");
  const endpoint = origin+"/api/v1/telegram/link";
  const pattern = endpoint+"**";
  const book = await page.inputValue("#books");
  assert.equal(book,"synthetic-family:synthetic-home");
  const scopeURL = url=>url.origin===origin && /^\/api\/v1\/books\/[^/]+\/telegram$/.test(url.pathname);
  const panel = page.locator("#telegram-profile");
  const toggle = panel.locator("summary");
  const part = name=>panel.locator('[data-tg="'+name+'"]');
  const code = panel.locator("[name=code]");
  const message = text=>panel.locator("[role=status]").filter({hasText:text}).waitFor();
  const id = crypto.randomUUID();
  const token = "b".repeat(64), url = "https://t.me/FinansasTestBot?start="+token;
  let state = {enabled:false,status:"unlinked"};
  let badLink = false, expired = false, limited = false, attempts = 0;
  const fixture = route=>{
    const request = route.request(), method = request.method();
    const reply = (json,status=200)=>route.fulfill({json,status});
    if (method==="GET") return reply(state);
    if (method==="DELETE") {
      assert.deepEqual(request.postDataJSON(),{id});
      state = {enabled:state.enabled,status:"unlinked"};
      return reply(state);
    }
    assert.equal(method,"POST");
    if (request.url()===endpoint) {
      assert.deepEqual(request.postDataJSON(),{language:"es"});
      if (limited) return reply({code:"RATE_LIMIT"},429);
      state = {enabled:true,status:"pending",id,expiresAt:Date.now()+(expired?-1:300000)};
      return reply({...state,url:badLink?url.replace("t.me/","t.me.invalid/"):url},201);
    }
    assert.equal(request.url(),endpoint+"/confirm");
    attempts++;
    assert.deepEqual(request.postDataJSON(),{id,code:attempts===1?"00000000":"01234567"});
    if (attempts===1) return reply({code:"INVALID_CODE"},422);
    state = {enabled:true,status:"linked",id,linkedAt:Date.now(),language:"es"};
    return reply(state);
  };
  let permission = {linkId:id,revision:1,role:"owner",alias:null,expense:0,report:0};
  const permissions = route=>{
    const req = route.request(), location = new URL(req.url());
    assert.equal(location.searchParams.get("familyId"),"synthetic-family");
    assert.equal(state.status,"linked");
    assert.equal(state.enabled,true);
    if (location.pathname.includes("/synthetic-shop/")) {
      assert.equal(req.method(),"GET");
      return route.fulfill({json:{...permission,alias:null,income:0,shift:0,expense:0,report:0}});
    }
    assert.equal(location.pathname,"/api/v1/books/synthetic-home/telegram");
    if (req.method()==="GET") return route.fulfill({json:permission});
    assert.equal(req.method(),"PUT");
    const body = req.postDataJSON();
    if (body.alias==="duplicado") return route.fulfill({status:409,json:{code:"SCOPE_CONFLICT"}});
    assert.deepEqual(body,{linkId:id,revision:permission.revision,alias:"hogar-1",income:permission.revision===1,shift:permission.revision===1,expense:permission.revision===1,report:false});
    permission = {...permission,revision:permission.revision+1,alias:body.alias,income:Number(body.income),shift:Number(body.shift),expense:Number(body.expense)};
    return route.fulfill({json:{alias:body.alias}});
  };
  await page.route(pattern,fixture);
  await page.route(scopeURL,permissions);
  try {
    await visitScreen(page,"telegram-profile");
    await part("disabled").waitFor();
    assert.ok(await part("start").isHidden());
    state.enabled = true;
    await part("reload").click();
    await part("start").click();
    await part("chat").waitFor();
    assert.match(await part("scope").innerText(),/un solo usuario.*Desvincular Telegram/);
    const qr=panel.locator(".telegram-qr");
    await qr.waitFor();
    assert.ok(await qr.evaluate(el=>el.width>150 && el.width===el.height && el.getContext("2d").getImageData(16,16,1,1).data[0]===0));
    assert.ok(!(await panel.innerHTML()).includes(token));
    // Stub the only external action inside the browser before dispatching the click.
    assert.ok(await page.evaluate(known=>{
      const original = window.open;
      let valid = false;
      try {
        window.open = (target,where,flags)=>{valid = target===known && where==="_blank" && flags==="noopener,noreferrer";};
        document.querySelector("#telegram-profile [data-tg=chat]").click();
        return valid;
      } finally { window.open = original; }
    },url));
    await code.fill("1234");
    assert.ok(await code.evaluate(el=>el.validity.patternMismatch));
    await code.fill("00000000");
    await part("confirm").click();
    await message("Código incorrecto");
    assert.equal(await code.inputValue(),"");
    await code.fill("01234567");
    for (const width of [320,390,768,1440,390]) {
      await page.setViewportSize({width,height:844});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Telegram overflow at "+width);
    }
    await part("confirm").click();
    await message("Chat privado vinculado");
    assert.equal(await code.inputValue(),"");
    assert.ok(await part("chat").isHidden());
    assert.ok(await qr.evaluate(el=>el.hidden && el.width===0));
    const alias = panel.locator("[name=alias]");
    const expense = panel.locator("[name=expense]"), report = panel.locator("[name=report]");
    const scopeMessage = text=>panel.locator("#telegram-space-status").filter({hasText:text}).waitFor();
    await alias.waitFor();
    assert.ok(!(await expense.isChecked()) && !(await report.isChecked()));
    await alias.fill("No espacios");
    assert.ok(await alias.evaluate(el=>el.validity.patternMismatch));
    await alias.fill("duplicado");
    await part("save").click();
    await scopeMessage("alias ya está en uso");
    await alias.fill("hogar-1");
    const income=panel.locator("[name=income]"),shift=panel.locator("[name=shift]");
    assert.ok(!(await income.isChecked()) && !(await shift.isChecked()));
    await income.check();
    await shift.check();
    await expense.check();
    await part("save").click();
    await scopeMessage("Permisos guardados");
    assert.ok(await alias.evaluate(el=>el.readOnly));
    assert.ok(await expense.isChecked());
    const examples = panel.locator(".telegram-examples code");
    assert.deepEqual(await examples.allTextContents(),["Hola","Ayuda","Hice una compra","Atendí a alguien","Hice una venta","Mi turno","Mi recepción de hoy","Guía de caja"]);
    await page.setViewportSize({width:320,height:740});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await page.setViewportSize({width:390,height:844});
    await selectBook(page,"synthetic-family:synthetic-shop");
    await visitScreen(page,"telegram-profile");
    await alias.waitFor();
    assert.equal(await alias.inputValue(),"");
    assert.equal(await examples.count(),0);
    assert.ok(!(await expense.isChecked()));
    await selectBook(page,book);
    await visitScreen(page,"telegram-profile");
    await alias.waitFor();
    assert.equal(await alias.inputValue(),"hogar-1");
    await income.uncheck();
    await shift.uncheck();
    await expense.uncheck();
    await part("save").click();
    await scopeMessage("Permisos guardados");
    assert.equal(permission.revision,3);
    assert.equal(permission.expense,0);
    state.enabled = false;
    await part("reload").click();
    await part("disabled").waitFor();
    await setPreference(page,"#locale","en");
    await message("Private chat linked");
    page.once("dialog",d=>d.dismiss());
    await part("revoke").click();
    assert.equal(state.status,"linked");
    page.once("dialog",d=>d.accept());
    await part("revoke").click();
    await message("Chat unlinked.");
    assert.ok(await part("start").isHidden());
    await setPreference(page,"#locale","es");
    state.enabled = true;
    await part("reload").click();
    await part("start").click();
    await code.fill("12345678");
    await page.evaluate(()=>{
      const channel = new BroadcastChannel("finansas.session");
      channel.postMessage("changed");
      channel.close();
    });
    await page.waitForFunction(()=>!document.getElementById("telegram-profile").open);
    assert.equal(await code.inputValue(),"");
    await visitScreen(page,"telegram-profile");
    await part("resume").waitFor();
    assert.ok(await part("chat").isHidden());
    assert.ok(await qr.evaluate(el=>el.hidden && el.width===0));
    await part("cancel").click();
    await message("Solicitud cancelada.");
    badLink = true;
    await part("start").click();
    await message("No se pudo verificar");
    assert.ok(await part("chat").isHidden());
    assert.ok(await qr.evaluate(el=>el.hidden && el.width===0));
    state = {enabled:true,status:"unlinked"};
    badLink = false;
    expired = true;
    await part("reload").click();
    await part("start").click();
    await message("El enlace caducó");
    assert.ok(await code.isHidden());
    state = {enabled:true,status:"unlinked"};
    limited = true;
    await part("reload").click();
    await part("start").click();
    await message("Demasiados intentos");
    assert.ok(await page.evaluate(value=>![localStorage,sessionStorage].some(store=>
      Object.values(store).some(item=>item.includes(value) || item==="01234567")),token));
    await toggle.click();
    console.log("Telegram profile mocks verified. Disabled connection, private link, expiry, confirmation, cancellation, revocation and session isolation.");
  } finally {
    await page.unroute(pattern,fixture);
    await page.unroute(scopeURL,permissions);
  }
}
