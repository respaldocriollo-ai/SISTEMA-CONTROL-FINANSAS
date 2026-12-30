// Real app and Worker, synthetic family in memory. No external requests.
import {createRequire} from "node:module";
import assert from "node:assert/strict";
import {fileURLToPath} from "node:url";
import {join} from "node:path";
import worker from "../src/worker.ts";
import {fixture,adapter} from "../tests/planning-fixture.ts";
import {setPreference} from "./preference-control.mjs";
import {visitScreen} from "./visit-screen.mjs";

const {chromium}=createRequire(import.meta.url)("playwright-core");
const root=fileURLToPath(new URL("../public/",import.meta.url));
const {sql,call}=await fixture();
sql.prepare("UPDATE sessions SET expires_at=?").run(Date.now()+300000);
sql.exec(`
UPDATE families SET name='Familia de ejemplo' WHERE id='home';
UPDATE books SET name='Machala · Ejemplo',time_zone='America/Guayaquil' WHERE family_id='home' AND id='one';
UPDATE ledger_accounts SET name='Caja 1 · Medicina general' WHERE id='cash';
INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES ('home','one','visit','Consulta','income'),
 ('home','one','general','Recepción general','cash'),('home','one','second','Caja 2 · Obstetricia','cash');
UPDATE ledger_accounts SET name='Limpieza' WHERE id='expense';
UPDATE users SET username='Recepcion' WHERE id='c';
INSERT INTO books(family_id,id,kind,name,currency,time_zone) VALUES ('home','family','household','Hogar · Ejemplo','USD','UTC');
INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES ('home','family','bank','Arca','cash'),
 ('home','family','shopping','Supermercado','expense');
INSERT INTO cashier_grants VALUES ('g','home','one','c','a',1,NULL);
INSERT INTO cashier_accounts VALUES ('g','home','one','cash'),('g','home','one','visit'),('g','home','one','expense'),
 ('g','home','one','general'),('g','home','one','second');`);
const note="Compra de víveres para el fin de semana";
const household={currency:"USD",kind:"expense",amountMinor:"4500",effectiveDate:new Date().toISOString().slice(0,10),
  cashAccountId:"bank",categoryAccountId:"shopping",note,
  payments:[{method:"cash",accountId:"bank",amountMinor:"1500"},{method:"transfer",accountId:"bank",amountMinor:"3000"}]};
