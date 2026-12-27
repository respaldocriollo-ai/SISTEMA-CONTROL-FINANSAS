import assert from "node:assert/strict";
import {createServer} from "node:http";
import {execFileSync} from "node:child_process";
import {existsSync} from "node:fs";
import {mkdtemp,readFile,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {test} from "node:test";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";
const {chromium}=createRequire(import.meta.url)("playwright-core");

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const browserPath=process.env.CHROMIUM_PATH??"/usr/bin/chromium";
let hasOpenpyxl=false;
try{execFileSync("python3",["-c","import openpyxl"],{stdio:"ignore"});hasOpenpyxl=true;}catch{}
const pageHtml=`<!doctype html><html><body><script type="module">
  import {checkFiscal} from "/public/fiscal-workpaper.js";
  import {fiscalPeriodFile} from "/public/fiscal-period.js";
  const holder={country:"EC",name:"Example",id:"holder",taxIdentifier:"0000000000001",archived:false};
  const tax={issuedBaseMinor:"600",issuedTaxMinor:"100",creditedBaseMinor:"100",creditedTaxMinor:"20",
    voidedBaseMinor:"0",voidedTaxMinor:"0",documentBaseNetMinor:"500",documentTaxNetMinor:"80"};
  const row={currency:"USD",invoiceCount:1,incomeMinor:"550",expenseMinor:"50",netMinor:"500",
    issuedMinor:"700",creditedMinor:"120",voidedMinor:"0",documentNetMinor:"580",collectedMinor:"400",refundedMinor:"10",
    taxBreakdown:tax,collectionsByMethod:[{method:"cash",amountMinor:"100"},{method:"transfer",amountMinor:"300"}],
    refundsByMethod:[{method:"cash",amountMinor:"10"}]};
  window.__export=async(period,anchor,locale,available,format)=>{
    const anchorMonth=Number(anchor.slice(5));
    const size=period==="month"?1:period==="half"?6:12;
    const first=Math.floor((anchorMonth-1)/size)*size+1;
    const selected=Array.from({length:size},(_,index)=>"2024-"+String(first+index).padStart(2,"0"));
    const map=new Map(selected.map(month=>{
      const project={...row,bookId:"one",bookName:"Clinic",archived:false};
      const total={...row,bookCount:1};
      if(!available){project.taxBreakdown=null;total.taxBreakdown=null;}
      return [month,{month,holder,reviewRequired:true,projects:[project],totals:[total]}];
    }));
    const bytes=new Uint8Array(await fiscalPeriodFile(map,holder,anchor,period,locale,checkFiscal,format).arrayBuffer());
    let binary="";
    for(const byte of bytes) binary+=String.fromCharCode(byte);
    return btoa(binary);
  };
  window.__ready=true;
</script></body></html>`;

test("Chromium period PDF/XLSX downloads independently reconcile tax bases in month, half-year and annual reports",{
  skip:!existsSync(browserPath)||!hasOpenpyxl||!existsSync("/usr/bin/pdftotext")
},async()=>{
  const server=createServer(async(request,response)=>{
    try{
      const pathname=new URL(request.url??"/","http://127.0.0.1").pathname;
      if(pathname==="/"){
        response.writeHead(200,{"content-type":"text/html; charset=utf-8"});
        response.end(pageHtml);
        return;
      }
      const target=path.resolve(root,"."+decodeURIComponent(pathname));
      if(!target.startsWith(path.join(root,"public")+path.sep)) throw Error("path escape");
      const body=await readFile(target);
      response.writeHead(200,{"content-type":target.endsWith(".js")?"text/javascript; charset=utf-8":"application/octet-stream"});
      response.end(body);
    }catch{
      response.writeHead(404);
      response.end("Not found");
    }
  });
  await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));
  const address=server.address();
  assert.ok(address && typeof address!=="string");
  const browser=await chromium.launch({executablePath:browserPath,headless:true,
    args:["--no-sandbox","--disable-dev-shm-usage"]});
  const artifacts=await mkdtemp(path.join(tmpdir(),"finansas-fiscal-period-download-"));
  try{
    const context=await browser.newContext({acceptDownloads:true,viewport:{width:390,height:844}});
    const page=await context.newPage();
    page.on("pageerror",error=>process.stderr.write(`page error: ${error.message}\n`));
    await page.goto(`http://127.0.0.1:${address.port}/`);
    await page.waitForFunction(()=>window.__ready===true);
    const cases=[{period:"month",anchor:"2024-02",count:1},{period:"half",anchor:"2024-04",count:6},
      {period:"year",anchor:"2024-07",count:12}];
    const manifest=[];
    for(const item of cases) for(const locale of ["es","en"]) for(const available of [true,false]) for(const format of ["pdf","xlsx"]){
      const status=available?"available":"legacy";
      const filename=`${item.period}-${locale}-${status}.${format}`;
      const content=await page.evaluate(async({period,anchor,locale,available,format})=>
        window.__export(period,anchor,locale,available,format),{...item,locale,available,format});
      assert.equal(typeof content,"string");
      const target=path.join(artifacts,filename);
      await writeFile(target,Buffer.from(content,"base64"));
      manifest.push({path:target,period:item.period,count:item.count,locale,available,format});
    }
    const manifestPath=path.join(artifacts,"manifest.json");
    await writeFile(manifestPath,JSON.stringify(manifest));
    execFileSync("python3",[path.join(root,"scripts/read-fiscal-period-downloads.py"),manifestPath],{stdio:"inherit"});
    await context.close();
  }finally{
    await rm(artifacts,{recursive:true,force:true});
    await browser.close();
    await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
  }
});
