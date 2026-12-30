import {visitScreen} from "./visit-screen.mjs";
import assert from "node:assert/strict";

export async function checkInstall(page) {
  const manifest = await page.evaluate(async()=> (await fetch(document.querySelector('link[rel="manifest"]').href)).json());
  assert.equal(manifest.name,"Sistema Control Finansas");
  assert.equal(manifest.start_url,"/");
  assert.equal(manifest.display,"standalone");
  for (const icon of manifest.icons) {
    assert.equal(await page.evaluate(async src=>{
      const image = new Image();
      image.src=src;
      await image.decode();
      return image.naturalWidth+"x"+image.naturalHeight;
    },icon.src),icon.sizes);
  }
  await visitScreen(page,"install-panel");
  assert.equal(await page.locator("#stable-login-link").getAttribute("href"),"/");
  const button=page.locator("#install-button");
  for (const outcome of ["dismissed","accepted"]) {
    await page.evaluate(choice=>{
      const event=new Event("beforeinstallprompt",{cancelable:true});
      event.prompt=async()=>{ if(choice==="accepted") window.dispatchEvent(new Event("appinstalled")); };
      event.userChoice=Promise.resolve({outcome:choice});
      window.dispatchEvent(event);
    },outcome);
    if(outcome==="dismissed"){
      await visitScreen(page,"workspace-title");
      await page.click("#quick-install");
      await page.locator("#install-status").waitFor();
    }
    else await button.click();
    await button.waitFor({state:"hidden"});
    assert.match(await page.locator("#install-status").innerText(),outcome==="accepted"? /ya está instalada/:/cancelada/);
  }
  await page.click("#install-panel > summary");
  await page.locator('body[data-screen="workspace-title"]').waitFor();
  assert.ok(await page.isHidden("#quick-install"));
}
