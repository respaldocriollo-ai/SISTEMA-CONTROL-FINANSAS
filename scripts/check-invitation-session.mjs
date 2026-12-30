import {visitScreen} from "./visit-screen.mjs";
// Local Chromium + synthetic responses only. A shared "account" simulates a browser cookie.
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
const {chromium}=createRequire(import.meta.url)("playwright-core");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??"/usr/bin/chromium"});
const origin="http://127.0.0.1/";
const token="d".repeat(64);
const roles={old:"owner",member:"reader",independent:"owner"};
const errors=[];
try{
  const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:"block"});
  context.setDefaultTimeout(10000);
  context.on("page",page=>page.on("pageerror",e=>errors.push(e.name)));
  let account="old",offline=false,confirmations=0,roleChanged=false,checks=0;
  const listed=[
    {id:"pending1",createdAt:1,expiresAt:9000000000000},
    {id:"pending2",createdAt:2,expiresAt:9000000000000},
  ];
  await context.route("**/*",route=>{
    const request=route.request(),url=new URL(request.url());
    if(url.origin!==new URL(origin).origin)return route.abort();
    const path=url.pathname;
    if(path.startsWith("/api/")){
      assert.ok(!request.url().includes(token) && !request.headers().referer?.includes(token));
      if(path.endsWith("/health"))return route.fulfill({json:{status:"ok"}});
      if(path.endsWith("/auth/me"))return offline?route.abort():route.fulfill({json:{user:{username:account}}});
      if(path.endsWith("/books")){
        checks++;
        const role=roleChanged?"reader":roles[account];
        const names=account==="old"?["First","Second"]:[account];
        return route.fulfill({headers:{
          "x-finansas-session-view":({old:"a",member:"b",independent:"c"})[account].repeat(64),
          "x-finansas-scope-view":(roleChanged?"e":"f").repeat(64)
        },json:{books:names.map(familyId=>({
          id:"one",familyId,familyName:familyId,name:familyId,kind:"project",currency:"USD",timeZone:"UTC",role
        }))}});
      }
      if(path.endsWith("/platform/invitations"))return route.fulfill({json:{enabled:account==="old",invitations:listed}});
      if(path.endsWith("/platform/invitations/revoke")){
        const {id}=request.postDataJSON();
        listed.splice(listed.findIndex(i=>i.id===id),1);
        return route.fulfill({status:404,json:{code:"INVITATION_UNAVAILABLE"}});
      }
      if(path.endsWith("/invitations/enroll"))return route.fulfill({json:{uri:"test",setupKey:"SYNTHETIC",enrollment:"test"}});
      if(path.endsWith("/invitations/confirm")){
        confirmations++;
        account=path.includes("/platform/")?"independent":"member";
        return route.fulfill({json:{backupCodes:["SYNTHETIC"]}});
      }
      if(path.endsWith("/accounts"))return route.fulfill({json:{accounts:[]}});
      return route.fulfill({status:404,json:{}});
    }
    if(request.method()!=="GET" || !/^\/(?:vendor\/)?[\w.-]*$/.test(path))return route.abort();
    const file=path==="/"?"/index.html":path;
    const contentType={js:"text/javascript",mjs:"text/javascript",css:"text/css",html:"text/html",png:"image/png",webmanifest:"application/manifest+json"}[file.split(".").pop()];
    if(!contentType)return route.abort();
    return route.fulfill({contentType,body:readFileSync(new URL("../public"+file,import.meta.url))});
  });

  const page=await context.newPage();
  const ready=async(tab,name)=>tab.locator('#books option[value="'+name+':one"]').waitFor({state:"attached"});
  await page.goto(origin);
  await ready(page,"Second");
  const platform=page.locator("#platform-panel");
  await visitScreen(page,"platform-panel");
  await platform.locator("[name=code]").fill("123456");
  page.once("dialog",dialog=>dialog.accept());
  await platform.locator("li button").first().click();
  await platform.getByText(/Este enlace ya/).waitFor();
  assert.equal(await platform.locator("li button").count(),1);
  assert.ok(await platform.isVisible());

  const open=async kind=>{
    await page.evaluate(hash=>{location.hash=hash;},kind+"="+token);
    await page.locator("#activation-start").waitFor();
    assert.equal(page.url(),origin);
    assert.equal(await page.evaluate(()=>history.state),null);
    assert.ok(await page.locator("#workspace").isHidden());
  };
  await open("invitation");
  await page.goBack();
  await ready(page,"Second");
  assert.equal(page.url(),origin);
  await open("family-invitation");
  await page.click("#activation-back");
  await ready(page,"Second");

  const peers=await Promise.all(Array.from({length:3},async()=>{
    const tab=await context.newPage();
    await tab.goto(origin);
    await ready(tab,"Second");
    return tab;
  }));
  // A role change with an unchanged cookie must hide manager-only controls.
  const peer=peers[0];
  await peer.evaluate(()=>window.dispatchEvent(new PageTransitionEvent("pagehide",{persisted:true})));
  roleChanged=true;
  await peer.evaluate(()=>window.dispatchEvent(new PageTransitionEvent("pageshow",{persisted:true})));
  await peer.waitForFunction(()=>document.querySelector("#invite-panel").hidden && document.querySelector("#books option"));
  await ready(peer,"Second");
  roleChanged=false;
  for(const [index,kind] of ["invitation","family-invitation"].entries()){
    await open(kind);
    const start=page.locator("#activation-start");
    await start.locator("[name=username]").fill("test.user");
    await start.locator("[name=password]").fill("synthetic-placeholder");
    if(index===1){
      await start.locator("[name=familyName]").fill("Synthetic");
      await start.locator("[name=homeName]").fill("Home");
      await start.locator("[name=acceptCurrency]").check();
    }
    await page.click("#activation-next");
    const code=page.locator("#activation-verify [name=code]");
    await code.fill("000000");
    offline=true;
    await page.click("#activation-confirm");
    await page.locator("#activation-status").filter({hasText:"No pudimos comprobar"}).waitFor();
    assert.equal(confirmations,index);
    offline=false;
    page.once("dialog",dialog=>dialog.dismiss());
    await page.click("#activation-confirm");
    await page.locator("#activation-status").filter({hasText:"Tu sesión continúa"}).waitFor();
    assert.equal(confirmations,index);
    await code.fill("000001");
    page.once("dialog",dialog=>dialog.accept());
    await page.click("#activation-confirm");
    await page.locator("#activation-complete").waitFor();
    assert.equal(confirmations,index+1);
    await Promise.all(peers.map(tab=>ready(tab,account)));
    for(const tab of peers){
      assert.equal(await tab.locator("#books option").count(),1);
      assert.doesNotMatch(await tab.locator("#workspace").textContent(),/First|Second/);
    }
    await page.click("#activation-done");
    await ready(page,account);
  }
  assert.ok(checks<30);
  assert.deepEqual(errors,[]);
  console.log("OK Chromium · ambas invitaciones, sesión activa, tres pestañas, Atrás, reintento, permisos y revocación simultánea");
}finally{await browser.close();}
