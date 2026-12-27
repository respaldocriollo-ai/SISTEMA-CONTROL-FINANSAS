import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

export async function checkFiscal(page){
  assert.equal(new URL(page.url()).hostname,"127.0.0.1");
  const open=async selector=>{
    if(!await page.locator(selector).evaluate(el=>el.open)) await page.click(selector+" > summary");
  };
  await page.selectOption("#locale","es");
  await open("#manage-panel");
  await open("#legal-entity-panel");
  const form=page.locator("#legal-entity-create");
  await form.locator("[name=name]").fill("Titular sintético");
  await form.locator("[name=country]").fill("EC");
  await form.locator("[name=taxIdentifier]").fill("0000000000001");
  await form.locator("button").click();
  const panel=page.locator("#fiscal-workpaper");
  await panel.waitFor();
  await page.fill("#project-create [name=name]","Proyecto fiscal");
  await page.selectOption("#project-create [name=currency]","USD");
  const id=await panel.locator("select").inputValue();
  assert.ok(id);
  await page.selectOption("#project-create-entity",id);
  await page.click("#project-create-button");
  await page.waitForFunction(()=>document.querySelector("#books option:checked")?.textContent==="Proyecto fiscal · USD");
  for(const [lang,width] of [["es",320],["en",1024]]){
    await page.setViewportSize({width,height:768});
    await page.selectOption("#locale",lang);
    await open("#manage-panel");
    await open("#fiscal-workpaper");
    await panel.locator('input[type="month"]').fill("2024-02");
    const response=page.waitForResponse(r=>r.url().includes("/fiscal-workpaper?"));
    await panel.locator("form button").click();
    assert.equal((await response).status(),200);
    await panel.locator("table").first().waitFor();
    assert.equal(await panel.locator("table").count(),2);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    const pending=page.waitForEvent("download");
    await panel.locator("button[type=button]").click();
    const file=await pending;
    const data=readFileSync(await file.path());
    assert.equal(file.suggestedFilename(),"EC-2024-02.xlsx");
    for(const marker of ["0000000000001","Proyecto fiscal","sheet3.xml","2024-02"]) assert.ok(data.includes(marker));
    await file.delete();
    await panel.locator('input[type="month"]').fill("2024-03");
    assert.equal(await panel.locator("table").count(),0);
    assert.ok(await panel.locator("button[type=button]").isHidden());
  }
  console.log("Local D1 Ecuador workpaper verified at 320 and 1024 px, both languages, 3 Excel sheets and period change.");
}

export async function checkPortfolio(page){
  assert.equal(new URL(page.url()).hostname,"127.0.0.1");
  await page.selectOption("#locale","es");
  const inbox=page.locator("#invoice-inbox");
  await inbox.locator(":scope > summary").click();
  const field=name=>inbox.locator('[name="'+name+'"]');
  const action=key=>inbox.locator('[data-inbox="'+key+'"]');
  await field("establishment").fill("001");
  await field("pointOfSale").fill("002");
  const base={invoiceId:"PORT",currency:"USD",issuerTaxId:"0000000000001",establishment:"001",pointOfSale:"002"};
  const events=[
    {...base,date:"2024-02-01",eventId:"i1",version:1,kind:"issued",number:"001-002-0007",dueDate:"2024-02-15",baseMinor:"10000",taxMinor:"1500",amountMinor:"11500"},
    {...base,date:"2024-02-20",eventId:"i2",version:2,kind:"paid",paymentId:"p",amountMinor:"5000",lines:[{method:"transfer",amountMinor:"5000"}]}
  ];
  await field("file").setInputFiles({name:"comprobantes.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(events))});
  await action("preview").click();
  await field("reviewed").check();
  await action("save").click();
  await inbox.locator("[role=status]").filter({hasText:"Guardado para revisión"}).waitFor();
  const panel=inbox.locator("#invoice-portfolio");
  await panel.locator("summary").click();
  await page.setViewportSize({width:320,height:740});
  for(const [date,state,expected] of [["2024-02-15","pending","11500"],["2024-02-16","overdue","11500"],["2024-02-20","overdue","6500"]]){
    await panel.locator("input").fill(date);
    await panel.locator("select").selectOption(state);
    const response=page.waitForResponse(r=>r.url().includes("/invoice-portfolio?"));
    await panel.locator("form button").click();
    const data=await (await response).json();
    assert.equal(data.totals?.dueMinor,expected);
    await panel.locator("article").waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  }
  const wait=page.waitForEvent("download");
  await panel.getByRole("button",{name:"Descargar Excel"}).click();
  const file=await wait;
  const bytes=readFileSync(await file.path());
  for(const marker of ["001-002-0007","<v>65.00</v>","<v>50.00</v>"]) assert.ok(bytes.includes(marker));
  await file.delete();
  await panel.locator("select").selectOption("settled");
  assert.equal(await panel.locator("article").count(),0);
  console.log("Historical invoice balances, cutoff, partial transfer and spreadsheet verified.");
}
