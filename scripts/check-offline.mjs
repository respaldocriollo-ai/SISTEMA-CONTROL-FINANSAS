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
  const marker="Offline "+crypto.randomUUID();
  await page.locator("textarea").fill(marker);
  await page.getByText("Guardar movimiento").click();
  await page.getByText(/Pendientes de envío · 1/).waitFor();
  await page.locator('#status[data-notice=pending]').filter({hasText:"Pendiente de confirmación"}).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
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
  await page.getByText(/Pendientes de envío · 1/).waitFor();
  const posted=page.waitForResponse(r=>r.url().includes("/entries?")&&r.request().method()==="POST");
  await context.setOffline(false);
  const response=await posted;
  assert.equal(response.status(),201);
  const {entry}=await response.json();
  assert.equal(entry.amountMinor,"4250");
  await page.locator('#status[data-notice=saved]').filter({hasText:"Sincronización completa"}).waitFor();
  assert.equal(entry.payments[1].amountMinor,"1250");
  await page.getByText(/Pendientes de envío · 0.*Confirmados · 1/).waitFor();
  await page.locator("#desk form select").first().selectOption("synthetic-family:synthetic-shop");
  await page.getByText(/Mis últimos 10 registros/).click();
  await page.locator("details ul li").filter({hasText:"42.50"}).first().waitFor();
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
  assert.deepEqual(errors,[]);
  console.log("Local register: encrypted cold restart, split payment, mobile exports, automatic sync, binding and replay OK");
}catch(e){
  console.error(errors,await page.locator("#status").allTextContents().catch(()=>[]),page.url().split("?")[0]);
  throw e;
}finally{await browser.close();}
