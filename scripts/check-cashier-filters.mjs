// Real controls, synthetic accounts. Every request is intercepted before network access.
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";

const {chromium}=createRequire(import.meta.url)("playwright-core");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??"/usr/bin/chromium"});
try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(4500);
  const messages=[],writes=[];
  page.on("pageerror",error=>messages.push(error.message));
  const accounts=[
    {id:"a",kind:"cash",name:"Obstetricia"},{id:"sales",kind:"income",name:"Consulta"},
    {id:"b",kind:"cash",name:"Médica general"},{id:"bills",kind:"expense",name:"Papelería"},
    ...Array.from({length:18},(_,i)=>({id:"sale-"+i,kind:"income",name:"Servicio "+i})),
  ];
  let ids=["a","sales"];
  await page.route("**/*",route=>{
    const req=route.request();
    const {origin,pathname}=new URL(req.url());
    if(origin!=="http://127.0.0.1")return route.abort();
    if(pathname==="/")return route.fulfill({contentType:"text/html",body:readFileSync(new URL("../public/index.html",import.meta.url))});
    if(pathname==="/app.js")return route.fulfill({contentType:"text/javascript",body:`
      import {createCashierAccess} from "./cashier-access.js";
      import {fieldHelp} from "./field-help.js";
      const get=id=>document.getElementById(id);
      for(const id of ["workspace","journal"]) get(id).hidden=false;
      let language="es";
      const app=createCashierAccess(()=>language);
      fieldHelp(()=>language);
      app.open({familyId:"f",id:"project",name:"Proyecto",role:"administrator",kind:"project"});
      get("cashier-access").open=true;
      window.toEnglish=()=>{language="en";app.render()};
    `});
    if(pathname.endsWith("/accounts"))return route.fulfill({json:{accounts}});
    if(pathname.endsWith("/cashiers"))return route.fulfill({json:{grants:[{id:"grant",username:"demo",accounts:accounts.filter(a=>ids.includes(a.id))}]}});
    if(pathname.endsWith("/cashiers/grant")&&req.method()==="PUT"){
      const body=req.postDataJSON();
      writes.push(body);
      ids=body.accountIds;
      return route.fulfill({json:{}});
    }
    if(!/^\/[a-z-]+\.(css|js)$/.test(pathname))return route.abort();
    return route.fulfill({path:new URL("../public"+pathname,import.meta.url).pathname});
  });
  await page.goto("http://127.0.0.1/");
  const panel=page.locator("#cashier-access");
  const check=id=>panel.locator('input[type="checkbox"][value="'+id+'"]');
  const search=panel.locator("input[type=search]");
  const filter=panel.locator("[data-scope-filter]");
  const count=panel.locator("[data-scope-count]");
  const visible=()=>panel.locator("input[type=checkbox]:visible").count();
  await panel.getByRole("button",{name:"Editar permisos"}).click();
  assert.match(await panel.innerText(),/sincroni[cz]/i);
  assert.match(await count.innerText(),/2.*20/);
  for(const width of [320,390]){
    await page.setViewportSize({width,height:844});
    assert.equal(await panel.evaluate(element=>element.scrollWidth-element.clientWidth),0);
  }
  await filter.selectOption("cash");
  assert.equal(await visible(),2);
  await search.fill("medica");
  await search.press("Enter");
  assert.equal(await visible(),1);
  await check("b").check();
  assert.match(await count.innerText(),/3.*20/);
  assert.match(await panel.innerText(),/Ocultas por el filtro · 2/);
  await search.fill("missing");
  assert.equal(await visible(),0);
  await search.fill("");
  await filter.selectOption("selected");
  assert.equal(await visible(),3);
  assert.deepEqual(writes,[]);
  await filter.selectOption("income");
  for(let i=0;i<17;i++)await check("sale-"+i).check();
  assert.ok(await check("sale-17").isDisabled());
  assert.match(await count.innerText(),/20.*20/);
  for(let i=0;i<17;i++)await check("sale-"+i).uncheck();
  await page.evaluate(()=>window.toEnglish());
  assert.ok(await check("b").isChecked());
  await filter.selectOption("expense");
  assert.equal(await visible(),1);
  assert.ok(!await check("bills").isChecked());
  page.once("dialog",dialog=>dialog.accept());
  await panel.getByRole("button",{name:"Save changes"}).click();
  await panel.getByText("Permissions updated.",{exact:true}).waitFor();
  assert.deepEqual(writes,[{accountIds:["a","sales","b"]}]);
  assert.deepEqual(messages,[]);
  console.log("PASS: mobile filters preserve existing grants, no implicit selection, 20-option cap, English edit and exact PUT");
}finally{await browser.close();}
