import assert from "node:assert/strict";

// Local Worker: --var FINANCE_EVENTS_ENABLED:true, disposable D1 and synthetic owner.
// FINANSAS_FINANCE_TEST=1 FINANSAS_FINANCE_MATRIX=1 FINANSAS_CURRENCIES=7 bash scripts/smoke-agenda-local.sh
// Set FINANSAS_CURRENCIES=179 to run the full catalog in the same isolated setup.
export async function checkFinanceCurrency(page,{code,digits,locale}) {
  assert.equal(new URL(page.url()).hostname,"127.0.0.1");
  const [family,book]= (await page.inputValue("#books")).split(":");
  assert.equal(family,"synthetic-family");
  assert.ok(book && book!=="synthetic-home");
  const root="/api/v1/books/"+encodeURIComponent(book)+"/";
  const read=async (resource,query={})=>{
    const path=root+resource+"?"+new URLSearchParams({familyId:family,...query});
    return page.evaluate(async resource=>{
      const response=await fetch(resource);
      if(!response.ok) throw Error("Local finance read failed "+response.status);
      return response.json();
    },path);
  };
  const post=async (resource,action)=>{
    const [response]=await Promise.all([
      page.waitForResponse(r=>r.request().method()==="POST" && new URL(r.url()).pathname===root+resource),
      action(),
    ]);
    assert.equal(response.status(),201,code+" "+resource+" "+response.status());
  };
  const capabilities=await read("finance/contracts");
  assert.equal(capabilities.currency,code);
  assert.equal(capabilities.financeEventsEnabled,true,"Use --var FINANCE_EVENTS_ENABLED:true on the isolated Worker");
  const scale=10n**BigInt(digits);
  const label=(es,en)=>locale==="es"?es:en;
  const separator=label(",",".");
  const amount=minor=>String(minor/scale)+(digits?separator+String(minor%scale).padStart(digits,"0"):"");
  const visible=minor=>label(amount(minor)+" "+code,code+" "+amount(minor));
  const normalize=text=>text.replace(/\s+/gu," ");
  const panel=page.locator("#finance-contracts"),events=page.locator("#finance-events");
  const field=name=>events.locator('[name="'+name+'"]');
  const click=(es,en)=>events.getByRole("button",{name:label(es,en),exact:true}).click();
  if(!await panel.evaluate(el=>el.open)) await panel.locator(":scope > summary").click();
  const form=panel.locator(".contract-create");
  const today=await form.locator("[name=startDate]").inputValue();
  const totals=()=>read("summary",{from:today,to:today});
  const before=await totals();
  const cash=async method=>{
    await field("cashId").selectOption({label:"cash "+code});
    await field("method").selectOption(method);
  };
  async function create(kind) {
    const name=kind+" "+code;
    await panel.getByText(label("Nuevo contrato","New contract"),{exact:true}).click();
    await form.locator("[name=kind]").selectOption(kind);
    await form.locator("[name=name]").fill(name);
    await form.locator("[name=counterparty]").fill("Matriz");
    if(kind==="card") {
      await form.locator("[name=cutDay]").fill("10");
      await form.locator("[name=dueDay]").fill("25");
    }
    const limit=15n*scale+1n;
    await form.locator("[name=principal]").fill(amount(limit));
    await post("finance/contracts",()=>form.locator("button").click());
    const article=panel.locator(".contract-list article").filter({hasText:name});
    assert.ok(normalize(await article.innerText()).includes(visible(limit)),code+" contract amount");
    await article.locator('[aria-controls="finance-events"]').click();
    const matches=(await read("finance/contracts")).contracts.filter(item=>item.name===name);
    assert.equal(matches.length,1);
    assert.equal(matches[0].limitMinor,String(limit));
    return "finance/contracts/"+matches[0].id+"/events";
  }
  async function record(path,operation,sequence,principal,interest,balance) {
    await field("principalMinor").fill(amount(principal));
    await click("Revisar movimiento","Review transaction");
    const review=events.locator("h5").filter({hasText:/Antes de registrar|Before posting/});
    assert.ok(normalize(await review.innerText()).includes(visible(principal+interest)),code+" preview total");
    await post(path,()=>click("Confirmar registro","Confirm posting"));
    await events.locator('[data-sequence="'+sequence+'"]').waitFor();
    const summary=normalize(await events.locator(":scope > strong").innerText());
    assert.ok(summary.startsWith(label("Por pagar","Payable")+" · "+visible(balance)+" · "),summary);
    const saved=await read(path);
    assert.equal(saved.currency,code);
    assert.equal(saved.balanceMinor,String(balance));
    assert.equal(saved.events.length,sequence);
    const event=saved.events[0];
    assert.equal(event.sequence,sequence);
    assert.equal(event.operation,operation);
    assert.equal(event.principalMinor,String(principal));
    assert.equal(event.interestMinor,String(interest));
    assert.equal(event.feeMinor,"0");
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Finance overflow "+code);
  }
  const loan=await create("borrowed");
  await click("Desembolso","Disbursement");
  await cash("deposit");
  // One excess decimal must never be silently rounded into an accounting entry.
  await field("principalMinor").fill("8"+separator+"0".repeat(digits)+"1");
  await click("Revisar movimiento","Review transaction");
  await events.getByText(label("Revisa los decimales.","Check currency decimals."),{exact:true}).waitFor();
  assert.equal((await read(loan)).events.length,0);
  const borrowed=8n*scale+1n,repaid=2n*scale+1n;
  await record(loan,"disbursement",1,borrowed,0n,borrowed);
  await click("Registrar pago realizado","Record completed payment");
  await cash("transfer");
  await field("interestMinor").fill(amount(1n));
  await field("interestId").selectOption({label:"expense "+code});
  await record(loan,"payment",2,repaid,1n,borrowed-repaid);
  const partial=await totals();
  assert.equal(BigInt(partial.netMinor),BigInt(before.netMinor)-1n,code+" only interest changes net result");
  await click("Cerrar movimientos","Close transactions");
  const card=await create("card"), purchase=3n*scale+1n;
  await click("Compra","Purchase");
  await field("purchaseId").selectOption({label:"expense "+code});
  await record(card,"purchase",1,purchase,0n,purchase);
  const spent=await totals();
  assert.equal(BigInt(spent.netMinor),BigInt(partial.netMinor)-purchase);
  await click("Registrar pago realizado","Record completed payment");
  await cash("cash");
  await record(card,"payment",2,purchase,0n,0n);
  const settled=await totals();
  assert.equal(settled.netMinor,spent.netMinor,code+" settlement must not duplicate the expense");
  assert.equal(settled.incomeMinor,before.incomeMinor);
  assert.equal(BigInt(settled.expenseMinor),BigInt(before.expenseMinor)+1n+purchase);
  await click("Cerrar movimientos","Close transactions");
  await panel.locator(":scope > summary").click();
  console.log("Finance verified",code,digits,"decimals",locale);
}
