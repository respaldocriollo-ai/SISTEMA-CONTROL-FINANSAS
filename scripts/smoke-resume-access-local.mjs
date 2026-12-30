// Run only through node scripts/smoke-team-race-local.mjs --resume
import {visitScreen} from "./visit-screen.mjs";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {totpAt} from "../src/identity/crypto.ts";

export async function checkResume(origin,session,secret,withdraw){
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
  const {chromium}=createRequire(import.meta.url)("playwright-core");
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??"/usr/bin/chromium"});
  let page;
  try{
    page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:"reduce",serviceWorkers:"block"});
    page.setDefaultTimeout(15000);
    const errors=[];
    page.on("pageerror",()=>errors.push("unhandled page error"));
    let offline=false;
    const pending=new Set();
    async function handle(route){
      const url=new URL(route.request().url());
      if(url.origin!==origin) return route.abort();
      if(!url.pathname.startsWith("/api/"))return route.continue();
      if(offline && url.pathname==="/api/v1/books")return route.abort();
      const result=await route.fetch({headers:{...await route.request().allHeaders(),cookie:"__Host-finansas_session="+session},maxRedirects:0});
      await route.fulfill({response:result});
    }
    await page.route("**/*",route=>{
      const work=handle(route);
      pending.add(work);
      return work.finally(()=>pending.delete(work));
    });
    await page.goto(origin);
    await page.locator('#books option[value="home:one"]').waitFor({state:"attached"});
    assert.equal(await page.locator("#books option").count(),3);
    await page.locator('#navigation [data-target="entry"]:not([hidden])').waitFor({state:"attached"});
    await visitScreen(page,"entry");
    const draft=page.locator("#entry [name=note]");
    await draft.fill("Private unfinished entry");
    const cover=page.locator("#resume-access");
    const hide=()=>page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent("pagehide",{persisted:true})));
    const resume=()=>page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent("pageshow",{persisted:true})));
    await hide();
    await cover.waitFor();
    assert.ok(await draft.isHidden());
    offline=true;
    await resume();
    await cover.getByRole("button").waitFor();
    await page.keyboard.press("Escape");
    assert.ok(await cover.isVisible());
    assert.ok(await draft.isHidden());
    offline=false;
    await cover.getByRole("button").click();
    await cover.waitFor({state:"hidden"});
    assert.equal(await draft.inputValue(),"Private unfinished entry");
    await hide();
    await cover.waitFor();
    await withdraw(await totpAt(secret,Math.floor(Date.now()/30000)));
    await Promise.all([page.waitForEvent("framenavigated",frame=>frame===page.mainFrame()),resume()]);
    await page.locator('#books option[value="other:one"]').waitFor({state:"attached"});
    assert.equal(await page.locator("#books option").count(),1);
    assert.equal(await page.inputValue("#books"),"other:one");
    assert.equal(await draft.inputValue(),"");
    assert.doesNotMatch(await page.locator("#workspace").textContent(),/Local shop|Hidden shop|Private unfinished entry/);
    assert.ok(await page.locator("#invite-panel").isHidden());
    while(pending.size)await Promise.all([...pending]);
    assert.deepEqual(errors,[]);
    console.log("OK Chromium · retorno sin red, conservación de borrador y retirada de una sola familia");
  }finally{
    try { await page?.unrouteAll({behavior:"wait"}); }
    finally { await browser.close(); }
  }
}
