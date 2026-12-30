import {visitScreen, selectBook} from "./visit-screen.mjs";
import {setPreference} from "./preference-control.mjs";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {decimalAmount} from "../public/report-export.js";
import {currencyDigits} from "../public/currency-catalog.js";

// Disposable local D1 only. Never run this scenario against a shared pilot.
const familyId="synthetic-family";
async function api(page,resource,body,expected=body?201:200) {
  const result=await page.evaluate(async ({resource,body})=>{
    const response=await fetch("/api/v1/"+resource,body?{
      method:"POST",headers:{"Content-Type":"application/json","Idempotency-Key":crypto.randomUUID()},
      body:JSON.stringify(body)
    }:{});
    return {status:response.status,data:await response.json()};
  },{resource,body});
  if(expected===null) return result;
  assert.equal(result.status,expected,resource+" "+(result.data.code??result.status));
  return result.data;
}

async function prepare(page,currency,date) {
  const project=await api(page,"books",{name:"Ciclo "+currency,currency,familyId,timeZone:"America/Guayaquil"});
  const id=project.book.id,root="books/"+id+"/";
  const url=(path,query={})=>root+path+"?"+new URLSearchParams({familyId,...query});
  const get=(path,query)=>api(page,url(path,query));
  const post=(path,data,query)=>api(page,url(path,query),data);
  const scale=10n**BigInt(currencyDigits(currency));
  const minor=amount=>String(BigInt(amount)*scale);
  const cashId=(await post("accounts",{name:"Caja del ciclo",kind:"cash"})).account.id;
  const interestId=(await post("accounts",{name:"Intereses del ciclo",kind:"expense"})).account.id;
  const month=date.slice(0,7);
  await post("budgets",{categoryId:interestId,revision:0,currency,limitMinor:minor(20)},{month});
  const {id:contractId}=await post("finance/contracts",{
    kind:"borrowed",name:"Capital del ciclo",counterparty:"Banco local",startDate:date,limitMinor:minor(1000),currency
  });
  const path="finance/contracts/"+contractId+"/events";
  const common={direction:"payable",kind:"loan",currency,dueDate:date};
  const {id:independent}=await post("obligations",{...common,counterparty:"Otra entidad",amountMinor:minor(7)});
  const {id:obligationId}=await post("obligations",{...common,counterparty:"Banco local",contractId,amountMinor:minor(110),
    breakdown:{principalMinor:minor(100),interestMinor:minor(10),feeMinor:"0"}});
  const base={currency,effectiveDate:date,reason:"Prueba local de conciliación"};
  const draw=await post(path,{...base,operation:"disbursement",cashId,method:"transfer",sequence:1,principalMinor:minor(1000)});
  const payment={...base,operation:"payment",cashId,method:"cash",sequence:2,principalMinor:minor(100),
    interestMinor:minor(10),interestId,obligationId,obligationRevision:1};
  // Different keys, identical sequence and observed installment. Only one submission can settle it.
  const attempts=await Promise.all([1,2].map(()=>api(page,url(path),payment,null)));
  assert.deepEqual(attempts.map(r=>r.status).sort(),[201,409],currency+" two competing payments");
  const paid=attempts.find(r=>r.status===201).data;
  const interval={from:date,to:date};
  async function reconcile(reversed) {
    const [ledger,budget,agenda,dues,report,trial,history]=await Promise.all([
      get("outlook"),get("budgets",{month}),get("calendar",{month}),get("obligations"),
      get("report",interval),get("trial-balance",interval),get(path)
    ]);
    const expense=minor(reversed?0:10),balance=minor(reversed?1000:900),cost=minor(reversed?117:7);
    assert.equal(history.currency,currency);
    assert.equal(history.events.length,reversed?3:2);
    assert.equal(history.balanceMinor,balance);
    assert.equal(ledger.ledgerMinor,minor(reversed?1000:890));
    assert.equal(ledger.payable.totalMinor,cost);
    assert.equal(trial.rows.find(row=>row.kind==="liability").closingCreditMinor,balance);
    assert.equal(trial.totals.closingCreditMinor,trial.totals.closingDebitMinor);
    assert.equal(budget.categories.find(row=>row.id===interestId).spentMinor,expense);
    assert.equal(report.currency,currency);
    assert.deepEqual([report.incomeMinor,report.expenseMinor,report.netMinor],["0",expense,minor(reversed?0:-10)]);
    assert.equal(agenda.days.find(day=>day.date===date).expenseMinor,expense);
    assert.deepEqual(agenda.financeCash,[
      {date,method:"cash",movements:reversed?2:1,incomingMinor:minor(reversed?110:0),outgoingMinor:minor(110)},
      {date,method:"transfer",movements:1,incomingMinor:minor(1000),outgoingMinor:"0"}
    ]);
    const pending=agenda.dues.find(day=>day.date===date);
    assert.equal(pending.payableMinor,cost);
    assert.equal(pending.count,reversed?2:1);
    const due=key=>dues.obligations.find(row=>row.id===key);
    assert.equal(due(independent).remainingMinor,minor(7));
    assert.equal(due(independent).revision,1);
    assert.equal(due(obligationId).remainingMinor,minor(reversed?110:0));
    assert.equal(due(obligationId).revision,reversed?3:2);
  }
  await reconcile(false);
  // Prior cash covers the cash payment. The bank transfer is excluded from physical cash.
  const close={date,openingCashMinor:minor(110),countedCashMinor:"0",lateReason:"Prueba del ciclo"};
  const {closure}=await post("cash-closure",close,{accountId:cashId});
  assert.deepEqual([closure.cashNetMinor,closure.transferNetMinor,closure.differenceMinor],[minor(-110),minor(1000),"0"]);
  const accountCut=()=>get("cash-cut-report",{...interval,accountId:cashId});
  const cut=await accountCut();
  assert.equal(cut.attendances.length,0);
  assert.equal(cut.days[0].attentions,null);
  assert.equal(cut.financeMovements.length,2);
  for(const [event,method,value] of [[draw,"transfer",1000],[paid,"cash",-110]]) {
    const movement=cut.financeMovements.find(row=>row.id===event.id);
    assert.deepEqual([movement.method,movement.signedMinor],[method,minor(value)]);
  }
  return {id,currency,cashId,minor,async reverse(){
    await post(path,{...base,sequence:3,reversalOf:paid.id});
    await reconcile(true);
    const updated=await accountCut();
    assert.equal(updated.financeMovements.length,3);
    assert.equal(updated.days[0].changed,1);
    const snapshot=(await get("cash-closure",{accountId:cashId,date})).closure;
    assert.equal(snapshot.cashNetMinor,minor(-110));
    assert.equal(snapshot.laterEntries,1);
  }};
}

