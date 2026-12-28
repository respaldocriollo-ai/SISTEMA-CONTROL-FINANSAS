import {setPreference} from "./preference-control.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const {chromium} = createRequire(import.meta.url)("playwright-core");
const port = process.env.FINANSAS_SMOKE_PORT ?? "8787";
assert.match(port,/^\d{1,5}$/);
const origin = new URL("http://127.0.0.1:"+port).origin;
import { readFileSync } from "node:fs";
import { totpAt } from "../src/identity/crypto.ts";
const fixture = JSON.parse(readFileSync(".wrangler/local-fixture/account.json", "utf8"));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? "/usr/bin/chromium", headless: true });

try {
  // A travelling user must keep the project day, even across the date line.
  const timezoneId=process.env.FINANSAS_BROWSER_ZONE || "UTC";
  const context = await browser.newContext({ timezoneId, viewport: { width: 390, height: 844 }, acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await context.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await page.goto(origin);
  assert.equal(new URL(page.url()).origin,origin);
  await page.locator("#login [name=username]").fill("piloto");
  await page.locator("#login [name=password]").fill(fixture.password);
  await page.locator("#login [name=code]").fill(await totpAt(Uint8Array.from(Buffer.from(fixture.totpHex, "hex")), Math.floor(Date.now() / 30_000) + 1));
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.getByRole("heading", { name: "Tus espacios" }).waitFor();
  await page.locator("#books").selectOption("synthetic-family:synthetic-home");
  const {currencyCatalog}=await import("../public/currency-catalog.js");
  const finance=process.env.FINANSAS_FINANCE_MATRIX==="1";
  const count=Number(process.env.FINANSAS_CURRENCIES ?? (finance?"7":"6"));
  const checkFinanceCurrency=finance?(await import("./check-finance-currencies.mjs")).checkFinanceCurrency:null;
  assert.ok(Number.isInteger(count) && count>=1 && count<=currencyCatalog.length);
  const priority=["USD","PEN","RUB","MXN","JPY","KWD","CLF"];
  const codes=[...new Set([...priority,...currencyCatalog.map(row=>row.code)])].slice(0,count);
  const extended=process.env.FINANSAS_MATRIX_EXTENDED==="1";
  const initial=await page.locator("#books option").count();
  const open=async id=>{
    if (!(await page.locator(id).evaluate(node=>node.open))) await page.click(id+" > summary");
  };
  const submit=async (selector,path)=>{
    const response=page.waitForResponse(res=>res.request().method()==="POST" && new URL(res.url()).pathname.endsWith(path));
    await page.click(selector+" button");
    assert.ok((await response).ok(),selector+" "+path);
    await page.waitForFunction(sel=>!document.querySelector(sel+" button").disabled,selector);
  };
  for (const [i,code] of codes.entries()) {
    const {digits}=currencyCatalog.find(row=>row.code===code);
    const locale = process.env.FINANSAS_MATRIX_LANG ?? ((i+Number(extended))%2?"en":"es");
    const width = Number(process.env.FINANSAS_MATRIX_WIDTH ?? (extended?[320,720,1280]:[375,1024,1440])[i%3]);
    await page.setViewportSize({width,height:width===1024?768:844});
    await setPreference(page,"#locale",locale);
    const name="Proyecto "+code;
    console.log(new Date().toISOString(),i+1,code,locale,width);
    await open("#manage-panel");
    await page.fill("#project-create [name=name]",name);
    await page.selectOption("#project-create [name=currency]",code);
    await submit("#project-create","/books");
    await page.waitForFunction(expected=>document.querySelector("#books option:checked")?.textContent===expected,name+" · "+code);
    assert.equal(await page.locator("#books option").count(),initial+i+1);
    await open("#manage-panel");
    if(extended){
      const rename = page.waitForResponse(res=>res.request().method()==="PATCH" && res.url().includes("/api/v1/books/"));
      await page.fill("#project-rename [name=name]","Sucursal "+code);
      await page.click("#project-rename-button");
      assert.ok((await rename).ok());
      await page.waitForFunction(expected=>document.querySelector("#books option:checked")?.textContent===expected && !document.querySelector("#books").disabled,"Sucursal "+code+" · "+code);
      await open("#manage-panel");
    }
    for(const kind of ["cash","expense","income"]){
      await page.fill("#account-create [name=name]",kind+" "+code);
      await page.selectOption("#account-create [name=kind]",kind);
      await submit("#account-create","/accounts");
      await open("#manage-panel");
    }
    const projectDay=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Guayaquil"}).format(new Date());
    assert.equal(await page.inputValue("#entry [name=date]"),projectDay,"Project day for "+code);
    const amount=(n)=>String(n)+(digits?(locale==="es"?",":".")+"1234".slice(0,digits):"");
    if(process.env.FINANSAS_MATRIX_IMPORT==="1") {
      const day=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Guayaquil"}).format(new Date(Date.now()-86400000));
      const delimiter=locale==="es"?";":",";
      const csv=[
        ["date","kind","amount","currency","cash_account","category","payment_method","note","late_reason"],
        [day,"income",amount(20),code,"cash "+code,"income "+code,"transfer","Matriz "+code+" income","Carga local"],
        [day,"expense",amount(5),code,"cash "+code,"expense "+code,"deposit","Matriz "+code+" expense","Carga local"],
      ].map(row=>row.join(delimiter)).join("\r\n");
      await open("#history-import-panel");
      await page.setInputFiles("#import-file",{name:"prueba.csv",mimeType:"text/csv",buffer:Buffer.from(csv)});
      await page.click("#import-preview-button");
      await page.locator("#import-confirm-button:enabled").waitFor();
      assert.equal(await page.locator("#import-preview-table tbody tr").count(),2);
      await page.click("#import-confirm-button");
      await page.locator("#import-status").filter({hasText:/Se importaron|Transactions imported/}).waitFor();
    } else for(const kind of ["income","expense"]){
      await page.selectOption("#entry [name=kind]",kind);
      await page.selectOption("#entry [name=cash]",{label:"cash "+code});
      await page.selectOption("#entry [name=category]",{label:kind+" "+code});
      await page.selectOption("#entry [name=method]",extended?(kind==="income"?"transfer":"credit_card"):(kind==="income"?"deposit":"debit_card"));
      await page.fill("#entry [name=amount]",amount(kind==="income"?20:5));
      await page.fill("#entry [name=note]","Matriz "+code+" "+kind);
      await submit("#entry","/entries");
      await page.locator("#entry-status").filter({hasText:/guardado|saved/}).waitFor();
    }
    const net = await page.innerText("#net-total");
    assert.ok(net.includes(code) && net.includes("15"),code+" "+net);
    await open("#report-panel");
    await page.click("#report-run");
    await page.locator("#report-download-xlsx").waitFor();
    for(const ext of ["xlsx","pdf","csv"]){
      const downloading=page.waitForEvent("download");
      await page.click("#report-download-"+ext);
      const download=await downloading;
      const bytes=readFileSync(await download.path());
      assert.ok(bytes.includes(ext==="pdf" ? Buffer.from(code).toString("hex") : code),code+" "+ext);
      if(process.env.FINANSAS_MATRIX_DIR) await download.saveAs(process.env.FINANSAS_MATRIX_DIR+"/"+code+"."+ext);
      await download.delete();
    }
    if(finance) await checkFinanceCurrency(page,{code,digits,locale});
    if(process.env.FINANSAS_MATRIX_STATEMENTS==="1"){
      assert.ok(finance);
      const {checkCurrencyStatements}=await import("./check-currency-statements.mjs");
      await checkCurrencyStatements(page,{code,digits,locale});
    }
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1 ? [] :
      Array.from(document.querySelectorAll("body *")).filter(node=>!node.closest(".table-scroll") && node.getBoundingClientRect().right>innerWidth+1)
        .slice(0,8).map(node=>[node.tagName,node.id,node.className,Math.round(node.getBoundingClientRect().right)]));
    assert.deepEqual(overflow,[],"Overflow "+code+JSON.stringify(overflow));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Viewport "+code);
    assert.deepEqual(errors,[]);
  }
  console.log("Verified project, accounts, entries and exports for",codes.length,"currencies");
} finally { await browser.close(); }
