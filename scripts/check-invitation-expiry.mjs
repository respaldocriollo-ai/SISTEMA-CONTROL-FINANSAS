import {visitScreen} from "./visit-screen.mjs";
// Chromium, synthetic invites and local assets only. No network or real account.
import {setPreference} from "./preference-control.mjs";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
import {invitationExpiry} from "../src/identity/business-days.ts";
const {chromium}=createRequire(import.meta.url)("playwright-core");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??"/usr/bin/chromium"});
const origin="http://127.0.0.1";
const createdAt=Date.parse("2026-07-04T18:00:00Z"),expiresAt=invitationExpiry(createdAt);
assert.equal(expiresAt,Date.parse("2026-07-12T18:00:00Z"));
const entry={id:"a".repeat(32),role:"reader",createdAt,expiresAt};
let team={invitations:[entry]},errors=[];
try{
  const context=await browser.newContext({serviceWorkers:"block",timezoneId:"America/Guayaquil"});
  context.setDefaultTimeout(5000);
  await context.route("**/*",route=>{
    const request=route.request(),url=new URL(request.url());
    if(url.origin!==origin)return route.abort();
    const path=url.pathname;
    if(path.startsWith("/api/")){
      if(path.endsWith("/health"))return route.fulfill({json:{status:"ok"}});
      if(path.endsWith("/auth/me"))return route.fulfill({json:{user:{username:"test"}}});
      if(path.endsWith("/books"))return route.fulfill({headers:{"x-finansas-session-view":"a".repeat(64),"x-finansas-scope-view":"b".repeat(64)},json:{
        books:[{id:"one",familyId:"family",familyName:"Test",name:"Name",kind:"home",currency:"USD",timeZone:"UTC",role:"owner"}]}});
      if(path.endsWith("/invitations")){
        const platform=path.includes("/platform/");
        return route.fulfill({json:request.method()==="POST"?
          {id:entry.id,expiresAt,path:"/#"+(platform?"family-":"")+"invitation="+"d".repeat(64)}:
          platform?{enabled:true,invitations:[entry]}:team});
      }
      if(path.endsWith("/accounts"))return route.fulfill({json:{accounts:[]}});
      return route.fulfill({status:404,json:{}});
    }
    if(!/^\/(?:vendor\/)?[\w.-]*$/.test(path))return route.abort();
    const file=path==="/"?"/index.html":path;
    const contentType={js:"text/javascript",mjs:"text/javascript",css:"text/css",html:"text/html",png:"image/png",webmanifest:"application/manifest+json"}[file.split(".").pop()];
    if(!contentType)return route.abort();
    return route.fulfill({contentType,body:readFileSync(new URL("../public"+file,import.meta.url))});
  });
  const page=await context.newPage();
  page.on("pageerror",e=>errors.push(e.name));
  await page.clock.install({time:new Date(expiresAt-60000)});
  await page.goto(origin);
  await visitScreen(page,"invite-panel");
  await page.click("#invite-button");
  const label=page.locator("#invite-link-row + p"),input=page.locator("#invite-link");
  await input.waitFor();
  assert.match(await label.innerText(),/Vence.*12 jul 2026.*13:00:00 GMT-5/);
  const pending=page.locator("#pending-invitations");
  await pending.locator("summary").click();
  await pending.locator("li b").waitFor();
  team={invitations:[],nextCursor:"c".repeat(48)};
  await pending.getByText("Actualizar",{exact:true}).click();
  await pending.getByText("Siguientes",{exact:true}).waitFor();
  assert.ok(await input.isVisible());
  team={invitations:[]};
  await pending.getByText("Actualizar",{exact:true}).click();
  await label.getByText(/ya no está pendiente/).waitFor();
  assert.equal(await input.inputValue(),"");
  team={invitations:[entry]};
  await page.click("#invite-button");
  await pending.locator("li b").waitFor();
  await setPreference(page,"#locale","en");
  assert.match(await label.innerText(),/Expires.*GMT-5/);
  const platform=page.locator("#platform-panel");
  await visitScreen(page,"platform-panel");
  await platform.locator("[name=code]").fill("123456");
  await platform.locator("form button").click();
  const second=platform.locator("[name=invite]");
  await second.waitFor();
  await platform.getByText(/Expires.*Eight full days/).waitFor();
  await page.clock.fastForward(61000);
  for(const field of [input,second]){
    assert.equal(await field.inputValue(),"");
    assert.ok(await field.isHidden());
  }
  assert.equal(await page.getByText(/The link expired/).count(),2);
  assert.equal(await page.locator("#platform-panel li button,#pending-invitations li button").count(),0);
  assert.deepEqual(errors,[]);
  console.log("Team and platform invitation dates, pagination, refresh and expiry verified.");
}finally{await browser.close();}
