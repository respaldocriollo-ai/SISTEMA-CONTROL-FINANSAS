import {visitScreen,selectBook,assertUnavailable} from "./visit-screen.mjs";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
const {chromium}=createRequire(import.meta.url)("playwright-core");
import {randomBytes} from "node:crypto";
import {enrollmentCode} from "./check-enrollment.ts";
import {inviteSupervisor,assignSupervisor,editSupervisor,revokeSupervisor} from "./check-supervisor-management.mjs";
import {setPreference} from "./preference-control.mjs";

export async function checkSupervision(origin,owner){
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??"/usr/bin/chromium"});
  const errors=[];
  async function open(token){
    const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:"block",reducedMotion:"reduce",isMobile:true,hasTouch:true});
    page.setDefaultTimeout(18000);
    page.on("pageerror",e=>errors.push(e.name));
    await page.route("**/*",async route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin)return route.abort();
      if(!url.pathname.startsWith("/api/")||!token)return route.continue();
      const response=await route.fetch({headers:{...await route.request().allHeaders(),cookie:"__Host-finansas_session="+token},maxRedirects:0});
      return route.fulfill({response});
    });
    return page;
  }
  async function enroll(user,token){
    const page=await open();
    await page.goto(origin+"/#invitation="+token);
    await page.fill("#activation [name=username]",user);
    await page.fill("#activation [name=password]",randomBytes(24).toString("hex"));
    await page.click("#activation-next");
    await page.waitForSelector("#activation-key");
    const key=await page.locator("#activation-key").textContent();
    assert.ok(key && await page.isVisible("#activation-qr"));
    await page.fill("#activation [name=code]",await enrollmentCode(key));
    await page.click("#activation-confirm");
    await page.waitForSelector("#activation-done");
    assert.equal(await page.locator("#activation-codes li").count(),8);
    await page.click("#activation-done");
    await page.waitForSelector("#install-welcome");
    await visitScreen(page,"workspace-title");
    await page.waitForSelector("#supervision");
    for(const id of ["entry","journal","closure-panel","supervisor-management","cashier-access","telegram-profile","family-devices","manage-panel","offline-settings","platform-panel","invite-panel","quick-entry","new-family"]){
      if(["journal","quick-entry","offline-settings"].includes(id)){
        assert.ok(await page.locator("#"+id).evaluate(el=>!!el.closest("[hidden]")),id);
      } else await assertUnavailable(page,id);
    }
    assert.ok(await page.locator("#install-panel").evaluate(el=>!el.hidden));
    assert.deepEqual(await page.locator("[data-help-topic]").evaluateAll(ns=>ns.map(n=>n.dataset.helpTopic).sort()),["install","supervision","trusted"]);
    await page.click("#supervision > button");
    await page.locator('[data-help-topic=supervision] button:last-child').click();
    await page.locator("#guided-tour").waitFor();
    await page.locator("#guided-tour .guide-close").click();
    await visitScreen(page,"workspace-title");
    return page;
  }
  async function report(page,expected,excluded){
    await page.fill("#supervision [name=date]","2025-01-01");
    await page.click("#supervision form button");
    await page.waitForSelector("[data-supervisor-format=pdf]");
    const text=await page.locator("#supervision-result").innerText();
    assert.ok(text.includes(expected)&&!text.includes(excluded)&&!text.includes("SECRET-NOTE"));
    for(const width of [320,844,1280,390]){
      await page.setViewportSize({width,height:width===844?390:844});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Overflow "+width);
    }
  }
  try{
    const admin=await open(owner);
    await admin.goto(origin);
    const a=await enroll("super-alpha",await inviteSupervisor(admin,["cash"]));
    const b=await enroll("super-beta",await inviteSupervisor(admin,["private"]));
    assert.deepEqual(await a.locator("#supervision option").allTextContents(),["Money"]);
    assert.deepEqual(await b.locator("#supervision option").allTextContents(),["Bank"]);
    await report(a,"25,00 USD","90,00 USD");
    assert.match(await a.locator("#supervision-result").innerText(),/35,00 USD[\s\S]*15,00 USD[\s\S]*20,00 USD/);
    await report(b,"90,00 USD","25,00 USD");
    for(const format of ["pdf","xlsx"]){
      const [download]=await Promise.all([a.waitForEvent("download"),a.click("[data-supervisor-format="+format+"]")]);
      assert.equal(await download.failure(),null);
      assert.ok(download.suggestedFilename().endsWith("."+format));
    }
    await setPreference(a,"#locale","en");
    assert.match(await a.innerText("#supervision-title"),/Cash supervision/);
    const denied=await a.evaluate(async()=>{
      const cut="cash-cut-report?from=2025-01-01&to=2025-01-01&";
      const paths=[cut+"familyId=other&accountId=cash",cut+"familyId=home&accountId=private","entries?familyId=home","supervisors?familyId=home","summary?familyId=home"];
      return Promise.all(paths.map(async path=>(await fetch("/api/v1/books/one/"+path)).status));
    });
    assert.deepEqual(denied,denied.map(()=>404));
    await editSupervisor(admin,"super-alpha",["private"]);
    let downloads=0;
    a.on("download",()=>downloads++);
    await a.click("[data-supervisor-format=pdf]");
    await a.waitForFunction(()=>document.querySelector("#supervision select")?.value==="private");
    assert.equal(downloads,0);
    assert.equal(await a.innerText("#supervision-result"),"");
    await selectBook(admin,"home:two");
    await assignSupervisor(admin,"super-alpha",["cash"]);
    await a.reload();
    await a.waitForFunction(()=>document.querySelector("#books")?.options.length===2);
    await selectBook(admin,"home:one");
    await revokeSupervisor(admin,"super-beta");
    await b.click("[data-supervisor-format=xlsx]");
    await b.waitForSelector("#login");
    assert.equal(await b.innerText("#supervision-result"),"");
    assert.deepEqual(errors,[]);
    console.log("Mobile supervision OK: two invitations with MFA, isolated scopes, read-only cuts, help, downloads, replacement and revocation.");
  } finally{await browser.close();}
}
