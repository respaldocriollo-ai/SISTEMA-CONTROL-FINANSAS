import {visitScreen} from "./visit-screen.mjs";
import {setPreference} from "./preference-control.mjs";
import assert from "node:assert/strict";

export async function checkFinancePreview(page,today) {
  assert.equal(new URL(page.url()).hostname,"127.0.0.1");
  const panel = page.locator("#finance-preview");
  const toggle = panel.locator(":scope > summary");
  const form = panel.locator("form");
  const field = key => form.locator("[name="+key+"]");
  const metric = key => panel.locator('[data-simulation="'+key+'"] strong');
  const submit = () => form.locator("button").click();
  const item = panel.locator("article").first();
  const messages = panel.locator("[role=status]");
  const operations = [];
  const track = req=>{ if (req.method()!=="GET") operations.push(req.method()); };
  const reset = async()=>{
    page.once("dialog",dialog=>dialog.accept());
    await panel.getByText("Reiniciar simulación",{exact:true}).click();
    assert.equal(await panel.locator("article").count(),0);
  };
  const check = async(key,amount)=>{
    const actual = (await metric(key).innerText()).replace(/\s+/g," ");
    assert.equal(actual,amount+" USD",key);
  };

  await visitScreen(page,"finance-preview");
  page.on("request",track);
  try {
    await field("principal").fill("1000");
    await submit();
    await check("cash","1000,00");
    await check("balance","1000,00");
    await check("income","0,00");
    assert.ok(await field("opening").isDisabled());
    await field("kind").selectOption("payment");
    await field("principal").fill("100");
    await field("interest").fill("10");
    await field("date").fill(new Date(Date.parse(today)+86400000).toISOString().slice(0,10));
    await submit();
    await check("cash","890,00");
    await check("balance","900,00");
    await check("expense","10,00");
    await check("result","-10,00");
    assert.match(await panel.locator("[data-as-of]").innerText(),/Caja 1000,00/);
    assert.match(await item.innerText(),/Proyección/);
    await item.locator("summary").click();
    assert.match(await item.innerText(),/Debe · Gasto por intereses · 10,00/);
    assert.match(await item.innerText(),/Haber · Caja · 110,00/);
    await reset();

    await field("type").selectOption("lent");
    await field("principal").fill("50");
    await submit();
    assert.match(await messages.innerText(),/negativo/);
    await field("opening").fill("50");
    await submit();
    await field("kind").selectOption("payment");
    await field("principal").fill("50");
    await field("interest").fill("2,25");
    await submit();
    await check("cash","52,25");
    await check("balance","0,00");
    await check("income","2,25");
    await reset();

    await field("type").selectOption("card");
    await field("opening").fill("50");
    await field("limit").fill("100");
    await field("principal").fill("100.01");
    await submit();
    assert.match(await messages.innerText(),/límite/);
    await field("principal").fill("80");
    await submit();
    await check("cash","50,00");
    await check("balance","80,00");
    await field("kind").selectOption("charge");
    await field("interest").fill("10");
    await field("fee").fill("5");
    await submit();
    await check("outstandingInterest","10,00");
    await check("outstandingFee","5,00");
    await field("kind").selectOption("payment");
    await field("principal").fill("20");
    await submit();
    await check("outstandingInterest","0,00");
    await check("outstandingFee","0,00");
    await check("principal","75,00");
    await check("cash","30,00");
    await check("expense","95,00");
    await field("kind").selectOption("refund");
    await field("reference").selectOption("1");
    await field("principal").fill("10");
    await submit();
    await check("balance","65,00");
    await check("expense","85,00");
    await field("kind").selectOption("reverse");
    await field("reference").selectOption("4");
    await setPreference(page,"#locale","en");
    assert.equal(await field("reference").inputValue(),"4");
    await submit();
    assert.match(await metric("availableCredit").innerText(),/25\.00/);
    await item.locator("summary").click();
    assert.match(await item.innerText(),/Debit · Purchases/);
    assert.doesNotMatch(await panel.innerText(),/undefined|NaN/);
    for (const width of [320,390,768,1440,390]) {
      await page.setViewportSize({width,height:844});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Finance preview overflow at "+width);
    }
    await setPreference(page,"#locale","es");
    await panel.getByText("Quitar último añadido",{exact:true}).click();
    await check("balance","65,00");
    await reset();
    assert.deepEqual(operations,[]);
  } finally {
    page.off("request",track);
  }
  await toggle.click();
  console.log("Loan principal, lender interest, card, refund, reversal, projections and zero server writes verified.");
}
