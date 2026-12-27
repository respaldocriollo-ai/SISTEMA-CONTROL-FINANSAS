// Real report modules and local, synthetic API responses. Never contact a live service.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
const {chromium}=createRequire(import.meta.url)("playwright-core");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??"/usr/bin/chromium"});
const origin="http://127.0.0.1";
const taxIdentifier="0000000000001";
const sample={currency:"USD",issuerTaxId:taxIdentifier,reviewRequired:true,holderId:"same",holderName:"Synthetic"};
let denied=false,exportAttempts=0;
const errors=[];
try{
  const page=await browser.newPage({serviceWorkers:"block"});
  page.setDefaultTimeout(5000);
  page.on("pageerror",error=>errors.push(error.name));
  await page.route("**/*",route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)return route.abort();
    const path=url.pathname;
    if(path==="/")return route.fulfill({contentType:"text/html",body:'<div id="legal-entity-panel"></div>'});
    if(path.startsWith("/api/")){
      if(path.endsWith("/invoice-inbox"))return route.fulfill({json:{...sample,ready:true,invoices:[]}});
      if(path.endsWith("/invoice-portfolio")){
        if(url.searchParams.has("export"))exportAttempts++;
        if(denied)return route.fulfill({status:404,json:{code:"NOT_FOUND"}});
        return route.fulfill({json:{...sample,bookId:"one",asOf:"2024-02-29",state:"all",nextOffset:null,
          invoices:[{number:"LocalInvoice",invoiceId:"i",date:"2024-02-01",dueDate:"2024-02-15",state:"overdue",
            establishment:"001",pointOfSale:"002",netMinor:"5317",netCollectedMinor:"0",dueMinor:"5317",refundDueMinor:"0"}],
          totals:{invoiceCount:1,dueMinor:"5317",overdueMinor:"5317",refundDueMinor:"0"}}});
      }
      return route.fulfill({status:404,json:{code:"NOT_FOUND"}});
    }
    if(!/^\/[\w-]+\.js$/.test(path))return route.abort();
    return route.fulfill({contentType:"text/javascript",body:readFileSync(new URL("../public"+path,import.meta.url))});
  });
  await page.goto(origin);
  await page.evaluate(async({markup,taxIdentifier})=>{
    const inbox=new DOMParser().parseFromString(markup,"text/html").querySelector("#invoice-inbox");
    document.body.append(inbox);
    const {createFiscalPanel}=await import("/fiscal-workpaper.js");
    const {createInvoiceInbox}=await import("/invoice-inbox.js");
    const holder={id:"same",taxIdentifier,country:"EC",name:"Example",archived:false};
    const book={familyId:"home",id:"one",name:"Shop",currency:"USD"};
    window.files=[];
    HTMLAnchorElement.prototype.click=function(){if(this.download)window.files.push(this.download);};
    window.reads=[];
    window.mode="ok";
    const fiscal=createFiscalPanel(async path=>{
      const month=new URL(path,location.origin).searchParams.get("month");
      window.reads.push(month);
      if(window.mode==="revoked" || window.mode==="middle" && month==="2024-03")throw Error("NOT_FOUND");
      if(window.mode==="waiting")await new Promise(resolve=>{window.resume=resolve;});
      const value=window.mode==="changed"?"999":"5317";
      const values={currency:"USD",invoiceCount:1,incomeMinor:"0",expenseMinor:"0",netMinor:"0",
        issuedMinor:value,creditedMinor:"0",voidedMinor:"0",documentNetMinor:value,collectedMinor:"0",refundedMinor:"0"};
      return {month,holder,reviewRequired:true,projects:[{...values,bookId:"one",bookName:"Shop",archived:false}],
        totals:[{...values,bookCount:1}]};
    });
    let locale;
    const invoices=createInvoiceInbox(()=>locale,v=>v,(path,params)=>"/api/v1/books/one/"+path+"?"+new URLSearchParams({familyId:"home",...params}));
    window.show=(role,lang)=>{
      locale=lang;
      const active={...book,role};
      fiscal(active,[holder],lang);
      invoices.open(active,"2024-02-29");
    };
  },{markup:readFileSync(new URL("../public/index.html",import.meta.url),"utf8"),taxIdentifier});
  const show=(role,lang)=>page.evaluate(([r,l])=>window.show(r,l),[role,lang]);
  const period=page.locator("#fiscal-period"),monthly=page.locator("#fiscal-workpaper"),portfolio=page.locator("#invoice-portfolio");
  const mode=value=>page.evaluate(v=>{window.mode=v;window.reads=[];window.files=[];},value);
  const audit=()=>page.evaluate(()=>({reads:window.reads,files:window.files}));
  for(const lang of ["es","en"]){
    for(const role of ["reader","cashier",null]){
      await show(role,lang);
      for(const selector of ["#invoice-inbox","#invoice-portfolio","#fiscal-workpaper","#fiscal-period"])
        assert.ok(await page.locator(selector).isHidden());
    }
    await show(lang==="es"?"owner":"administrator",lang);
    denied=false;
    await page.click("#invoice-inbox > summary");
    await portfolio.locator("summary").click();
    await portfolio.locator("form button").click();
    await portfolio.locator("article").waitFor();
    denied=true;
    const before=exportAttempts;
    await mode("ok");
    await portfolio.locator(".invoice-actions > button").last().click();
    await page.waitForFunction(()=>!document.querySelector("#invoice-portfolio form button").disabled);
    assert.equal(exportAttempts,before+1);
    assert.equal(await portfolio.locator("article").count(),0);
    assert.deepEqual((await audit()).files,[]);
    await monthly.locator("summary").click();
    await monthly.locator("[name=month]").fill("2024-02");
    const files=monthly.locator(":scope > button[type=button]");
    assert.ok(await files.count()>=1);
    for(const button of await files.all()){
      for(const state of ["revoked","changed","ok"]){
        await mode("ok");
        await monthly.locator("form button").click();
        await monthly.locator("table").first().waitFor();
        await mode(state);
        await button.click();
        const record=await audit();
        assert.equal(record.files.length,state==="ok"?1:0,"a monthly export must have current access and unchanged figures");
        assert.equal(record.reads.length,1);
        if(state!=="ok"){
          assert.ok(await button.isHidden());
          assert.equal(await monthly.locator("table").count(),0);
        }
      }
    }
    await period.locator("summary").click();
    await period.locator("[name=period]").selectOption("half");
    await period.locator("[name=month]").fill("2024-02");
    async function preview(){
      await mode("ok");
      await period.locator("[data-period=run]").click();
      await period.locator("table").first().waitFor();
    }
    for(const action of ["pdf","download"]){
      const button=period.locator("[data-period="+action+"]");
      await preview();
      await mode("ok");
      await button.click();
      const full=await audit();
      assert.equal(full.files.length,1);
      assert.equal(full.reads.length,6);
      assert.ok(full.files[0].endsWith(action==="pdf"?".pdf":".xlsx"));
      for(const state of ["revoked","middle","changed"]){
        await preview();
        await mode(state);
        await button.click();
        const record=await audit();
        assert.equal(record.reads.length,state==="middle"?3:1);
        assert.deepEqual(record.files,[]);
        assert.equal(await period.locator("table").count(),0);
        assert.ok(await button.isHidden());
      }
    }
    await preview();
    await mode("waiting");
    await period.locator("[data-period=pdf]").click();
    assert.ok(await period.locator("[data-period=download]").isDisabled());
    await show("reader",lang);
    await page.evaluate(()=>window.resume());
    assert.deepEqual((await audit()).files,[]);
    assert.equal(await period.locator("table").count(),0);
    assert.ok(await monthly.isHidden());
  }
  assert.deepEqual(errors,[]);
  console.log("OK Chromium · ES/EN, roles, portfolio and fiscal exports, partial revocation, stale replies.");
}finally{await browser.close();}
