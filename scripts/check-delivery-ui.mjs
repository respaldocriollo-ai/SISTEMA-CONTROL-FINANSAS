import {setPreference} from "./preference-control.mjs";
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const {chromium}=createRequire(import.meta.url)("playwright-core");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??"/usr/bin/chromium",headless:true});
const file=path=>readFileSync(new URL("../public"+path,import.meta.url));
try{
  const page=await browser.newPage({viewport:{width:320,height:640},timezoneId:"Pacific/Auckland"});
  page.setDefaultTimeout(6000);
  const calls=[],downloads=[],errors=[];
  let state="normal";
  page.on("pageerror",err=>errors.push(err.message));
  page.on("download",d=>downloads.push(d.suggestedFilename()));
  await page.route("**/*",route=>{
    const url=new URL(route.request().url()),path=url.pathname;
    if(url.origin!=="http://127.0.0.1")return route.abort();
    if(path==="/") return route.fulfill({contentType:"text/html",body:file("/index.html")});
    if(path==="/app.js") return route.fulfill({contentType:"text/javascript",body:`
      import {createDeliveries} from "./invoice-deliveries.js";
      const get=id=>document.getElementById(id);
      document.body.classList.add("signed-in");
      const inbox=get("invoice-inbox");
      get("workspace").hidden=get("journal").hidden=inbox.hidden=false;
      inbox.open=true;
      window.previews=0;
      const update=createDeliveries(inbox,()=>get("locale").value,(path)=>"/"+path,
        amount=>"USD "+amount,()=>window.previews++);
      window.setContext=(ready=true)=>update({currency:"USD",timeZone:"America/Guayaquil"},{ready,issuerTaxId:"PRIVATE TAX"});
      get("locale").onchange=()=>window.setContext();
      window.setContext();`});
    if(path==="/invoice-deliveries"){
      const request=route.request();
      calls.push(request.method());
      if(request.method()==="POST"){
        if(state==="missing")return route.fulfill({status:409,json:{code:"DELIVERY_NOT_IMPORTED",stack:"PRIVATE"}});
        if(state==="conflict")return route.fulfill({status:409,json:{code:"DELIVERY_CONFLICT"}});
        state=state==="refresh-error"?"error":"empty";
        return route.fulfill({status:201,json:request.postDataJSON()});
      }
      if(["limited","error","denied"].includes(state))
        return route.fulfill({status:state==="limited"?429:state==="denied"?403:500,body:"PRIVATE"});
      const origin={establishment:"001",pointOfSale:"002"};
      const event={...origin,kind:"paid",eventId:"PRIVATE EVENT",invoiceId:"PRIVATE INV",amountMinor:"888",
        currency:"USD",issuerTaxId:state==="mismatch"?"OTHER":"PRIVATE TAX",date:"2024-02-29"};
      const item={...origin,id:"PRIVATE DELIVERY",receivedAt:Date.UTC(2024,1,29,2,30),events:[event,event]};
      return route.fulfill({json:{enabled:state!=="off",pending:["empty","off"].includes(state)?[]:[item],nextOffset:null}});
    }
    if(!/^\/[\w.-]+\.(js|css|png)$/.test(path))return route.abort();
    return route.fulfill({contentType:({js:"text/javascript",css:"text/css",png:"image/png"})[path.split(".").pop()],body:file(path)});
  });
  await page.goto("http://127.0.0.1/");
  const panel=page.locator("#invoice-deliveries");
  const control=action=>panel.locator('[data-delivery="'+action+'"]');
  const status=pattern=>panel.locator("[role=status]").filter({hasText:pattern}).waitFor();
  const refresh=async next=>{
    state=next;
    await control("refresh").click();
    await control("refresh").waitFor();
  };
  for(const lang of ["es","en"]){
    const es=lang==="es";
    state="off";
    await setPreference(page,"#locale",lang);
    await panel.locator(":scope > summary").click();
    await status(es?/conector activo/:/active connector/);
    assert.ok(await panel.locator("details").isHidden());
    await refresh("normal");
    assert.doesNotMatch(await panel.textContent(),/PRIVATE/);
    assert.doesNotMatch(await panel.innerText(),/888/);
    assert.match(await panel.innerText(),es?/Cobro × 2/:/Payment × 2/);
    assert.match(await panel.innerText(),/28/);
    await panel.locator(":scope > details > summary").click();
    assert.match(await panel.innerText(),es?/reenvío idéntico/:/identical retry/i);
    assert.match(await panel.innerText(),es?/Conciliar cobros/:/Match payments/);
    await panel.locator("article details summary").click();
    assert.match(await panel.innerText(),/USD 888/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await control("discarded").click();
    assert.match(await panel.innerText(),es?/no lo recuperará/:/will not restore/);
    assert.doesNotMatch(await panel.innerText(),/PRIVATE/);
    assert.ok(await control("cancel").evaluate(el=>el===document.activeElement));
    await page.keyboard.press("Enter");
    assert.ok(await control("discarded").evaluate(el=>el===document.activeElement));
    await control("review").click();
    const count=calls.length;
    await control("confirm").click();
    await page.waitForFunction(()=>!document.querySelector("#invoice-deliveries").open);
    assert.equal(await page.evaluate(()=>window.previews),es?1:2);
    assert.equal(calls.length,count);
    await panel.locator(":scope > summary").click();
    for(const [next,pattern] of [["missing",es?/Faltan eventos/:/Matching events/],["conflict",es?/ya cambió/:/delivery changed/],
      ["refresh-error",es?/Importación verificada.*actualizar/:/Import verified.*refresh/]]){
      state=next;
      await control("confirmed").click();
      await control("confirm").click();
      await status(pattern);
      await refresh("normal");
    }
    await control("discarded").click();
    await control("confirm").click();
    await status(es?/Lote descartado/:/Batch discarded/);
    for(const [next,pattern] of [["limited",es?/Demasiadas/:/Too many/],["denied",es?/permisos/:/permissions/],
      ["mismatch",es?/actualizar/:/refresh/]]){
      await refresh(next);
      await status(pattern);
      assert.doesNotMatch(await panel.textContent(),/PRIVATE/);
      assert.equal(await panel.locator("article").count(),0);
    }
    await page.evaluate(()=>window.setContext(false));
    assert.ok(await panel.isHidden());
    await page.evaluate(()=>window.setContext());
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual(downloads,[]);
  assert.equal(calls.filter(v=>v==="POST").length,8);
  console.log("Delivery inbox verified: ES/EN, 320px, keyboard, privacy, review, discard, retries and stale state.");
}finally{await browser.close()}
