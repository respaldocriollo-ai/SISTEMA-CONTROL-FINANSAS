import {visitScreen, assertUnavailable} from "./visit-screen.mjs";
import assert from "node:assert/strict";
import { enrollmentCode } from "./check-enrollment.ts";
import { randomToken, totpAt } from "../src/identity/crypto.ts";

export async function checkPlatform(owner,fixture,step){
  const origin=new URL(owner.url()).origin;
  assert.equal(new URL(origin).hostname,"127.0.0.1");
  const panel=owner.locator("#platform-panel");
  await visitScreen(owner,"platform-panel");
  const usage=panel.getByText("Consumo de Cloudflare",{exact:true});
  await usage.click();
  await panel.getByText(/Falta conectar Analytics/).waitFor();
  await usage.click();
  async function freshCode(){
    const delay=step*30000-Date.now();
    if(delay>=0) await new Promise(resolve=>setTimeout(resolve,delay+250));
    step=Math.max(step+1,Math.floor(Date.now()/30000));
    await panel.locator("[name=code]").fill(await totpAt(Buffer.from(fixture.totpHex,"hex"),step));
  }
  await freshCode();
  await panel.locator("[type=submit]").click();
  const field=panel.locator("[name=invite]");
  await field.waitFor();
  const link=await field.inputValue();
  assert.equal(new URL(link).origin,origin);
  const page=await owner.context().browser().newPage({viewport:{width:320,height:760}});
  page.setDefaultTimeout(15000);
  await page.route("**/*",route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  try{
    await page.goto(link);
    const form=page.locator("#activation-start");
    for(const [name,value] of Object.entries({username:"newhousehold",password:randomToken(),familyName:"Familia nueva",homeName:"Hogar independiente"}))
      await form.locator("[name="+name+"]").fill(value);
    await form.locator("[name=currency]").selectOption("PEN");
    await form.locator("[name=timeZone]").selectOption("America/Lima");
    await form.locator("[name=acceptCurrency]").check();
    await page.click("#activation-next");
    await page.locator("#activation-key").waitFor();
    await page.fill("#activation-verify [name=code]",await enrollmentCode(await page.innerText("#activation-key")));
    await page.click("#activation-confirm");
    await page.click("#activation-done");
    const options=page.locator("#books option");
    await options.first().waitFor({state:"attached"});
    assert.equal(await options.count(),1);
    assert.match(await options.first().innerText(),/Hogar independiente/);
    await assertUnavailable(page,"platform-panel");
    await owner.reload();
    await owner.locator("#books option").first().waitFor({state:"attached"});
    assert.doesNotMatch(await owner.innerText("#books"),/Hogar independiente/);
    await visitScreen(owner,"platform-panel");
    const family=panel.locator(".platform-directory article").filter({hasText:"Familia nueva"});
    await family.getByText("Ver personas").click();
    await panel.locator(".platform-directory strong").filter({hasText:"newhousehold"}).waitFor();
    await assertUnavailable(page,"new-family");
    assert.equal(await page.evaluate(async()=> (await fetch("/api/v1/families",{method:"POST",headers:{"content-type":"application/json"},body:"{}"})).status),403);
    assert.equal(await panel.locator("li button").count(),0);
    await freshCode();
    await panel.locator("[type=submit]").click();
    await field.waitFor();
    const second=await field.inputValue();
    assert.ok(second && second!==link);
    await panel.locator("li button").waitFor();
    await freshCode();
    owner.once("dialog",dialog=>dialog.accept());
    const [response]=await Promise.all([
      owner.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/platform/invitations/revoke"),
      panel.locator("li button").click()
    ]);
    assert.equal(response.status(),200);
    await field.waitFor({state:"hidden"});
    assert.equal(await field.inputValue(),"");
    assert.equal(await panel.locator("li button").count(),0);
    await owner.reload();
    await visitScreen(owner,"platform-panel");
    assert.equal(await panel.locator("li button").count(),0);
    console.log("Fresh MFA, revocation, link cleanup and persistence verified.");
    console.log("Independent household activation, separate books and consumed invitation verified.");
  }finally{await page.close();}
}
