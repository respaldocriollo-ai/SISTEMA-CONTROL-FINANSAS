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
  page.on("pageerror",err=>errors.push(err.message));
  page.on("download",d=>downloads.push(d.suggestedFilename()));
  await page.route("**/*",route=>{
    const url=new URL(route.request().url()),path=url.pathname;
    if(url.origin!=="http://127.0.0.1")return route.abort();
    if(path==="/") return route.fulfill({contentType:"text/html",body:file("/index.html")});
    if(path==="/app.js") return route.fulfill({contentType:"text/javascript",body:`
      import {createAgenda} from "./agenda.js";
      const get=id=>document.getElementById(id);
      for(const id of ["workspace","journal"]) get(id).hidden=false;
      const agenda=createAgenda(()=>get("locale").value,String,(resource,q)=>"/"+resource+"?"+new URLSearchParams(q));
      get("locale").onchange=()=>agenda.render();
      window.openBook=role=>agenda.open({familyId:"PRIVATE",id:"one",role,currency:"USD",name:"PRIVATE"},"2024-02-29");
      window.openBook("reader");`});
    if(path==="/suppliers")return route.fulfill({json:{suppliers:[]}});
    if(path==="/calendar"){
      const month=url.searchParams.get("month");
      calls.push(route.request().method()+" "+month);
      const note={date:"2024-02-29",id:"secret",body:"PRIVATE BODY",kind:"reminder",completedAt:null};
      return route.fulfill({json:{month,currency:"USD",days:[],financeCash:[],pending:[],hasMore:false,
        notes:month==="2024-02"?[note,{...note,kind:"note",id:"memo",date:"2024-02-05"}]:[],
        dues:month==="2024-02"?[{date:"2024-02-29",count:2,payableMinor:"12345678",receivableMinor:"0"}]:[]}});
    }
    if(!/^\/[\w.-]+\.(js|css|png)$/.test(path))return route.abort();
    return route.fulfill({contentType:({js:"text/javascript",css:"text/css",png:"image/png"})[path.split(".").pop()],body:file(path)});
  });
  await page.goto("http://127.0.0.1/");
  const panel=page.locator("#money-calendar"),box=page.locator("#calendar-export");
  await panel.locator(":scope > summary").click();
  const grid=panel.locator("#calendar-grid"), cells=grid.locator("button");
  const toggle=panel.locator("#calendar-list-mode");
  const expectDay=async index=>{
    assert.ok(await cells.nth(index-1).evaluate(el=>el===document.activeElement));
    assert.equal(await grid.locator("button[tabindex='0']").count(),1);
  };
  for(const [language,width] of [["es",320],["en",320],["en",1280]]){
    await page.setViewportSize({width,height:640});
    await setPreference(page,"#locale",language);
    await toggle.waitFor();
    assert.equal(await cells.count(),29);
    assert.match(await toggle.innerText(),language==="es"?/texto grande/:/Large-text/);
    await toggle.focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("End");
    await expectDay(29);
    await page.keyboard.press("ArrowUp");
    await expectDay(22);
    await page.keyboard.press("ArrowRight");
    await expectDay(23);
    await page.keyboard.press("Home");
    await page.keyboard.press("ArrowLeft");
    await expectDay(1);
    assert.equal(await cells.last().getAttribute("aria-pressed"),"true");
    await page.keyboard.press("Enter");
    assert.ok(await panel.locator("#calendar-date").evaluate(el=>el===document.activeElement&&el.getBoundingClientRect().top<innerHeight));
    await toggle.focus();
    await page.keyboard.press("Space");
    assert.equal(await toggle.getAttribute("aria-pressed"),"true");
    assert.match(await cells.last().innerText(),language==="es"?/Vencimientos abiertos: 2/:/Open due dates: 2/);
    assert.doesNotMatch(await grid.innerText(),/PRIVATE/);
    await page.keyboard.press("Tab");
    await expectDay(1);
    await page.keyboard.press("ArrowDown");
    await expectDay(2);
    for(const theme of ["porcelain","forest","ocean","ink"]){
      const result=await grid.evaluate((grid,theme)=>{
        document.documentElement.dataset.theme=theme;
        const light=color=>{
          const [r,g,b]=color.match(/\d+/g).map(Number).map(n=>n/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
          return .2126*r+.7152*g+.0722*b;
        };
        return [...grid.querySelectorAll("button")].map(el=>{
          const s=getComputedStyle(el), a=light(s.color), b=light(s.backgroundColor);
          return {ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05),fits:el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().right<=innerWidth+1};
        });
      },theme);
      assert.ok(result.every(r=>r.fits&&r.ratio>=4.5),theme+" "+JSON.stringify(result.slice(0,2)));
    }
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await toggle.click();
    assert.equal(await toggle.getAttribute("aria-pressed"),"false");
    assert.ok(await grid.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  }
  assert.deepEqual(calls,["GET 2024-02"]);
  assert.deepEqual(errors,[]);
  console.log("Calendar grid/list, keyboard, focus, AA text contrast and reflow verified ES/EN.");
} finally {await browser.close()}
