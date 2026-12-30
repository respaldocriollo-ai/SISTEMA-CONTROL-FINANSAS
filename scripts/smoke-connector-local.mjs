import {visitScreen} from "./visit-screen.mjs";
// Disposable D1 + workerd. No developer .dev.vars, seed, pilot config, cookies or network calls beyond loopback.
import {setPreference} from "./preference-control.mjs";
import assert from "node:assert/strict";
import {checkProvider} from "./check-connector-provider.mjs";
import {randomBytes,createHash,createHmac} from "node:crypto";
import {cpSync,mkdtempSync,rmSync,writeFileSync,readdirSync,readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {spawn,spawnSync} from "node:child_process";
import {createServer} from "node:net";
import {once} from "node:events";
import {setTimeout as wait} from "node:timers/promises";

import {createRequire} from "node:module";
const {chromium}=createRequire(import.meta.url)("playwright-core");

const root=fileURLToPath(new URL("../",import.meta.url));
const dir=mkdtempSync(join(tmpdir(),"finansas-connector-"));
const session=randomBytes(32).toString("hex");
const secret=randomBytes(32).toString("hex");
const wrangler=join(root,"node_modules/wrangler/bin/wrangler.js");
const env={PATH:process.env.PATH,HOME:dir,XDG_CONFIG_HOME:dir,WRANGLER_SEND_METRICS:"false",CI:"true",
  WRANGLER_DISABLE_CONFIG_REDIRECT:"true",WRANGLER_DISABLE_DEV_REGISTRY:"true",WRANGLER_LOG:"error",
  HTTP_PROXY:"http://127.0.0.1:1",HTTPS_PROXY:"http://127.0.0.1:1",NO_PROXY:"127.0.0.1,localhost,::1"};
let server,browser;
try {
  for(const name of ["src","public","shared","migrations","node_modules/@noble/hashes"]) cpSync(join(root,name),join(dir,name),{recursive:true});
  cpSync(join(root,"node_modules/qrcode-generator/dist/qrcode.mjs"),join(dir,"public/vendor/qrcode.mjs"));
  const write=(name,data)=>writeFileSync(join(dir,name),data,{mode:0o600});
  write("entry.ts",`globalThis.fetch=async()=>{throw new Error("Outbound fetch disabled in local test")};
    export {default,PasswordExecutor} from "./src/worker.ts";`);
  write("wrangler.json",JSON.stringify({name:"finansas-connector-local",main:"entry.ts",
    assets:{directory:"./public",run_worker_first:["/api/*"]},
    compatibility_date:"2025-04-01",compatibility_flags:["nodejs_compat"],
    durable_objects:{bindings:[{name:"PASSWORD_EXECUTOR",class_name:"PasswordExecutor"}]},
    migrations:[{tag:"v1",new_sqlite_classes:["PasswordExecutor"]}],
    d1_databases:[{binding:"DB",database_name:"connector-local",database_id:"00000000-0000-0000-0000-000000000000"}]}));
  const now=Date.now();
  write("migrations/9999_synthetic.sql",`
    INSERT INTO families VALUES ('home','Synthetic'),('away','Isolated');
    INSERT INTO users VALUES ('a','TestOwner','unused',NULL);
    INSERT INTO family_memberships VALUES ('home','a','owner',NULL);
    INSERT INTO legal_entities(family_id,id,name,country,tax_identifier)
      VALUES ('home','holder','Local issuer','EC','0000000000001'),('away','holder','Other issuer','EC','0000000000001');
    INSERT INTO books(family_id,id,kind,name,currency,time_zone,legal_entity_id)
      VALUES ('home','one','project','Local shop','USD','UTC','holder'),
      ('home','two','project','Other shop','USD','UTC','holder'),
      ('away','one','project','Separate shop','USD','UTC','holder');
    INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
      ('home','one','cash','Money','cash'),('home','one','expense','Goods','expense'),('home','one','income','Sales','income');
    INSERT INTO sessions(token_hash,user_id,created_at,expires_at)
      VALUES ('${createHash("sha256").update(session).digest("hex")}','a',${now},${now+300000});
  `);
  const sqlDir=join(dir,"migrations");
  write("local.sql",readdirSync(sqlDir).filter(name=>name.endsWith(".sql")).sort()
    .map(name=>readFileSync(join(sqlDir,name),"utf8")).join("\n"));
  const migration=spawnSync(process.execPath,[wrangler,"d1","execute","DB","--local","--file","local.sql"],{
    cwd:dir,env,timeout:90000,encoding:"utf8"});
  assert.equal(migration.status,0,"Error al migrar D1 temporal");
  const assignment=spawnSync(process.execPath,[wrangler,"d1","execute","DB","--local","--json","--command",
    "SELECT id FROM book_legal_entity_events WHERE family_id='home' AND book_id='one' ORDER BY rowid DESC LIMIT 1"],{
    cwd:dir,env:{...env,WRANGLER_LOG:"log"},timeout:30000,encoding:"utf8"});
  assert.equal(assignment.status,0,"No se pudo verificar la asignación sintética");
  const assignmentId=JSON.parse(assignment.stdout)[0].results[0].id;
  assert.match(assignmentId,/^[a-f0-9]{32}$/);
  const issuer={issuerTaxId:"0000000000001",establishment:"001",pointOfSale:"002",currency:"USD"};
  const scope={connectionId:"synthetic",familyId:"home",bookId:"one",legalEntityId:"holder",assignmentId,...issuer};
  write(".dev.vars",["INVOICE_CONNECTOR_ENABLED=true","INVOICE_CONNECTOR_SECRET="+secret,
    "INVOICE_CONNECTOR_SCOPE='"+JSON.stringify(scope)+"'"].join("\n"));
  const probe=createServer();
  probe.listen(0,"127.0.0.1");
  await once(probe,"listening");
  const port=probe.address().port;
  probe.close();
  await once(probe,"close");
  const origin="http://127.0.0.1:"+port;
  server=spawn(process.execPath,[wrangler,"dev","--local","--ip","127.0.0.1","--port",String(port),"--inspector-port","0"],
    {env,cwd:dir,stdio:"ignore"});
  const send=(path,options={})=>fetch(origin+"/api/v1/"+path,{...options,redirect:"error",signal:AbortSignal.timeout(8000)});
  for(let n=0;n<=100;n++){
    if(server.exitCode!==null || n===100) throw new Error("No se inició Wrangler local");
    if((await send("health",{signal:AbortSignal.timeout(500)}).catch(()=>null))?.ok) break;
    await wait(250);
  }
  const web=async path=>{
    const response=await send("books/one/"+path,{headers:{cookie:"__Host-finansas_session="+session}});
    assert.equal(response.status,200,path+" HTTP "+response.status);
    return response.json();
  };
  const inbox=()=>web("invoice-inbox?familyId=home");
  assert.equal((await inbox()).invoices.length,0);

  const day="2024-02-29";
  const issue=id=>({...issuer,eventId:"event-"+id,invoiceId:"invoice-"+id,version:1,kind:"issued",
    date:day,dueDate:day,number:"001-002-"+id,baseMinor:"10000",taxMinor:"1500",amountMinor:"11500"});
  const deliveries="invoice-deliveries?familyId=home";
  const pending=async()=>{
    const result=await web(deliveries+"&offset=0");
    assert.equal(result.enabled,true);
    assert.equal(result.nextOffset,null);
    return result.pending;
  };
  const hook=async(delivery,event,status,{age=0,invalid=false}={})=>{
    const body=JSON.stringify({events:Array.isArray(event)?event:[event]},null,2);
    const timestamp=Math.floor(Date.now()/1000)-age;
    const signature=createHmac("sha256",Buffer.from(secret,"hex"))
      .update(timestamp+"."+delivery+"."+body).digest("hex");
    const response=await send("integrations/invoices/v1",{method:"POST",body,headers:{
      "content-type":"application/json","x-invoice-delivery":delivery,"x-invoice-timestamp":String(timestamp),
      "x-invoice-signature":"v1="+(invalid?"0".repeat(64):signature)
    }});
    assert.equal(response.status,status,"Webhook HTTP "+response.status);
    const result=await response.json();
    if(status===202) assert.deepEqual(result,{accepted:true});
    return result;
  };
  const one=issue("001"),two=issue("002");
  await hook("one",one,401,{invalid:true});
  await hook("one",one,401,{age:601});
  await hook("oversize",{...one,number:"x".repeat(16384)},413);
  await hook("too-many",Array(11).fill(one),400);
  await hook("other-project",{...one,issuerTaxId:"0000000000002"},422);
  assert.equal((await pending()).length,0);
  await hook("one",one,202);
  await hook("one",one,202);
  await hook("one",two,409);
  const queue=await pending();
  assert.equal(queue.length,1);
  assert.equal(queue[0].events[0].eventId,one.eventId);
  const premature=await send("books/one/"+deliveries,{
    method:"POST",headers:{origin,cookie:"__Host-finansas_session="+session,"idempotency-key":crypto.randomUUID(),
      "content-type":"application/json"},body:JSON.stringify({id:queue[0].id,action:"confirmed"})
  });
  assert.equal(premature.status,409);
  assert.equal((await premature.json()).code,"DELIVERY_NOT_IMPORTED");
  assert.equal((await inbox()).invoices.length,0);

  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??"/usr/bin/chromium",headless:true});
  const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:"block"});
  await context.route("**/*",route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  // Synthetic __Host- cookie for the isolated Chromium profile. Loopback is a secure context.
  await context.addCookies([{name:"__Host-finansas_session",value:session,secure:true,httpOnly:true,sameSite:"Strict",url:"https://127.0.0.1/"}]);
  const page=await context.newPage();
  page.setDefaultTimeout(10000);
  let errors=0;
  page.on("pageerror",()=>errors++);
  await page.goto(origin);
  await page.locator("#books").selectOption("home:one");
  const panel=page.locator("#invoice-inbox");
  await visitScreen(page,"invoice-inbox");
  const list=panel.locator("#invoice-deliveries");
  const button=key=>list.locator('[data-delivery="'+key+'"]');
  const expand=async()=>{
    await list.waitFor();
    if(!await list.evaluate(el=>el.open)) await list.locator(":scope > summary").click();
  };
  const decide=async action=>{
    await button(action).click();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    const receipt=page.waitForResponse(r=>r.url().includes("/invoice-deliveries?") && r.request().method()==="POST");
    await button("confirm").click();
    const response=await receipt;
    assert.equal(response.status(),201);
    assert.equal((await response.json()).action,action);
    assert.equal((await pending()).length,0);
  };
  await expand();
  await button("review").click();
  const preview=page.waitForResponse(r=>r.url().includes("/invoice-inbox/preview?") && r.request().method()==="POST");
  await button("confirm").click();
  assert.equal((await preview).status(),200);
  const reviewed=panel.locator("input[name=reviewed]");
  const save=panel.locator("[data-inbox=save]");
  await reviewed.waitFor();
  assert.ok(!await reviewed.isChecked() && await save.isDisabled());
  assert.equal((await inbox()).invoices.length,0);
  await reviewed.check();
  const saved=page.waitForResponse(r=>r.url().includes("/invoice-inbox?") && r.request().method()==="POST");
  await save.click();
  assert.equal((await saved).status(),201);
  await panel.locator("[role=status]").filter({hasText:"Guardado para revisión"}).waitFor();
  assert.deepEqual((await inbox()).invoices.map(i=>i.invoiceId),[one.invoiceId]);
  await expand();
  await decide("confirmed");
  await hook("two",two,202);
  // Reload after new external input to exercise a fresh read of the queue.
  await page.reload();
  await page.locator("#books").selectOption("home:one");
  await setPreference(page,"#locale","en");
  await page.setViewportSize({width:320,height:740});
  await visitScreen(page,"invoice-inbox");
  await expand();
  await decide("discarded");
  await hook("one",one,202);
  await hook("two",two,202);
  assert.equal((await pending()).length,0);
  assert.deepEqual((await inbox()).invoices.map(i=>i.invoiceId),[one.invoiceId]);
  const totals=await web("summary?familyId=home&from="+day+"&to="+day);
  assert.equal(totals.incomeMinor,"0");
  assert.equal(totals.expenseMinor,"0");
  await checkProvider({page,issuer,one,hook,pending,inbox,web});
  assert.equal(errors,0);
  console.log("Conector local OK · firma, vigencia, reintentos, revisión humana, reenvíos acumulativos, cobros mixtos, anulación, devolución, aislamiento y conciliación.");
} finally {
  await browser?.close();
  if(server && server.exitCode===null && !server.signalCode){
    const closed=once(server,"exit");
    server.kill();
    await closed;
  }
  rmSync(dir,{recursive:true,force:true});
}
