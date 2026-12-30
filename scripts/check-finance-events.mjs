import {visitScreen} from "./visit-screen.mjs";
import {setPreference} from "./preference-control.mjs";
import assert from "node:assert/strict";

// Run last in an isolated local household with FINANCE_EVENTS_ENABLED=true.
export async function checkFinanceEvents(page,today) {
  assert.equal(new URL(page.url()).hostname,"127.0.0.1");
  assert.equal(await page.inputValue("#books"),"synthetic-family:synthetic-home");
  const {loan,card}=await page.evaluate(async day=>{
    const post=async (path,data)=>{
      const response=await fetch("/api/v1/books/synthetic-home/"+path+"?familyId=synthetic-family",
        {method:"POST",headers:{"Content-Type":"application/json","Idempotency-Key":crypto.randomUUID()},body:JSON.stringify({currency:"USD",...data})});
      if(!response.ok) throw Error(path+" "+response.status);
      return response.json();
    };
    const terms={counterparty:"Banco local",startDate:day,limitMinor:"100000"};
    const loan=await post("finance/contracts",{...terms,name:"Caja a plazo",kind:"borrowed"});
    const card=await post("finance/contracts",{...terms,name:"Compras a crédito",kind:"card",cutDay:10,dueDay:25});
    await post("obligations",{contractId:loan.id,counterparty:terms.counterparty,kind:"loan",direction:"payable",dueDate:day,
      amountMinor:"11000",breakdown:{principalMinor:"10000",interestMinor:"1000",feeMinor:"0"}});
    return {loan:loan.id,card:card.id};
  },today);
  const panel=page.locator("#finance-contracts"), events=panel.locator("#finance-events");
  await visitScreen(page,"finance-contracts");
  await panel.getByRole("button",{name:"Actualizar",exact:true}).click();
  const select=name=>panel.getByRole("button",{name:"Movimientos · "+name,exact:true}).click();
  const click=name=>events.getByRole("button",{name,exact:true}).click();
  const field=name=>events.locator('[name="'+name+'"]');
  const posted=async (number,amount)=>{
    await click("Revisar movimiento");
    await click("Confirmar registro");
    await events.locator('[data-sequence="'+number+'"]').waitFor();
    assert.match(await events.locator(":scope > strong").innerText(),amount);
  };
  await select("Caja a plazo");
  await click("Desembolso");
  await field("cashId").selectOption("test-cash");
  await field("method").selectOption("deposit");
  await field("principalMinor").fill("1000");
  await posted(1,/1\.?000,00/);
  await click("Registrar pago realizado");
  await field("obligationId").selectOption({index:1});
  await field("cashId").selectOption("test-cash");
  await field("method").selectOption("transfer");
  await field("principalMinor").fill("90");
  await field("interestMinor").fill("5");
  await field("interestId").selectOption("test-expense");
  await click("Revisar movimiento");
  assert.match(await events.innerText(),/Cambio en el resultado.*-5,00/);
  await click("Confirmar registro");
  await events.locator('[data-sequence="2"]').waitFor();
  assert.match(await events.innerText(),/Por pagar.*910,00/);
  const outstanding=()=>page.evaluate(async id=>(await (await fetch("/api/v1/books/synthetic-home/obligations?familyId=synthetic-family&contractId="+id)).json()).obligations[0].remainingMinor,loan);
  assert.equal(await outstanding(),"1500");
  await events.locator('[data-sequence="2"] button').click();
  await field("reason").fill("Corrección");
  await posted(3,/1\.?000,00/);
  assert.equal(await outstanding(),"11000");
  await select("Compras a crédito");
  await click("Compra");
  await field("principalMinor").fill("99");
  await field("purchaseId").selectOption("test-expense");
  // Lose the first successful response. An unchanged retry must replay the same operation.
  await page.evaluate(()=>{
    const original=window.fetch;
    window.fetch=async (url,options)=>{
      if(options?.method!=="POST" || !String(url).includes("/events?")) return original(url,options);
      window.fetch=original;
      const result=await original(url,options);
      if(result.status===201) throw new TypeError("Lost confirmation");
      return result;
    };
  });
  await click("Revisar movimiento");
  await click("Confirmar registro");
  await events.getByText(/Sin confirmación/).waitFor();
  await click("Confirmar registro");
  await events.locator('[data-sequence="1"]').waitFor();
  assert.match(await events.locator(":scope > strong").innerText(),/99,00/);
  await click("Devolución");
  await field("principalMinor").fill("10");
  await posted(2,/89,00/);
  await click("Intereses y comisiones");
  await field("feeMinor").fill("2");
  await field("feeId").selectOption("test-expense");
  await posted(3,/91,00/);
  await click("Registrar pago realizado");
  await field("principalMinor").fill("91");
  await field("method").selectOption("cash");
  await field("cashId").selectOption("test-cash");
  await posted(4,/Por pagar · 0,00/);
  assert.equal(await page.evaluate(async id=>(await (await fetch("/api/v1/books/synthetic-home/finance/contracts/"+id+"/events?familyId=synthetic-family")).json()).balanceMinor,card),"0");
  const statement=events.locator(".contract-statement");
  await statement.locator("summary").click();
  await statement.locator("input[name=reported]").fill("0");
  await statement.locator("form button").click();
  await statement.getByText("Los saldos coinciden.",{exact:true}).waitFor();
  assert.equal(await statement.locator("tbody tr").count(),4);
  assert.match(await statement.locator("dd").nth(4).innerText(),/-91,00/);
  await statement.locator("input[name=reported]").fill("3,01");
  assert.equal(await statement.locator("table").count(),0);
  await statement.locator("form button").click();
  await statement.getByText(/Los saldos difieren/).waitFor();
  assert.match(await statement.locator("dd").last().innerText(),/3,01/);
  for(const width of [320,768,1440,390]){
    await page.setViewportSize({width,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Statement overflow at "+width);
  }
  for(const name of ["Excel","PDF"]){
    const pending=page.waitForEvent("download");
    await statement.getByRole("button",{name,exact:true}).click();
    const download=await pending;
    const {readFileSync}=await import("node:fs");
    const bytes=readFileSync(await download.path());
    if(name==="PDF") assert.ok(bytes.includes(Buffer.from("3.01").toString("hex")));
    else assert.ok(bytes.includes("<v>3.01</v>"));
    await download.delete();
  }
  console.log("Verified own card statement, zero balance, cash impact, differences, mobile and both exports.");
  await setPreference(page,"#locale","en");
  await events.getByText("Purchase",{exact:true}).waitFor();
  for(const width of [320,768,1440,390]) {
    await page.setViewportSize({width,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Finance overflow at "+width);
  }
  await click("Close transactions");
  await setPreference(page,"#locale","es");
  await panel.locator(":scope > summary").click();
  console.log("Verified loan disbursement, partial payment, schedule reversal, card purchase, refund, charges, payoff and layouts.");
}
