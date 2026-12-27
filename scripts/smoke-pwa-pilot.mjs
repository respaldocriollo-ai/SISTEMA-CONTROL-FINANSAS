// Anonymous verification on the pinned Finansas pilot only. No stored browser profile.
import assert from "node:assert/strict";
import {createRequire} from "node:module";
const {chromium}=createRequire(import.meta.url)("playwright-core");
const [revision]=process.argv.slice(2);
assert.match(revision??"",/^[a-f0-9]{40}$/);
const origin="https://sistema-control-finansas-piloto.mundo-aventuras-saber.workers.dev";
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??"/usr/bin/chromium",headless:true,
  ...(process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY}}:{})});
try{
  for(const [locale,width,height] of [["es-EC",390,844],["en-US",1024,768]]){
    const context=await browser.newContext({locale,viewport:{width,height},serviceWorkers:"allow"});
    try{
      const page=await context.newPage();
      const errors=[];
      page.on("pageerror",e=>errors.push(e.name));
      const check=async()=>{
        const response=await context.request.get(origin+"/api/v1/health",{maxRedirects:0});
        assert.equal(response.status(),200);
        assert.equal((await response.json()).version,revision);
      };
      await check();
      const res=await page.goto(origin+"/",{waitUntil:"load"});
      assert.equal(res.status(),200);
      await page.waitForFunction(()=>!!navigator.serviceWorker?.controller,null,{timeout:30000});
      const worker=await page.evaluate(async()=>{
        const reg=await navigator.serviceWorker.ready;
        return [reg.scope,reg.active?.scriptURL,reg.updateViaCache];
      });
      assert.deepEqual(worker,[origin+"/",origin+"/pwa-service-worker.js","none"]);
      assert.deepEqual(await page.evaluate(()=>caches.keys()),[]);
      await context.setOffline(true);
      const unavailable=await page.reload({waitUntil:"domcontentloaded"});
      assert.equal(unavailable.status(),503);
      assert.equal(unavailable.fromServiceWorker(),true);
      assert.equal(unavailable.headers()["cache-control"],"no-store");
      const link=page.locator("#pwa-unavailable a");
      assert.equal(await link.getAttribute("href"),"/");
      assert.equal(await page.locator("input,form").count(),0);
      await context.setOffline(false);
      await Promise.all([page.waitForEvent("load"),link.click()]);
      assert.equal(page.url(),origin+"/");
      await page.locator("#stable-login-link").waitFor({state:"attached"});
      assert.deepEqual(await page.evaluate(()=>caches.keys()),[]);
      const denied=await page.evaluate(async()=> (await fetch("/api/v1/books/synthetic-home/entries?familyId=synthetic-family")).status);
      assert.equal(denied,401);
      await check();
      assert.deepEqual(errors,[]);
      console.log("Verified published PWA",locale,width,"offline 503, retry, anonymous 401, empty Cache Storage");
    }finally{await context.close();}
  }
}finally{await browser.close();}
