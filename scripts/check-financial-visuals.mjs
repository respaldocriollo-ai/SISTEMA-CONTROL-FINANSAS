import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
const {chromium}=createRequire(import.meta.url)("playwright-core");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??"/usr/bin/chromium"});
try {
  const page=await browser.newPage({viewport:{width:1100,height:960},reducedMotion:"reduce"});
  page.setDefaultTimeout(8000);
  const errors=[];
  page.on("pageerror",err=>errors.push(err.message));
  await page.route("**/*",route=>{
    const url=new URL(route.request().url());
    if(url.origin!=="http://127.0.0.1") return route.abort();
    const path=url.pathname;
    if(path==="/app.js") return route.fulfill({contentType:"text/javascript",body:`
      import {renderCategoryCharts} from "./category-charts.js";
      import {renderTrend} from "./calendar-trend.js";

      const get=id=>document.getElementById(id);
      document.body.classList.add("signed-in");
      const host=document.querySelector("main");
      const charts=get("category-charts"),trend=document.createElement("section");
      trend.id="calendar-trend";
      host.replaceChildren(charts,trend);
      const dates=Array.from({length:12},(_,i)=>"2026-01-"+String(i+1).padStart(2,"0"));
      const transactions=[];
      const days=dates.map((effectiveDate,i)=>{
        const income=i===0?160000:i===5?54000:i===9?71000:0;
        if(income) transactions.push({effectiveDate,kind:"income",categoryName:i===0?"Salario":i===5?"Ventas":"Servicios",signedMinor:String(income)});
        let expense=0;
        for(let j=0;j<i%5+1;j++){
          const amountMinor=String((i*731+j*523)%5300+500);
          expense+=Number(amountMinor);
          transactions.push({effectiveDate,kind:"expense",categoryName:["Alimentación","Transporte","Educación","Hogar"][(i+j)%4],amountMinor,signedMinor:amountMinor});
        }
        return {date:effectiveDate,incomeMinor:String(income),expenseMinor:String(expense)};
      });
      const money=(n,lang)=>new Intl.NumberFormat(lang,{style:"currency",currency:"USD",currencyDisplay:"code"}).format(Number(n)/100);
      window.draw=(lang="es",clear=false)=>{
        const report=clear?null:{from:dates[0],to:dates.at(-1),currency:"USD",transactions,incomeMinor:"285000",expenseMinor:String(days.reduce((s,d)=>s+Number(d.expenseMinor),0))};
        renderCategoryCharts(charts,report,lang,n=>money(n,lang));

        renderTrend(trend,{days,currency:"USD",month:"2026-01"},{currency:"USD",role:clear?"cashier":"reader"},dates,dates.at(-1),lang,money);
      };
      window.draw();
    `});
    const name=path==="/"?"/index.html":path;
    const type={html:"text/html",css:"text/css",js:"text/javascript"}[name.split(".").pop()];
    if(!type||!/^\/[a-z-]+\.(html|js|css)$/.test(name))return route.abort();
    return route.fulfill({contentType:type,body:readFileSync(new URL("../public"+name,import.meta.url))});
  });
  await page.goto("http://127.0.0.1/");
  await page.locator("#trend-day").waitFor();
  const capture=async(id,file)=>{
    if(process.argv.includes("--capture")) await page.locator(id).screenshot({path:"docs/capturas/"+file+".png"});
  };
  await capture("#calendar-trend","calendar-trend");
  await page.click(".chart-launch");
  assert.equal(await page.locator("#category-charts circle").count(),4);
  await capture(".analysis-view","category-charts");
  assert.equal(await page.locator(".analysis-view").evaluate(el=>el.getAnimations({subtree:true}).length),0);
  await page.locator(".category-group summary").first().press("Enter");
  await page.locator(".category-group li").first().waitFor();
  await page.click('[value="income"]');
  assert.equal(await page.locator("#category-charts circle").count(),3);
  await page.click('[value="frequency"]');
  assert.equal(await page.locator("#spending-pattern circle").count(),12);
  await capture(".analysis-view","spending-pattern");
  await page.locator("#spending-pattern select").selectOption("0");
  assert.match(await page.locator("#spending-pattern output").innerText(),/5,00/);
  await page.keyboard.press("Escape");
  await page.locator("#trend-day").press("Home");
  assert.equal(await page.inputValue("#trend-day"),"1");
  for(const width of [320,390,768,1200]){
    await page.setViewportSize({width,height:820});
    for(const lang of ["es","en"]){
      await page.evaluate(lang=>window.draw(lang),lang);
      await page.click(".chart-launch");
      for(const mode of ["expense","income","frequency"]) {
        await page.click('.analysis-controls [value="'+mode+'"]');
        assert.ok(await page.locator(".analysis-view").evaluate(el=>el.scrollWidth<=el.clientWidth+1),width+" "+mode);
        if(mode==="expense" && width===390 && lang==="es") await capture(".analysis-view","category-mobile");
      }
      await page.click(".chart-close");
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    }
  }
  await page.emulateMedia({reducedMotion:"no-preference"});
  await page.evaluate(()=>window.draw("es"));
  await page.evaluate(()=>{
    document.querySelector(".chart-launch").click();
    const motions=document.querySelector(".analysis-view").getAnimations({subtree:true});
    if(!motions.some(a=>a.effect.target.tagName==="circle"))throw Error("Missing ring animation");
    for(const animation of motions)animation.pause();
  });
  await page.evaluate(()=>window.draw("es",true));
  assert.equal(await page.locator("main svg").count(),0);
  assert.deepEqual(errors,[]);
  console.log("Charts verified at four widths in ES/EN, keyboard, details and scope reset.");
} finally {await browser.close();}
