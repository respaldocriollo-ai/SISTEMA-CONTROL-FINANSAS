import {createRequire} from "node:module";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const {chromium}=createRequire(import.meta.url)("playwright-core");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??"/usr/bin/chromium",headless:true});
try{
  const page=await browser.newPage({viewport:{width:360,height:700}});
  page.setDefaultTimeout(8000);
  page.on("dialog",dialog=>dialog.accept(dialog.type()==="prompt"?"111111":undefined));
  const path="/#device-recovery="+"a".repeat(64);
  await page.route("**/*",async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin!=="http://127.0.0.1")return route.abort();
    if(url.pathname==="/")return route.fulfill({contentType:"text/html",body:`<!doctype html><meta charset="utf-8">
      <details id="platform-panel"><summary></summary></details>
      <script type="module">import {createPlatform} from "/platform.js";createPlatform(()=>"es").open();</script>`});
    if(url.pathname.endsWith("/invitations"))return route.fulfill({json:{enabled:true,invitations:[]}});
    if(url.pathname.endsWith("/directory"))return route.fulfill({json:url.searchParams.has("family")?
      {self:"a",members:[{id:"a",username:"admin",role:"owner"},{id:"b",username:"sample",projects:1}]}:
      {families:[{id:"house",name:"Casa",members:1,collaborators:1}]}});
    if(url.pathname.endsWith("/recover")){
      assert.deepEqual(req.postDataJSON(),{id:"house",userId:"b",code:"111111"});
      return route.fulfill({status:201,json:{path,expiresAt:Date.now()+86400000}});
    }
    if(!url.pathname.endsWith(".js"))return route.abort();
    return route.fulfill({contentType:"text/javascript",body:readFileSync(new URL("../public"+url.pathname,import.meta.url))});
  });
  await page.goto("http://127.0.0.1/");
  await page.getByText("Ver personas").click();
  await page.getByText("Recuperar dispositivo").click();
  const field=page.locator("[name=invite]");
  await field.waitFor();
  assert.equal(await field.inputValue(),"http://127.0.0.1"+path);
  const text=await page.locator("body").innerText();
  assert.match(text,/sample · 24 h/);
  assert.doesNotMatch(text,/192 horas/);
  await page.locator("#platform-panel > summary").click();
  await page.waitForFunction(()=>!document.querySelector("[name=invite]").value);
  console.log("Private device recovery link and expiry OK");
}finally{await browser.close();}
