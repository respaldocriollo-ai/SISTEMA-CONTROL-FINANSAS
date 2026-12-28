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
  const requests=[],errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.route("**/*",async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin!=="http://127.0.0.1")return route.abort();
    if(url.pathname==="/"){
      const panel=files("/index.html").toString().match(/<details id="budgets"[\s\S]*?<\/details>/)[0];
      return route.fulfill({contentType:"text/html",body:`<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/budgets.css">
        <select id="locale"><option>es</option><option>en</option></select>
        <main><section id="workspace"><section id="journal">${panel}</section></section></main>
        <script type="module">
          import {formatAmount} from "/journal.js";
          import {createBudgets} from "/budgets.js";
          const locale=document.getElementById("locale");
          const view=createBudgets(()=>locale.value,()=> "1000",formatAmount,(resource,q)=>"/"+resource+"?"+new URLSearchParams(q));
          locale.onchange=()=>view.render();
          window.openBook=role=>view.open({familyId:"home",id:"one",role,currency:"KWD",name:"Taller Ágil"},"2024-02-29");
          window.openBook("owner");
        </script>`});
    }
    if(url.pathname==="/budgets" && req.method()==="POST"){
      requests.push(req.method());
      return route.fulfill({json:{revision:2}});
    }
    if(url.pathname==="/budgets"){
      const month=url.searchParams.get("month");
      requests.push(req.method()+" "+month);
      const row={id:"a",name:"Transporte",revision:1,limitMinor:"8000",spentMinor:"999999999999999",archivedAt:null};
      return route.fulfill({json:{currency:"KWD",month,categories:[
        row,{...row,id:"b",name:"Salud",limitMinor:null,spentMinor:"1024"},
        {...row,id:"c",name:"T".repeat(100),spentMinor:"-1000"},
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
  const card=panel.locator(".budget-items article").first();
  const input=card.locator("input");
  const nextInput=panel.locator(".budget-items article").nth(1).locator("input");
  const draft=panel.locator("#budget-drafts");
  await input.fill("7.500");
  await nextInput.fill("4.123");
  assert.match(await draft.innerText(),/sin guardar/);
  await setPreference(page,"#locale","en");
  assert.equal(await input.inputValue(),"7.500");
  assert.match(await draft.innerText(),/unsaved/);
  assert.equal(await button("xlsx").getAttribute("aria-describedby"),"budget-drafts");
  assert.ok(await card.getByRole("button",{name:"Save · Transporte"}).isVisible());
  await input.press("Enter");
  await panel.getByText("Budget updated.").waitFor();
  assert.equal(await input.inputValue(),"");
  assert.ok(await card.locator("h4").evaluate(el=>document.activeElement===el));
  assert.equal(await nextInput.inputValue(),"4.123");
  await nextInput.fill("");
  assert.equal(await draft.textContent(),"");
  assert.equal(await button("xlsx").getAttribute("aria-describedby"),null);
  assert.deepEqual(requests,["GET 2024-02","POST","GET 2024-02"]);
  for(const language of ["es","en"]){
    await setPreference(page,"#locale",language);
    for(const [width,height] of [[320,640],[390,844],[780,360],[1024,768],[1440,900]]){
      await page.setViewportSize({width,height});
      for(const size of ["normal","large","larger"]){
        await page.evaluate(choice=>document.documentElement.dataset.textSize=choice,size);
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0,language+" "+size+" "+width);
        assert.ok(await panel.locator("input[type=month]").evaluate(el=>el.offsetWidth>=214));
        assert.ok(await panel.locator(".totals p").evaluateAll(cards=>cards.every(card=>card.scrollWidth<=card.clientWidth+1)));
      }
    }
  }
  await input.fill("6.251");
  await panel.locator("input[type=month]").fill("2024-03");
  await button("pdf").waitFor();
  assert.equal(await input.inputValue(),"");
  await input.fill("8.367");
  await page.evaluate(()=>window.openBook("owner"));
  await toggle.click();
  await button("pdf").waitFor();
  assert.equal(await input.inputValue(),"");
  assert.deepEqual(errors,[]);
  console.log("Monthly budget verified at 320–1440 px in ES/EN: localized month, long totals, keyboard, unsaved limits and scope changes.");
}finally{await browser.close();}
