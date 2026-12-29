// Synthetic accounts only. No remote requests or persistent users.
import assert from "node:assert/strict";
import {createRequire} from "node:module";
const {chromium}=createRequire(import.meta.url)("playwright-core");

const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH ?? "/usr/bin/chromium"});
try {
  const page=await browser.newPage({isMobile:true, hasTouch:true, viewport:{width:390,height:844},reducedMotion:"reduce"});
  page.setDefaultTimeout(6000);
  const errors=[], posted=[], visits=[];
  let rejected;
  page.on("pageerror", e=>errors.push(e.stack));
  await page.route("**/*", route=>{
    const request=route.request();
    const {origin,pathname}=new URL(request.url());
    if(origin!=="http://127.0.0.1") return route.abort();
    if(pathname==="/app.js") return route.fulfill({contentType:"text/javascript",body:`
      import {createJournal} from "./journal.js";
      import {fieldHelp} from "./field-help.js";
      document.body.classList.add("signed-in");
      document.getElementById("workspace").hidden=false;
      let locale="es";
      const journal=createJournal(()=>locale);
      fieldHelp(()=>locale);
      document.addEventListener("open-free-visit",event=>window.freeVisit=event.detail);
      window.showBook=(id,language="es")=>{
        locale=language;
        return journal.open(id ? {familyId:"f",id,role:"cashier",name:"Demo",kind:"project",currency:"USD",timeZone:"America/Guayaquil"} : null);
      };
    `});
    if(pathname.endsWith("/accounts")){
      const accounts=[{id:"a",name:"Caja 1 · Obstetricia",kind:"cash"},{id:"b",name:"Caja 2 · Medicina",kind:"cash"}];
      if(!pathname.includes("/expenses/")) accounts.push({id:"c",name:"Consulta",kind:"income"});
      if(!pathname.includes("/income/")) accounts.push({id:"d",name:"Insumos",kind:"expense"});
      return route.fulfill({json:{accounts}});
    }
    if(pathname.endsWith("/entries")&&request.method()==="POST"){
      if(rejected) return route.fulfill({status:422,json:{code:rejected}});
      posted.push(request.postDataJSON());
      return route.fulfill({status:201,json:{id:"test"}});
    }
    if(pathname.endsWith("/cash-activity")&&request.method()==="POST"){
      visits.push(request.postDataJSON());
      return route.fulfill({status:201,json:{id:"v1"}});
    }
    if(pathname.startsWith("/api/")) return route.fulfill({json:{history:[],visits:[]}});
    if(pathname!=="/"&&!/^\/[a-z0-9-]+\.(css|js|png)$/.test(pathname)) return route.abort();
    return route.fulfill({path:new URL("../public"+(pathname==="/"?"/index.html":pathname),import.meta.url).pathname});
  });
  await page.goto("http://127.0.0.1/");
  await page.evaluate(()=>window.showBook("both"));
  const form=page.locator("#entry");
  const field=name=>form.locator("[name="+name+"]");
  const action=name=>form.locator("[data-cash-action="+name+"]");
  const paid=field("attendanceRecord");
  const split=form.locator("#cashier-split");
  if(process.env.GUIDE_SHOTS){
    await form.evaluate(el=>el.scrollIntoView({block:"start",behavior:"instant"}));
    await page.screenshot({path:process.env.GUIDE_SHOTS+"/caja-inicio.png"});
  }
  await field("cash").selectOption("b");
  await paid.check();
  assert.equal(await field("kind").inputValue(),"income");
  assert.equal(await field("category").inputValue(),"c");
  await field("amount").fill("35,50");
  await field("mixed").check();
  await field("secondMethod").selectOption("transfer");
  await field("secondAmount").fill("20");
  assert.match(await split.innerText(),/15,50.*\n.*20,00/);
  assert.equal(await field("secondAccount").inputValue(),"b");
  assert.equal(await field("secondAccount").isDisabled(),true);
  for(const width of [320,390,910]){
    await page.setViewportSize({width,height:844});
    for(const el of [form,form.locator("#cashier-quick"),split]){
      assert.ok(await el.evaluate(node=>node.scrollWidth<=node.clientWidth+1 && node.getBoundingClientRect().right<=innerWidth+1));
    }
    if(process.env.GUIDE_SHOTS)await form.screenshot({path:process.env.GUIDE_SHOTS+"/caja-"+width+".png"});
  }
  await page.setViewportSize({width:390,height:844});
  await field("secondAmount").fill("40");
  assert.match(await split.innerText(),/menor/);
  await page.click("#entry-button");
  assert.equal(posted.length,0);
  await field("secondAmount").fill("20");
  await page.click("#entry-button");
  await action("another").waitFor();
  assert.equal(posted.length,1);
  assert.equal(posted[0].attendanceRecord,true);
  assert.deepEqual(posted[0].payments.map(p=>p.amountMinor),["1550","2000"]);
  await action("another").click();
  assert.ok(await paid.isChecked());
  assert.equal(await field("amount").inputValue(),"");
  assert.equal(await field("cash").inputValue(),"b");
  assert.ok(await action("reuse").isVisible());
  await field("cash").selectOption("a");
  assert.ok(await action("reuse").isHidden());
  await field("cash").selectOption("b");
  await action("reuse").click();
  assert.equal(await field("amount").inputValue(),"35,50");
  assert.ok(await page.locator("#cashier-repeat").isVisible());
  assert.equal(posted.length,1);
  for (const [code,pattern] of [["CHANGE_CONFLICT", /referencia y el saldo/],["INVALID_CHANGE",/importe del cambio/],
    ["INVALID_PURCHASE",/producto siga activo/],["LINKED_BALANCE_CONFLICT",/faltan existencias/]]){
    rejected=code;
    await page.click("#entry-button");
    await page.locator("#entry-status").filter({hasText:pattern}).waitFor();
    assert.equal(await field("amount").inputValue(),"35,50");
  }
  rejected=null;
  await field("amount").fill("");
  await action("expense").click();
  assert.equal(await field("category").inputValue(),"d");
  assert.equal(await paid.isChecked(),false);
  await action("income").click();
  assert.equal(await field("kind").inputValue(),"income");
  assert.equal(await paid.isChecked(),false);
  assert.ok(await field("reason").isHidden());
  await field("date").fill("2020-01-01");
  assert.ok(await field("reason").isVisible());
  await action("free").click();
  assert.equal(await page.evaluate(()=>window.freeVisit.accountId),"b");
  assert.equal(posted.length,1);
  const free=page.locator("#free-visit");
  await free.locator("form").waitFor();
  assert.equal(await free.locator("[name=account]").inputValue(),"b");
  for(const el of [free,free.locator("form")]){
    assert.ok(await el.evaluate(node=>node.scrollWidth<=node.clientWidth+1&&node.getBoundingClientRect().right<=innerWidth+1));
  }
  assert.equal(await free.locator("[name=visitReason]").evaluate(el=>el.validity.valueMissing), true);
  for(const value of ["family","staff"]){
    await free.locator("[name=visitReason]").selectOption(value);
    await free.locator("[name=visitNote]").fill("Control autorizado");
    await free.getByRole("button",{name:/Guardar atención/}).click();
    await page.waitForFunction(()=>!document.querySelector("#free-visit [name=visitReason]").value);
    assert.equal(visits.at(-1).reason,value);
    assert.equal(visits.at(-1).note,"Control autorizado");
    assert.equal(posted.length,1);
  }
  assert.equal(visits.length,2);
  await action("close").click();
  assert.equal(await page.locator("#closure-panel").evaluate(panel=>panel.open),true);
  await page.evaluate(()=>window.showBook("expenses"));
  assert.ok(await action("free").isHidden());
  assert.ok(await paid.isHidden());
  assert.ok(await action("income").isHidden());
  await page.evaluate(()=>window.showBook("income","en"));
  assert.ok(await action("expense").isHidden());
  assert.equal(await action("free").textContent(),"Free visit");
  await field("cash").selectOption("b");
  await paid.check();
  assert.ok(await action("reuse").isHidden());
  await field("amount").fill("35");
  await page.click("#change-credit summary");
  await field("tender").fill("40");
  const credit=page.locator("#change-credit");
  await credit.locator('[role="status"]').filter({hasText:"5.00"}).waitFor();
  assert.ok(await credit.evaluate(node=>node.scrollWidth<=node.clientWidth+1&&node.getBoundingClientRect().right<=innerWidth+1));
  await field("changeMode").selectOption("hold");
  await field("changeRef").fill("t-001");
  await page.click("#entry-button");
  await action("another").waitFor();
  assert.equal(posted.length,2);
  assert.equal(posted.at(-1).amountMinor,"3500");
  assert.deepEqual(posted.at(-1).change,{reference:"T-001",deltaMinor:"500"});
  assert.equal(await field("changeRef").inputValue(),"");
  await page.evaluate(()=>window.showBook(null));
  assert.ok(await form.isHidden());
  assert.deepEqual(errors,[]);
  console.log("Cashier actions, paid/free visit, split, late reason, close, language and permissions verified.");
} finally { await browser.close(); }
