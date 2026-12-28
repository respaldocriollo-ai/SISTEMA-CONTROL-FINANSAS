// Real local controls. The single authorized cash close is synthetic.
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
      import {createHelp} from "./help.js";
      import {createCashActivity} from "./cash-activity.js";
      import {createCashCut} from "./cash-cut.js";
      const get=id=>document.getElementById(id);
      const lang=()=>get("locale").value;
      document.body.classList.add("signed-in");
      get("workspace").hidden=get("journal").hidden=false;
      const activity=createCashActivity(lang),help=createHelp(lang),report=createCashCut(lang);
      get("locale").onchange=()=>{help.render();report.render();activity.render();};
      window.selectRole=(role,allowed=true,multiple=false)=>{
        const book={familyId:"f",id:"b",kind:"project",role};
        help.open(book);
        const desks=allowed?[{id:"cash",name:"PRIVATE DESK"}]:[];
        if (multiple) desks.push({id:"other",name:"PRIVATE DESK "+"X".repeat(58)});
        report.open(book,desks,"2024-02-29");
        activity.open(book,desks,"2024-02-29");
        if(role==="cashier")get("entry").dispatchEvent(new CustomEvent("cashier-capabilities",
          {detail:{income:!multiple,cash:allowed,expense:multiple}}));
      };
      window.selectRole("cashier");`});
    if(path==="/api/v1/books/b/cash-activity"){
      calls.push(req.method()+" "+url.searchParams.get("accountId"));
      return route.fulfill({json:{revisions:[]}});
    }
    if(path==="/api/v1/books/b/cash-cut-report"){
      calls.push(req.method());
      const date="2024-02-29";
      return route.fulfill({json:{from:date,to:date,today:date,account:"PRIVATE DESK",project:"PRIVATE SPACE",timeZone:"UTC",
        days:[{date,currency:"USD",closureId:"PRIVATE REF",attentions:1,expected:"2000",counted:"1750",difference:"-250"}],
        financeMovements:[],attendances:[{date,currency:"USD",id:"PRIVATE TX",amountMinor:"2000",signedMinor:"2000",
          isReversal:false,isReversed:false,payments:[{amountMinor:"2000",signedMinor:"2000",method:"cash"}]}]}});
    }
    if(!/^\/[a-z-]+\.(css|js|png)$/.test(path))return route.abort();
    return route.fulfill({contentType:({css:"text/css",js:"text/javascript",png:"image/png"})[path.split(".").pop()],body:asset(path)});
  });
  await page.goto("http://127.0.0.1/");
  const panel=page.locator("#companion-panel"),trigger=page.locator("#companion-toggle");
  const faq=panel.locator("[data-companion-topic=cut]");
  const cash=page.locator("#cash-cut");
  const cutTopic=page.locator('[data-help-topic="cut"]');
  for(const [lang,width] of [["es",320],["en",1440]]){
    const es=lang==="es";
    await page.setViewportSize({width,height:760});
    await setPreference(page,"#locale",lang);
    await page.evaluate(()=>window.selectRole("cashier"));
    await cash.locator(":scope > summary").click();
    await trigger.click();
    assert.equal(await faq.count(),2);
    await page.keyboard.press("Escape");
    await page.locator("#cash-cut-form button").click();
    await page.locator("#cash-cut-day-filter").waitFor();
    await page.selectOption("#cash-cut-day-filter","shortage");
    await page.selectOption("#cash-cut-export-scope","selected");
    await cash.locator(".cut-date-choice input").check();
    await cash.locator("button[data-review-date]").click();
    for(const [selector,match] of [
      ["#cash-cut-day-filter",es?/Solo faltantes/:/Shortages only/],
      ["[data-review-date]",es?/Finalizar revisión/:/Finish review/],
      ["#cash-cut-export-scope",es?/fechas ocultas/:/Hidden dates/],
      ["[data-cut-format=pdf]",es?/Compartir reporte de actividades/:/Share activity report/],
    ]){
      await page.locator(selector).focus();
      await trigger.click();
      assert.equal(await faq.count(),6);
      assert.match(await panel.locator(":scope > p").last().innerText(),match);
      assert.doesNotMatch(await panel.textContent(),/PRIVATE|2024-02-29/);
      await page.keyboard.press("Escape");
    }
    await trigger.click();
    await panel.getByText(es?"Preguntas frecuentes":"Frequently asked questions",{exact:true}).click();
    await panel.getByRole("searchbox").fill(es?"faltante":"shortage");
    const question=faq.filter({hasText:es?/faltante/:/shortage/});
    await question.locator("summary").click();
    await question.locator("button").click();
    const tour=cash.locator("#guided-tour");
    for(const key of es?["Consultar cortes","Solo faltantes","Revisar jornada","Días que marque","control interno","Compartir reporte"]:
      ["View closes","Shortages only","Review day","Days I select","internal use","Share activity report"]){
      if(key!==(es?"Consultar cortes":"View closes"))await tour.getByRole("button",{name:es?"Siguiente":"Next"}).click();
      assert.ok((await tour.innerText()).includes(key),key);
      assert.ok(await tour.evaluate(el=>el.getBoundingClientRect().right<=innerWidth+1));
    }
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("#cash-cut-day-filter").inputValue(),"shortage");
    assert.ok(await cash.locator(".cut-date-choice input").isChecked());
    assert.equal(await cash.locator("button[data-review-date]").getAttribute("aria-pressed"),"true");
    await page.focus("#cash-cut-review-clear");
    await page.keyboard.press("Enter");
    assert.ok(await page.locator("button[data-review-date]").evaluate(el=>el===document.activeElement));
    await page.focus("#cash-cut-table");
    assert.equal(await page.locator("#cash-cut-table").getAttribute("role"),"region");
    assert.match(await page.locator("#cash-cut-privacy").innerText(),es?/información interna/:/internal information/);
    await page.setViewportSize({width:640,height:820});
    await page.evaluate(()=>{document.documentElement.style.zoom="2";window.selectRole("cashier",true,true);});
    assert.match(await page.locator('[data-help-topic="entry"] > summary').textContent(),es?/gasto|egreso/i:/expense/i);
    for(const id of ["cash-activity","cash-cut"]){
      await page.locator("#"+id+" > summary").click();
      const account=page.locator("#"+id+"-form select[name=account]");
      assert.equal(await account.inputValue(),"");
      assert.match(await account.locator("option").first().innerText(),es?/Elige una caja/:/Choose a cash account/);
      if(id==="cash-activity")assert.ok(await page.locator("#cash-activity-form button").isDisabled());
      await account.focus();
      await page.keyboard.press("End");
      if(id==="cash-activity")await page.locator("#cash-activity").evaluate(panel=>panel.dispatchEvent(new Event("toggle")));
      const preview=page.locator("#"+id+"-chosen-account");
      await preview.waitFor();
      assert.ok((await preview.innerText()).endsWith("X".repeat(58)));
      assert.ok(await preview.evaluate(el=>el.getBoundingClientRect().right<=innerWidth+1 && el.scrollWidth<=el.clientWidth+1));
      if(id==="cash-activity")await page.locator("#cash-activity-form button:enabled").waitFor();
    }
    await page.evaluate(()=>document.documentElement.style.zoom="");
    for(const [role,allowed] of [["reader",true],["cashier",false]]){
      await page.evaluate(([role,allowed])=>window.selectRole(role,allowed),[role,allowed]);
      assert.equal(await cutTopic.count(),0);
      await trigger.click();
      assert.equal(await faq.count(),0);
      await page.keyboard.press("Escape");
    }
  }
  assert.deepEqual(calls,["GET","GET other","GET","GET other"]);
  assert.deepEqual(errors,[]);
  console.log("Cash close guide: ES/EN, contextual FAQ, filters, privacy, roles and unchanged selections verified.");
}finally{await browser.close();}