for(const [key,value] of [["house",note],["again","Gastos de alimentación"],["safe","Compra de productos de aseo y artículos para la casa con descuento por la temporada · <b>texto</b> "+"a".repeat(385)]]){
  assert.equal((await call("entries","POST",{...household,note:value},"a",key,"family")).status,201);
}
const db=adapter(sql),origin="http://127.0.0.1:18811",errors=[];
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??"/usr/bin/chromium"});
try{
  async function open(actor){
    const page=await browser.newPage({locale:"es-EC",timezoneId:"America/Guayaquil",viewport:{width:390,height:844},
      isMobile:true,hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block"});
    page.on("pageerror",err=>errors.push(err.message));
    page.setDefaultTimeout(15000);
    await page.route("**/*",async route=>{
      const req=route.request(),url=new URL(req.url()),path=url.pathname;
      if(url.origin!==origin)return route.abort();
      if(!path.startsWith("/api/")){
        if(!/^\/(vendor\/)?[\w.-]*$/.test(path))return route.abort();
        return route.fulfill({path:join(root,path==="/"?"/index.html":path)});
      }
      // The cashier is also owner of a different household with the same local book id.
      if(actor==="c" && url.searchParams.get("familyId")==="home" && /\/(summary|category-templates|entries)$/.test(path) && req.method()==="GET")errors.push(path);
      const request=new Request(req.url(),{method:req.method(),body:req.postData()??undefined,
        headers:{...req.headers(),cookie:"__Host-finansas_session="+actor.repeat(64)}});
      const response=await worker.fetch(request,{DB:db,APP_VERSION:"a".repeat(40),FINANCE_EVENTS_ENABLED:"true"});
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
    });
    await page.goto(origin);
    await page.locator('#books option[value="home:one"]').waitFor({state:"attached"});
    if(await page.inputValue("#books")!=="home:one")await page.selectOption("#books","home:one");
    await page.locator("#daily-home .dh-card").waitFor();
    return page;
  }
  async function shot(page,name){
    if(!process.env.FINANSAS_SCREEN_DIR)return;
    // Wait for the mobile browser's transient tap highlight to fade.
    await page.waitForTimeout(400);
    await page.screenshot({
      path:join(process.env.FINANSAS_SCREEN_DIR,name+".png"),animations:"disabled"
    });
  }
  const owner=await open("a");
  await visitScreen(owner,"reception");
  const config=owner.locator("#drawer-body");
  await config.locator("[name=drawerGeneral]").selectOption("general");
  const boxes=config.locator("[name=drawerAccount]").filter({visible:true});
  await boxes.first().check();
  await boxes.last().check();
  owner.once("dialog",d=>d.accept());
  await config.getByRole("button",{name:"Guardar configuración"}).click();
  await config.locator("[name=drawerCount]").waitFor();

  const page=await open("c");
  const home=page.locator("#daily-home");
  await setPreference(page,"#locale","en");
  await home.getByText("My shift",{exact:true}).waitFor();
  await setPreference(page,"#locale","es");
  await home.getByRole("button",{name:"Abrir caja",exact:true}).click();
  const drawer=page.locator("#drawer-body");
  await drawer.locator("[name=drawerCount]").fill("25");
  await drawer.locator("[name=drawerCount]").blur();
  page.once("dialog",d=>d.accept());
  await drawer.getByRole("button",{name:"Confirmar apertura con 25,00 USD"}).click();
  await drawer.getByText("Caja abierta",{exact:true}).waitFor();
  await page.click("#screen-home");
  await home.getByText("+ Cobrar atención",{exact:true}).click();
  const field=name=>page.locator("#entry [name="+name+"]");
  await field("cash").selectOption("cash");
  assert.ok(await field("attendanceRecord").isChecked());
  await field("category").selectOption("visit");
  await field("amount").fill("30");
  await field("note").fill("Consulta de ejemplo · Turno A-042");
  const cancelled=page.waitForEvent("dialog").then(d=>d.dismiss());
  await Promise.all([cancelled,page.click("#screen-back")]);
  await page.waitForFunction(()=>document.body.dataset.screen==="entry"&&history.state.screen==="entry");
  assert.equal(await field("amount").inputValue(),"30");
  await page.click("#entry-button");
  const receipt=page.locator("#saved-receipt");
  await receipt.getByText(/Atención registrada/).waitFor();
  await receipt.getByText("Ver en la libreta").click();
  await page.locator("#cash-notebook").getByText(/Turno A-042/).waitFor();
  await page.click("#screen-home");
  await home.getByText("− Gasto general",{exact:true}).click();
  assert.equal(await field("cash").inputValue(),"general");
  assert.equal(await field("kind").inputValue(),"expense");
  await field("amount").fill("5");
  await page.click("#entry-button");
  await receipt.getByText(/Egreso registrado/).waitFor();
  await page.click("#screen-home");
  await home.getByText("Limpieza",{exact:true}).waitFor();
  assert.match(await home.innerText(),/1 atención[\s\S]*\$50,00[\s\S]*\$25,00[\s\S]*−\$5,00[\s\S]*\+\$30,00/);
  assert.doesNotMatch(await home.innerText(),/Turno A-042/);
  const visit=home.locator(".dh-movement").filter({hasText:"Consulta"});
  await visit.tap();
  const detail=home.locator(".dh-detail");
  await detail.getByText(/Turno A-042/).waitFor();
  assert.match(await detail.innerText(),/Registrado por[\s\S]*Tú/);
  await home.locator(".dh-journal").evaluate(e=>e.scrollIntoView({block:"center"}));
  await shot(page,"asistente");
  await home.locator(".dh-movement").filter({hasText:"Limpieza"}).tap();
  assert.equal(await detail.count(),1);
  assert.match(await detail.innerText(),/Sin nota registrada/);
  assert.doesNotMatch(await home.innerText(),/Turno A-042/);
  await page.keyboard.press("Escape");
  assert.equal(await detail.count(),0);
  await home.getByRole("button",{name:"Mostrar notas"}).tap();
  await home.locator(".dh-preview").getByText(/Turno A-042/).waitFor();
  await visit.tap();
  await home.getByRole("button",{name:"Ocultar notas"}).tap();
  assert.doesNotMatch(await home.textContent(),/Turno A-042/);
  await visit.focus();
  await page.keyboard.press("Enter");
  await detail.waitFor();
  await page.evaluate(()=>window.dispatchEvent(new Event("pagehide")));
  assert.equal(await detail.count(),0);
  await page.evaluate(()=>window.dispatchEvent(new Event("pageshow")));
  await page.waitForFunction(()=>!document.body.classList.contains("access-covered"));
  await visitScreen(page,"workspace-help");
  await shot(page,"ayuda");
  await page.locator(".guide-choices").getByText("Registrar una atención",{exact:true}).click();
  await page.locator("#guided-tour").waitFor();
  await shot(page,"tutorial");
  await page.locator("#guided-tour .guide-close").click();
  await page.locator(".guide-choices").waitFor();
  await page.locator(".guide-choices").getByText("Ver un cobro y su nota",{exact:true}).click();
  await page.locator("#guided-tour").getByText(/Mostrar notas/).waitFor();
  assert.ok(await home.isVisible());
  assert.doesNotMatch(await home.textContent(),/Turno A-042/);
  await page.locator("#guided-tour .guide-controls button").last().click();
  await page.locator("#cash-notebook").waitFor();
  await page.locator("#guided-tour .guide-close").click();
  await page.fill("#help-search input","efectivo esperado");
  const daily=page.locator('[data-help-topic="daily"]');
  await daily.locator("summary").click();
  await daily.locator("button").last().click();
  await page.locator("#guided-tour").waitFor();
  assert.ok(await home.isVisible());
  await page.close();

  await visitScreen(owner,"workspace-title");
  const report=owner.locator("#daily-home");
  await report.getByText("Limpieza",{exact:true}).waitFor();
  assert.equal(await report.locator(".dh-balance strong").innerText(),"$25,00");
  const ownerVisit=report.locator(".dh-movement").filter({hasText:"Consulta"});
  assert.doesNotMatch(await report.textContent(),/Turno A-042/);
  await ownerVisit.tap();
  await ownerVisit.getByText("Cerrar detalle").waitFor();
  await report.locator(".dh-detail").getByText("Recepcion",{exact:true}).waitFor();
  await report.locator(".dh-journal").evaluate(e=>e.scrollIntoView({block:"center"}));
  await shot(owner,"principal");
  await owner.setViewportSize({width:1440,height:940});
  await shot(owner,"escritorio");
  await report.getByText("Ver todos ›",{exact:true}).click();
  await owner.locator("#entries").getByText(/Turno A-042/).first().waitFor();
  const query=owner.locator("#journal-query");
  await query.fill("A-042 consulta");
  assert.equal(await owner.locator("#entries li:visible").count(),1);
  await query.fill("sin coincidencias");
  assert.equal(await owner.locator("#entries li:visible").count(),0);
  await owner.click("#journal-clear");
  assert.equal(await owner.locator("#entries li:visible").count(),2);
  await visitScreen(owner,"workspace-title");
  await owner.setViewportSize({width:390,height:844});
  const ids=await owner.locator("#navigation [data-target]:not([hidden])").evaluateAll(all=>all.map(a=>a.dataset.target));
  assert.ok(ids.includes("entry")&&ids.includes("workspace-help")&&ids.includes("catalog-panel"));
  for(const id of ids){
    await visitScreen(owner,id);
    const state=await owner.evaluate(()=>{
      window.scrollTo(0,document.body.scrollHeight);
      const visible=[...document.querySelectorAll("[data-route]")].filter(el=>el.getClientRects().length);
      return {routes:[...new Set(visible.map(el=>el.dataset.route))],overflow:document.documentElement.scrollWidth-innerWidth};
    });
    assert.deepEqual(state.routes,id==="catalog-panel"?["manage-panel",id]:[id],id);
    assert.ok(state.overflow<=1,id);
  }
  await visitScreen(owner,"workspace-title");
  await owner.selectOption("#books","home:family");
  const familyRows=report.locator(".dh-movement");
  await familyRows.first().getByText("Supermercado",{exact:true}).waitFor();
  assert.equal(await familyRows.count(),3);
  assert.doesNotMatch(await report.textContent(),/Turno A-042|víveres/);
  await report.locator(".dh-toggle").click();
  assert.equal(await report.locator(".dh-preview").count(),3);
  await familyRows.filter({hasText:note}).click();
  const split=report.locator(".dh-detail");
  assert.match(await split.innerText(),/Efectivo[\s\S]*15,00[\s\S]*Transferencia[\s\S]*30,00/);
  await familyRows.filter({hasText:"<b>texto"}).click();
  assert.equal(await report.locator(".dh-memo b").count(),0);
  assert.match(await report.locator(".dh-memo").innerText(),/a{385}/);
  await owner.setViewportSize({width:320,height:660});
  assert.ok(await owner.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await report.locator(".dh-toggle").click();
  await setPreference(owner,"#locale","en");
  await report.getByRole("button",{name:"Show notes"}).click();
  await familyRows.filter({hasText:note}).click();
  await split.getByText("Recorded by",{exact:true}).waitFor();
  await setPreference(owner,"#locale","es");
  await report.getByText("Ver todos ›",{exact:true}).click();
  await query.fill("arca viveres");
  assert.equal(await owner.locator("#entries li:visible").count(),1);
  await owner.locator("#entries li:visible").getByText(/víveres/).waitFor();
  await shot(owner,"buscar");
  await visitScreen(owner,"workspace-title");
  assert.equal(await query.inputValue(),"");
  await owner.setViewportSize({width:390,height:844});
  await report.locator(".dh-toggle").click();
  await report.locator(".dh-journal").evaluate(e=>e.scrollIntoView({block:"start"}));
  await shot(owner,"familia");
  await owner.selectOption("#books","home:one");
  await ownerVisit.waitFor();
  assert.doesNotMatch(await report.textContent(),/Turno A-042|víveres/);
  assert.deepEqual(errors,[]);
  console.log("OK · apertura compartida, dos perfiles, registro, ayuda y "+ids.length+" destinos aislados");
}finally{await browser.close();sql.close();}
