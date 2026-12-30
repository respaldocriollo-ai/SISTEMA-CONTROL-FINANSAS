// Run with node scripts/check-first-steps.mjs. Exercise the real shell
// with a synthetic workspace, no login, live credentials, database or network.
import {visitScreen} from "./visit-screen.mjs";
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
      for(const id of ["workspace","journal","overview","money-calendar","cash-cut","budgets","invite-panel","reception","cash-notebook"]) get(id).hidden=false;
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
        for(const id of ["manage-panel","invoice-inbox","catalog-panel","cashier-access","invite-panel"])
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
  const tile=id=>page.locator('[data-journey="'+id+'"]');
  const tour=page.locator("#guided-tour");
  const screen=()=>page.locator("body").getAttribute("data-screen");
  const shot=async file=>{
    if(!process.env.GUIDE_SHOTS)return;
    await page.waitForTimeout(180);
    await page.screenshot({path:process.env.GUIDE_SHOTS+"/"+file+".png"});
  };
  for(const [width,height] of [[320,640],[390,844],[780,360],[1024,768],[1440,900]]){
    await page.setViewportSize({width,height});
    for(const lang of ["es","en"]){
      await setPreference(page,"#locale",lang);
      await page.evaluate(()=>window.choose("owner"));
      await visitScreen(page,"workspace-title");
      await page.locator("#help-start").click();
      assert.ok(await help.evaluate(el=>el.open));
      assert.equal((await visible())[0],"catalog");
      assert.ok(await list.isHidden());
      assert.equal(await screen(),"workspace-help");
      assert.ok(await tile("directory").isVisible());
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      if(width===390){
        for(const [id,es,en] of [
          ["open","¿Cómo abro la caja?","How do I open the drawer?"],
          ["close","¿Cómo cierro la caja?","Close the day"],
          ["charts","¿Dónde están las gráficas?","Where are the charts?"],
          ["visit","¿Dónde registro una consulta?","Record a visit"],
          ["notes","¿Cuántas atenciones llevo hoy?","Find a payment"],
        ]){
          await search.fill(lang==="es"?es:en);
          assert.ok(await tile(id).isVisible(),id);
        }
      }
      await search.fill(lang==="es"?"¿Dónde pago la luz?":"How do I pay my electricity bill?");
      await tile("expense").click();
      assert.equal(await screen(),"entry");
      await tour.waitFor();
      await page.keyboard.press("Escape");
      assert.equal(await screen(),"workspace-help");
      await search.fill("");
      if(width===390){
        // A required field may belong to a different screen from the avatar.
        await visitScreen(page,"entry");
        const amount=page.locator('#entry [name=amount]');
        await amount.evaluate(input=>input.checkValidity());
        await visitScreen(page,"workspace-title");
        await page.locator("#companion-toggle").click();
        await faq.getByText(lang==="es"?"Volver al campo":"Return to field",{exact:true}).click();
        assert.equal(await screen(),"entry");
        assert.ok(await amount.evaluate(input=>input===document.activeElement));
        await page.locator("#companion-toggle").click();
        await faq.getByText(lang==="es"?"Buscar una guía":"Find a guide",{exact:true}).click();
        assert.equal(await screen(),"workspace-help");
        assert.ok(await search.evaluate(input=>input===document.activeElement));
      }
      await tile("first").click();
      assert.equal(await screen(),"catalog-panel");
      for(let i=0;i<3;i++)await tour.locator(".guide-controls button").last().click();
      assert.equal(await screen(),"entry");
      await tour.locator(".guide-controls button").first().click();
      assert.equal(await screen(),"catalog-panel");
      await page.keyboard.press("Escape");
      assert.equal(await screen(),"workspace-help");
      await tile("directory").click();
      assert.ok(await list.isVisible());
      assert.ok(await tile("open").isVisible());
      await page.locator(".guide-index select").selectOption("4");
      assert.ok(await tile("open").isHidden());
      assert.ok((await visible()).includes("contracts")&&!(await visible()).includes("cut"));
      await page.locator(".guide-back").first().click();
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
      await visitScreen(page,"fees");
      await page.locator("#fees [data-context-guide=fees]").click();
      assert.equal(await search.inputValue(),"");
      assert.ok(await topic("fees").evaluate(el=>el.open));
      assert.match(await topic("fees").innerText(),lang==="es"?/Fuera del acuerdo/:/agreement/i);
      await topic("fees").locator("button").last().click();
      await page.locator("#guided-tour").waitFor();
      await page.keyboard.press("Escape");
      await search.fill("xxxxxxxxxxxx");
      assert.equal((await visible()).length,0);
      await visitScreen(page,"workspace-title");
      await page.waitForFunction(()=>!document.querySelector("#help-search input").value);
      await page.locator("#companion-toggle").click();
      assert.ok(await faq.locator('[data-companion-topic="fees"]').count()>=6);
      for(const id of ["invite","team","inbox","shortcuts"]) assert.equal(await faq.locator('[data-companion-topic="'+id+'"]').count(),1);
      await page.keyboard.press("Escape");
      await page.evaluate(()=>window.choose("cashier"));
      await page.locator("#help-start").click();
      assert.equal((await visible())[0],"reception");
      if(width===390&&lang==="es")await shot("help-cashier");
      assert.ok(await tile("open").isVisible());
      assert.ok(await tile("expense").count()===0);
      await tile("visit").click();
      assert.equal(await screen(),"entry");
      assert.match(await tour.innerText(),lang==="es"?/Paso 1 de 4/:/Step 1 of 4/);
      if(width===390&&lang==="es")await shot("help-tour");
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await tour.locator(".guide-controls button").last().click();
      await tour.locator(".guide-jump").click();
      assert.equal(await page.evaluate(()=>document.activeElement.name),"category");
      await visitScreen(page,"workspace-title");
      await page.locator("#guide-progress .guide-back").click();
      assert.equal(await screen(),"entry");
      assert.match(await tour.innerText(),lang==="es"?/Paso 2 de 4/:/Step 2 of 4/);
      await page.keyboard.press("Escape");
      await tile("directory").click();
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
      assert.equal((await visible())[0],"charts");
      for(const key of ["offline","sync","fees","supervisors","entry"])assert.equal(await topic(key).count(),0);
      assert.doesNotMatch(await topic("telegram").textContent(),/\/(turno|shift)/);
      await page.evaluate(()=>window.choose(null));
      assert.ok(await help.isHidden());
      assert.ok(await page.locator("#help-start").isHidden());
    }
  }
  await page.evaluate(()=>{document.getElementById("platform-panel").hidden=false;});
  await visitScreen(page,"workspace-help");
  await tile("directory").click();
  assert.deepEqual((await visible()).sort(),["diagnostics","install","platform","trusted"]);
  await page.evaluate(()=>{document.getElementById("platform-panel").hidden=true;});
  await help.waitFor({state:"hidden"});
  assert.deepEqual(errors,[]);
  console.log("First steps verified for ES/EN across widths, roles, local search, FAQ and tours.");
}finally{await browser.close();}
