import {visitScreen} from "./visit-screen.mjs";
import {setPreference} from "./preference-control.mjs";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {buildInventoryFile,inventoryCsv,parseMilli} from "../public/inventory.js";

function checkQuantities() {
  assert.equal(parseMilli("0.001","in"),"1");
  assert.equal(parseMilli("−0,001","adjustment"),"-1");
  assert.equal(parseMilli("1000000000","out"),"1000000000000");
  assert.equal(parseMilli("1000000000.001","adjustment"),null);
  for (const value of ["","1.2345","1e3","0","-1","+5"]) assert.equal(parseMilli(value,"in"),null);
  const item = {id:"a",sku:"-F",name:'\t=1;"x"',unit:"＠text",minimumMilli:"2000",stockMilli:"1001",low:true};
  const csv = inventoryCsv([item],"+Test","en");
  assert.ok(csv.includes(`"'+Test","'-F","' =1;""x""","'＠text",1.001,2,"Low stock"`));
  assert.throws(()=>inventoryCsv([item,item],"Test","es"),/INVALID_INVENTORY_EXPORT/);
}

function verifyFile(bytes,extension,today,mode) {
  execFileSync("python3",["scripts/check-inventory-file.py",extension,today,mode],
    {input:bytes,stdio:["pipe","inherit","inherit"]});
}

export async function checkBulkInventory(today) {
  const items = Array.from({length:125},(_,i)=>({
    id:String(i),sku:String(i).padStart(5,"0"),name:i===124 ? "東京" : "Artículo "+i,unit:"kg",
    minimumMilli:"1",stockMilli:["0","1","1000000000000"][i] ?? "1234",low:i===1,archivedAt:i===0 ? 1 : null,
  }));
  for (const extension of ["xlsx","pdf"]) {
    const blob = buildInventoryFile(items,"=Familia",today,"es",extension);
    verifyFile(Buffer.from(await blob.arrayBuffer()),extension,today,"bulk");
  }
}

export async function checkInventory(page,today) {
  assert.equal(new URL(page.url()).hostname,"127.0.0.1");
  checkQuantities();
  const inventory = page.locator("#inventory");
  const toggle = inventory.locator(":scope > summary");
  const exact = (target,text) => target.getByText(text,{exact:true});
  const filters = inventory.locator(".inventory-search");
  const create = inventory.locator(".inventory-create");
  const card = inventory.locator("article").filter({hasText:"TEC/01"});
  const movement = card.locator(".inventory-move");
  const quantity = movement.locator("[name=quantity]");
  const status = inventory.locator("[role=status]");
  const name = '=Té "verde"; en hojas';
  const stock = value=>exact(card,"Existencias · "+value+" kg").waitFor();

  await visitScreen(page,"inventory");
  await exact(inventory,"Crear producto").click();
  await create.locator("[name=name]").fill(name);
  await create.locator("[name=sku]").fill("tec/01");
  await create.locator("[name=unit]").fill("kg");
  await create.locator("[name=minimum]").fill("1,000");
  await create.locator("button").click();
  await stock("0");
  assert.equal(await card.getAttribute("data-stock"),"low");

  async function post(kind,value,reason) {
    await exact(card,"Registrar movimiento").click();
    await movement.locator("[name=kind]").selectOption(kind);
    await quantity.fill(value);
    await movement.locator("[name=reason]").fill(reason);
    await movement.locator("button").click();
  }

  await post("in","2.345","Recepción");
  await stock("2,345");
  assert.equal(await card.getAttribute("data-stock"),"normal");
  assert.equal(await exact(card,"Archivar producto").count(),0);
  await exact(card,"Editar producto").click();
  const edit = card.locator(".inventory-edit");
  assert.ok(await edit.locator("[name=unit]").evaluate(el=>el.readOnly));
  await edit.locator("[name=minimum]").fill("1.100");
  await edit.locator("button").click();
  await exact(card,"Mínimo · 1,1 kg").waitFor();
  await post("out","3","Entrega");
  assert.ok(await quantity.evaluate(el=>el.validity.customError));
  await quantity.fill("1,111");
  await movement.locator("button").click();
  await stock("1,234");
  await post("adjustment","-0.234","Conteo físico");
  await stock("1");
  assert.equal(await card.getAttribute("data-stock"),"low");
  await filters.locator("[name=search]").fill("verde");
  await filters.locator("[name=state]").selectOption("low");
  await filters.locator("button").click();
  await exact(card,"Historial de movimientos").click();
  await card.locator("ol li").nth(2).waitFor();
  const history = await card.locator("ol").innerText();
  assert.ok(history.includes(today));
  assert.match(history,/Salida · -1,111/);
  assert.match(history,/Ajuste · -0,234/);
  assert.match(history,/Conteo físico/);
  assert.doesNotMatch(history,/undefined|Invalid Date/);

  const download = extension=>inventory.locator('[data-export="'+extension+'"]');
  const verify = process.env.FINANSAS_VERIFY_DOWNLOADS==="1";
  for (const extension of ["csv","xlsx","pdf"]) {
    const pending = page.waitForEvent("download");
    await download(extension).click();
    const file = await pending;
    assert.equal(file.suggestedFilename(),"inventario-"+today+"."+extension);
    const bytes = readFileSync(await file.path());
    if (extension==="csv") {
      assert.ok(bytes.toString().includes(`"TEC/01";"'=Té ""verde""; en hojas";"kg";1;1,1;"Stock bajo"`));
    } else {
      assert.ok(bytes.toString("ascii",0,8).startsWith(extension==="xlsx" ? "PK" : "%PDF-1.4"));
      if (verify) verifyFile(bytes,extension,today,"browser");
    }
  }
  if (verify) await checkBulkInventory(today);
  await page.route("**/inventory?*export=1*",route=>route.fulfill({status:422,json:{code:"INVENTORY_EXPORT_LIMIT"}}),{times:1});
  await download("xlsx").click();
  await status.filter({hasText:"No se generó una descarga parcial"}).waitFor();

  await post("out","1","Última entrega");
  await stock("0");
  page.once("dialog",dialog=>dialog.accept());
  await exact(card,"Archivar producto").click();
  await exact(card,"Reactivar producto").click();
  await exact(card,"Registrar movimiento").waitFor();
  await exact(card,"Editar producto").click();
  await page.route("**/inventory/*?*",r=>r.fulfill({status:409,json:{code:"INVENTORY_CONFLICT"}}),{times:1});
  await edit.locator("button").click();
  await status.filter({hasText:"El producto cambió."}).waitFor();
  await setPreference(page,"#locale","en");
  await exact(card,"Record movement").click();
  await exact(card,"Edit product").click();
  for (const width of [320,390,768,1440,390]) {
    await page.setViewportSize({width,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Inventory overflow at "+width);
  }
  await setPreference(page,"#locale","es");
  await toggle.click();
  console.log("Inventory thousandths, adjustments, low stock, history, safe CSV, Excel, PDF, export limit, archive and layout verified.");
}
