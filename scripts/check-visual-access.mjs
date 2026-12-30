// Run with node scripts/check-visual-access.mjs. Exercise the real shell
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
    if(path.endsWith("/accounts")) return route.fulfill({json:{accounts:[
      {id:"1",kind:"cash",name:"A".repeat(75)},{id:"2",kind:"income",name:"Income"}
    ]}});
    if(path.endsWith("/cashiers")){
      assert.equal(route.request().method(),"GET");
      if(url.searchParams.get("history")==="1") return route.fulfill({json:{changes:[{
        username:"cashier".repeat(6), changedBy:"owner".repeat(8),changedAt:1735732800000,
        before:[{kind:"cash",name:"C".repeat(80),removed:true}],
        after:[{kind:"income",name:"D".repeat(80),added:true}]
      }]}});
      return route.fulfill({json:{grants:[{id:"grant",username:"assistant".repeat(5),accounts:[{kind:"cash",name:"B".repeat(75)}]}]}});
    }
    if(path==="/app.js") return route.fulfill({contentType:"text/javascript",body:`
      import {createNavigation} from "./navigation.js";
      import {createCashierAccess} from "./cashier-access.js";
      const nav=createNavigation();
      const get=id=>document.getElementById(id);
      get("books").append(new Option("Proyecto · USD","test"));
      for(const id of ["workspace","journal","overview","money-calendar","cash-cut","budgets","invite-panel"]) get(id).hidden=false;
      for(const [key,value] of Object.entries({"income-total":"$ 2.710,00","expense-total":"$ 920,00","net-total":"$ 1.790,00",
        "net-label":"Flujo neto","recent-title":"Últimos movimientos","recent-open":"Ver diario","overview-period":"Diciembre de 2026","overview-report":"Informe"}))
        get(key).textContent=value;
      const grants=createCashierAccess(()=>get("locale").value);
      grants.open({familyId:"home",id:"one",kind:"project",role:"owner",name:"Project".repeat(10),timeZone:"America/Guayaquil"});
      get("cashier-access").open=true;
      get("invite-panel").open=true;
      get("invite-account-scope").hidden=false;
      get("invite-accounts").innerHTML='<label class="checkbox"><input type="checkbox"><span>Ingreso</span>'+"Z".repeat(80)+'</label>';
      get("family-devices").hidden=false;
      get("family-devices").open=true;
      get("family-device-list").innerHTML="<li>"+"device".repeat(8)+"</li>";
      const refresh=()=>{nav(get("locale").value);grants.render()};
      get("locale").addEventListener("change",refresh);
      window.choose=role=>nav.selectBook({role});
      window.choose("owner");
      refresh();`});
    if(!/^\/[a-z-]+\.(css|js|png)$/.test(path)) return route.abort();
    return route.fulfill({contentType:({css:"text/css",js:"text/javascript",png:"image/png"})[path.split(".").pop()],body:publicFile(path)});
  });
  await page.goto("http://127.0.0.1/");
  const cashier=page.locator("#cashier-access");
  const screens=["workspace-title","overview","invite-panel","family-devices","cashier-access"];
  await visitScreen(page,"cashier-access");
  await cashier.locator("li button").first().waitFor();
  await page.emulateMedia({reducedMotion:"reduce"});
  for(const theme of ["porcelain","forest","ocean","ink"]){
    await setPreference(page,"#appearance",theme);
    for(const id of screens){
      await visitScreen(page,id);
      const measurements=await page.evaluate(()=>{
        const lum=rgb=>{
          const [r,g,b]=rgb.match(/\d+/g).slice(0,3).map(n=>Number(n)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
          return r*.2126+g*.7152+b*.0722;
        };
        const ratio=(a,b)=>Math.round(100*(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05))/100;
        const background=el=>{
          while(el && getComputedStyle(el).backgroundColor==="rgba(0, 0, 0, 0)") el=el.parentElement;
          return getComputedStyle(el).backgroundColor;
        };
        const target=document.querySelector(".shortcut-links button");
        const atHome=document.body.dataset.screen==="workspace-title";
        if(atHome)target.focus();
        const style=getComputedStyle(target);
        const details=Array.from(document.querySelectorAll("#overview *,#invite-panel *,#cashier-access *,#family-devices *,#books,#quick-entry"))
          .filter(el=>el.offsetWidth && Array.from(el.childNodes).some(ch=>ch.nodeType===3 && ch.textContent.trim()));
        const checkbox=document.querySelector("#invite-accounts input");
        return {
          text:Math.min(...details.map(el=>ratio(getComputedStyle(el).color,background(el)))),
          font:Math.min(...details.map(el=>parseFloat(getComputedStyle(el).fontSize))),
          border:atHome && ratio(style.borderColor,background(target.parentElement)),
          focus:atHome && ratio(style.outlineColor,background(target.parentElement)),
          checkbox:Math.round(checkbox.getBoundingClientRect().width),
          height:Math.min(...Array.from(document.querySelectorAll("#screen-bar button,#invite-accounts label,#cashier-access .checkbox,#dashboard-shortcuts button,#quick-entry"))
             .filter(el=>el.offsetWidth).map(el=>el.offsetHeight)),
          reduced:style.transitionDuration==="0s" && getComputedStyle(document.querySelector("#cashier-access form")).animationName==="none",
        };
      });
      console.log(theme,id,JSON.stringify(measurements));
      assert.ok([measurements.text,measurements.font,measurements.height].every(Number.isFinite),theme+" measurements on "+id);
      assert.ok(measurements.text>=4.5 && measurements.font>=18 && measurements.height>=44,theme+" "+id);
      if(id==="workspace-title")assert.ok(measurements.border>=3 && measurements.focus>=3,theme);
      if(id==="invite-panel")assert.ok(measurements.checkbox>=24,theme);
      assert.equal(measurements.reduced,true);
    }
  }
  for(const size of ["normal","large","larger"]){
    await setPreference(page,"#text-size",size);
    for(const [width,height] of [[320,640],[390,844],[780,360],[1024,768],[1440,900]]){
      await page.setViewportSize({width,height});
      for(const id of screens){
        await visitScreen(page,id);
        const wide=await page.evaluate(()=>({
          overflow:document.documentElement.scrollWidth-innerWidth,
          out:[...document.querySelectorAll("#invite-panel *,#cashier-access *,#family-devices *,#overview *")]
            .filter(e=>e.offsetWidth && e.getBoundingClientRect().right>innerWidth+1).map(e=>e.id||e.tagName).slice(0,7)
        }));
        assert.deepEqual(wide,{overflow:0,out:[]},id+" "+size+" "+width);
      }
    }
  }
  // Resize can complete asynchronously between focus and a keystroke.
  for(const width of [390,1440]){
    const original=cashier.locator("li button").last();
    await original.focus();
    await page.setViewportSize({width,height:844});
    await page.waitForFunction(wide=>document.getElementById("navigation").open===wide,width===1440);
    assert.ok(await original.evaluate(el=>el===document.activeElement),
      "Automatic navigation layout moved focus to "+await page.evaluate(()=>document.activeElement.id));
  }
  const focused=locator=>locator.evaluate(el=>el===document.activeElement);
  for(const lang of ["es","en"]){
    await setPreference(page,"#locale",lang);
    const row=cashier.locator("li button");
    await row.last().focus();
    await page.keyboard.press("Enter");
    assert.ok(await focused(row.first()));
    assert.equal(await row.first().textContent(),lang==="es"?"Cancelar":"Cancel");
    await page.keyboard.press("Escape");
    assert.ok(await focused(row.last()));
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    assert.ok(await focused(row.last()));
    await row.first().focus();
    await page.keyboard.press("Enter");
    assert.ok(await focused(cashier.locator("form input[type=checkbox]").first()));
    await cashier.locator("form button").last().click();
    assert.ok(await focused(row.first()));
    await cashier.locator("[data-history]").focus();
    await page.keyboard.press("Enter");
    const summary=cashier.locator("details summary");
    await summary.waitFor();
    assert.ok(await focused(cashier.locator("h3")));
    await page.keyboard.press("Tab");
    assert.ok(await focused(summary));
    await page.keyboard.press("Enter");
    assert.ok(await cashier.locator("details").evaluate(el=>el.open));
    for(const [width,height] of [[320,640],[390,844],[780,360],[1024,768],[1440,900]]){
      await page.setViewportSize({width,height});
      for(const size of ["normal","larger"]){
        await setPreference(page,"#text-size",size);
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0,lang+" history "+width+" "+size);
      }
    }
    await cashier.locator("button").first().click();
    await cashier.locator("[data-history]").waitFor();
    assert.ok(await focused(cashier.locator("[data-history]")));
  }
  assert.deepEqual(errors,[]);
  console.log("Layout, visibility, reduced motion, keyboard confirmation, editing and history verified.");
}finally{await browser.close();}
