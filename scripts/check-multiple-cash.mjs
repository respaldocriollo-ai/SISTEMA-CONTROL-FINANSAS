// Synthetic cashier accounts. Run with node scripts/check-multiple-cash.mjs.
import {setPreference} from "./preference-control.mjs";
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const {chromium}=createRequire(import.meta.url)("playwright-core");
const asset=path=>readFileSync(new URL("../public"+path,import.meta.url));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??"/usr/bin/chromium",headless:true});
try{
  const page=await browser.newPage({viewport:{width:320,height:700},reducedMotion:"reduce"});
  page.setDefaultTimeout(7000);
  const errors=[],calls=[];
  page.on("pageerror",error=>errors.push(error.message));
  page.on("download",()=>errors.push("Unexpected download"));
  await page.route("**/*",route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    if(url.origin!=="http://127.0.0.1") return route.abort();
    if(path==="/")return route.fulfill({contentType:"text/html",body:asset("/index.html")});
    if(path==="/app.js")return route.fulfill({contentType:"text/javascript",body:`
      import {createJournal} from "./journal.js";
      const get=id=>document.getElementById(id);
      document.body.classList.add("signed-in");
      get("workspace").hidden=false;
      const journal=createJournal(()=>get("locale").value);
      get("locale").onchange=()=>journal.render();
      window.openBook=id=>journal.open(id ? {familyId:"f",id,kind:"project",name:"Test",currency:"USD",
        timeZone:"America/Guayaquil",role:"cashier"} : null);
    `});
    if(path.endsWith("/accounts")){
      const accounts=[{kind:"income",name:"Visits",id:"visits"},{kind:"cash",name:"Desk A",id:"a"}];
      if(path.includes("/multi/"))accounts.push({kind:"cash",id:"b",name:"Desk B "+"Test".repeat(18)});
      return route.fulfill({json:{accounts}});
    }
    if(path.endsWith("/entries")&&req.method()==="POST"){
      calls.push(req.postDataJSON());
      return route.fulfill({status:201,json:{id:"ok"}});
    }
    if(!/^\/[a-z0-9-]+\.(css|js|png)$/.test(path))return route.abort();
    return route.fulfill({contentType:({css:"text/css",js:"text/javascript",png:"image/png"})[path.split(".").pop()],body:asset(path)});
  });
  await page.goto("http://127.0.0.1/");
  const form=page.locator("#entry"),cash=form.locator("[name=cash]"),review=form.locator("#cashier-review");
  for(const [lang,width] of [["es",320],["en",1366]]){
    await page.setViewportSize({width,height:740});
    await setPreference(page,"#locale",lang);
    await page.evaluate(()=>window.openBook("multi"));
    await form.waitFor();
    assert.equal(await cash.inputValue(),"");
    assert.equal(await cash.evaluate(el=>el.validity.valueMissing),true);
    assert.match(await form.locator("#cashier-choice").innerText(),lang==="es"?/Elige/:/Choose/);
    await form.locator("[name=amount]").fill("50");
    await page.click("#entry-button");
    assert.equal(calls.length,0);
    await cash.focus();
    await page.keyboard.press("End");
    assert.equal(await cash.inputValue(),"b");
    assert.match(await review.innerText(),lang==="es"?/Registrar en: Desk B/:/Save to: Desk B/);
    for(const el of [review,form,form.locator("#cashier-choice")]){
      assert.ok(await el.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().right<=innerWidth+1));
    }
    await form.locator("[name=mixed]").check();
    const second=form.locator("[name=secondAccount]");
    assert.equal(await second.inputValue(),"b");
    await second.selectOption("a");
    assert.match(await review.innerText(),lang==="es"?/Segundo pago: Desk A/:/Second payment: Desk A/);
    await cash.selectOption("a");
    await cash.selectOption("b");
    assert.equal(await second.inputValue(),"a");
    await form.locator("[name=attendanceRecord]").check();
    assert.ok(await second.isDisabled());
    assert.equal(await second.inputValue(),"b");
    assert.doesNotMatch(await review.innerText(),/Desk A/);
    await form.locator("[name=secondMethod]").selectOption("transfer");
    await form.locator("[name=secondAmount]").fill("20");
    await page.click("#entry-button");
    await page.waitForFunction(()=>document.querySelector("#entry [name=amount]").value==="");
    assert.equal(calls.length,1);
    const tx=calls.pop();
    assert.equal(tx.cashAccountId,"b");
    assert.deepEqual(tx.payments.map(p=>p.accountId),["b","b"]);
    await page.evaluate(()=>window.openBook("single"));
    assert.equal(await cash.inputValue(),"a");
    assert.ok(await review.isHidden());
    assert.doesNotMatch(await form.textContent(),/Desk B/);
    await page.evaluate(()=>window.openBook(null));
    assert.equal(await cash.inputValue(),"");
    assert.ok(await form.isHidden());
  }
  assert.deepEqual(errors,[]);
  console.log("Multiple cashier accounts verified: ES/EN, required choice, full names, split, attendance, reset.");
}finally{await browser.close()}
