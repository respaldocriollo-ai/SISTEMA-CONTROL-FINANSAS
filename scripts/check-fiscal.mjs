import {visitScreen} from "./visit-screen.mjs";
import {setPreference} from "./preference-control.mjs";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

export async function checkFiscal(page){
  assert.equal(new URL(page.url()).hostname,"127.0.0.1");
  const open=async selector=>{
    if(!await page.locator(selector).evaluate(el=>el.open)) await page.click(selector+" > summary");
  };
  await setPreference(page,"#locale","es");
  await visitScreen(page,"manage-panel");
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
    await setPreference(page,"#locale",lang);
    await visitScreen(page,"manage-panel");
    await open("#fiscal-workpaper");
    await open("#fiscal-profile");
    const profile=page.locator("#fiscal-profile");
    const input=name=>profile.locator('[name="'+name+'"]');
    await profile.locator("[data-revision]").waitFor();
    if(lang==="es"){
      await input("active").check();
      await input("regime").fill("Régimen de ensayo");
      await input("activity").fill("Actividad sintética");
      await input("sourceUrl").fill("https://www.sri.gob.ec/impuesto-renta");
      await input("income").check();
    }else{
      assert.equal(await input("income").isChecked(),true);
      assert.equal(await input("activity").inputValue(),"Actividad sintética");
      await input("active").uncheck();
    }
    await input("reason").fill("Prueba de revisión fiscal");
    await input("reviewed").check();
    const updated=page.waitForResponse(r=>r.url().endsWith("/fiscal-profile") && r.request().method()==="POST");
    await profile.locator("button[type=submit]").click();
    assert.equal((await updated).status(),201);
    await profile.locator('[data-revision="'+(lang==="es"?1:2)+'"]').waitFor();
    assert.equal(await input("active").isChecked(),lang==="es");
    if(lang==="es") await checkFilings(page);
    await checkPeriod(page,lang);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    await panel.locator('input[type="month"]').fill("2024-02");
    const response=page.waitForResponse(r=>r.url().includes("/fiscal-workpaper?"));
    await panel.locator("form button").click();
    assert.equal((await response).status(),200);
    await panel.locator("table").first().waitFor();
    assert.equal(await panel.locator("table").count(),3,"monthly review includes journal, documents and stated base/tax tables");
    assert.match(await panel.locator("table").last().innerText(),lang==="es"?/Base documental neta/:/Net document base/);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    const pending=page.waitForEvent("download");
    await panel.getByRole("button",{name:/Excel/}).click();
    const file=await pending;
    const data=readFileSync(await file.path());
    assert.equal(file.suggestedFilename(),"EC-2024-02.xlsx");
    for(const marker of ["0000000000001","Proyecto fiscal","sheet3.xml","2024-02"]) assert.ok(data.includes(marker));
    await file.delete();
    const waitingPdf=page.waitForEvent("download");
    await panel.getByRole("button",{name:/PDF/}).click();
    const fiscalPdf=await waitingPdf;
    assert.equal(fiscalPdf.suggestedFilename(),"EC-2024-02.pdf");
    assert.ok(readFileSync(await fiscalPdf.path()).includes("%PDF-"));
    await fiscalPdf.delete();
    await panel.locator('input[type="month"]').fill("2024-03");
    assert.equal(await panel.locator("table").count(),0);
    assert.equal(await panel.locator("button[type=button]:visible").count(),0);
  }
  console.log("Local D1 Ecuador workpaper verified at 320 and 1024 px, both languages, 3 Excel sheets and period change.");
}

export async function checkPortfolio(page){
  assert.equal(new URL(page.url()).hostname,"127.0.0.1");
  await setPreference(page,"#locale","es");
  const inbox=page.locator("#invoice-inbox");
  await visitScreen(page,"invoice-inbox");
  const field=name=>inbox.locator('[name="'+name+'"]');
  const action=key=>inbox.locator('[data-inbox="'+key+'"]');
  await field("establishment").fill("001");
  await field("pointOfSale").fill("002");
  const downloadCsv=page.waitForEvent("download");
  await action("csv").click();
  const csv=await downloadCsv;
  assert.equal(csv.suggestedFilename(),"finansas-demo-v1.csv");
  const template=readFileSync(await csv.path(),"utf8").replaceAll("TEST-001","0000000000001");
  await csv.delete();
  const setCsv=text=>field("file").setInputFiles({name:"ventas.csv",mimeType:"text/csv",buffer:Buffer.from(text)});
  await setCsv(template.replace("11500","=11500"));
  await action("preview").click();
  await inbox.locator(".invoice-issues li").filter({hasText:/Fila 2/}).waitFor();
  await setCsv(template);
  const previewCsv=page.waitForResponse(r=>r.url().includes("/invoice-inbox/preview"));
  await action("preview").click();
  const imported=await previewCsv;
  assert.equal(imported.status(),200);
  assert.equal((await imported.json()).accepted,5);
  await action("cancel").click();
  assert.equal(await field("establishment").inputValue(),"");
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
  const pdfPending=page.waitForEvent("download");
  await panel.getByRole("button",{name:"Descargar PDF"}).click();
  const pdfFile=await pdfPending;
  assert.ok(readFileSync(await pdfFile.path()).includes("%PDF-"));
  await pdfFile.delete();
  await panel.locator("select").selectOption("settled");
  assert.equal(await panel.locator("article").count(),0);
  await checkInvoiceMatch(page,events[1]);
  console.log("Historical invoice balances, cutoff, partial transfer, spreadsheet and manual reconciliation verified.");
}

