// Only synthetic credentials and an isolated local D1 instance.
import assert from "node:assert/strict";
import {selectBook,visitScreen} from "./visit-screen.mjs";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {totpAt} from "../src/identity/crypto.ts";
const {chromium}=createRequire(import.meta.url)("playwright-core");
const fixture=JSON.parse(readFileSync(".wrangler/local-fixture/account.json","utf8"));
const port=process.env.FINANSAS_SMOKE_PORT||"19485";
assert.match(port,/^\d+$/);
const origin="http://127.0.0.1:"+port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||"/usr/bin/chromium"});
const context=await browser.newContext({viewport:{width:320,height:760},locale:"es"});
context.setDefaultTimeout(12000);
const errors=[];
let page=await context.newPage();
const observe=p=>p.on("pageerror",e=>errors.push(e.message));
observe(page);
const secret=crypto.randomUUID();
try{
  await page.goto(origin);
  await page.locator("#login [name=username]").fill("piloto");
  await page.locator("#login [name=password]").fill(fixture.password);
  await page.locator("#login [name=trust]").check();
  await page.locator("#login [name=deviceName]").fill("Offline test");
  await page.locator("#login [name=code]").fill(await totpAt(Buffer.from(fixture.totpHex,"hex"),Math.floor(Date.now()/30000)));
  await page.locator("#login-button").click();
  await page.locator("#books option").first().waitFor({state:"attached"});
  const tablet=await browser.newContext({storageState:await context.storageState(),locale:"es"});
  const other=await tablet.newPage();observe(other);
  other.setDefaultTimeout(12000);
  await other.goto(origin);
  await selectBook(other,"synthetic-family:synthetic-shop");
  await other.waitForFunction(()=>document.querySelector("#books").disabled===false);
  await visitScreen(other,"entry");
  await other.locator("#entry [name=note]").fill("Borrador");
  const inventory=async(path="",method="GET",body)=>other.evaluate(async({path,method,body})=>{
    const res=await fetch("/api/v1/books/synthetic-shop/inventory"+path+"?familyId=synthetic-family",{
      method,headers:{"content-type":"application/json","idempotency-key":crypto.randomUUID()},body:JSON.stringify(body)});
    const data=await res.json();
    if(!res.ok)throw Error("Inventory "+res.status+" "+data.code);
    return data;
  },{path,method,body});
  const sku="OFF-"+crypto.randomUUID().slice(0,6).toUpperCase();
  const product=await inventory("","POST",{sku,name:"Guantes",unit:"pares",minimumMilli:"1000"});
  const day=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Guayaquil"}).format();
  await inventory("/"+product.id+"/movements","POST",{revision:1,kind:"in",quantityMilli:"3000",effectiveDate:day,reason:"Inicial"});
  await inventory("/"+product.id,"PATCH",{revision:2,servicePrice:"1250"});
  const getStock=async()=>(await inventory()).items.find(i=>i.id===product.id);
  await page.evaluate(()=>{
    const event=new Event("beforeinstallprompt",{cancelable:true});
    event.prompt=async()=>{};
    event.userChoice=Promise.resolve({outcome:"accepted"});
    window.dispatchEvent(event);
  });
  await page.locator("#quick-install").click();
  await page.locator('body[data-screen="install-panel"]').waitFor();
  const keys=page.locator("#install-local input[type=password]");
  await keys.first().fill(secret);await keys.last().fill(secret);
  await page.locator("#install-local form button").click();
  await page.getByText(/Caja preparada/).waitFor();
  assert.equal(await page.evaluate(async()=> (await (await caches.open("finansas-register-v1")).keys()).some(r=>r.url.includes("/api/"))),false);
  await context.setOffline(true);
  await page.locator("#connection-choice a").click();
  await page.getByLabel("Usuario",{exact:true}).fill("piloto");
  await page.locator("input[type=password]").fill(secret);
  await page.getByText("Desbloquear",{exact:true}).click();
  await page.locator("#desk form select").first().selectOption("synthetic-family:synthetic-shop");
  await page.getByLabel("Contar como atención",{exact:true}).check();
  await page.getByRole("textbox",{name:"Importe total"}).fill("42.50");
  await page.locator("#desk label:has([data-help-key=money]) .field-hint").click();
  assert.match(await page.innerText("#field-explanation"),/35,50/);
  await page.locator("#field-explanation button").click();
  assert.equal(await page.getByRole("textbox",{name:"Importe total"}).inputValue(),"42.50");
  await page.getByRole("combobox",{name:"Pago mixto"}).selectOption("transfer");
  await page.getByRole("textbox",{name:"Segundo importe"}).fill("12.50");
  const choose=async()=>{
    const picker=page.locator("#local-supplies");
    await picker.locator("summary").click();
    await picker.locator("input[type=search]").fill(sku);
    await picker.getByRole("button",{name:"Buscar",exact:true}).click();
    const choice=picker.getByRole("button",{name:new RegExp(sku)});
    await choice.click();
    assert.doesNotMatch(await picker.innerText(),/12[.,]50/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    return choice.innerText();
  };
  assert.match(await choose(),/3 pares/);
  const marker="Offline "+crypto.randomUUID();
  await page.locator("textarea").fill(marker);
  await page.getByText("Guardar movimiento").click();
  await page.getByText(/Pendientes de envío · 1/).waitFor();
  await page.locator('#status[data-notice=pending]').filter({hasText:"Pendiente de confirmación"}).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.locator('[data-help-key=localKind]').selectOption("free");
  await page.locator('[data-help-key=localReason]').selectOption("control");
  assert.ok(await page.locator('[data-help-key=money]').isHidden());
  assert.match(await choose(),/2 pares/);
  const qty=page.locator("#local-supplies [data-help-key=supplyQty]");
  await qty.fill("3");
  await page.getByRole("button",{name:"Guardar atención sin cobro"}).click();
  assert.match(await qty.evaluate(el=>el.validationMessage),/Disponible · 2 pares/);
  await qty.fill("1");
  if(process.env.FINANSAS_SCREEN_DIR){
    await page.locator('#status[data-notice=pending]').waitFor({state:"hidden"});
    await page.setViewportSize({width:390,height:860});
    await page.locator("#local-supplies").evaluate(el=>{el.scrollIntoView();window.scrollBy(0,-280);});
    await page.screenshot({path:process.env.FINANSAS_SCREEN_DIR+"/09-sin-red.png"});
    await page.setViewportSize({width:320,height:760});
  }
  await page.getByRole("button",{name:"Guardar atención sin cobro"}).click();
  await page.getByText(/Pendientes de envío · 2/).waitFor();
  await page.getByText("Atenciones · 2",{exact:true}).waitFor();
  await page.getByText("Ingresos · 42.50",{exact:true}).waitFor();
  assert.equal((await getStock()).stockMilli,"3000");
  for(const name of ["PDF","Excel"]){
    const [download]=await Promise.all([page.waitForEvent("download"),page.getByText(name,{exact:true}).click()]);
    assert.equal(readFileSync(await download.path()).toString("ascii",0,2),name==="PDF"?"%P":"PK");
  }
  await page.close();
  page=await context.newPage();observe(page);
  await page.goto(origin);
  await page.getByLabel("Usuario",{exact:true}).fill("piloto");
  await page.locator("input[type=password]").fill("invalid-local-test");
  await page.getByText("Desbloquear",{exact:true}).click();
  await page.getByText(/No se pudo confirmar/).waitFor();
  assert.ok(await page.locator("#desk").isHidden());
  await page.locator("input[type=password]").fill(secret);
  await page.getByText("Desbloquear",{exact:true}).click();
  await page.getByText(/Pendientes de envío · 2/).waitFor();
  const isFree=r=>r.url().includes("/cash-activity?")&&r.request().method()==="POST";
  const freePosted=page.waitForResponse(isFree);
  const posted=page.waitForResponse(r=>r.url().includes("/entries?")&&r.request().method()==="POST");
  await context.setOffline(false);
  const response=await posted;
  assert.equal(response.status(),201);
  const free=await freePosted;
  assert.equal(free.status(),201);
  assert.ok(!("amountMinor" in free.request().postDataJSON()));
  const {entry}=await response.json();
  assert.equal(entry.amountMinor,"4250");
  await page.locator('#status[data-notice=saved]').filter({hasText:"Sincronización completa"}).waitFor();
  assert.equal(entry.payments[1].amountMinor,"1250");
  await page.getByText(/Pendientes de envío · 0.*Confirmados · 2/).waitFor();
  await page.locator("#desk form select").first().selectOption("synthetic-family:synthetic-shop");
  await page.getByText(/Mis últimos 10 registros/).click();
  await page.locator("details ul li").filter({hasText:"42.50"}).first().waitFor();
  await page.locator("details ul li").filter({hasText:"Sin cobro"}).first().waitFor();
  await other.evaluate(()=>window.dispatchEvent(new Event("online")));
  await other.waitForFunction(id=>document.querySelector("#entries")?.textContent.includes(id),marker);
  assert.equal(await other.locator("#entry [name=note]").inputValue(),"Borrador");
  const replay=await page.evaluate(async({url,key,body,binding})=>{
    async function send(marker){
      const r=await fetch(url,{method:"POST",headers:{"content-type":"application/json","idempotency-key":key,"x-finansas-offline":marker},body});
      return [r.status,(await r.json()).entry?.id];
    }
    return [await send("wrong"),await send(binding)];
  },{url:response.url(),key:response.request().headers()["idempotency-key"],body:response.request().postData(),
    binding:response.request().headers()["x-finansas-offline"]});
  assert.equal(replay[0][0],403);
  assert.deepEqual(replay[1],[201,entry.id]);
  assert.equal((await getStock()).stockMilli,"1000");
  const resend=await page.evaluate(async({url,key,body,binding})=>{
    const r=await fetch(url,{method:"POST",headers:{"content-type":"application/json","idempotency-key":key,"x-finansas-offline":binding},body});
    return [r.status,(await r.json()).id];
  },{url:free.url(),key:free.request().headers()["idempotency-key"],body:free.request().postData(),
    binding:free.request().headers()["x-finansas-offline"]});
  assert.deepEqual(resend,[201,(await free.json()).id]);
  assert.equal((await getStock()).stockMilli,"1000");
  await context.setOffline(true);
  await page.locator('[data-help-key=localKind]').selectOption("free");
  await page.locator('[data-help-key=localReason]').selectOption("courtesy");
  assert.match(await choose(),/1 pares/);
  await page.getByRole("button",{name:"Guardar atención sin cobro"}).click();
  await page.getByText(/Pendientes de envío · 1/).waitFor();
  // A different device changes today's price while the operator is offline.
  await inventory("/"+product.id,"PATCH",{revision:(await getStock()).revision,servicePrice:"1500"});
  const failed=page.waitForResponse(isFree);
  await context.setOffline(false);
  const rejected=await failed;
  assert.equal(rejected.status(),409);
  assert.equal((await rejected.json()).code,"SUPPLY_CONFLICT");
  await page.getByText(/Hay insumos por revisar/).waitFor();
  assert.equal((await getStock()).stockMilli,"1000");
  const retry=page.waitForResponse(isFree);
  page.once("dialog",async dialog=>{assert.match(dialog.message(),/Guantes/);await dialog.accept();});
  await page.getByRole("button",{name:"Revisar insumos"}).click();
  const accepted=await retry;
  assert.equal(accepted.status(),201);
  assert.equal(accepted.request().headers()["idempotency-key"],rejected.request().headers()["idempotency-key"]);
  await page.getByText(/Pendientes de envío · 0.*Confirmados · 3/).waitFor();
  assert.equal((await getStock()).stockMilli,"0");
  assert.deepEqual(errors,[]);
  console.log("Local register: encrypted cold restart, split payment, mobile exports, automatic sync, binding, paid/free supplies, replay, price conflict and recovery OK");
}catch(e){
  console.error(errors,await page.locator("#status").allTextContents().catch(()=>[]),page.url().split("?")[0]);
  throw e;
}finally{await browser.close();}
