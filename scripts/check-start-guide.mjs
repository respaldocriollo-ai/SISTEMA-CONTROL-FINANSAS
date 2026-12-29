import {createRequire} from "node:module";
import assert from "node:assert/strict";
const {chromium}=createRequire(import.meta.url)("playwright-core");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??"/usr/bin/chromium"});
try {
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
  page.setDefaultTimeout(7500);
  const accounts=[],errors=[],writes=[];
  const capture=async id=>{
    if(process.env.GUIDE_SHOTS)await page.screenshot({path:process.env.GUIDE_SHOTS+"/"+id+".png"});
  };
  page.on("pageerror",e=>errors.push(e.message));
  const origin="http://127.0.0.1";
  let role="owner";
  await page.route("**/*",r=>{
    const req=r.request(),url=new URL(req.url()),s=url.pathname;
    if(url.origin!==origin)return r.abort();
    if(!s.startsWith("/api/"))return r.fulfill({path:"public"+(s==="/"?"/index.html":s)});
    if(req.method()!=="GET"){
      writes.push(s);
      if(s.endsWith("/accounts"))accounts.push({...req.postDataJSON(),id:"x"+accounts.length});
      else if(s.endsWith("/category-templates"))accounts.push({kind:"income",id:"salary",name:"Sueldo"});
      else return r.fulfill({status:403,json:{}});
    }
    return r.fulfill({headers:{"x-finansas-session-view":"a".repeat(64),"x-finansas-scope-view":"b".repeat(64)},json:{
      currency:"USD",facts:[],incomeMinor:"0",expenseMinor:"0",netMinor:"0",status:"ok",dependencies:{d1:"ok"},version:"a".repeat(40),
      user:{username:"demo"},books:[{familyId:"f",id:"b",name:"Hogar",familyName:"Familia",currency:"USD",kind:"household",role,timeZone:"America/Guayaquil"}],
      accounts,templates:[{key:"salary",kind:"income",name:"Sueldo",included:accounts.some(a=>a.id==="salary")}],
      entries:[],notifications:[],transfers:[],imports:[],reconciliations:[],batches:[],alerts:[],entities:[],holders:[],families:[],items:[],suppliers:[]}
    });
  });
  await page.goto(origin);
  const guide=page.locator("#first-run"),create=page.locator("#account-create"),entry=page.locator("#entry");
  const go=name=>guide.getByRole("button",{name,exact:true}).click();
  await guide.locator("button").first().waitFor();
  await guide.evaluate(node=>node.scrollIntoView({block:"start"}));
  await capture("inicio");
  for(const [action,kind,name] of [["Crear mi primera cuenta","cash","Banco principal"],["Crear rubro de gasto","expense","Internet"]]){
    await go(action);
    assert.equal(await create.locator("select").inputValue(),kind);
    await create.locator("input").fill(name);
    await create.locator(".field-hint").last().click();
    await page.locator("#field-explanation button").click();
    assert.equal(await create.locator("input").inputValue(),name);
    await create.locator("button").click();
  }
  await go("Elegir sugerencias");
  await page.check("#category-template-list input");
  await page.click("#category-template-apply-button");
  await guide.getByText("Registrar ingreso",{exact:true}).waitFor();
  await capture("listo");
  await go("Registrar gasto");
  assert.equal(await entry.locator("[name=category]").inputValue(),"x1");
  await entry.locator("[name=amount]").fill("35");
  await entry.locator("label:has([name=amount]) .field-hint").click();
  assert.match(await page.innerText("#field-explanation"),/35,50/);
  await capture("ayuda");
  await page.keyboard.press("Escape");
  assert.equal(await entry.locator("[name=amount]").inputValue(),"35");
  await entry.locator("label:has([name=mixed]) .field-hint").press("Space");
  await page.locator("#field-explanation button").click();
  assert.equal(await entry.locator("[name=mixed]").isChecked(),false);
  for(const width of [320,390,844,1280]){
    await page.setViewportSize({width,height:800});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"overflow "+width);
  }
  assert.equal(writes.length,3);
  role="reader";
  await page.reload();
  await page.waitForSelector("#books option",{state:"attached"});
  assert.ok(await guide.isHidden());
  assert.deepEqual(errors,[]);
  console.log("First account, expense, suggested income, inline help, draft and reader isolation OK");
} finally {await browser.close();}
