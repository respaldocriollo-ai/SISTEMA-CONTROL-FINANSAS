import {visitScreen} from "./visit-screen.mjs";
// Run only through node scripts/smoke-team-race-local.mjs --members
import {setPreference} from "./preference-control.mjs";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {totpAt} from "../src/identity/crypto.ts";

export async function checkMembers(origin,session,secret){
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
  const {chromium}=createRequire(import.meta.url)("playwright-core");
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??"/usr/bin/chromium"});
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:"reduce",serviceWorkers:"block"});
    page.setDefaultTimeout(15000);
    const errors=[];
    page.on("pageerror",()=>errors.push("unhandled page error"));
    await page.route("**/*",async route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin) return route.abort();
      if(!url.pathname.startsWith("/api/"))return route.continue();
      const result=await route.fetch({headers:{...await route.request().allHeaders(),cookie:"__Host-finansas_session="+session},maxRedirects:0});
      await route.fulfill({response:result});
    });
    await page.goto(origin);
    const panel=page.locator("#family-members");
    await visitScreen(page,"invite-panel");
    await panel.locator("summary").click();
    await panel.getByRole("button",{name:/Retirar acceso.*manager/}).click();
    assert.equal(await panel.locator("input").evaluate(el=>document.activeElement===el),true);
    await setPreference(page,"#locale","en");
    await panel.getByRole("button",{name:"Cancel"}).click();
    await panel.getByRole("button",{name:/Remove access.*manager/}).click();
    assert.equal(await panel.locator("input").inputValue(),"");
    const code=await totpAt(secret,Math.floor(Date.now()/30000));
    await panel.locator("input").evaluate((input,value)=>{input.value=value;},code);
    const [result]=await Promise.all([
      page.waitForResponse(r=>r.request().method()==="POST" && new URL(r.url()).pathname==="/api/v1/families/home/members"),
      panel.getByRole("button",{name:"Confirm removal"}).click(),
    ]);
    assert.equal(result.status(),200);
    await panel.getByText("Access removed.",{exact:true}).waitFor();
    assert.doesNotMatch(await panel.innerText(),/manager/);
    assert.match(await panel.innerText(),/reader/);
    assert.equal(await panel.locator("input").inputValue(),"");
    await panel.getByRole("button",{name:"Removal history"}).click();
    await panel.getByText(/Removed by owner/).waitFor();
    assert.match(await panel.innerText(),/manager/);
    await setPreference(page,"#locale","es");
    await panel.getByText(/Retirado por owner/).waitFor();
    await panel.getByRole("button",{name:"Volver a miembros"}).click();
    await panel.getByRole("button",{name:/Retirar acceso.*reader/}).waitFor();
    assert.deepEqual(errors,[]);
    console.log("OK Chromium · retirada de administrador en móvil ES/EN");
  }finally{await browser.close();}
}