// The fiscal scenario owns this newly created project in disposable local D1.
async function checkInvoiceMatch(page,payment){
  assert.equal(new URL(page.url()).hostname,"127.0.0.1");
  const [familyId,bookId]= (await page.inputValue("#books")).split(":");
  assert.ok(familyId && bookId);
  const root="/api/v1/books/"+encodeURIComponent(bookId)+"/";
  const post=async (resource,body)=>{
    const path=root+resource+"?"+new URLSearchParams({familyId});
    const result=await page.evaluate(async ({path,body})=>{
      const response=await fetch(path,{
        method:"POST",headers:{"Content-Type":"application/json","Idempotency-Key":crypto.randomUUID()},
        body:JSON.stringify(body)
      });
      return {status:response.status,data:await response.json()};
    },{path,body});
    assert.equal(result.status,201,resource+" "+(result.data.code??result.status));
    return result.data;
  };
  const cashAccountId=(await post("accounts",{name:"Banco local de prueba",kind:"cash"})).account.id;
  const categoryAccountId=(await post("accounts",{name:"Ventas de prueba",kind:"income"})).account.id;
  const {entry}=await post("entries",{
    kind:"income",currency:payment.currency,effectiveDate:payment.date,
    amountMinor:payment.amountMinor,cashAccountId,categoryAccountId,
    lateReason:"Registro histórico para conciliación local",
    payments:[{accountId:cashAccountId,method:"transfer",amountMinor:payment.amountMinor}]
  });
  assert.ok(entry.id);
  const summaryPath=root+"summary?"+new URLSearchParams({familyId,from:payment.date,to:payment.date});
  const balance=async ()=>page.evaluate(async path=>{
    const response=await fetch(path,{cache:"no-store"});
    if(!response.ok) throw new Error("Summary "+response.status);
    return response.json();
  },summaryPath);
  const initial=await balance();
  assert.equal(initial.incomeMinor,payment.amountMinor);

  const matches=page.locator("#invoice-matches");
  const action=key=>matches.locator('[data-match="'+key+'"]');
  if(!await matches.evaluate(el=>el.open)) await matches.locator(":scope > summary").click();
  await matches.locator('input[type="date"]').fill(payment.date);
  await action("search").click();
  await action("link").click();
  await action("confirm").click();
  await matches.locator('article[data-state="matched"]').waitFor();
  assert.deepEqual(await balance(),initial,"Matching must not create a second receipt");
  const pendingFile=page.waitForEvent("download");
  await action("download").click();
  const file=await pendingFile;
  assert.equal(file.suggestedFilename(),"conciliacion-2024-02-20.xlsx");
  const bytes=readFileSync(await file.path());
  for(const value of ["001-002-0007","<v>50.00</v>"]) assert.ok(bytes.includes(value));
  await file.delete();
  await action("unlink").click();
  await matches.locator('input[name="reason"]').fill("Corrección del vínculo de prueba");
  await action("confirm").click();
  await matches.locator('article[data-state="unlinked"]').waitFor();
  assert.deepEqual(await balance(),initial,"Unlinking must not reverse the original entry");
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
}

