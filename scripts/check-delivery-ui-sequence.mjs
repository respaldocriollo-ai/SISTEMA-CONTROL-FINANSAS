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
  let state="normal";
  page.on("pageerror",err=>errors.push(err.message));
  page.on("download",d=>downloads.push(d.suggestedFilename()));
  await page.route("**/*",route=>{
    const url=new URL(route.request().url()),path=url.pathname;
    if(url.origin!=="http://127.0.0.1")return route.abort();
    if(path==="/") return route.fulfill({contentType:"text/html",body:file("/index.html")});
    if(path==="/app.js") return route.fulfill({contentType:"text/javascript",body:`
      import {createInvoiceInbox} from "./invoice-inbox.js";
      const get=id=>document.getElementById(id);
      get("workspace").hidden=get("journal").hidden=false;
      const inbox=createInvoiceInbox(()=>get("locale").value,String,(resource,query)=>"/"+resource+"?"+new URLSearchParams(query));
      window.setBook=role=>inbox.open({id:"one",currency:"USD",timeZone:"America/Guayaquil",role,name:"Test"},"2024-02-29");
      get("locale").onchange=()=>inbox.render();
      window.setBook("owner");`});
    const req=route.request(),issuer={currency:"USD",issuerTaxId:"12345"};
    const origin={establishment:"001",pointOfSale:"002"};
    const event={...origin,...issuer,eventId:"PRIVATE-EVENT",invoiceId:"PRIVATE-DOC",kind:"paid",version:2,
      date:"2024-02-29",paymentId:"payment",amountMinor:"125",lines:[{method:"cash",amountMinor:"125"}]};
    const item={...origin,id:"PRIVATE-A",receivedAt:Date.UTC(2024,1,29,2,30),events:[event]};
    if(path==="/invoice-deliveries"){
      if(req.method()==="POST"){
        assert.equal(req.postDataJSON().id,item.id);
        calls.push("mark");
        state="marked";
        return route.fulfill({status:201,json:req.postDataJSON()});
      }
      const other={...item,id:"PRIVATE-B"};
      return route.fulfill({json:{enabled:true,pending:state==="marked"?[other]:state==="normal"?[item]:[other,item],nextOffset:null}});
    }
    if(path==="/invoice-inbox" || path==="/invoice-inbox/preview"){
      if(req.method()==="GET")return route.fulfill({json:{...issuer,reviewRequired:true,ready:true,invoices:[],holderName:"Test",nextOffset:null}});
      assert.deepEqual(req.postDataJSON().events,[event]);
      const preview=path.endsWith("/preview");
      if(!preview){state="saved";calls.push("save");}
      const repeated=state==="repeated";
      return route.fulfill({status:preview?200:201,json:{reviewRequired:true,invoices:[],accepted:repeated?0:1,
        duplicates:repeated?1:0,previewHash:"a".repeat(64)}});
    }
    if(path==="/invoice-portfolio"){
      const q=url.searchParams,offset=Number(q.get("offset")),all=q.get("export")==="1";
      const count=state==="large"?501:51;
      const rows=Array.from({length:count},(_,i)=>({invoiceId:"PRIVATE-"+i,number:"DOC-"+(i+1),date:"2024-02-01",
        dueDate:"2024-02-15",state:"overdue",...origin,netMinor:"800",netCollectedMinor:"125",dueMinor:"675",refundDueMinor:"0"}));
      if(all&&state==="changed")rows[0].number="CHANGED";
      return route.fulfill({json:{...issuer,bookId:"one",reviewRequired:true,holderId:"private",holderName:"Test",asOf:q.get("asOf"),state:q.get("state"),
        invoices:all?rows:rows.slice(offset,offset+25),nextOffset:!all&&offset+25<count?offset+25:null,
        totals:{invoiceCount:count,dueMinor:String(count*675),overdueMinor:String(count*675),refundDueMinor:"0"}}});
    }
    if(!/^\/[\w.-]+\.(js|css|png)$/.test(path))return route.abort();
    return route.fulfill({contentType:({js:"text/javascript",css:"text/css",png:"image/png"})[path.split(".").pop()],body:file(path)});
  });
  await page.goto("http://127.0.0.1/");
  assert.deepEqual(errors,[]);
  const inbox=page.locator("#invoice-inbox"),delivery=page.locator("#invoice-deliveries"),portfolio=page.locator("#invoice-portfolio");
  const back=page.locator("#reviewed-delivery"),save=inbox.locator("[data-inbox=save]");
  const action=key=>delivery.locator('[data-delivery="'+key+'"]');
  for(const language of ["es","en"]){
    const es=language==="es";
    await setPreference(page,"#locale",language);
    await page.evaluate(()=>window.setBook("owner"));
    await inbox.locator(":scope > summary").click();
    for(const repeated of [false,true]){
      state=repeated?"repeated":"normal";
      if(!await delivery.evaluate(el=>el.open))await delivery.locator(":scope > summary").click();
      else await action("refresh").click();
      await action("review").last().waitFor();
      assert.match(await delivery.innerText(),es?/Continúa una factura/:/Continues a previously/);
      await action("review").last().click();
      assert.ok(await action("cancel").evaluate(el=>el===document.activeElement&&el.getAttribute("aria-describedby")==="delivery-consequence"));
      await action("confirm").click();
      const preview=inbox.locator(".invoice-preview");
      await preview.waitFor();
      assert.match(await preview.innerText(),es?/historial anterior/:/earlier history/);
      if(!repeated){
        await preview.locator("[name=reviewed]").check();
        await save.click();
      }else assert.ok(await save.isDisabled());
      await back.waitFor();
      await back.focus();
      await page.keyboard.press("Enter");
      const card=delivery.locator("article").filter({hasText:es?"lote revisado":"batch reviewed"});
      await card.waitFor();
      assert.ok(await delivery.locator(":scope > summary").evaluate(el=>el===document.activeElement));
      assert.doesNotMatch(await delivery.innerText(),/PRIVATE/);
      await card.locator("[data-delivery=confirmed]").click();
      await action("confirm").click();
      await back.waitFor({state:"hidden"});
      await delivery.locator("[role=status]").filter({hasText:es?"verificada":"verified"}).waitFor();
    }
    await portfolio.locator("summary").click();
    const next=portfolio.getByRole("button",{name:es?"Siguiente":"Next"});
    const pdf=portfolio.getByRole("button",{name:/PDF/});
    const excel=portfolio.getByRole("button",{name:/Excel/});
    const run=portfolio.locator("form button");
    state="normal";
    await run.click();
    for(const number of [2,3]){
      await next.click();
      await portfolio.locator("output").filter({hasText:es?number+" de 3":number+" of 3"}).waitFor();
    }
    assert.match(await page.innerText("#invoice-export-coverage"),es?/todas las páginas/:/all pages/);
    for(const control of [pdf,excel]){
      const wait=page.waitForEvent("download");
      await control.focus();
      await page.keyboard.press("Enter");
      const file=await wait;
      const raw=readFileSync(await file.path(),"latin1");
      const text=raw.startsWith("%PDF")?[...raw.matchAll(/<([a-f0-9]+)> Tj/g)].map(m=>Buffer.from(m[1],"hex").toString("latin1")).join("\n"):raw;
      for(let i=1;i<=51;i++)assert.match(text,new RegExp("DOC-"+i+"(?![0-9])"));
      assert.doesNotMatch(text,/PRIVATE/);
      await file.delete();
    }
    state="changed";
    await pdf.click();
    await portfolio.locator("output").filter({hasText:es?"Cambió una página":"A page you viewed"}).waitFor();
    assert.ok(await pdf.isHidden()&&await excel.isHidden());
    state="large";
    await run.click();
    await next.waitFor();
    assert.ok(await pdf.isHidden()&&await excel.isHidden());
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await page.evaluate(()=>window.setBook("reader"));
    assert.ok(await inbox.isHidden());
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual(calls,["save","mark","mark","save","mark","mark"]);
  assert.equal(downloads.length,4);
  console.log("ES/EN delivery continuity, duplicate review, keyboard, 51-document PDF/XLSX, stale history and export cap verified.");
}finally{await browser.close()}
