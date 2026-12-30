// Run with node scripts/check-dashboard-shortcuts.mjs. Exercise the real shell
// with a synthetic workspace, no login, live credentials, database or network.
import {setPreference} from "./preference-control.mjs";
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {checkNavigation} from "./check-navigation.mjs";
const {chromium}=createRequire(import.meta.url)("playwright-core");
const publicFile=path=>readFileSync(new URL("../public"+path,import.meta.url));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??"/usr/bin/chromium",headless:true});
try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  page.setDefaultTimeout(5500);
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.route("**/*",route=>{
    const url=new URL(route.request().url()),path=url.pathname;
    if(url.origin!=="http://127.0.0.1") return route.abort();
    if(path==="/") return route.fulfill({contentType:"text/html",body:publicFile("/index.html")});
    if(path==="/app.js") return route.fulfill({contentType:"text/javascript",body:`
      import {createNavigation} from "./navigation.js";
      const nav=createNavigation();
      const get=id=>document.getElementById(id);
      get("books").append(new Option("Proyecto · USD","test"));
      for(const id of ["workspace","journal","overview","money-calendar","cash-cut","budgets","invite-panel"]) get(id).hidden=false;
      for(const [key,value] of Object.entries({"income-total":"$ 2.710,00","expense-total":"$ 920,00","net-total":"$ 1.790,00",
        "net-label":"Flujo neto","recent-title":"Últimos movimientos","recent-open":"Ver diario","overview-period":"Diciembre de 2026","overview-report":"Informe"}))
        get(key).textContent=value;
      const refresh=()=>nav(get("locale").value);
      get("locale").addEventListener("change",refresh);
      window.choose=role=>nav.selectBook({role});
      window.choose("owner");
      refresh();`});
    if(!/^\/[a-z-]+\.(css|js|png)$/.test(path)) return route.abort();
    return route.fulfill({contentType:({css:"text/css",js:"text/javascript",png:"image/png"})[path.split(".").pop()],body:publicFile(path)});
  });
  await page.goto("http://127.0.0.1/");
  const panel=page.locator("#dashboard-shortcuts");
  const editor=panel.locator("#shortcut-editor");
  const toggle=panel.locator(".overview-heading button");
  const slots=editor.locator("select");
  const buttons=editor.locator("button");
  const ids=()=>panel.locator("[data-shortcut]").evaluateAll(items=>items.map(el=>el.dataset.shortcut));
  const defaults=["money-calendar","cash-cut","budgets"];
  assert.deepEqual(await ids(),defaults);
  await checkNavigation(page);
  // The phone back action and the in-app back arrow must each move one screen.
  // An unsubmitted entry stays in memory, never in the URL or history state.
  const amount=page.locator("#entry [name=amount]");
  await amount.fill("37.86");
  page.once("dialog",dialog=>dialog.dismiss());
  await page.click("#screen-home");
  assert.ok(await amount.isVisible());
  assert.equal(await amount.inputValue(),"37.86");
  const prompts=[];
  const accept=dialog=>{prompts.push(dialog.type());return dialog.accept();};
  page.on("dialog",accept);
  await page.click("#screen-back");
  await page.locator("#books").waitFor();
  page.off("dialog",accept);
  assert.deepEqual(prompts,["confirm"]);
  await page.goForward();
  await amount.waitFor();
  assert.equal(await amount.inputValue(),"37.86");
  assert.doesNotMatch(await page.evaluate(()=>location.href+JSON.stringify(history.state)),/37\.86/);
  await amount.fill("");
  await page.goBack();
  await panel.waitFor();
  assert.ok(await amount.isHidden());
  await setPreference(page,"#appearance","porcelain");
  await page.emulateMedia({reducedMotion:"reduce"});
  await toggle.focus();
  await page.keyboard.press("Enter");
  assert.ok(await slots.first().evaluate(el=>el===document.activeElement));
  assert.equal(await editor.evaluate(el=>getComputedStyle(el).animationName),"none");
  await slots.nth(0).selectOption("budgets");
  await buttons.first().click();
  assert.match(await panel.locator("[role=status]").innerText(),/distintos/);
  await page.keyboard.press("Escape");
  assert.ok(await toggle.evaluate(el=>el===document.activeElement));
  assert.deepEqual(await ids(),defaults);
  await toggle.click();
  await slots.nth(0).selectOption("invite-panel");
  await slots.nth(1).selectOption("");
  await setPreference(page,"#locale","en");
  assert.equal(await slots.nth(0).inputValue(),"invite-panel");
  assert.match(await editor.innerText(),/Choose up to three/);
  for(const [width,height] of [[320,640],[390,844],[780,360],[1024,768],[1440,900]]){
    await page.setViewportSize({width,height});
    await setPreference(page,"#text-size","larger");
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"editor overflow "+width);
  }
  await setPreference(page,"#text-size","normal");
  await buttons.first().click();
  await page.reload();
  assert.deepEqual(await ids(),["invite-panel","budgets"]);
  await panel.locator('[data-shortcut="budgets"]').click();
  assert.ok(await page.locator("#budgets").evaluate(el=>el.open && el.getClientRects().length>0));
  assert.equal(await page.evaluate(()=>document.activeElement.id),"screen-title");
  assert.ok(await panel.isHidden());
  await page.evaluate(()=>{document.getElementById("invite-panel").hidden=true;});
  assert.deepEqual(await ids(),["budgets"]);
  await page.click("#screen-home");
  await toggle.click();
  assert.equal(await slots.locator('option[value="invite-panel"]').count(),0);
  for(const role of ["reader","cashier"]){
    await page.evaluate(role=>window.choose(role),role);
    assert.ok(await panel.isHidden());
    assert.deepEqual(await ids(),[]);
  }
  await page.evaluate(()=>window.choose("administrator"));
  assert.deepEqual(await ids(),["budgets"]);
  await toggle.click();
  await buttons.nth(1).click();
  await buttons.first().click();
  assert.deepEqual(await ids(),defaults);
  await page.evaluate(()=>localStorage.setItem("finansas.ui.shortcuts",'["logout-button"]'));
  await page.reload();
  assert.deepEqual(await ids(),defaults);
  await page.evaluate(()=>{Storage.prototype.setItem=()=>{throw new Error("blocked")};});
  await toggle.click();
  await buttons.first().click();
  assert.match(await panel.locator("[role=status]").innerText(),/Unable to save/);
  assert.deepEqual(errors,[]);
  console.log("Dashboard shortcuts verified: keyboard, responsive layout, permissions, languages and local preferences.");
}finally{await browser.close();}
