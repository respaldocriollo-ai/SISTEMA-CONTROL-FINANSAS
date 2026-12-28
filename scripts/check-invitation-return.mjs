// Local Chromium, real app and manifest, intercepted synthetic responses only.
import {setPreference} from "./preference-control.mjs";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
import {checkInstall} from "./check-install.mjs";
const {chromium}=createRequire(import.meta.url)("playwright-core");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??"/usr/bin/chromium",headless:true});
const origin="http://127.0.0.1/";
const synthetic="d".repeat(64);
try{
  const page=await browser.newPage({viewport:{width:320,height:720}});
  page.setDefaultTimeout(6000);
  const errors=[],enrollments=[];
  page.on("pageerror",error=>errors.push(error.name));
  let starts=0,enabled=true;
  let outcome="expired",signedIn=false;
  await page.route("**/*",route=>{
    const request=route.request(),url=new URL(request.url());
    if(url.origin!==new URL(origin).origin) return route.abort();
    const path=url.pathname;
    if(path.startsWith("/api/")){
      assert.ok(!request.url().includes(synthetic) && !request.headers().referer?.includes(synthetic));
      if(path.endsWith("/health"))return route.fulfill({json:{status:"ok"}});
      if(path.endsWith("/auth/me"))return route.fulfill({status:signedIn?200:401,json:{}});
      if(path.endsWith("/books"))return route.fulfill({headers:{"x-finansas-session-view":"a".repeat(64),"x-finansas-scope-view":"b".repeat(64)},json:{books:[]}});
      if(path.endsWith("/invitations/enroll")){
        enrollments.push(path);
        assert.ok(request.postDataJSON().token===synthetic);
        if(outcome==="expired")return route.fulfill({status:404,json:{code:"INVITATION_UNAVAILABLE"}});
        if(outcome==="busy")return route.fulfill({status:429,json:{code:"RATE_LIMIT"}});
        return route.fulfill({json:{uri:"test",setupKey:"SYNTHETIC",enrollment:"test"}});
      }
      if(path.endsWith("/invitations/confirm")){
        if(outcome==="code")return route.fulfill({status:401,json:{code:"INVALID_CREDENTIALS"}});
        if(outcome==="late")return route.fulfill({status:404,json:{code:"INVITATION_UNAVAILABLE"}});
        signedIn=true;
        return route.fulfill({json:{backupCodes:["SYNTHETIC"]}});
      }
      if(path.endsWith("/auth/recovery/confirm")){
        signedIn=true;
        return route.fulfill({json:{backupCodes:["EXAMPLE"]}});
      }
      if(path.endsWith("/telegram/link")){
        if(request.method()==="GET")return route.fulfill({json:{enabled,status:"unlinked"}});
        starts++;
        return route.fulfill({json:{enabled,status:"pending",id:crypto.randomUUID(),expiresAt:Date.now()+300000,url:"https://t.me/ExampleBot?start="+synthetic}});
      }
      if(path.endsWith("/auth/recovery"))return route.fulfill({json:{uri:"test",setupKey:"SYNTHETIC",recovery:"test"}});
      return route.fulfill({status:404,json:{}});
    }
    if(request.method()!=="GET" || !/^\/(?:vendor\/)?[\w.-]*$/.test(path))return route.abort();
    const file=path==="/"?"/index.html":path;
    const contentType={js:"text/javascript",mjs:"text/javascript",css:"text/css",html:"text/html",png:"image/png",webmanifest:"application/manifest+json"}[file.split(".").pop()];
    if(!contentType)return route.abort();
    return route.fulfill({contentType,body:readFileSync(new URL("../public"+file,import.meta.url))});
  });
  const back=page.locator("#activation-back");
  const start=page.locator("#activation-start");
  const submit=async()=>{
    await start.locator("[name=username]").fill("test.user");
    await start.locator("[name=password]").fill("unused-synthetic");
    await page.locator("#activation-next").click();
  };
  async function open(kind="invitation"){
    await page.goto(origin+"?test=1#"+kind+"="+synthetic);
    await start.waitFor();
    assert.equal(page.url(),origin);
    assert.equal(await page.evaluate(()=>history.state),null);
  }
  async function login(){
    await back.click();
    await page.locator("#login").waitFor();
    assert.ok(await page.locator("#login input[name=username]").evaluate(el=>document.activeElement===el));
    assert.equal(page.url(),origin);
    assert.equal(await start.locator("[name=password]").inputValue(),"");
    assert.equal(await page.locator("#activation-key").textContent(),"");
    assert.ok(await page.evaluate(value=>![JSON.stringify(localStorage),JSON.stringify(sessionStorage),document.body.textContent].some(text=>text.includes(value)),synthetic));
  }
  await open();
  await login();
  assert.equal(enrollments.length,0);
  for(const fragment of ["invitation=bad","invitation="+synthetic+"&invitation="+synthetic]){
    await page.goto(origin+"?test=1#"+fragment);
    await back.waitFor();
    assert.ok(await start.isHidden());
    await login();
  }
  assert.equal(enrollments.length,0);
  for(const kind of ["invitation","family-invitation"]){
    await open(kind);
    if(kind==="family-invitation"){
      await start.locator("[name=familyName]").fill("Synthetic");
      await start.locator("[name=homeName]").fill("Home");
      await start.locator("[name=acceptCurrency]").check();
    }
    await submit();
    await start.waitFor({state:"hidden"});
    assert.match(await page.locator("#activation-status").innerText(),/No se puede usar/);
    assert.ok(await back.evaluate(el=>el===document.activeElement));
    await setPreference(page,"#locale","en");
    assert.equal(await back.textContent(),"Go to sign in");
    assert.match(await page.locator("#activation-status").innerText(),/invitation is unavailable/);
    await login();
    await setPreference(page,"#locale","es");
  }
  await open("device-recovery");
  await submit();
  await page.locator("#activation-verify").waitFor();
  assert.match(await page.locator("#activation-qr-label").innerText(),/Telegram/);
  await login();
  outcome="busy";
  await open();
  await submit();
  await page.locator("#activation-status").filter({hasText:"No se pudo"}).waitFor();
  assert.ok(await start.isVisible());
  outcome="code";
  await submit();
  const code=page.locator("#activation-verify [name=code]");
  await code.fill("000000");
  await page.click("#activation-confirm");
  await page.locator("#activation-status").filter({hasText:"No se pudo"}).waitFor();
  assert.ok(await code.isVisible());
  outcome="late";
  await page.click("#activation-confirm");
  await code.waitFor({state:"hidden"});
  assert.equal(await page.locator("#activation-qr").getAttribute("src"),null);
  await login();
  await page.setViewportSize({width:1440,height:900});
  await open();
  outcome="ok";
  await submit();
  await code.fill("000000");
  await page.click("#activation-confirm");
  await page.locator("#activation-done").waitFor();
  assert.ok(await page.isHidden("#activation-relink"));
  await page.click("#activation-done");
  await page.locator("#install-welcome").waitFor();
  assert.equal(page.url(),origin);
  await page.click("#install-panel > summary");
  for(const [agent,match] of [["iPhone",/Compartir/],["Android",/pantalla de inicio/],["Macintosh Safari",/Dock/],["Firefox",/Marcadores/],["Chrome",/Chrome o Edge/]]){
    await page.evaluate(value=>Object.defineProperty(navigator,"userAgent",{value,configurable:true}),agent);
    await setPreference(page,"#locale","en");
    await setPreference(page,"#locale","es");
    assert.match(await page.locator("#install-help").textContent(),match);
  }
  await checkInstall(page);
  await open();
  await back.click();
  await page.locator("#workspace").waitFor();
  assert.ok(await page.locator("#login").isHidden());
  for(const kind of ["recovery","replacement","disabled"]){
    signedIn=false;
    enabled=kind!=="disabled";
    const before=starts;
    if(kind==="replacement")await open("device-recovery");
    else {
      await page.goto(origin+"?recover=1");
      await page.click("#show-recovery");
      await start.locator("[name=backup]").fill(synthetic);
    }
    await submit();
    await code.fill("000000");
    if(kind==="replacement")await page.fill("#replacement-device-name","New phone");
    await page.click("#activation-confirm");
    await page.locator("#activation-relink").waitFor();
    assert.equal(starts,before);
    await page.click("#activation-relink");
    await page.locator(enabled?".telegram-qr":"[data-tg=disabled]").waitFor();
    assert.equal(starts,before+Number(enabled));
    assert.equal(await page.locator("#activation-codes li").count(),0);
    assert.equal(await page.locator("#activation-qr").getAttribute("src"),null);
    if(enabled)assert.ok(await page.isVisible("[data-tg=chat]"));
  }
  assert.deepEqual(errors,[]);
  console.log("Invitation return: existing session, clean URL, unavailable/invalid links, QR cleanup, recovery and installation verified.");
}finally{await browser.close();}
