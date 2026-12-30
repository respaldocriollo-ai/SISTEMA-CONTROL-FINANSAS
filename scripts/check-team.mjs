import {visitScreen, selectBook, assertUnavailable} from "./visit-screen.mjs";
import {setPreference} from "./preference-control.mjs";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import { enrollmentCode } from "./check-enrollment.ts";
import { randomToken, totpAt } from "../src/identity/crypto.ts";

// Synthetic browser contexts never share session cookies or retain enrollment data.
async function activateNewUser(issuer, username) {
  const origin = new URL(issuer.url()).origin;
  assert.equal(new URL(origin).hostname, "127.0.0.1");
  await issuer.click("#invite-button");
  await issuer.locator("#invite-link").waitFor();
  const link = await issuer.inputValue("#invite-link");
  assert.equal(new URL(link).origin, origin);
  const page = await issuer.context().browser().newPage({ viewport: {width: 390, height: 844} });
  page.setDefaultTimeout(15000);
  await page.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  try {
    await page.goto(link);
    await page.fill("#activation-start [name=username]", username);
    await page.fill("#activation-start [name=password]", randomToken());
    await page.click("#activation-next");
    await page.locator("#activation-key").waitFor();
    const code = await enrollmentCode(await page.innerText("#activation-key"));
    await page.fill("#activation-verify [name=code]", code);
    await page.click("#activation-confirm");
    await page.click("#activation-done");
    await page.locator("#books option").first().waitFor({ state:"attached" });
    await page.locator("#install-welcome").waitFor();
    return page;
  } catch (error) {
    await page.close();
    throw error;
  }
}

// The synthetic owner must not reuse the login code or the grant code. When necessary,
// wait for the next accepted interval without changing the browser or Worker clock.
async function checkDelegation(owner,manager,username,fixture,loginStep) {
  const secret=Uint8Array.from(Buffer.from(fixture.totpHex,"hex"));
  let lastStep=loginStep;
  const ownerForm=owner.locator("#delegation-form");
  const managerForm=manager.locator("#device-recovery-form");
  const close=page=>page.locator("#family-devices > summary").click();
  const request=async(page,path,method,action)=>{
    const [response]=await Promise.all([
      page.waitForResponse(r=>r.request().method()===method && new URL(r.url()).pathname==="/api/v1/"+path),
      action(),
    ]);
    assert.ok(response.ok(),method+" "+path+" failed with "+response.status());
  };
  const change=async()=>{
    const wait=lastStep*30000-Date.now();
    if(wait>=0) await new Promise(resolve=>setTimeout(resolve,wait+150));
    lastStep=Math.max(lastStep+1,Math.floor(Date.now()/30000));
    const input=ownerForm.locator("input[name=code]");
    await input.waitFor();
    const code=await totpAt(secret,lastStep);
    // Keep credentials out of locator diagnostics, including on test failures.
    await input.evaluate((el,value)=>{
      el.value=value;
      el.dispatchEvent(new Event("input",{bubbles:true}));
    },code);
    await request(owner,"device-delegations","PUT",()=>ownerForm.locator("button").click());
  };
  await visitScreen(owner,"family-devices");
  await ownerForm.locator("select[name=username]").selectOption(username);
  await change();
  await ownerForm.getByRole("button",{name:"Retirar permiso",exact:true}).waitFor();
  await visitScreen(manager,"family-devices");
  const choices=managerForm.locator("select[name=username]");
  await choices.selectOption("piloto");
  assert.ok(await manager.locator("#delegation-form").isHidden());
  await request(manager,"device-management","POST",()=>managerForm.locator("button").click());
  const link=manager.locator("#device-recovery-link");
  await link.waitFor();
  assert.ok(await link.evaluate(el=>el.readOnly && el.value.startsWith(location.origin+"/#device-recovery=") &&
    new URL(el.value).hash.length>"#device-recovery=".length));
  await close(manager);
  await change();
  await request(manager,"device-delegations","GET",()=>visitScreen(manager,"family-devices"));
  await manager.locator("#delegation-info").filter({hasText:"Ningún titular ha autorizado tu ayuda."}).waitFor();
  await managerForm.waitFor({state:"hidden"});
  assert.ok(await link.isHidden());
  assert.ok(await link.evaluate(el=>el.value===""));
  await close(manager);
  await close(owner);
  console.log("Owner delegation, administrator recovery link and revocation verified.");
}

async function cancelPendingLink(page) {
  const panel=page.locator("#pending-invitations");
  await page.click("#invite-button");
  const link=page.locator("#invite-link");
  await link.waitFor();
  await panel.locator("summary").click();
  const recent=panel.locator("li").filter({has:page.locator("b")});
  await recent.waitFor();
  assert.ok(!(await panel.innerText()).includes("#invitation="));
  await setPreference(page,"#locale","en");
  await recent.getByRole("button",{name:/Cancel link/}).waitFor();
  page.once("dialog",dialog=>dialog.dismiss());
  await recent.locator("button").click();
  assert.equal(await link.isVisible(),true);
  page.once("dialog",dialog=>dialog.accept());
  await recent.locator("button").click();
  await panel.getByText("Link cancelled.",{exact:true}).waitFor();
  assert.equal(await link.inputValue(),"");
  assert.equal(await link.isHidden(),true);
  await panel.getByRole("button",{name:"Refresh"}).click();
  await panel.getByText("No pending invitations.",{exact:true}).waitFor();
  await setPreference(page,"#locale","es");
  await panel.locator("summary").click();
  console.log("Pending team invitation, cancel confirmation, link erasure and refresh verified.");
}

