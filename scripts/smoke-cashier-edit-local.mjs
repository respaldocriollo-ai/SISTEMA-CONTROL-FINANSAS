import {visitScreen} from "./visit-screen.mjs";
// Run only through node scripts/smoke-team-race-local.mjs --scope
import {setPreference} from "./preference-control.mjs";
import assert from "node:assert/strict";
import {createRequire} from "node:module";

export async function checkCashierEdit(origin,session,username){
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
    const panel=page.locator("#cashier-access");
    await visitScreen(page,"cashier-access");
    await panel.getByRole("button",{name:"Editar permisos"}).click();
    await panel.getByRole("button",{name:"Guardar cambios"}).click();
    await panel.getByText("La selección coincide con el permiso actual.").waitFor();
    await panel.getByRole("button",{name:"Cancelar"}).click();
    await panel.getByRole("button",{name:"Editar permisos"}).click();
    await setPreference(page,"#locale","en");
    assert.ok((await panel.locator("h3").innerText()).includes(username));
    await panel.locator('input[type=checkbox][value="cash"]').uncheck();
    await panel.locator('input[type=checkbox][value="income"]').uncheck();
    await panel.locator('input[type=checkbox][value="expense"]').check();
    await panel.getByRole("button",{name:"Save changes"}).click();
    await panel.getByText("Select a cash account and a category, up to 20 choices.").waitFor();
    await panel.locator('input[type=checkbox][value="private"]').check();
    page.once("dialog",dialog=>dialog.accept());
    const [response]=await Promise.all([
      page.waitForResponse(r=>r.request().method()==="PUT" && new URL(r.url()).pathname.includes("/cashiers/")),
      panel.getByRole("button",{name:"Save changes"}).click(),
    ]);
    assert.equal(response.status(),200);
    await panel.getByText("Permissions updated.",{exact:true}).waitFor();
    assert.match(await panel.locator("li").innerText(),/Bank/);
    assert.match(await panel.locator("li").innerText(),/Bills/);
    assert.doesNotMatch(await panel.locator("li").innerText(),/Money|Sales/);
    await panel.getByRole("button",{name:"Permission history"}).click();
    const record=panel.locator("details");
    await record.locator("summary").click();
    const text=await record.innerText();
    assert.match(text,/Changed by owner/);
    assert.match(text,/Before[\s\S]*Money · Removed[\s\S]*After[\s\S]*Bank · Added/);
    assert.match(text,/Bills/);
    await setPreference(page,"#locale","es");
    await record.locator("summary").click();
    assert.match(await record.innerText(),/Modificó owner[\s\S]*Antes[\s\S]*Después/);
    await panel.getByRole("button",{name:"Volver a accesos"}).click();
    await panel.getByRole("button",{name:"Editar permisos"}).waitFor();
    assert.deepEqual(errors,[]);
    console.log("OK Chromium · edición y cancelación móvil de permisos ES/EN");
  }finally{await browser.close();}
}