async function checkFilings(page){
  const panel=page.locator("#fiscal-filings");
  await panel.locator(":scope > summary").click();
  await panel.getByRole("button",{name:"Nueva declaración"}).click();
  const field=name=>panel.locator('[name="'+name+'"]');
  await field("state").selectOption("submitted");
  await field("amount").fill("37,25");
  await field("reference").fill("TEST-01");
  async function submit(){
    await field("reviewed").check();
    const response=page.waitForResponse(r=>r.url().endsWith("/fiscal-filings") && r.request().method()==="POST");
    await panel.getByRole("button",{name:"Guardar estado"}).click();
    assert.equal((await response).status(),201);
    await panel.getByText("Estado guardado.",{exact:true}).waitFor();
  }
  await submit();
  await panel.getByRole("button",{name:"Actualizar"}).click();
  await field("state").selectOption("paid");
  assert.equal(await field("amount").inputValue(),"37.25");
  assert.equal(await field("amount").evaluate(el=>el.readOnly),true);
  await field("reference").fill("PAGO-01");
  await submit();
  const download=page.waitForEvent("download");
  await panel.getByRole("button",{name:"Excel de declaraciones"}).click();
  const xlsx=await download;
  const bytes=readFileSync(await xlsx.path());
  for(const value of ["PAGO-01","<v>37.25</v>"]) assert.ok(bytes.includes(value));
  assert.equal(bytes.includes("TEST-01"),false);
  await xlsx.delete();
  const pendingPdf=page.waitForEvent("download");
  await panel.getByRole("button",{name:"PDF de declaraciones"}).click();
  const pdf=await pendingPdf;
  const pdfBytes=readFileSync(await pdf.path());
  assert.ok(pdfBytes.includes("%PDF-"));
  for(const value of ["PAGO-01","37.25","Control interno"]) assert.ok(pdfBytes.includes(Buffer.from(value).toString("hex")));
  assert.ok(!pdfBytes.includes(Buffer.from("TEST-01").toString("hex")));
  await pdf.delete();
  await panel.getByRole("button",{name:"Ver historial"}).click();
  await panel.locator("article").filter({hasText:"TEST-01"}).waitFor();
  assert.equal(await panel.locator("article").count(),3);
  const unexpected=[];
  const catchDownload=file=>unexpected.push(file);
  page.on("download",catchDownload);
  try {
    const path=/fiscal-filings\?year=\d{4}$/;
    await page.route(path,async route=>{
      const response=await route.fetch();
      const result=await response.json();
      await route.fulfill({json:{...result,profileRevision:result.profileRevision+1}});
    },{times:1});
    await panel.getByRole("button",{name:"PDF de declaraciones"}).click();
    await panel.getByText(/Los datos cambiaron/).waitFor();
    assert.equal(await panel.locator("article").count(),0);
    await panel.getByRole("button",{name:"Consultar año"}).click();
    await panel.getByRole("button",{name:"Excel de declaraciones"}).waitFor();
    await page.route(path,route=>route.fulfill({status:404,json:{code:"NOT_FOUND"}}),{times:1});
    await panel.getByRole("button",{name:"Excel de declaraciones"}).click();
    await panel.getByText(/No se pudo verificar el registro/).waitFor();
    assert.equal(await panel.locator("article").count(),0);
    assert.equal(unexpected.length,0);
  } finally {page.off("download",catchDownload);}
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
}

async function checkPeriod(page,lang){
  const panel=page.locator("#fiscal-period");
  if(!await panel.evaluate(el=>el.open)) await panel.locator(":scope > summary").click();
  await panel.locator("[name=period]").selectOption(lang==="es"?"half":"year");
  await panel.locator("[name=month]").fill("2024-02");
  if(lang==="es"){
    const failMonth=/fiscal-workpaper\?month=2024-03$/;
    await page.route(failMonth,route=>route.fulfill({status:503,json:{code:"UNAVAILABLE"}}),{times:1});
    await panel.locator("[data-period=run]").click();
    await panel.getByText(/No se pudo comprobar el período completo/).waitFor();
    assert.equal(await panel.locator("table").count(),0);
    assert.ok(await panel.locator("[data-period=download]").isHidden());
    assert.ok(await panel.locator("[data-period=pdf]").isHidden());
  }
  await panel.locator("[data-period=run]").click();
  await panel.locator("table").first().waitFor({timeout:30000});
  assert.equal(await panel.locator("table").count(),3,"period review includes monthly, project and stated base/tax tables");
  assert.match(await panel.locator("table").last().innerText(),lang==="es"?/Base documental neta/:/Net document base/);
  const wait=page.waitForEvent("download");
  await panel.locator("[data-period=download]").click();
  const file=await wait;
  assert.equal(file.suggestedFilename(),"EC-2024-01_2024-"+(lang==="es"?"06":"12")+".xlsx");
  const bytes=readFileSync(await file.path());
  for(const value of ["Proyecto fiscal","2024-01","sheet3.xml"]) assert.ok(bytes.includes(value));
  const pendingPdf=page.waitForEvent("download");
  await panel.locator("[data-period=pdf]").click();
  const pdf=await pendingPdf;
  assert.equal(pdf.suggestedFilename(),file.suggestedFilename().replace(".xlsx",".pdf"));
  const pdfBytes=readFileSync(await pdf.path());
  for(const value of ["Proyecto fiscal","2024-01",lang==="es"?"2024-06":"2024-12"])
    assert.ok(pdfBytes.includes(Buffer.from(value).toString("hex")));
  await pdf.delete();
  await file.delete();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
}
