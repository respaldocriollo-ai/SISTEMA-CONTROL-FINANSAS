import {feesRoute} from "../src/professional-fees.ts";
import {receptionRoute} from "../src/reception.ts";
// Run actual journal, cashier and close requests against an in-memory family.
import {createRequire} from "node:module";
import assert from "node:assert/strict";
import {fixture,adapter} from "../tests/planning-fixture.ts";
import {cashActivityRoute} from "../src/cash-activity.ts";
import {cashClosuresRoute} from "../src/cash-closures.ts";
import {journalRoute} from "../src/journal-routes.ts";
const {chromium}=createRequire(import.meta.url)("playwright-core");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??"/usr/bin/chromium"});
const {sql,call}=await fixture();
let acting='a';
try {
  // Allow both mobile views to stay signed in on a slower CI device.
  sql.prepare("UPDATE sessions SET expires_at=?").run(Date.now()+300000);
  sql.exec(`UPDATE ledger_accounts SET name='Caja 1 · Medicina general' WHERE id='cash';
    INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES ('home','one','visit','Consulta','income');
    INSERT INTO cashier_grants VALUES ('g','home','one','c','a',1,NULL);
    INSERT INTO cashier_accounts VALUES ('g','home','one','cash'),('g','home','one','visit'),('g','home','one','expense');`);
  sql.exec(`INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
    ('home','one','general','Recepción general','cash'),('home','one','second','Caja 2 · Obstetricia','cash');
    UPDATE ledger_accounts SET name='Limpieza' WHERE id='expense';
    INSERT INTO cashier_accounts VALUES('g','home','one','general'),('g','home','one','second');`);
  sql.exec("INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES ('home','one','payment','Honorarios','expense')");
  const today=new Date().toISOString().slice(0,10);
  const sale=await call("entries","POST",{kind:"income",cashAccountId:"cash",categoryAccountId:"visit",amountMinor:"6000",
    effectiveDate:today,currency:"USD",attendanceRecord:true,payments:[{method:"cash",accountId:"cash",amountMinor:"6000"}]},"a","receipt1");
  assert.equal(sale.status,201);
  sql.exec("INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES ('home','one','lab','Laboratorio','income')");
  const lab=await call("entries","POST",{kind:"income",cashAccountId:"second",categoryAccountId:"lab",amountMinor:"3000",
    effectiveDate:today,currency:"USD"},"a","receipt2");
  assert.equal(lab.status,201);
  const db=adapter(sql),errors=[],origin="http://127.0.0.1";
  const context=await browser.newContext({locale:"es-EC",viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:"reduce"});
  const page=await context.newPage();
  page.setDefaultTimeout(12000);
  page.on("pageerror",err=>console.error(err.stack) || errors.push(err.stack));
  let manager;
  await page.context().route("**/*",async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    if(url.origin!==origin)return route.abort();
    const session=req.frame().page()===manager?"a":acting;
    if(path==="/app.js")return route.fulfill({contentType:"text/javascript",body:`
      import {createJournal} from "./journal.js";
      import {createHelp} from "./help.js";
      import {fieldHelp} from "./field-help.js";
      const locale=()=>"es";
      document.body.classList.add("signed-in");
      document.getElementById("workspace").hidden=false;
      const journal=createJournal(locale),help=createHelp(locale);
      fieldHelp(locale);
      const book={familyId:"home",id:"one",role:"${session==="a"?"owner":"cashier"}",name:"Proyecto de ejemplo",kind:"project",currency:"USD",timeZone:"UTC"};
      help.open(book);
      window.started=journal.open(book);
      window.syncDrawer=()=>journal.sync("synthetic-session");
    `});
    if(!path.startsWith("/api/"))return /^\/[a-z0-9.-]*$/.test(path)?
      route.fulfill({path:new URL("../public"+(path==="/"?"/index.html":path),import.meta.url).pathname}):route.abort();
    const input=new Request(req.url(),{method:req.method(),headers:{...req.headers(),cookie:"__Host-finansas_session="+session.repeat(64)},
      body:req.postData()??undefined});
    for(const handler of [feesRoute,journalRoute,receptionRoute,cashActivityRoute,cashClosuresRoute]){
      const res=await handler(input,db,new Headers());
      if(!res)continue;
      if(!res.ok && res.status!==404)errors.push(path+" "+res.status);
      return route.fulfill({status:res.status,json:await res.json()});
    }
    return route.fulfill({json:{imports:[],suppliers:[],transfers:[],reconciliations:[],contracts:[],history:[],items:[]}});
  });
  await page.goto(origin);
  await page.evaluate(()=>window.started);
  const shot=async(name,selector)=>{
    if(!process.env.GUIDE_SHOTS)return;
    await page.locator(selector).first().evaluate(el=>el.scrollIntoView({block:"start",behavior:"instant"}));
    await page.waitForTimeout(180);
    await page.screenshot({path:process.env.GUIDE_SHOTS+"/honorarios-"+name+".png"});
  };
  page.on("dialog",d=>d.accept());
  await page.click("#workspace-help > summary");
  await page.fill("#help-search input","pasteles");
  await page.locator('[data-help-topic="charts"]').waitFor();
  await page.fill("#help-search input","graficas");
  const charts=page.locator('[data-help-topic="charts"]');
  await charts.locator("summary").click();
  await shot("ayuda","#help-search");
  await charts.locator("button").first().click();
  await page.click("#report-run");
  await page.locator(".chart-launch").waitFor();
  await shot("informe","#report-panel");
  await page.locator(".chart-launch").click();
  await page.locator(".analysis-view[open]").waitFor();
  await shot("grafica",".analysis-view[open]");
  await page.locator(".chart-close").click();
  const fees=page.locator("#fees");
  await fees.locator(":scope > summary").click();
  await fees.locator("select").first().selectOption("cash");
  const press=name=>fees.getByRole("button",{name,exact:true}).click();
  await press("Consultar");
  await fees.getByLabel("Gasto de pago de honorarios").first().selectOption("payment");
  await fees.locator("fieldset select").selectOption("visit");
  await fees.getByLabel("%",{exact:true}).fill("50");
  await fees.getByText("Plantilla por atención",{exact:true}).click();
  await press("Añadir costo");
  await fees.locator('[name=deductionLabel]').fill("Materiales e insumos");
  await fees.locator('[name=deductionAmount]').fill("14");
  await fees.getByText("Guardar desde",{exact:false}).click();
  const panel=page.locator("#fee-settle");
  await panel.locator(":scope > summary").click();
  await shot("fechas","#fee-settle");
  await press("Revisar período");
  await panel.getByText("Revisar y ajustar",{exact:true}).click();
  await panel.locator('[name=feeReason]').first().fill("Consulta más procedimiento");
  await panel.locator('[name=feeReason]').first().blur();
  await shot("costos","#fee-settle article details[open]");
  await press("Guardar borrador");
  await panel.getByText("Guardado · Borrador",{exact:false}).waitFor();
  await panel.locator("summary").filter({hasText:"Borrador"}).first().click();
  await press("Retomar selección");
  await panel.getByText("Solo se recuperan",{exact:false}).waitFor();
  await press("Aprobar liquidación");
  await panel.getByText("Guardado · Aprobada",{exact:false}).waitFor();
  assert.match(await panel.innerText(),/Pendiente de pago 23.00 USD/);
  const enter=async(action,value)=>{
    await panel.getByText("Registrar pago o anticipo",{exact:true}).click();
    await panel.locator('[name=feePayment]').selectOption(action);
    await panel.locator('[name=money]').fill(value);
    await panel.locator('[name=method]').selectOption("transfer");
    await panel.locator('[name=feeMemo]').fill("Comprobante de prueba");
    await shot("pago","#fee-settle [name=feePayment]");
    await press("Confirmar entrega");
    await panel.getByText("Guardado · Pago",{exact:false}).waitFor();
  };
  await enter("pay","10");
  await panel.locator("summary").filter({hasText:"Aprobada"}).first().click();
  await panel.getByText("Parcialmente pagada",{exact:false}).waitFor();
  await panel.locator("p").filter({hasText:/Pago · .*Transferencia/}).waitFor();
  await shot("historial","#fee-settle details details[open]");
  for(const [name,extension] of [["PDF","pdf"],["Excel","xlsx"]]){
    const download=page.waitForEvent("download");
    await press("Descargar "+name);
    const file=await download;
    assert.equal(await file.failure(),null);
    if(process.env.GUIDE_SHOTS)await file.saveAs(process.env.GUIDE_SHOTS+"/liquidacion."+extension);
  }
  assert.equal(sql.prepare("SELECT sum(amount_minor) n FROM journal_entries WHERE kind='expense'").get().n,1000);
  await page.locator("#fee-summary").waitFor();
  assert.match(await page.locator("#fee-summary").textContent(),/13[.,]00/);
  for(const width of [320,390,910]){
    await page.setViewportSize({width,height:844});
    assert.ok(await fees.evaluate(el=>el.scrollWidth<=el.clientWidth+1),"overflow "+width);
  }
  assert.deepEqual(errors,[]);
  console.log("Charts from help, agreement, costs, draft, approval, payment, dashboard and exports verified.");
}finally{sql.close();await browser.close()}
