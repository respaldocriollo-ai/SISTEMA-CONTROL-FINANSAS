import {setPreference} from "./preference-control.mjs";
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const {chromium}=createRequire(import.meta.url)("playwright-core");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??"/usr/bin/chromium",headless:true});
const file=path=>readFileSync(new URL("../public"+path,import.meta.url));
try{
  const page=await browser.newPage({viewport:{width:320,height:640},timezoneId:"Pacific/Auckland"});
  page.setDefaultTimeout(6000);
  const calls=[],downloads=[],errors=[];
  let stale=false;
  page.on("pageerror",err=>errors.push(err.message));
  page.on("download",d=>downloads.push(d.suggestedFilename()));
  await page.route("**/*",route=>{
    const url=new URL(route.request().url()),path=url.pathname;
    if(url.origin!=="http://127.0.0.1")return route.abort();
    if(path==="/") return route.fulfill({contentType:"text/html",body:file("/index.html")});
    if(path==="/app.js") return route.fulfill({contentType:"text/javascript",body:`
      import {createPortfolio} from "./invoice-portfolio.js";
      const get=id=>document.getElementById(id);
      for(const id of ["workspace","journal","invoice-inbox"]) get(id).hidden=false;
      get("invoice-inbox").open=true;
      const language=()=>get("locale").value;
      const book={id:"one",currency:"USD",name:"Sample"};
      const view=createPortfolio(get("invoice-inbox"),language,(resource,q)=>"/"+resource+"?"+new URLSearchParams(q),String);
      const show=()=>view(book,{ready:true,issuerTaxId:"12345"},"2024-02-29");
      get("locale").onchange=show;
      show();`});
    if(path==="/invoice-portfolio"){
      const q=url.searchParams,offset=Number(q.get("offset")),all=q.get("export")==="1";
      calls.push({offset,all});
      const rows=Array.from({length:26},(_,i)=>({invoiceId:"PRIVATE-"+i,number:"DOC-"+(i+1),
        date:"2024-02-01",dueDate:"2024-02-15",state:"overdue",establishment:"001",pointOfSale:"002",
        netMinor:"800",netCollectedMinor:"125",dueMinor:"675",refundDueMinor:"0",note:"PRIVATE NOTE"}));
      return route.fulfill({json:{reviewRequired:true,holderId:"PRIVATE ENTITY",holderName:stale?"Changed":"Example",
        bookId:"one",currency:"USD",issuerTaxId:"12345",state:q.get("state"),asOf:q.get("asOf"),
        invoices:all?rows:rows.slice(offset,offset+25),nextOffset:all||offset?null:25,
        totals:{invoiceCount:26,dueMinor:"17550",overdueMinor:"17550",refundDueMinor:"0"}}});
    }
    if(!/^\/[\w.-]+\.(js|css|png)$/.test(path))return route.abort();
    return route.fulfill({contentType:({js:"text/javascript",css:"text/css",png:"image/png"})[path.split(".").pop()],body:file(path)});
  });
  await page.goto("http://127.0.0.1/");
  const panel=page.locator("#invoice-portfolio");
  await panel.locator("summary").click();
  const pdf=panel.getByRole("button",{name:/PDF/});
  for(const language of ["es","en"]){
    const es=language==="es";
    await setPreference(page,"#locale",language);
    await panel.locator("select").selectOption("overdue");
    await panel.locator("form button").click();
    await panel.getByRole("button",{name:es?"Siguiente":"Next"}).click();
    await panel.locator("article").filter({hasText:"DOC-26"}).waitFor();
    assert.equal(await panel.locator("article").count(),1);
    assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    for(const ext of ["pdf","xlsx"]){
      const trigger=ext==="pdf"?pdf:panel.getByRole("button",{name:/Excel/});
      await trigger.focus();
      const wait=page.waitForEvent("download");
      await page.keyboard.press("Enter");
      const artifact=await wait;
      assert.equal(artifact.suggestedFilename(),"cartera-2024-02-29."+ext);
      const raw=readFileSync(await artifact.path(),"latin1");
      const content=ext==="pdf"?[...raw.matchAll(/<([a-f0-9]*)> Tj/g)].map(m=>Buffer.from(m[1],"hex").toString("latin1")).join("\n"):raw;
      for(const field of ["DOC-1","DOC-26","2024-02-29",es?"Vencidos":"Overdue",es&&ext==="pdf"?"175,50":"175.50"])assert.ok(content.includes(field));
      assert.doesNotMatch(content,/PRIVATE/);
      await artifact.delete();
      assert.deepEqual(calls.at(-1),{offset:0,all:true});
    }
    await panel.locator("input").fill("2024-02-22");
    assert.ok(await pdf.isHidden());
  }
  await panel.locator("form button").click();
  await pdf.waitFor();
  stale=true;
  await pdf.click();
  await panel.locator("output").filter({hasText:"Could not verify"}).waitFor();
  assert.ok(await pdf.isHidden());
  assert.equal(downloads.length,4);
  assert.deepEqual(errors,[]);
  console.log("Invoice portfolio ES/EN: mobile, keyboard, PDF, Excel, whole scope from page 2 and stale issuer rejection verified.");
}finally{await browser.close()}
