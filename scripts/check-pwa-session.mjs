import {visitScreen} from "./visit-screen.mjs";
// Only invoked from the isolated smoke-pwa-session-local.sh fixture.
import assert from "node:assert/strict";
import {readFileSync,copyFileSync} from "node:fs";
import {createRequire} from "node:module";
import {totpAt} from "../src/identity/crypto.ts";

const origin=process.argv[2];
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
const candidate=readFileSync("candidate.js","utf8");
assert.ok(candidate.includes("pwa-unavailable"));
const fixture=JSON.parse(readFileSync(".wrangler/local-fixture/account.json","utf8"));
const {chromium}=createRequire(import.meta.url)("playwright-core");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??"/usr/bin/chromium"});
try{
  const errors=[];
  async function login(width,label,offset){
    const page=await browser.newPage({viewport:{width,height:800},locale:width===320?"es-EC":"en-US",serviceWorkers:"allow"});
    page.setDefaultTimeout(15000);
    page.on("pageerror",()=>errors.push("Unhandled browser error"));
    await page.goto(origin);
    await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
    await page.fill("#login [name=username]","piloto");
    await page.fill("#login [name=password]",fixture.password);
    await page.check("#login [name=trust]");
    await page.fill("#login [name=deviceName]",label);
    const step=Math.floor(Date.now()/30000)+offset;
    await page.fill("#login [name=code]",await totpAt(Uint8Array.from(Buffer.from(fixture.totpHex,"hex")),step));
    await page.click("#login button[type=submit]");
    await page.locator("#workspace").waitFor();
    await page.evaluate(async()=>{
      const shell=await caches.open("finansas-pwa-v0");
      await shell.put("/",new Response("OLD SHELL"));
    });
    return page;
  }
  const mobile=await login(320,"Phone",0);
  const desktop=await login(1280,"Computer",1);
  console.log("Real local sign-ins passed");
  // Wrangler dev can serve new bytes while still returning 304 for the old validator.
  const oldTag=(await fetch(origin+"/pwa-service-worker.js")).headers.get("etag");
  assert.ok(oldTag,"Expected a local asset ETag");
  copyFileSync("candidate.js","public/pwa-service-worker.js");
  for(let attempt=0;attempt<50;attempt++){
    const response=await fetch(origin+"/pwa-service-worker.js",{headers:{"if-none-match":oldTag}});
    if(response.status===200&&(await response.text())===candidate)break;
    if(attempt===49)throw Error("Wrangler did not serve the updated worker");
    await new Promise(resolve=>setTimeout(resolve,250));
  }
  for(const page of [desktop,mobile]){

    await page.evaluate(async()=>{await (await navigator.serviceWorker.ready).update();});
    for(let attempt=0;attempt<50;attempt++){
      if(!await page.evaluate(async()=> (await caches.keys()).includes("finansas-pwa-v0")))break;
      if(attempt===49)throw Error("Old shell not retired");
      await new Promise(resolve=>setTimeout(resolve,250));
    }
    await page.reload();
    await page.locator("#books").selectOption("synthetic-family:synthetic-shop");
    await visitScreen(page,"cash-cut");
    await page.locator("#cash-cut-form button").click();
    await page.locator("#cash-cut-downloads").waitFor();
    await page.context().setOffline(true);
    const response=await page.reload();
    assert.equal(response.status(),503);
    assert.equal(response.fromServiceWorker(),true);
    await page.locator("#pwa-unavailable").waitFor();
    assert.doesNotMatch(await page.locator("body").innerText(),/Negocio de pruebas|Efectivo de caja|piloto/i);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.context().setOffline(false);
    await page.click("#pwa-unavailable a");
    await page.locator("#workspace").waitFor();
    assert.deepEqual(await page.evaluate(()=>caches.keys()),[]);
    console.log("Worker updated, cash report and offline return passed",page.viewportSize().width);
  }
  await mobile.context().setOffline(true);
  await mobile.reload();
  await mobile.locator("#pwa-unavailable").waitFor();
  const result=await desktop.evaluate(async()=>{
    const path="/api/v1/auth/devices";
    const {devices}=await (await fetch(path)).json();
    const phone=devices.find(d=>d.label==="Phone"&&!d.current);
    if(!phone)return false;
    return (await fetch(path+"/"+phone.id,{method:"DELETE"})).ok;
  });
  assert.ok(result);
  await mobile.context().setOffline(false);
  await mobile.click("#pwa-unavailable a");
  await mobile.locator("#login").waitFor();
  assert.ok(await mobile.isHidden("#workspace"));
  assert.equal(await mobile.evaluate(async()=> (await fetch("/api/v1/books")).status),401);
  await mobile.fill("#login [name=username]","piloto");
  await mobile.fill("#login [name=password]",fixture.password);
  await mobile.fill("#login [name=code]","000000");
  const [denied]=await Promise.all([mobile.waitForResponse(origin+"/api/v1/auth/login"),mobile.click("#login button[type=submit]")]);
  assert.equal(denied.status(),403);
  assert.equal((await denied.json()).code,"DEVICE_REVOKED");
  assert.equal(await desktop.evaluate(async()=> (await fetch("/api/v1/books")).status),200);
  assert.deepEqual(errors,[]);
  console.log("Offline phone revoked, blocked on return, desktop session unaffected");
}finally{await browser.close();}
