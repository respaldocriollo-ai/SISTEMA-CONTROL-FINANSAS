// Run with node scripts/check-first-steps.mjs. Exercise the real shell
// with a synthetic workspace, no login, live credentials, database or network.
import {setPreference} from "./preference-control.mjs";
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";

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
      import {createHelp} from "./help.js";
      const nav=createNavigation();
      const get=id=>document.getElementById(id);
      get("books").append(new Option("Proyecto · USD","test"));
      for(const id of ["workspace","journal","overview","money-calendar","cash-cut","budgets","invite-panel"]) get(id).hidden=false;
      for(const [key,value] of Object.entries({"income-total":"$ 2.710,00","expense-total":"$ 920,00","net-total":"$ 1.790,00",
        "net-label":"Flujo neto","recent-title":"Últimos movimientos","recent-open":"Ver diario","overview-period":"Diciembre de 2026","overview-report":"Informe"}))
        get(key).textContent=value;
      const help=createHelp(()=>get("locale").value);
      const refresh=()=>{nav(get("locale").value);help.render()};
      get("locale").addEventListener("change",refresh);
      window.choose=(role,kind="project")=>{
        const book=role?{role,kind}:undefined;
        nav.selectBook(book);
        get("fees").hidden=kind!=="project"||!["owner","administrator"].includes(role);
        help.open(book);
        get("install-welcome").hidden=false;
        for(const id of ["invoice-inbox","catalog-panel","cashier-access","invite-panel"])
          get(id).hidden=!["owner","administrator"].includes(role);
        if(role==="cashier") get("entry").dispatchEvent(new CustomEvent("cashier-capabilities",{detail:{income:true,expense:false,cash:true}}));
      };
      window.choose("owner");
      refresh();`});
    if(!/^\/[a-z-]+\.(css|js|png)$/.test(path)) return route.abort();
    return route.fulfill({contentType:({css:"text/css",js:"text/javascript",png:"image/png"})[path.split(".").pop()],body:publicFile(path)});
  });
  await page.goto("http://127.0.0.1/");
  const list=page.locator("#workspace-help-topics"),search=page.locator("#help-search input");
  const visible=()=>list.locator(":scope > details:not([hidden])").evaluateAll(items=>items.map(el=>el.dataset.helpTopic));
  const topic=key=>list.locator('[data-help-topic="'+key+'"]');
  const help=page.locator("#workspace-help");
  const faq=page.locator("#companion-panel");
  await page.locator("#install-panel > summary").click();
  for(const [width,height] of [[320,640],[390,844],[780,360],[1024,768],[1440,900]]){
    await page.setViewportSize({width,height});
    for(const lang of ["es","en"]){
      await setPreference(page,"#locale",lang);
      await page.evaluate(()=>window.choose("owner"));
      await page.locator("#help-start").click();
      assert.ok(await help.evaluate(el=>el.open));
      assert.equal((await visible())[0],"catalog");
      await search.fill(lang==="es"?"RAPIDOS personalizar":"CUSTOMIZE links");
      assert.deepEqual(await visible(),["shortcuts"]);
      await topic("shortcuts").locator("summary").click();
      await topic("shortcuts").locator("button").last().click();
      await page.locator("#guided-tour").waitFor();
      await page.keyboard.press("Escape");
      assert.ok(await topic("shortcuts").locator("button").last().evaluate(el=>el===document.activeElement));
      await search.fill(lang==="es"?"incidencias CSV":"issues csv");
      assert.ok((await visible()).includes("inbox"));
      await topic("inbox").locator("summary").click();
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Overflow at "+width);
      await page.locator("#fees > summary").click();
      await page.locator("#fees [data-context-guide=fees]").click();
      assert.equal(await search.inputValue(),"");
      assert.ok(await topic("fees").evaluate(el=>el.open));
      assert.match(await topic("fees").innerText(),lang==="es"?/Fuera del acuerdo/:/agreement/i);
      await topic("fees").locator("button").last().click();
      await page.locator("#guided-tour").waitFor();
      await page.keyboard.press("Escape");
      await page.locator("#fees > summary").click();
      await search.fill("xxxxxxxxxxxx");
      assert.equal((await visible()).length,0);
      await help.locator(":scope > summary").click();
      await page.waitForFunction(()=>!document.querySelector("#help-search input").value);
      await page.locator("#companion-toggle").click();
      assert.ok(await faq.locator('[data-companion-topic="fees"]').count()>=6);
      for(const id of ["invite","team","inbox","shortcuts"]) assert.equal(await faq.locator('[data-companion-topic="'+id+'"]').count(),1);
      await page.keyboard.press("Escape");
      await page.evaluate(()=>window.choose("cashier"));
      await page.locator("#help-start").click();
      assert.equal((await visible())[0],"entry");
      assert.match(await topic("entry").innerText(),lang==="es"?/Registrar un ingreso/:/Record income/);
      assert.equal(await topic("fees").count(),0);
      assert.equal(await page.locator("[data-context-guide=fees]").count(),0);
      for(const key of ["offline","sync","telegram"])assert.ok((await visible()).includes(key));
      assert.doesNotMatch(await topic("telegram").textContent(),/\/(pagos|payments)/);
      await search.fill("csv");
      assert.equal((await visible()).length,0);
      await page.locator("#companion-toggle").click();
      assert.equal(await faq.locator('[data-companion-topic="invite"],[data-companion-topic="shortcuts"],[data-companion-topic="inbox"]').count(),0);
      await page.keyboard.press("Escape");
      await page.evaluate(()=>window.choose("reader"));
      assert.equal(await search.inputValue(),"");
      assert.equal((await visible())[0],"small");
      for(const key of ["offline","sync","fees","supervisors","entry"])assert.equal(await topic(key).count(),0);
      assert.doesNotMatch(await topic("telegram").textContent(),/\/(turno|shift)/);
      await page.evaluate(()=>window.choose(null));
      assert.ok(await help.isHidden());
      assert.ok(await page.locator("#help-start").isHidden());
    }
  }
  assert.deepEqual(errors,[]);
  console.log("First steps verified for ES/EN across widths, roles, local search, FAQ and tours.");
}finally{await browser.close();}
