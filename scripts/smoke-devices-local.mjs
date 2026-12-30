import {visitScreen} from "./visit-screen.mjs";
// Run only through node scripts/smoke-team-race-local.mjs --devices
import {setPreference} from "./preference-control.mjs";
import assert from "node:assert/strict";
import {createRequire} from "node:module";

export async function checkDeviceLabels(origin,session){
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
  // Use the same loopback-only fixture as Chromium. Never log cookies, IDs or payloads.
  async function request(path,method="GET",body,site=origin){
    const response=await fetch(origin+"/api/v1/"+path,{method,redirect:"error",signal:AbortSignal.timeout(15000),
      headers:{origin:site,cookie:"__Host-finansas_session="+session,"content-type":"application/json"},
      body:body?JSON.stringify(body):undefined});
    assert.equal(response.headers.get("cache-control"),"no-store");
    assert.equal(response.headers.get("set-cookie"),null);
    return {status:response.status,data:await response.json()};
  }
  const first=(await request("auth/devices")).data;
  assert.equal(first.devices.length,50);
  const currentPhone=first.devices.find(d=>d.current);
  assert.ok(currentPhone);
  const supervised=(await request("device-management?familyId=home")).data.devices;
  assert.equal(supervised.length,1);
  const blockedChange={label:"Not allowed",previous:supervised[0].label};
  assert.equal((await request("auth/devices/"+supervised[0].id,"PATCH",blockedChange)).status,404);
  assert.equal((await request("device-management/"+supervised[0].id+"?familyId=home","PATCH",blockedChange)).status,405);
  const racePhone=first.devices.find(d=>d.label==="Phone 1");
  const racePath="auth/devices/"+racePhone.id;
  const change={previous:racePhone.label,label:"One"};
  assert.equal((await request(racePath,"PATCH",change,"https://other.test")).status,403);
  const edits=await Promise.all(["One","Two","Three"].map(label=>request(racePath,"PATCH",{...change,label})));
  assert.deepEqual(edits.map(r=>r.status).sort(),[200,409,409]);
  const winner=edits.find(r=>r.status===200).data;
  assert.equal(winner.expiresAt,racePhone.expiresAt);
  const refreshed=(await request("auth/devices")).data;
  assert.equal(refreshed.nextCursor,first.nextCursor);
  assert.equal(refreshed.devices.at(-1).label,winner.label);
  const older=(await request("auth/devices?after="+encodeURIComponent(first.nextCursor))).data;
  assert.deepEqual(older.devices.map(d=>d.label),["Phone 0"]);
  assert.deepEqual((await request("device-management?familyId=home&after="+encodeURIComponent(first.nextCursor))).data.devices,[]);
  const {chromium}=createRequire(import.meta.url)("playwright-core");
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??"/usr/bin/chromium"});
  try{
    const page=await browser.newPage({viewport:{width:320,height:844},reducedMotion:"reduce",serviceWorkers:"block"});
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
    // Workspace initialization resets device panels after loading the book list.
    await page.waitForFunction(()=>document.querySelector("#books")?.value==="home:one");
    const panel=page.locator("#devices-panel");
    const current=panel.locator("li").filter({hasText:"Esta sesión"});
    await visitScreen(page,"devices-panel");
    await current.waitFor();
    const date=await current.locator("div").innerText();
    assert.match(date,/Vence/);
    assert.equal(await panel.locator("li").count(),50);
    await panel.getByRole("button",{name:"Más antiguos"}).click();
    await panel.getByText("Phone 0",{exact:true}).waitFor();
    assert.equal(await panel.locator("li").count(),1);
    await panel.getByRole("button",{name:"Más recientes"}).click();
    await current.getByRole("button",{name:"Cambiar nombre"}).click();
    await panel.locator("input").fill("Unsaved");
    const competing=await request("auth/devices/"+currentPhone.id,"PATCH",{label:"From second tab",previous:currentPhone.label});
    assert.equal(competing.status,200);
    await panel.getByRole("button",{name:"Guardar nombre"}).click();
    await panel.getByText(/El dispositivo cambió/).waitFor();
    assert.equal(await panel.locator("input").count(),0);
    await panel.getByRole("button",{name:"Actualizar dispositivos"}).click();
    await current.getByText(/From second tab/).waitFor();
    await current.getByRole("button",{name:"Cambiar nombre"}).click();
    await panel.locator("input").fill("A".repeat(80));
    await panel.getByRole("button",{name:"Guardar nombre"}).click();
    await panel.getByText(/Nombre actualizado/).waitFor();
    assert.equal(await current.locator("div").innerText(),date);
    assert.equal(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
    await setPreference(page,"#locale","en");
    const own=panel.locator("li").filter({hasText:"This session"});
    await own.getByRole("button",{name:"Rename"}).click();
    await panel.locator("input").fill("Office tablet");
    await panel.getByRole("button",{name:"Save name"}).click();
    await own.getByText(/Office tablet/).waitFor();
    const others=page.locator("#family-devices");
    await visitScreen(page,"family-devices");
    const phone=others.locator("#family-device-list li").filter({hasText:"Phone 51"});
    await phone.waitFor();
    await phone.getByText("Valid session",{exact:true}).waitFor();
    assert.equal(await phone.getByRole("button",{name:"Rename"}).count(),0);
    page.once("dialog",d=>d.dismiss());
    await phone.getByRole("button",{name:"Block"}).click();
    assert.ok(await phone.isVisible());
    page.once("dialog",d=>d.accept());
    await phone.getByRole("button",{name:"Block"}).click();
    await others.getByText("Device blocked.",{exact:true}).waitFor();
    await others.getByRole("button",{name:"Show blocks from the past 30 days"}).click();
    await phone.getByText("No valid sessions",{exact:true}).waitFor();
    assert.match(await phone.innerText(),/Trust revoked/);
    assert.equal(await phone.locator("button").count(),0);
    await setPreference(page,"#locale","es");
    await phone.getByText("Sin sesiones vigentes",{exact:true}).waitFor();
    assert.match(await phone.innerText(),/Confianza retirada/);
    assert.equal(await others.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
    await others.getByRole("button",{name:"Ver equipos activos"}).click();
    await others.getByText("Sin dispositivos de confianza activos.",{exact:true}).waitFor();
    assert.equal(await phone.count(),0);
    await setPreference(page,"#locale","en");
    await visitScreen(page,"devices-panel");
    page.once("dialog",d=>d.accept());
    await own.getByRole("button",{name:"Block"}).click();
    await page.locator("#login").waitFor();
    assert.deepEqual(errors,[]);
    console.log("OK Wrangler + Chromium · 51 equipos, paginación, edición concurrente, aislamiento, vencimiento y bloqueo ES/EN");
  }finally{await browser.close();}
}
