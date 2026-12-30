import {visitScreen, selectBook} from "./visit-screen.mjs";
import assert from "node:assert/strict";
import {setPreference} from "./preference-control.mjs";

// Disposable local household only. Run after existing finance assertions.
export async function checkFinanceOpening(page,today) {
  assert.equal(new URL(page.url()).hostname,"127.0.0.1");
  await setPreference(page,"#locale","es");
  await selectBook(page,"synthetic-family:synthetic-home");
  await page.waitForFunction(()=>document.querySelector("#entry [name=cash] option[value=test-cash]"));
  today=await page.inputValue("#entry [name=date]");
  const ids=await page.evaluate(async day=>{
    const ids=[];
    for(const kind of ["borrowed","card"]){
      const response=await fetch("/api/v1/books/synthetic-home/finance/contracts?familyId=synthetic-family",{
        method:"POST",headers:{"Content-Type":"application/json","Idempotency-Key":crypto.randomUUID()},
        body:JSON.stringify({kind,currency:"USD",counterparty:"Banco local",startDate:day,name:"Anterior "+kind,limitMinor:"240000",
          ...(kind==="card"?{cutDay:10,dueDay:25}:{})})});
      if(!response.ok) throw Error("Contract creation failed "+response.status);
      ids.push((await response.json()).id);
    }
    return ids;
  },today);
  const panel=page.locator("#finance-contracts"),events=panel.locator("#finance-events");
  await visitScreen(page,"finance-contracts");
  await panel.getByRole("button",{name:"Actualizar",exact:true}).click();
  const show=kind=>panel.getByRole("button",{name:"Movimientos · Anterior "+kind,exact:true}).click();
  const click=name=>events.getByRole("button",{name,exact:true}).click();
  const field=name=>events.locator('[name="'+name+'"]');
  const saved=n=>events.locator('[data-sequence="'+n+'"]').waitFor();
  const card=events.locator(".finance-plans .finance-plan");
  const text=async name=>card.filter({hasText:name}).innerText();
  const open=async (loan,name,count,paid,number)=>{
    await click(loan?"Registrar préstamo en curso":"Añadir diferido anterior");
    await field("planName").fill(name);
    await field("principalMinor").fill(String(count*50));
    await events.locator('label:has([name=principalMinor]) .field-hint').click();
    assert.match(await page.innerText("#field-explanation"),/capital pendiente del préstamo/);
    await page.keyboard.press("Escape");
    assert.equal(await field("principalMinor").inputValue(),String(count*50));
    await field("remaining").fill(String(count));
    await field("installmentMinor").fill("50");
    if(!loan){
      assert.equal(await field("method").count(),0);
      const previous=new Date(Date.parse(today)-40*86400000).toISOString().slice(0,10);
      await field("purchaseDate").fill(previous);
      assert.equal(await field("purchaseDate").evaluate(el=>el.validity.valid),true);
      assert.match(await field("firstDue").inputValue(),/-25$/);
      await field("firstDue").fill(previous);
      assert.equal(await field("firstDue").evaluate(el=>el.validity.valid),true);
      assert.match(await events.innerText(),/Vencida/);
    } else {
      const before=days=>new Date(Date.parse(today)-days*86400000).toISOString().slice(0,10);
      await field("loanDate").fill(before(850));
      await field("firstDue").fill(before(4));
      await field("loanDueDay").fill("31");
      assert.equal(await field("firstDue").evaluate(el=>el.validity.valid),true);
      assert.match(await events.innerText(),/Vencida/);
      await events.locator("form details summary").click();
      await field("loanRate").fill("0");
      await events.locator("form details summary").click();
    }
    if(paid){
      await field("paid").fill(String(paid));
      await field("paidMinor").fill(String(paid*50));
      if(loan){
        await field("total").fill("47");
        await click("Revisar saldo inicial");
        assert.match(await events.innerText(),/Pagadas más pendientes/);
      }
      await field("total").fill(String(count+paid));
    }
    await click("Revisar saldo inicial");
    assert.match(await events.innerText(),/Cambio en caja · 0,00\sUSD/);
    assert.match(await events.innerText(),/Cambio en el resultado · 0,00\sUSD/);
    await events.locator(".finance-plan:visible summary").last().click();
    await events.locator(".finance-dates:visible li").first().waitFor();
    assert.equal(await events.locator(".finance-dates:visible li").count(),count);
    if(loan){
      // Lost confirmation must never double a pre-existing debt.
      await page.evaluate(()=>{
        const fetch=window.fetch;
        window.fetch=async (url,options)=>{
          if(options?.method!=="POST" || !String(url).includes("/events?"))return fetch(url,options);
          window.fetch=fetch;
          const response=await fetch(url,options);
          if(response.status===201)throw new TypeError("Lost response");
          return response;
        };
      });
      await click("Confirmar saldo inicial");
      await events.getByText(/Sin confirmación/).waitFor();
    }
    await click("Confirmar saldo inicial");
    await saved(number);
  };
  const pay=async (amount,n,name)=>{
    await click("Registrar pago realizado");
    if(name){
      const value=await field("planId").locator("option").filter({hasText:name}).getAttribute("value");
      await field("planId").selectOption(value);
    }
    await field("principalMinor").fill(amount);
    await field("cashId").selectOption("test-cash");
    await field("method").selectOption("transfer");
    await click("Revisar movimiento");
    await click("Confirmar registro");
    await saved(n);
  };
  await page.setViewportSize({width:320,height:720});
  await show("borrowed");
  await open(true,"Préstamo",23,25,1);
  assert.match(await text("Préstamo"),/Cuota 26/);
  await pay("20",2);
  assert.match(await text("Préstamo"),/Cuota 26/);
  await pay("30",3);
  assert.match(await text("Préstamo"),/Cuota 27/);
  await page.locator("#card-dates").getByText(/Préstamo · Cuota 27/).waitFor({state:"attached"});
  await click("Registrar pago realizado");
  await field("loanAction").selectOption("shorten");
  await field("principalMinor").fill("100");
  await field("cashId").selectOption("test-cash");
  await field("method").selectOption("transfer");
  await click("Revisar movimiento");
  assert.match(await events.innerText(),/22 → 20/);
  await click("Confirmar registro");
  await saved(4);
  assert.match(await text("Préstamo"),/Cuota 27/);
  await events.locator('[data-sequence="4"] button').click();
  await field("reason").fill("Corrección");
  await click("Revisar movimiento");
  await click("Confirmar registro");
  await saved(5);
  const created=await page.evaluate(async day=>{
    const response=await fetch("/api/v1/books/synthetic-home/finance/contracts?familyId=synthetic-family",{
      method:"POST",headers:{"Content-Type":"application/json","Idempotency-Key":crypto.randomUUID()},
      body:JSON.stringify({kind:"borrowed",currency:"USD",startDate:day,counterparty:"Banco local",name:"Crédito nuevo",limitMinor:"120000"})});
    return response.status;
  },today);
  assert.equal(created,201);
  await panel.getByRole("button",{name:"Actualizar",exact:true}).click();
  await panel.getByRole("button",{name:"Movimientos · Crédito nuevo",exact:true}).click();
  await click("Desembolso");
  await field("cashId").selectOption("test-cash");
  await field("method").selectOption("transfer");
  await field("principalMinor").fill("1200");
  await field("scheduleLoan").check();
  await field("remaining").fill("12");
  await field("installmentMinor").fill("110");
  await field("firstDue").fill(today);
  await events.locator("form details summary").click();
  await field("loanRate").fill("12");
  await field("monthlyInsurance").fill("2");
  await field("monthlyAdmin").fill("1");
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"New loan form overflow");
  await click("Revisar movimiento");
  await events.locator(".finance-plan:visible summary").last().click();
  const first=events.locator(".finance-dates:visible li").first();
  await first.waitFor();
  assert.match(await first.innerText(),/Capital · 95,00/);
  assert.match(await first.innerText(),/Intereses · 12,00/);
  assert.match(await first.innerText(),/Seguro y gastos · 3,00/);
  await click("Confirmar registro");
  await saved(1);
  assert.match(await text("Crédito nuevo"),/Cuota 1/);
  await click("Registrar pago realizado");
  await field("loanAction").selectOption("reduce");
  await field("principalMinor").fill("200");
  await field("revisedMinor").fill("95");
  await field("cashId").selectOption("test-cash");
  await field("method").selectOption("transfer");
  await click("Revisar movimiento");
  await click("Confirmar registro");
  await saved(2);
  assert.match(await text("Crédito nuevo"),/Cuota 1 .*95,00/);
  await show("card");
  await click("Registrar pago realizado");
  await field("principalMinor").fill("50");
  await field("cashId").selectOption("test-cash");
  await field("method").selectOption("transfer");
  await click("Revisar movimiento");
  assert.match(await events.innerText(),/supera el saldo registrado de 0,00/);
  await open(false,"Muebles",15,9,1);
  await open(false,"Electrodomésticos",14,null,2);
  await visitScreen(page,"overview");
  await page.locator("#card-dates").getByText(/Vencido ·/).waitFor();
  assert.match(await page.locator("#card-dates").textContent(),/Electrodomésticos/);
  await visitScreen(page,"finance-contracts");
  if(!await events.isVisible()) await show("card");
  await pay("50",3,"Muebles");
  assert.match(await text("Muebles"),/700,00\sUSD/);
  assert.match(await text("Muebles"),/10 \/ 24/);
  assert.match(await text("Electrodomésticos"),/0 \/ 14/);
  await events.locator('[data-sequence="3"] button').click();
  await field("reason").fill("Corrección");
  await click("Revisar movimiento");
  await click("Confirmar registro");
  await saved(4);
  assert.match(await text("Muebles"),/750,00\sUSD/);
  const data=await page.evaluate(async ([id,day])=>(await fetch("/api/v1/books/synthetic-home/finance/contracts/"+id+
    "/events?familyId=synthetic-family&from="+day+"&to="+day)).json(),[ids[1],today]);
  assert.equal(data.cashMinor,"0");
  assert.equal(data.closingMinor,"145000");
  await setPreference(page,"#locale","en");
  await events.getByText("Add existing card plan",{exact:true}).waitFor();
  for(const width of [320,844,1280,390]){
    await page.setViewportSize({width,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Opening overflow "+width);
  }
  await setPreference(page,"#locale","es");
  console.log("Opening balances verified: loan, prior installments, partial payments, two card plans, reversal and statements.");
}
