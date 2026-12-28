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
  const toggle=box.locator(":scope > button"),download=box.locator("fieldset button");
  const choice=key=>box.locator('[data-ics="'+key+'"]');
  await panel.locator(":scope > summary").click();
  for(const lang of ["es","en"]){
    await setPreference(page,"#locale",lang);
    await toggle.click();
    assert.ok(!await choice("note").isChecked());
    assert.ok(!await choice("alarm").isChecked());
    assert.match(await box.innerText(),lang==="es"?/compartes/:/who can see/);
    for(const [width,height] of [[320,640],[390,844],[780,360],[1024,768],[1440,900]]){
      await page.setViewportSize({width,height});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"overflow "+width);
    }
    for(const expanded of [false,true]){
      if(expanded){await choice("note").check();await choice("alarm").check();}
      const promise=page.waitForEvent("download");
      await download.focus();
      await page.keyboard.press("Enter");
      const artifact=await promise;
      const text=readFileSync(await artifact.path(),"utf8").replaceAll("\r\n ","");
      assert.equal(artifact.suggestedFilename(),"finansas-2024-02.ics");
      assert.ok(text.includes(lang==="es"?"Recordatorios pendientes":"Pending reminders"));
      assert.doesNotMatch(text,/PRIVATE BODY|secret|memo|12345678|USD/);
      assert.match(text,/DTSTART;VALUE=DATE:20240229/);
      assert.equal(text.includes("20240205"),expanded);
      assert.equal(text.includes("BEGIN:VALARM"),expanded);
      await artifact.delete();
    }
    for(const type of ["obligation","reminder","note"])await choice(type).uncheck();
    assert.ok(await download.isDisabled());
    await page.keyboard.press("Escape");
    assert.ok(await toggle.evaluate(el=>document.activeElement===el));
  }
  assert.deepEqual(calls,["GET 2024-02"]);
  await toggle.click();
  await choice("obligation").check();
  await download.evaluate(el=>{window.stale=el;});
  await page.click("#next-month");
  await toggle.click();
  assert.ok(await download.isDisabled());
  await page.evaluate(()=>window.stale.click());
  await page.evaluate(()=>window.openBook("owner"));
  await panel.locator(":scope > summary").click();
  await toggle.click();
  assert.ok(await download.isEnabled());
  await download.evaluate(el=>{window.openBook("cashier");el.click();});
  assert.ok(await panel.isHidden());
  assert.equal(await box.locator("button").count(),0);
  assert.equal(downloads.length,4);
  assert.deepEqual(errors,[]);
  console.log("Calendar ICS: private monthly selection, ES/EN, roles, date switches, timezone, keyboard and downloads verified.");
}finally{await browser.close();}
