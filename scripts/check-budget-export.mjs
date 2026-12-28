// Real Chromium downloads from a local, intercepted synthetic budget. No live sessions.
import {setPreference} from "./preference-control.mjs";
import {createRequire} from "node:module";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const {chromium}=createRequire(import.meta.url)("playwright-core");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??"/usr/bin/chromium",headless:true});
const files=path=>readFileSync(new URL("../public"+path,import.meta.url));
try{
  const page=await browser.newPage({viewport:{width:320,height:650}});
  page.setDefaultTimeout(6000);
  const requests=[],errors=[],downloads=[];
  page.on("pageerror",error=>errors.push(error.message));
  page.on("download",item=>downloads.push(item.suggestedFilename()));
  let release;
  const delayed=new Promise(resolve=>{release=resolve;});
  await page.route("**/*",async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin!=="http://127.0.0.1")return route.abort();
    if(url.pathname==="/"){
      const panel=files("/index.html").toString().match(/<details id="budgets"[\s\S]*?<\/details>/)[0];
      return route.fulfill({contentType:"text/html",body:`<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/styles.css">
        <select id="locale"><option>es</option><option>en</option></select>
        <section id="workspace"><section id="journal">${panel}</section></section>
        <script type="module">
          import {createBudgets} from "/budgets.js";
          const locale=document.getElementById("locale");
          const view=createBudgets(()=>locale.value,()=>null,x=>x,(resource,q)=>"/"+resource+"?"+new URLSearchParams(q));
          locale.onchange=()=>view.render();
          window.openBook=role=>view.open({familyId:"home",id:"one",role,currency:"KWD",name:"Taller Ágil"},"2024-02-29");
          window.openBook("reader");
        </script>`});
    }
    if(url.pathname==="/budgets"){
      const month=url.searchParams.get("month");
      requests.push(req.method()+" "+month);
      if(month==="2024-03") await delayed;
      const row={id:"a",name:"Transporte",revision:1,limitMinor:"8000",spentMinor:"9991",archivedAt:null};
      return route.fulfill({json:{currency:"KWD",month,categories:[
        row,{...row,id:"b",name:"Salud",limitMinor:null,spentMinor:"1024"},
        {...row,id:"c",name:"Ropa",spentMinor:"1000"},
      ]}});
    }
    if(!/^\/[a-z-]+\.(css|js)$/.test(url.pathname))return route.abort();
    return route.fulfill({contentType:url.pathname.endsWith(".js")?"text/javascript":"text/css",body:files(url.pathname)});
  });
  await page.goto("http://127.0.0.1/");
  const panel=page.locator("#budgets"),toggle=panel.locator("summary");
  const button=format=>panel.locator('[data-budget-export="'+format+'"]');
  await toggle.click();
  await button("pdf").waitFor();
  assert.equal(await panel.locator("form").count(),0);
  for(const lang of ["es","en"]){
    await setPreference(page,"#locale",lang);
    for(const format of ["pdf","xlsx"]){
      const control=button(format);
      assert.match(await control.innerText(),lang==="es"?/Descargar/:/Download/);
      const promise=page.waitForEvent("download");
      await control.focus();
      await page.keyboard.press("Enter");
      const file=await promise;
      assert.equal(file.suggestedFilename(),"finansas-budget-2024-02-KWD."+format);
      const bytes=readFileSync(await file.path());
      const text=format==="xlsx"?bytes.toString():[...bytes.toString("latin1").matchAll(/<([0-9a-f]+)> Tj/g)]
        .map(match=>Buffer.from(match[1],"hex").toString("latin1")).join("\n");
      for(const value of ["Taller Ágil","2024-02","KWD","Transporte","Salud","Ropa",lang==="es"?"Sin límite":"No limit",
        ...["1.991","1.024","7.000"].map(n=>lang==="es" && format==="pdf"?n.replace(".",","):n)]) assert.ok(text.includes(value),value);
      await file.delete();
    }
  }
  assert.deepEqual(requests,["GET 2024-02"]);
  for(const [width,height] of [[320,640],[390,844],[780,360],[1024,768],[1440,900]]){
    await page.setViewportSize({width,height});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Overflow "+width);
  }
  await button("pdf").evaluate(el=>{window.previous=el;});
  const month=panel.locator('input[type="month"]');
  await month.evaluate(el=>{el.value="2024-03";el.dispatchEvent(new Event("input"));});
  assert.equal(await button("pdf").count(),0);
  await page.evaluate(()=>window.previous.click());
  const started=page.waitForRequest(/month=2024-03/);
  await month.dispatchEvent("change");
  await started;
  await month.fill("2024-04");
  await button("xlsx").waitFor();
  const ignored=page.waitForResponse(/month=2024-03/);
  release();
  await ignored;
  assert.match(await panel.locator(".report-actions").getAttribute("aria-label"),/2024-04/);
  await page.evaluate(()=>window.openBook("owner"));
  await toggle.click();
  await button("pdf").waitFor();
  assert.ok(await panel.locator("form").count()>0);
  await button("pdf").evaluate(el=>{window.previous=el;});
  await page.evaluate(()=>{window.openBook("cashier");window.previous.click();});
  assert.ok(await panel.isHidden());
  assert.equal(await button("pdf").count(),0);
  assert.deepEqual(requests,["GET 2024-02","GET 2024-03","GET 2024-04","GET 2024-02"]);
  assert.equal(downloads.length,4);
  assert.deepEqual(errors,[]);
  console.log("Budget: ES/EN PDF and Excel, keyboard, reader, owner, cashier, no extra reads and delayed response verified.");
}finally{await browser.close();}
