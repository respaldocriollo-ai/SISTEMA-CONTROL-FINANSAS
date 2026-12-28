// Two versions and one intentionally damaged static asset on a loopback origin.
import {createServer} from "node:http";
import {once} from "node:events";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
const {chromium}=createRequire(import.meta.url)("playwright-core");
import assert from "node:assert/strict";
const manifest=JSON.parse(readFileSync("public/release.json"));
let stage=0;
const requested=[];
const css=Buffer.from("body{color:black}");
const digest=b=>"sha256-"+createHash("sha256").update(b).digest("base64");
const server=createServer((req,res)=>{
  const path=req.url;
  requested.push(path);
  if(path==="/")return res.setHeader("Content-Type","text/html").end("<main><input></main>");
  if(path==="/release.json"){
    const next=structuredClone(manifest);
    if(stage){next.version="a".repeat(64);next.files["/offline.css"]=digest(css);}
    return res.end(JSON.stringify(next));
  }
  if(!manifest.files[path]){res.writeHead(404);return res.end();}
  if(path.endsWith(".js"))res.setHeader("Content-Type","text/javascript");
  if(path==="/offline.css"&&stage)return res.end(stage===1?"broken":css);
  res.end(readFileSync("public"+(path==="/offline"?"/offline.html":path)));
});
server.listen(0,"127.0.0.1");
await once(server,"listening");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||"/usr/bin/chromium"});
try{
  const page=await browser.newPage();
  page.setDefaultTimeout(9000);
  await page.goto("http://127.0.0.1:"+server.address().port);
  await page.evaluate(async()=>{
    const {watchRelease}=await import("/offline-package.js");
    await caches.open("finansas-register-v1");
    localStorage.setItem("finansas.pending","1");
    document.querySelector("input").value="draft";
    watchRelease(()=>"es");
  });
  const cached=async()=>page.evaluate(async()=>await (await caches.match("/offline.css")).text());
  await page.evaluate(async()=>{for(let i=0;i<200;i++){if(await caches.match("/release.json"))return;await new Promise(r=>setTimeout(r,50));}throw Error("Register not ready");});
  const before=await cached();
  requested.length=0;
  stage=1;
  const broken=page.waitForResponse(r=>r.url().endsWith("/offline.css"));
  const check=()=>page.evaluate(()=>window.dispatchEvent(new Event("finansas-release")));
  await check();
  await broken;
  await page.evaluate(()=>navigator.locks.request("finansas-register-upgrade",()=>{}));
  assert.equal(await cached(),before);
  assert.equal(await page.locator(".release-notice").count(),0);
  stage=2;
  await check();
  await page.locator(".release-notice").waitFor();
  assert.equal(await cached(),css.toString());
  assert.deepEqual(requested.filter(u=>u!=="/favicon.ico"),["/release.json","/offline.css","/release.json","/offline.css"]);
  await page.getByText("Actualizar ahora").click();
  await page.getByText(/Sincroniza los pendientes/).waitFor();
  await page.getByText("Al terminar").click();
  assert.equal(await page.locator("input").inputValue(),"draft");
  assert.equal(await page.evaluate(()=>localStorage.getItem("finansas.pending")),"1");
  console.log("Rollback on damaged asset, delta download, pending flag and draft verified.");
}finally{await browser.close();server.close();}
