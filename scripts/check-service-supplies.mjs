// Real app and Worker, synthetic family in memory. No external requests.
import {createRequire} from "node:module";
import assert from "node:assert/strict";
import {fileURLToPath} from "node:url";
import {join} from "node:path";
import worker from "../src/worker.ts";
import {fixture,adapter} from "../tests/planning-fixture.ts";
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
UPDATE ledger_accounts SET name='Materiales' WHERE id='expense';
UPDATE users SET username='Recepcion' WHERE id='c';
INSERT INTO books(family_id,id,kind,name,currency,time_zone) VALUES ('home','family','household','Hogar · Ejemplo','USD','UTC');
INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES ('home','family','bank','Arca','cash'),
 ('home','family','shopping','Supermercado','expense');
INSERT INTO cashier_grants VALUES ('g','home','one','c','a',1,NULL);
INSERT INTO cashier_accounts VALUES ('g','home','one','cash'),('g','home','one','visit'),('g','home','one','expense'),
 ('g','home','one','general'),('g','home','one','second');`);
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
  const dir=process.env.FINANSAS_SCREEN_DIR;
  async function shot(page,target,name){
    await target.waitFor();
    for(const width of [320,390,910,390]){
      await page.setViewportSize({width,height:844});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+" overflow "+width);
    }
    if(!dir)return;
    await target.evaluate(el=>{el.scrollIntoView({block:"start",behavior:"instant"});window.scrollBy(0,-68);});
    await page.waitForTimeout(300);
    await page.screenshot({path:join(dir,name+".png"),animations:"disabled"});
  }
  sql.exec(`UPDATE ledger_accounts SET name='Colocación de dispositivo' WHERE id='visit';
    INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES ('home','one','payout','Honorarios','expense');`);
  const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Guayaquil"}).format(new Date());
  const yesterday=new Date(Date.parse(today)-86400000).toISOString().slice(0,10);
  const path="fees?cashId=second&month="+yesterday.slice(0,7);
  const terms={payment:"payout",currency:"USD",revision:0,rules:[{income:"visit",bps:5000,costs:[]}]};
  assert.equal((await call(path,"POST",terms)).status,201);
  const {body:{id}}=await call("inventory","POST",{name:"T de cobre",sku:"T-380",unit:"ud",minimumMilli:"3000"});
  assert.equal((await call("entries","POST",{kind:"expense",cashAccountId:"general",categoryAccountId:"expense",
    currency:"USD",amountMinor:"5000",effectiveDate:today,purchaseItemId:id,purchaseQuantity:"4"},"a","purchase")).status,201);
  assert.equal((await call("entries","POST",{kind:"income",cashAccountId:"second",categoryAccountId:"visit",
    currency:"USD",amountMinor:"5000",effectiveDate:yesterday,lateReason:"Campaña",
    payments:[{accountId:"second",method:"transfer",amountMinor:"5000"}],attendanceRecord:true},"a","previous")).status,201);
  const manager=await open("a");
  manager.on("dialog",d=>d.accept());
  const fees=await visitScreen(manager,"fees");
  await fees.locator(".fee-inventory-link").click();
  const stock=manager.locator("#inventory .service-cost");
  await stock.locator("summary").click();
  await stock.locator("[name=servicePrice]").fill("12,50");
  await shot(manager,manager.locator("#inventory .inventory-cards article").first(),"01-costo");
  await stock.getByText("Habilitar en caja").click();
  await stock.locator("summary").filter({hasText:"12.50 USD"}).waitFor();
  const cashier=await open("c"),form=await visitScreen(cashier,"entry");
  await form.locator("[name=cash]").selectOption("second");
  await form.locator("[name=attendanceRecord]").check();
  await form.locator("[name=category]").selectOption("visit");
  await form.locator("[name=amount]").fill("35");
  const picker=form.locator("#visit-supplies");
  await picker.locator("summary").click();
  const pick=picker.getByRole("button",{name:/T-380/});
  await pick.waitFor();
  assert.doesNotMatch(await picker.innerText(),/12[.,]50/);
  await pick.click();
  await shot(cashier,picker,"02-atencion");
  await form.locator("#entry-button").click();
  await cashier.getByText("¡Atención registrada!",{exact:true}).first().waitFor();
  assert.equal(await picker.locator("article").count(),0);
  assert.equal((await call("inventory")).body.items[0].stockMilli,"3000");
  await visitScreen(manager,"fees");
  await fees.locator("select").first().selectOption("second");
  const press=name=>fees.getByRole("button",{name,exact:true}).click();
  await press("Consultar");
  const panel=fees.locator("#fee-settle");
  await panel.locator(":scope > summary").click();
  await panel.locator("[name=from]").fill(yesterday);
  await press("Revisar período");
  await panel.locator('[data-day="'+yesterday+'"]').waitFor();
  if(yesterday.slice(0,7)!==today.slice(0,7))await press("Mes siguiente con cobros");
  const day=panel.locator('[data-day="'+today+'"]');
  await day.click();
  assert.equal(await panel.locator(".fee-visit:visible").count(),1);
  assert.match(await panel.innerText(),/1 de otros días/);
  await press("Liquidar solo este día");
  await shot(manager,panel.locator(".fee-calendar"),"03-calendario");
  await panel.locator(".fee-visit:visible").getByText("Revisar y ajustar",{exact:true}).click();
  const apply=panel.locator("[name=applyMaterial]");
  assert.ok(await apply.isChecked());
  const preview=panel.locator(".fee-preview");
  assert.match(await preview.innerText(),/11.25 USD/);
  await apply.uncheck();
  assert.match(await preview.innerText(),/17.50 USD/);
  await apply.check();
  await shot(manager,panel.locator(".fee-visit:visible"),"04-revision");
  await panel.getByText("Costos comunes del período",{exact:true}).click();
  await press("Añadir costo común");
  await panel.locator('[data-help-key=sharedLabel]').fill("Guantes");
  await panel.locator('[data-help-key=sharedAmount]').fill("1,50");
  assert.match(await preview.innerText(),/10.50 USD/);
  await panel.getByText("Ver insumos por modelo",{exact:true}).click();
  assert.match(await panel.locator(".fee-materials").innerText(),/1 × 12.50 USD/);
  await shot(manager,preview,"05-resumen");
  await press("Guardar borrador");
  await panel.getByText("Guardado · Borrador",{exact:false}).waitFor();
  await panel.locator("summary").filter({hasText:"Borrador"}).first().click();
  await press("Retomar selección");
  await panel.getByText("Solo se recuperan",{exact:false}).waitFor();
  assert.match(await preview.innerText(),/10.50 USD/);
  await press("Aprobar liquidación");
  await panel.getByText("Guardado · Aprobada",{exact:false}).waitFor();
  assert.equal(await panel.locator(".fee-visit").count(),1);
  assert.match(await panel.locator(".fee-visit").innerText(),/50.00 USD/);
  await panel.locator("summary").filter({hasText:"Aprobada"}).first().click();
  for(const [format,name] of [["pdf","PDF"],["xlsx","Excel"]]){
    const [download]=await Promise.all([manager.waitForEvent("download"),press("Descargar "+name)]);
    assert.equal(await download.failure(),null);
    if(dir)await download.saveAs(join(dir,"liquidacion."+format));
  }
  const gloves=(await call("inventory","POST",{name:"Guantes",sku:"GU-M",unit:"cajas",minimumMilli:"3000"},"a","gloves")).body;
  for(const [idx,[kind,quantityMilli,ago]] of [["in","15000",29],["out","6000",20],["out","6000",4]].entries()){
    const effectiveDate=new Date(Date.parse(today)-ago*86400000).toISOString().slice(0,10);
    assert.equal((await call("inventory/"+gloves.id+"/movements","POST",{
      kind,quantityMilli,effectiveDate,revision:idx+1,reason:"Control"
    },"a","gloves-"+idx)).status,201);
  }
  assert.ok(await cashier.locator("#stock-alert").isHidden());
  const screen=await open("a");
  const alert=screen.locator("#stock-alert");
  await alert.getByText("3 cajas").waitFor();
  await shot(screen,alert,"06-aviso");
  await alert.getByRole("button").click();
  const list=screen.locator("#inventory .restock-list");
  await list.getByText(/Agotamiento estimado/).waitFor();
  assert.match(await list.innerText(),/Sin fecha fiable/);
  assert.ok(await alert.isHidden());
  await shot(screen,list,"07-reposicion");
  await visitScreen(screen,"workspace-title");
  await screen.selectOption("#books","home:two");
  await screen.locator("#stock-alert").waitFor({state:"hidden"});
  const report=await visitScreen(cashier,"cash-cut");
  await report.locator('[name="account"]').selectOption("second");
  await report.locator("button[data-cut=view]").click();
  await report.locator("#cash-cut-downloads").waitFor();
  await visitScreen(cashier,"entry");
  await form.locator("[name=cash]").selectOption("second");
  await cashier.locator("[data-cash-action=free]").click();
  const free=cashier.locator("#free-visit"),supplies=free.locator("#free-supplies");
  await free.locator("[name=visitReason]").selectOption("control");
  await supplies.locator("summary").click();
  await supplies.getByRole("button",{name:/T-380/}).click();
  await supplies.locator("[data-help-key=supplyQty]").fill("1");
  assert.doesNotMatch(await supplies.innerText(),/12[.,]50/);
  await shot(cashier,supplies,"08-sin-cobro");
  const count=()=>sql.prepare("SELECT COUNT(*) n FROM journal_entries").get().n;
  const before=count();
  await free.getByRole("button",{name:"Guardar atención sin cobro"}).click();
  await free.getByText(/Sin cobro registrados · 1/).waitFor();
  assert.equal(count(),before);
  assert.equal(sql.prepare("SELECT stock_milli FROM inventory_items WHERE id=?").get(id).stock_milli,2000);
  assert.equal(await supplies.locator("article").count(),0);
  await visitScreen(cashier,"cash-cut");
  assert.ok(await report.locator("#cash-cut-downloads").isHidden());
  assert.match(await report.locator("#cash-cut-status").innerText(),/Vuelve a consultar/);
  await report.locator("button[data-cut=view]").click();
  await report.locator("#cash-cut-downloads").waitFor();
  assert.match(await report.locator("#cash-cut-attendances").innerText(),/Control incluido/);
  // The guide goes to the cashier's existing form. Opening it never saves a visit.
  await visitScreen(cashier,"workspace-help");
  await cashier.fill("#help-search input","insumos");
  await cashier.locator('[data-journey="freeSupplies"]').click();
  const tour=cashier.locator("#guided-tour");
  for(let step=0;step<2;step++)await tour.locator(".guide-controls button").last().click();
  await tour.locator(".guide-jump").click();
  assert.ok(await supplies.locator('input[type="search"]').evaluate(el=>el===document.activeElement));
  await shot(cashier,tour,"10-guia");
  await tour.locator(".guide-close").click();
  assert.equal(sql.prepare("SELECT COUNT(*) n FROM free_visits").get().n,1);
  // A single-use prepaid ticket has a separate form and must not debit the drawer again.
  const sale=await call("entries","POST",{kind:"income",cashAccountId:"second",categoryAccountId:"visit",
    currency:"USD",amountMinor:"3500",effectiveDate:today,attendanceRecord:true,
    payments:[{accountId:"second",method:"cash",amountMinor:"3500"}]},"c","prepaid-demo");
  const delayed=await call("cash-activity?mode=adjustments&accountId=second&date="+today,"POST",{
    entryId:sale.body.entry.id,operation:"defer",billed:true,reason:"Pendiente",scheduled:today,label:"Ejemplo 04"},"c","demo-ticket");
  assert.equal(delayed.status,201);
  // A payment in progress belongs to a different visit. A ticket redemption
  // must refresh the lists without clearing any part of this draft.
  await visitScreen(cashier,"entry");
  await form.locator("[name=cash]").selectOption("second");
  await form.locator("[name=attendanceRecord]").check();
  await form.locator("[name=category]").selectOption("visit");
  await form.locator("[name=amount]").fill("35");
  await picker.locator("summary").click();
  await pick.click();
  assert.equal(await picker.locator("article").count(),1);
  cashier.once("dialog",d=>d.accept());
  await visitScreen(cashier,"cash-activity");
  const tickets=cashier.locator("#visit-tickets");
  await tickets.locator(":scope > summary").click();
  await tickets.locator("summary").filter({hasText:"Ejemplo 04"}).click();
  await tickets.getByText("Usar este código",{exact:true}).click();
  const redeem=cashier.locator("#redeem-supplies");
  await redeem.locator("summary").click();
  await redeem.getByRole("button",{name:/T-380/}).click();
  cashier.once("dialog",d=>d.accept());
  await cashier.getByRole("button",{name:"Registrar atención sin volver a cobrar"}).click();
  await cashier.locator("#visit-adjustments").getByText(/Atención registrada. Cobro de hoy/).waitFor();
  assert.equal(count(),before+1);
  assert.equal(sql.prepare("SELECT stock_milli FROM inventory_items WHERE id=?").get(id).stock_milli,1000);
  await visitScreen(cashier,"entry");
  assert.equal(await form.locator("[name=amount]").inputValue(),"35");
  assert.equal(await picker.locator("article").count(),1,"A different visit must not clear the draft supplies");
  // Opening the same inventory again after a free visit must show the new balance.
  const products=await visitScreen(manager,"inventory");
  const item=products.locator(".inventory-cards article").filter({hasText:"T-380"});
  await products.locator(".inventory-search button").last().click();
  await item.getByText("Existencias · 1 ud",{exact:true}).waitFor();
  await visitScreen(manager,"cash-activity");
  const control=manager.locator("#free-visit");
  await control.locator(":scope > summary").click();
  await control.locator("[name=account]").selectOption("second");
  await control.locator("[name=visitReason]").selectOption("control");
  await control.locator("#free-supplies summary").click();
  await control.getByRole("button",{name:/T-380/}).click();
  await control.getByRole("button",{name:"Guardar atención sin cobro"}).click();
  await control.getByText("Guardado.",{exact:true}).waitFor();
  await visitScreen(manager,"inventory");
  await item.getByText("Existencias · 0 ud",{exact:true}).waitFor();
  assert.equal(count(),before+1);
  assert.deepEqual(errors,[]);
  console.log("Receipt, cashier picker, price isolation, calendar, adjustments, shared costs, draft, documents, low stock alerts and project isolation OK.");
}finally{
  await browser.close();sql.close();
}
