import {createRequire} from "node:module";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const {chromium}=createRequire(import.meta.url)("playwright-core");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??"/usr/bin/chromium",headless:true});
const files=path=>readFileSync(new URL("../public"+path,import.meta.url));
try{
  const page=await browser.newPage({viewport:{width:320,height:650}});
  page.setDefaultTimeout(8000);
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  page.on("dialog",dialog=>dialog.accept());
  let body;
  await page.route("**/*",async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin!=="http://127.0.0.1")return route.abort();
    if(url.pathname==="/"){
      const panel=files("/index.html").toString().match(/<details id="fees"[\s\S]*?<\/details>/)[0];
      return route.fulfill({contentType:"text/html",body:`<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/styles.css">
        <main><section id="workspace"><section id="journal">${panel}</section></section></main>
        <script type="module">
          import {createFees} from "/fees.js";
          const fees=createFees(()=>"es");
          window.openBook=role=>fees.open({kind:"project",familyId:"home",id:"one",role,currency:"USD",name:"Taller"},[{id:"cash",name:"Caja"}],"2026-02-28");
          window.openBook("owner");
        </script>`});
    }
    if(url.pathname.endsWith("/fees")){
      if(req.method()==="POST"){body=req.postDataJSON();return route.fulfill({status:201,json:{revision:1}});}
      return route.fulfill({json:{revision:0,currency:"USD",month:"2026-02",name:"Caja",terms:body||{payment:"",rules:[]},
        totals:[{id:"lab",kind:"income",name:"Laboratorio",amount:"10000"},{id:"paid",kind:"expense",name:"Pago",amount:"0"},
          {id:"cost",kind:"expense",name:"Envío",amount:"2000"}],since:body?"2026-02":null,
        lines:[{income:"lab",bps:2500,costs:["cost"],gross:"10000",deductions:"2000",base:"8000",fee:"2000"}],
        earned:"2000",paid:"0",difference:"2000",unassigned:[]}});
    }
    if(!/\.(js|css)$/.test(url.pathname))return route.abort();
    return route.fulfill({contentType:url.pathname.endsWith(".css")?"text/css":"text/javascript",body:files(url.pathname)});
  });
  await page.goto("http://127.0.0.1/");
  await page.locator("#fees > summary").click();
  await page.getByText("Consultar",{exact:true}).click();
  await page.getByLabel("Gasto de pago de honorarios").selectOption("paid");
  await page.locator("#fees fieldset select").selectOption("lab");
  await page.getByLabel("%",{exact:true}).fill("25");
  await page.getByText("Costos a descontar").click();
  await page.getByRole("checkbox",{name:"Envío"}).check();
  await page.getByText("Guardar desde",{exact:false}).click();
  await page.getByText("Pendiente del mes · 20.00 USD").waitFor();
  assert.deepEqual(body.rules,[{income:"lab",bps:2500,costs:["cost"]}]);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  for(const name of ["PDF","Excel"]){
    const [download]=await Promise.all([page.waitForEvent("download"),page.getByText(name,{exact:true}).click()]);
    assert.equal(readFileSync(await download.path()).toString("ascii",0,2),name==="PDF"?"%P":"PK");
  }
  await page.evaluate(()=>window.openBook("cashier"));
  assert.ok(await page.locator("#fees").isHidden());
  assert.deepEqual(errors,[]);
  console.log("Fee agreement, mobile, PDF, XLSX and cashier isolation OK");
}finally{await browser.close();}
