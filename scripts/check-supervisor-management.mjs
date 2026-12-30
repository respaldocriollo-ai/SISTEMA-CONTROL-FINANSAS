import {visitScreen} from "./visit-screen.mjs";
// Synthetic loopback only. Keep issued invitation tokens in memory.
import assert from "node:assert/strict";

async function management(page){
  assert.match(new URL(page.url()).origin,/^http:\/\/127\.0\.0\.1:\d+$/);
  const panel=page.locator("#supervisor-management");
  if(await panel.isVisible() && await panel.evaluate(el=>el.open)){
    const hide=panel.locator("[data-task=hide]");
    if(await hide.isVisible())await hide.click();
    await panel.locator("[data-task=refresh]").click();
  }else await visitScreen(page,"supervisor-management");
  await panel.locator("[data-task=invite]").waitFor();
  return panel;
}
async function selectAccounts(panel,accountIds){
  const boxes=panel.locator('input[name=accountIds]');
  await boxes.first().waitFor();
  const accounts=await boxes.evaluateAll(inputs=>inputs.map(el=>el.value));
  for(const id of accountIds)assert.ok(accounts.includes(id),"Missing cash account");
  for(const [i,id] of accounts.entries())await boxes.nth(i).setChecked(accountIds.includes(id));
  assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1),"Supervisor form overflow");
}
async function save(page,panel,method){
  page.once("dialog",d=>d.accept());
  const [response]=await Promise.all([
    page.waitForResponse(r=>r.request().method()===method && new URL(r.url()).pathname.includes("/supervisors")),
    panel.locator('button[type=submit]').click(),
  ]);
  assert.ok(response.ok(),"Supervisor grant "+method+" HTTP "+response.status());
  await panel.locator("[data-task=invite]").waitFor();
}
const row=(panel,username)=>panel.locator("li").filter({has:panel.page().getByText(username,{exact:true})});

export async function inviteSupervisor(page,accountIds){
  const panel=await management(page);
  await panel.locator("[data-task=invite]").click();
  await selectAccounts(panel,accountIds);
  const [response]=await Promise.all([
    page.waitForResponse(r=>r.request().method()==="POST" && new URL(r.url()).pathname==="/api/v1/invitations"),
    panel.locator("button[type=submit]").click(),
  ]);
  assert.equal(response.status(),201);
  const body=response.request().postDataJSON();
  assert.equal(body.role,"supervisor");
  assert.deepEqual(body.accountIds.slice().sort(),accountIds.slice().sort());
  const link=panel.locator("[data-section=link] input");
  await link.waitFor();
  const token=await link.evaluate(el=>el.readOnly && el.value.startsWith(location.origin+"/#invitation=")
    ? new URL(el.value).hash.slice("#invitation=".length):"");
  assert.ok(/^[a-f0-9]{64}$/.test(token),"Missing invitation token");
  assert.match(await panel.locator("[data-section=link]").innerText(),/192/);
  await panel.locator("[data-task=hide]").click();
  assert.ok(await link.evaluate(el=>el.value===""));
  return token;
}

export async function assignSupervisor(page,username,accountIds){
  const panel=await management(page);
  await panel.locator("[data-task=assign]").click();
  await panel.locator("[name=username]").fill(username);
  await selectAccounts(panel,accountIds);
  await save(page,panel,"POST");
  await row(panel,username).waitFor();
}

export async function editSupervisor(page,username,accountIds){
  const panel=await management(page);
  await row(panel,username).locator("[data-task=edit]").click();
  await selectAccounts(panel,accountIds);
  await save(page,panel,"PUT");
  await row(panel,username).waitFor();
}

export async function revokeSupervisor(page,username){
  const panel=await management(page);
  page.once("dialog",d=>d.accept());
  const [response]=await Promise.all([
    page.waitForResponse(r=>r.request().method()==="DELETE" && new URL(r.url()).pathname.includes("/supervisors/")),
    row(panel,username).locator("[data-task=revoke]").click(),
  ]);
  assert.ok(response.ok(),"Supervisor revocation HTTP "+response.status());
  await panel.locator("[data-task=invite]").waitFor();
  assert.equal(await row(panel,username).count(),0);
}