async function download(page,button,type) {
  const pending=page.waitForEvent("download");
  await button.click();
  const file=await pending;
  try {
    const data=readFileSync(await file.path());
    assert.ok(file.suggestedFilename().endsWith("."+type));
    if(type==="xlsx") {
      assert.equal(data.subarray(0,2).toString(),"PK");
      return data.toString("utf8"); // Finansas writes uncompressed XML parts.
    }
    assert.equal(data.subarray(0,5).toString(),"%PDF-");
    return Array.from(data.toString("latin1").matchAll(/<([a-fA-F0-9]+)>/g),m=>Buffer.from(m[1],"hex").toString("latin1")).join("\n");
  } finally {await file.delete();}
}

async function browserReports(page,{id,currency,cashId,minor},date) {
  const value=n=>decimalAmount(minor(n),currency);
  const open=async selector=>{
    if(selector!=="#cash-cut-finance-panel") return visitScreen(page,selector.slice(1));
    const panel=page.locator(selector);
    if(!await panel.evaluate(el=>el.open)) await panel.locator(":scope > summary").click();
    return panel;
  };
  await selectBook(page,familyId+":"+id);
  await visitScreen(page,"entry");
  await page.locator("#entry [name=cash]").selectOption(cashId);
  const calendar=await open("#money-calendar");
  const finance=calendar.locator("#calendar-finance");
  await finance.waitFor();
  assert.match(await calendar.locator('[aria-pressed=true]').getAttribute("aria-label"),/Financiación en caja y bancos: 2/);
  for(const [key,n] of [["incoming",1000],["outgoing",110],["change",890]]) {
    const text=await finance.locator('[data-flow="'+key+'"] strong').innerText();
    assert.equal(text.replace(/\s+/g," "),value(n).replace(".",",")+" "+currency);
  }
  await finance.locator("summary").click();
  const methods=await finance.innerText();
  assert.match(methods,/Transferencia/);
  assert.match(methods,/Efectivo/);
  await setPreference(page,"#locale","en");
  await finance.getByText("Financing in cash and bank accounts",{exact:true}).waitFor();
  await setPreference(page,"#locale","es");
  await calendar.locator(":scope > summary").click();
  const trial=await open("#trial-balance");
  for(const name of ["from","to"]) await trial.locator("[name="+name+"]").fill(date);
  await trial.locator("form button").click();
  await trial.getByText("Debe y haber coinciden.",{exact:true}).waitFor();
  const table=(await trial.locator("table").innerText()).replace(/\s+/g," ");
  const balances={};
  for(const type of ["xlsx","pdf"]) balances[type]=await download(page,trial.getByRole("button",{name:type==="xlsx"?"Excel":"PDF",exact:true}),type);
  const cut=await open("#cash-cut");
  await cut.locator("[name=account]").selectOption(cashId);
  await cut.locator("[name=period]").selectOption("daily");
  await cut.locator("[name=from]").fill(date);
  await cut.locator("form button").click();
  await cut.locator("#cash-cut-downloads").waitFor();
  const details=await open("#cash-cut-finance-panel");
  assert.equal(await details.locator("li").count(),2);
  const visible=await details.innerText();
  for(const type of ["xlsx","pdf"]) {
    const balance=balances[type];
    const daily=await download(page,cut.locator('[data-cut-format="'+type+'"]'),type);
    assert.ok(balance.includes(currency) && daily.includes(currency));
    const has=(file,n)=>file.includes(type==="xlsx"?"<v>"+value(n)+"</v>":value(n));
    for(const n of [890,900,10]) {
      assert.ok(table.includes(value(n).replace(".",",")+" "+currency),currency+" trial UI "+n);
      assert.ok(has(balance,n),currency+" trial "+type+" "+n);
    }
    for(const n of [1000,-110]) {
      assert.ok(visible.includes(value(n)+" "+currency),currency+" cut UI "+n);
      assert.ok(has(daily,n),currency+" cut "+type+" "+n);
    }
    assert.match(daily,/Transferencia/);
    assert.match(daily,/Efectivo/);
  }
}

export async function checkFinanceCycle(page) {
  assert.equal(new URL(page.url()).hostname,"127.0.0.1");
  assert.equal(await page.inputValue("#books"),familyId+":synthetic-home");
  const date=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Guayaquil"}).format(new Date());
  const cycles=[];
  for(const currency of ["USD","JPY","KWD"]) cycles.push(await prepare(page,currency,date));
  await page.reload();
  await setPreference(page,"#locale","es");
  for(const cycle of cycles) {
    await browserReports(page,cycle,date);
    await cycle.reverse();
    console.log("Verified",cycle.currency,"loan, allocation race, budget, calendar, independent installment, trial and cut PDF/XLSX, reversal.");
  }
  await selectBook(page,familyId+":synthetic-home");
}