export async function checkProjectInvitation(page,fixture,loginStep) {
  await selectBook(page,"synthetic-family:synthetic-home");
  await visitScreen(page,"invite-panel");
  await page.selectOption("#invite-form select", "administrator");
  await cancelPendingLink(page);
  const username="manager-"+crypto.randomUUID();
  const manager = await activateNewUser(page,username);
  try {
    await selectBook(manager,"synthetic-family:synthetic-home");
    await assertUnavailable(manager,"invite-panel");
    await checkDelegation(page,manager,username,fixture,loginStep);
    await selectBook(manager,"synthetic-family:synthetic-shop");
    await visitScreen(manager,"cashier-access");
    await visitScreen(manager,"invite-panel");
    assert.equal(await manager.inputValue("#invite-form select"), "cashier");
    assert.equal(await manager.locator("#invite-form option:enabled").count(), 1);
    await manager.check('#invite-accounts [value="shop-cash"]');
    assert.ok(await manager.isDisabled("#invite-button"));
    await manager.check('#invite-accounts [value="shop-income"]');
    const employee = await activateNewUser(manager,"staff-"+crypto.randomUUID());
    try {
      assert.equal(await employee.locator("#books option").count(), 1);
      assert.equal(await employee.inputValue("#books"), "synthetic-family:synthetic-shop");
      await assertUnavailable(employee,"invite-panel");
      await assertUnavailable(employee,"overview");
      assert.equal(await employee.locator("#recent-entries li").count(),0);
      await assertUnavailable(employee,"cashier-access");
      await employee.locator("#install-welcome").waitFor();
      await employee.click("#install-title");
      await employee.click("#quick-install");
      await employee.locator("#install-help").waitFor();
      assert.equal(await employee.getAttribute("#stable-login-link","href"),"/");
      await assertUnavailable(employee,"platform-panel");
      await employee.click("#install-title");
      await visitScreen(employee,"entry");
      assert.equal(await employee.inputValue("#entry [name=kind]"),"income");
      assert.equal(await employee.locator("#entry [name=kind] option:enabled").count(),1);
      assert.equal(await employee.inputValue("#entry [name=category]"),"shop-income");
      await employee.click("#companion-toggle");
      const panel = employee.locator("#companion-panel");
      await panel.waitFor();
      const topics = await panel.textContent();
      assert.match(topics, /Registrar atenciones/);
      assert.match(topics, /Registrar un ingreso/);
      assert.doesNotMatch(topics,/Registrar un egreso|Registrar un cobro o egreso/);
      assert.doesNotMatch(topics, /Dar acceso a una asistente|Crear un proyecto/);
      await employee.click("#companion-toggle");
      await checkLateShift(employee,manager);
      await visitScreen(manager,"invite-panel");
    } finally { await employee.close(); }
    await manager.uncheck('#invite-accounts [value="shop-income"]');
    assert.ok(await manager.isHidden("#invite-link"));
    assert.equal(await manager.inputValue("#invite-link"), "");
  } finally { await manager.close(); }
  await visitScreen(page,"workspace-title");
  console.log("Family administrator activation, project invitation and isolated employee workspace verified.");
}

export async function checkTeam(page,fixture,loginStep) {
  assert.equal(new URL(page.url()).hostname,"127.0.0.1");
  await checkProjectInvitation(page,fixture,loginStep);
  const team=page.locator("#cashier-access");
  await assertUnavailable(page,"cashier-access");
  await selectBook(page,"synthetic-family:synthetic-shop");
  await visitScreen(page,"cashier-access");
  await team.locator("[name=username]").fill("caja-piloto");
  await team.locator('[value="shop-cash"]').check();
  await team.locator("form button").click();
  await team.getByText(/Elige una caja y un rubro/).waitFor();
  await team.locator('[value="shop-income"]').check();
  await team.locator("form button").click();
  const user=team.locator("li").filter({hasText:"caja-piloto"});
  await user.waitFor();
  assert.match(await user.innerText(),/Efectivo de caja/);
  assert.match(await user.innerText(),/Ingresos de caja/);
  assert.doesNotMatch(await user.innerText(),/Gastos de caja/);
  await user.getByText("Retirar acceso").click();
  await user.getByText("Cancelar").click();
  assert.ok(await user.isVisible());
  await user.getByText("Retirar acceso").click();
  await user.getByText("Retirar acceso").click();
  await team.getByText("Acceso retirado.").waitFor();
  assert.ok(await user.isHidden());
  await selectBook(page,"synthetic-family:synthetic-home");
  await assertUnavailable(page,"cashier-access");
  assert.doesNotMatch(await team.textContent(),/caja-piloto/);
  console.log("Owner grant, scope, confirmation, cancellation, revocation and book switch verified.");
}

