// Run actual journal, cashier and close requests against an in-memory family.
import {createRequire} from "node:module";
import assert from "node:assert/strict";
import {fixture,adapter} from "../tests/planning-fixture.ts";
import {cashActivityRoute} from "../src/cash-activity.ts";
import {cashClosuresRoute} from "../src/cash-closures.ts";
import {journalRoute} from "../src/journal-routes.ts";
const {chromium}=createRequire(import.meta.url)("playwright-core");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??"/usr/bin/chromium"});
const {sql}=await fixture();
try {
  sql.exec(`UPDATE ledger_accounts SET name='Caja 1 · Medicina general' WHERE id='cash';
    INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES ('home','one','visit','Consulta','income');
    INSERT INTO cashier_grants VALUES ('g','home','one','c','a',1,NULL);
    INSERT INTO cashier_accounts VALUES ('g','home','one','cash'),('g','home','one','visit'),('g','home','one','expense');`);
  const db=adapter(sql),errors=[],origin="http://127.0.0.1";
  const page=await browser.newPage({locale:"es-EC",viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:"reduce"});
  page.setDefaultTimeout(6000);
  page.on("pageerror",err=>errors.push(err.stack));
  await page.route("**/*",async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    if(url.origin!==origin)return route.abort();
    if(path==="/app.js")return route.fulfill({contentType:"text/javascript",body:`
      import {createJournal} from "./journal.js";
      import {createHelp} from "./help.js";
      import {fieldHelp} from "./field-help.js";
      const locale=()=>"es";
      document.body.classList.add("signed-in");
      document.getElementById("workspace").hidden=false;
      const journal=createJournal(locale),help=createHelp(locale);
      fieldHelp(locale);
      const book={familyId:"home",id:"one",role:"cashier",name:"Proyecto de ejemplo",kind:"project",currency:"USD",timeZone:"UTC"};
      help.open(book);
      window.started=journal.open(book);
    `});
    if(!path.startsWith("/api/"))return /^\/[a-z0-9.-]*$/.test(path)?
      route.fulfill({path:new URL("../public"+(path==="/"?"/index.html":path),import.meta.url).pathname}):route.abort();
    const input=new Request(req.url(),{method:req.method(),headers:{...req.headers(),cookie:"__Host-finansas_session="+"c".repeat(64)},
      body:req.postData()??undefined});
    for(const handler of [journalRoute,cashActivityRoute,cashClosuresRoute]){
      const res=await handler(input,db,new Headers());
      if(!res)continue;
      if(!res.ok && res.status!==404)errors.push(path+" "+res.status);
      return route.fulfill({status:res.status,json:await res.json()});
    }
    return route.fulfill({json:{}});
  });
  await page.goto(origin);
  await page.evaluate(()=>window.started);
  const shot=async(name,selector)=>{
    if(!process.env.GUIDE_SHOTS)return;
    await page.locator(selector).first().evaluate(el=>el.scrollIntoView({block:"start",behavior:"instant"}));
    await page.waitForTimeout(180);
    await page.screenshot({path:process.env.GUIDE_SHOTS+"/turno-"+name+".png"});
  };
  const by=name=>page.locator("#entry [name="+name+"]");
  await page.locator("#entry [name=attendanceRecord]").check();
  await by("amount").fill("30");
  await shot("inicio","#entry");
  await page.click("#change-credit summary");
  await by("changeMode").selectOption("hold");
  await by("tender").fill("40");
  await by("changeRef").fill("VALE-042");
  await shot("saldo","#change-credit");
  await page.click("#change-credit [name=tender] + .field-hint");
  assert.match(await page.innerText("#field-description"),/efectivo recibido/);
  await shot("ayuda","#change-credit");
  await page.click("#field-explanation button");
  await page.click("#entry-button");
  await page.waitForFunction(()=>document.getElementById("entry-status").textContent.includes("guardado"));
  await page.click("[data-cash-action=free]");
  const card=page.locator("#free-visit");
  await card.locator("[name=visitReason]").selectOption("family");
  await card.locator("[name=visitRef]").fill("AUT-24");
  await card.locator("[name=visitNote]").fill("Cortesía autorizada");
  await shot("cortesia","#free-visit");
  for(const width of [320,390,910]){
    await page.setViewportSize({width,height:844});
    assert.ok(await card.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  }
  await page.setViewportSize({width:390,height:844});
  await card.getByRole("button",{name:"Guardar atención sin cobro"}).click();
  await card.locator("section").waitFor();
  const notice=page.locator(".save-feedback");
  assert.match(await notice.innerText(),/¡Atención registrada![\s\S]*Sin cobro · 0,00\sUSD/);
  assert.doesNotMatch(await notice.innerText(),/AUT-24|Cortesía autorizada/);
  await notice.getByRole("button",{name:"Cerrar aviso"}).click();
  await card.locator(":scope > summary").click();
  await page.click("#owed-change summary");
  const ticket=page.locator("#owed-change section");
  await ticket.waitFor();
  await ticket.locator("input").fill("4");
  await shot("devolver","#owed-change");
  page.once("dialog",dialog=>dialog.accept());
  await ticket.locator("button").click();
  await ticket.locator("strong").filter({hasText:/6,00/}).waitFor();
  await by("attendanceRecord").check();
  await by("amount").fill("20");
  await page.click("#change-credit summary");
  await by("changeMode").selectOption("apply");
  await by("tender").fill("6");
  await by("changeRef").fill("VALE-042");
  await shot("aplicar","#change-credit");
  await page.click("#entry-button");
  await page.waitForFunction(()=>!document.querySelector("#entry [name=amount]").value);
  assert.equal(sql.prepare("SELECT SUM(delta_minor) balance FROM change_events").get().balance,0);
  assert.equal(sql.prepare("SELECT SUM(signed_minor) total FROM cash_lines_v2").get().total,5000);
  assert.equal(sql.prepare("SELECT count(*) n FROM free_visits").get().n,1);
  await page.click("[data-cash-action=close]");
  await page.fill("#closure-form [name=opening]","0");
  await page.fill("#closure-form [name=counted]","50");
  await page.click("#closure-button");
  await page.waitForFunction(()=>document.querySelector("#closure-receipt")?.textContent.includes("50"));
  await shot("cierre","#closure-receipt");
  assert.equal(sql.prepare("SELECT cash_net_minor n FROM cash_account_closures").get().n,5000);
  assert.deepEqual(errors,[]);
  console.log("Mobile first shift · 30 + 10 held − 4 refund + 20 − 6 credit + family waiver = 50 cash, 50 income.");
}finally{sql.close();await browser.close()}
