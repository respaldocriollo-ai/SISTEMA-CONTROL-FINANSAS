import assert from "node:assert/strict";
import {mkdir} from "node:fs/promises";
import {join} from "node:path";

export async function checkCurrencyStatements(page,{code,digits,locale}) {
  assert.equal(new URL(page.url()).hostname,"127.0.0.1");
  const root=process.env.FINANSAS_MATRIX_DIR;
  assert.ok(root && /^[A-Z]{3}$/.test(code));
  async function save(panel,folder,prefix=""){
    await mkdir(join(root,folder),{recursive:true});
    for(const [label,ext] of [["Excel","xlsx"],["PDF","pdf"]]){
      const pending=page.waitForEvent("download");
      await panel.getByRole("button",{name:prefix+label,exact:true}).click();
      const download=await pending;
      await download.saveAs(join(root,folder,code+"."+ext));
      await download.delete();
    }
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),folder+" "+code);
    await panel.locator(":scope > summary").click();
  }
  const today=await page.inputValue("#entry [name=date]");
  const yesterday=new Date(Date.parse(today+"T00:00:00Z")-86400000).toISOString().slice(0,10);
  const statement=page.locator("#account-statement");
  await statement.locator(":scope > summary").click();
  await statement.locator("[name=account]").selectOption({label:"cash "+code});
  await statement.locator("[name=from]").fill(yesterday);
  await statement.locator("[name=to]").fill(today);
  await statement.locator("form button").click();
  await statement.locator("tbody tr").nth(4).waitFor();
  assert.equal(await statement.locator("tbody tr").count(),5);
  await save(statement,"statements");
  const panel=page.locator("#loan-schedule");
  await panel.locator(":scope > summary").click();
  const set=(name,value)=>panel.locator("[name="+name+"]").fill(value);
  const unit=digits?"0"+(locale==="es"?",":".")+"0".repeat(digits-1)+"1":"1";
  await set("principal","1200");
  await set("annualRate","12");
  await set("firstDueDate","2028-01-31");
  await set("fee",unit);
  await set("months","12");
  await panel.locator("select[name=method]").selectOption("fixed_principal");
  await panel.locator("button[type=submit]").click();
  await panel.locator("tbody tr").nth(11).waitFor();
  await save(panel,"schedules",locale==="es"?"Descargar ":"Download ");
}