export async function checkFamily(page) {
  assert.equal(new URL(page.url()).hostname,"127.0.0.1");
  const panel=page.locator("#new-family");
  const count=await page.locator("#books option").count();
  await visitScreen(page,"new-family");
  await panel.locator('[name=familyName]').fill("Nuevo hogar independiente");
  await panel.locator('[name=currency]').selectOption("PEN");
  await panel.locator('[name=zone]').selectOption("America/Lima");
  page.once("dialog",async dialog=>{assert.match(dialog.message(),/PEN · America\/Lima/);await dialog.dismiss();});
  await panel.locator("button").click();
  assert.equal(await page.locator("#books option").count(),count);
  page.once("dialog",dialog=>dialog.accept());
  await panel.locator("button").click();
  await page.waitForFunction(()=>document.querySelector("#books option:checked")?.textContent==="Nuevo hogar independiente · PEN" && !document.querySelector("#books").disabled);
  assert.equal(await page.locator("#books option").count(),count+1);
  assert.equal(await page.locator("#books option:checked").evaluate(el=>el.parentElement.label),"Nuevo hogar independiente");
  await assertUnavailable(page,"cashier-access");
  assert.equal(await page.locator("#entry [name=cash] option").count(),0);
  const devicePanel=page.locator("#devices-panel");
  assert.equal(await devicePanel.evaluate(el=>el.open),false);
  assert.equal(await page.locator("#authenticator-help").evaluate(el=>el.getClientRects().length),0);
  const excess=await page.evaluate(()=>Array.from(document.querySelectorAll("body *")).filter(node=>!node.closest(".table-scroll") && node.getBoundingClientRect().right>innerWidth+1).slice(0,8).map(node=>[node.tagName,node.id,node.className,Math.round(node.getBoundingClientRect().right)]));
  assert.deepEqual(excess,[]);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  console.log("New household confirmed with independent currency, no previous cash accounts or project controls.");
}

async function checkLateShift(employee,manager){
  const form=employee.locator("#closure-form");
  await visitScreen(employee,"closure-panel");
  assert.ok(await employee.locator("#shift-history").isHidden());
  const field=name=>form.locator('[name="'+name+'"]');
  await field("account").selectOption({value:""});
  await field("date").fill("2024-02-29");
  await field("opening").fill("15");
  await field("counted").fill("15");
  await field("note").fill("Nota interna de turno");
  const submit=async status=>{
    const pending=employee.waitForResponse(r=>r.url().includes("/cash-closure?") && r.request().method()==="POST");
    await employee.click("#closure-button");
    assert.equal((await pending).status(),status);
  };
  await submit(422);
  await field("reason").fill("Cierre de ensayo tardío");
  await submit(201);
  await employee.locator("#closure-receipt").getByText("Nota interna de turno").waitFor();
  await checkReceiptFiles(employee,employee.locator("#closure-files"));
  await manager.uncheck('#invite-accounts [value="shop-income"]');
  const feed=manager.waitForResponse(r=>r.url().includes("/notifications?") && r.url().includes("synthetic-shop"));
  await selectBook(manager,"synthetic-family:synthetic-home");
  await selectBook(manager,"synthetic-family:synthetic-shop");
  const response=await feed;
  assert.equal(response.status(),200);
  assert.doesNotMatch(await response.text(),/Nota interna de turno/);
  const row=manager.locator("#notices li").filter({hasText:"Cierre de ensayo tardío"}).first();
  await visitScreen(manager,"notice-panel");
  await row.getByRole("button").click();
  const shifts=manager.locator("#shift-history");
  await shifts.locator("[data-receipt=pdf]").waitFor();
  await checkReceiptFiles(manager,shifts);
  await shifts.getByText("Nota interna de turno").waitFor();
  await shifts.getByRole("button",{name:"Volver al listado"}).click();
  await shifts.locator("article").getByText("Cierre tardío",{exact:false}).first().waitFor();
  await shifts.locator("article button").first().click();
  await shifts.getByText("Nota interna de turno").waitFor();
  await shifts.locator("input").fill("2024-03-01");
  assert.equal(await shifts.locator("dl").count(),0);
  console.log("Late employee shift, private note, manager notice and history verified.");
}

async function checkReceiptFiles(page,root){
  for(const type of ["pdf","xlsx"]){
    const pending=page.waitForEvent("download");
    await root.locator('[data-receipt="'+type+'"]').click();
    const file=await pending;
    assert.equal(file.suggestedFilename(),"finansas-shift-2024-02-29."+type);
    const content=readFileSync(await file.path());
    assert.ok(content.subarray(0,8).includes(type==="pdf"?"%PDF":"PK"));
    for(const text of ["Nota interna","Cierre de ensayo","staff-","manager-"]) assert.ok(!content.includes(text));
    await file.delete();
  }
}
