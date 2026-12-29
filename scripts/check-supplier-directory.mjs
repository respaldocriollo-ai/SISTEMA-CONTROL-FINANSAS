// Mobile workflow using the real agenda + inventory APIs backed by isolated SQLite.
import {createRequire} from "node:module";
import assert from "node:assert/strict";
import {fixture} from "../tests/planning-fixture.ts";
const {chromium}=createRequire(import.meta.url)("playwright-core");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??"/usr/bin/chromium"});
const {sql,call}=await fixture();
try {
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:"reduce"});
  page.setDefaultTimeout(5000);
  const errors=[],posted=[];
  page.on("pageerror",e=>errors.push(e.message));
  const supplier=(await call("suppliers","POST",{name:"Agua"},"a","first","two")).body.id;
  const item=(await call("inventory","POST",{name:"Gasas",sku:"G01",minimumMilli:"0",unit:"caja"})).body.id;
  const second=(await call("inventory","POST",{name:"Alcohol",sku:"A03",minimumMilli:"0",unit:"litro"},"a","stock2")).body.id;
  await page.route("**/*",async r=>{
    const req=r.request(),url=new URL(req.url()),s=url.pathname;
    if(url.origin!=="http://127.0.0.1")return r.abort();
    if(s==="/app.js")return r.fulfill({contentType:"text/javascript",body:`
      import {createJournal} from "./journal.js";
      import {fieldHelp} from "./field-help.js";
      document.body.classList.add("signed-in");
      document.getElementById("workspace").hidden=false;
      const journal=createJournal(()=>"es");
      fieldHelp(()=>"es");
      window.showBook=role=>journal.open({familyId:"home",id:"one",role,name:"Demo",kind:"project",currency:"USD",timeZone:"UTC"});
    `});
    if(!s.startsWith("/api/"))return /^\/[a-z0-9.-]*$/.test(s)?
      r.fulfill({path:new URL("../public"+(s==="/"?"/index.html":s),import.meta.url).pathname}):r.abort();
    const path=s.split("/one/")[1];
    if(path==="accounts")return r.fulfill({json:{accounts:[{id:"cash",name:"Banco",kind:"cash"},{id:"expense",name:"Insumos",kind:"expense"}]}});
    if(/^(suppliers|supplier-directory|inventory)(\/|$)/.test(path)){
      const response=await call(path+url.search,req.method(),req.postData()?req.postDataJSON():undefined);
      return r.fulfill({status:response.status,json:response.body});
    }
    if(path==="entries" && req.method()==="POST"){
      posted.push(req.postDataJSON());
      const response=await call("entries","POST",req.postDataJSON(),"a",req.headers()["idempotency-key"]);
      if(response.status>=400)console.error(response.status,response.body);
      return r.fulfill({status:response.status,json:response.body});
    }
    return r.fulfill({json:{facts:[],incomeMinor:"0",expenseMinor:"0",netMinor:"0",entries:[],notifications:[],
      alerts:[],items:[],plans:[],imports:[],transfers:[],reconciliations:[],batches:[],holders:[],entities:[]}});
  });
  await page.goto("http://127.0.0.1");
  await page.evaluate(()=>window.showBook("owner"));
  const click=name=>page.getByText(name,{exact:true}).first().click();
  const field=name=>page.locator("#entry [name="+name+"]");
  const panel=page.locator("#suppliers-panel");
  await panel.locator(":scope > summary").click();
  await click("Vincular proveedor familiar");
  await click("Vincular aquí");
  await click("Ficha y precios");
  await click("Datos y cuentas");
  await panel.locator('[data-help-key=supplierContact] + .field-hint').click();
  assert.match(await page.innerText("#field-description"),/cotización/);
  await page.click("#field-explanation button");
  await panel.getByLabel("Contacto",{exact:false}).first().fill("Ejemplo");
  await click("Guardar ficha");
  await click("Productos y servicios");
  await panel.locator("select").last().selectOption(item);
  await panel.getByLabel("Precio por unidad").first().fill("7,20");
  await panel.getByLabel("Envío por pedido").first().fill("1");
  await panel.locator("select").first().selectOption("expense");
  await click("Guardar precio");
  await panel.getByText("Productos y servicios",{exact:true}).waitFor();
  await panel.locator(":scope > summary").click();
  await click("Añadir proveedor rápido");
  await page.locator("#entry").getByLabel("Nombre del proveedor").first().fill("Nuevo");
  await click("Guardar y elegir");
  await page.waitForFunction(()=>document.querySelector("#entry [name=supplier]").selectedOptions[0].textContent==="Nuevo");
  await click("Comparar precios");
  await page.getByLabel("Unidades para comparar").first().fill("2");
  await click("Buscar ofertas");
  await click("Usar en el egreso");
  await page.getByRole("button",{name:/Recibir en inventario/}).click();
  assert.equal(await field("supplier").inputValue(),supplier);
  assert.equal(await field("amount").inputValue(),"15.40");
  assert.equal(await field("purchaseItemId").inputValue(),item);
  assert.equal(await field("purchaseQuantity").inputValue(),"2");
  await click("Añadir otro producto");
  const line=page.locator("#entry [data-stock-line]");
  await line.locator("select").selectOption(second);
  await line.locator("input[inputmode=decimal]").fill("1,5");
  await field("amount").fill("18.40");
  for(const width of [320,390,910]){
    await page.setViewportSize({width,height:844});
    assert.equal(await page.locator("#entry").evaluate(n=>n.scrollWidth<=n.clientWidth+1),true);
  }
  await page.click("#entry-button");
  await page.waitForFunction(()=>document.querySelector("#entry [name=purchaseItemId]").value==="");
  assert.equal(posted[0].purchaseItemId,item);
  assert.equal(posted[0].additionalItems[0].item,second);
  assert.equal(sql.prepare("SELECT SUM(stock_milli) n FROM inventory_items").get().n,3500);
  await page.evaluate(()=>window.showBook("reader"));
  assert.equal(await field("purchaseItemId").count(),0);
  assert.equal((await call("supplier-directory/"+supplier)).body.profile.contact,"Ejemplo");
  assert.deepEqual(errors,[]);
  console.log("Supplier directory, quick creation, comparison, stock selection and role change passed.");
}finally{sql.close();await browser.close();}
