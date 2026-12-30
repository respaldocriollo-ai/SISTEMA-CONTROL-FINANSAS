import {visitScreen} from "./visit-screen.mjs";
// Chromium + loopback assets only. Start at the real immutable pre-install-module build,
// then add a synthetic previous worker because that revision did not ship one.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {createServer} from "node:http";
import {once} from "node:events";
import {existsSync,readFileSync,mkdtempSync,rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";
const {chromium}=createRequire(import.meta.url)("playwright-core");
const root=fileURLToPath(new URL("../",import.meta.url));
const old="00d77589a9c6a58a471bb72f20f6e3caacda09ea";
const scratch=mkdtempSync(join(tmpdir(),"finansas-upgrade-"));
const legacy="finansas-pwa-shell-v0";
const unrelated="unrelated-site";
const marker="PRIVATE-SYNTHETIC-SPACE";
const mime={html:"text/html",js:"text/javascript",mjs:"text/javascript",css:"text/css",
  png:"image/png",webmanifest:"application/manifest+json",svg:"image/svg+xml"};
let candidate=false,loggedIn=true,offline=false,logoutCount=0,validated=0,updated=0;
const server=createServer((req,res)=>{
  if(offline){req.socket.destroy();return;}
  const path=new URL(req.url,"http://127.0.0.1").pathname;
  if(path.startsWith("/api/")){
    res.setHeader("Content-Type","application/json");
    res.setHeader("Cache-Control","no-store");
    const result=(object,status=200)=>{res.statusCode=status;res.end(JSON.stringify(object));};
    if(path.endsWith("/health"))return result({status:"ok"});
    if(path.endsWith("/auth/me"))return result({},loggedIn?200:401);
    if(path.endsWith("/auth/logout")&&req.method==="POST"){
      logoutCount++;loggedIn=false;return result({ok:true});
    }
    if(!loggedIn)return result({},401);
    if(path.endsWith("/books")){
      res.setHeader("x-finansas-session-view","a".repeat(64));
      res.setHeader("x-finansas-scope-view","b".repeat(64));
      return result({books:[{id:"one",name:marker,familyId:"test",kind:"project",role:"reader",currency:"USD",timeZone:"UTC"}]});
    }
    if(path.endsWith("/accounts"))return result({accounts:[]});
    return result({},404);
  }
  const name=path==="/"?"index.html":path.slice(1);
  const type=mime[name.split(".").pop()];
  const file=name==="vendor/qrcode.mjs"?join(root,"node_modules/qrcode-generator/dist/qrcode.mjs"):join(candidate?root:scratch,"public",name);
  if(!candidate&&path==="/pwa-service-worker.js"){
    res.setHeader("Content-Type","text/javascript");
    res.end("self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))");
    return;
  }
  if(!type||!/^(vendor\/)?[a-zA-Z0-9_.-]+$/.test(name)||!existsSync(file)){res.writeHead(404).end();return;}
  const bytes=readFileSync(file),tag='"'+createHash("sha256").update(bytes).digest("hex")+'"';
  res.setHeader("Content-Type",type);
  res.setHeader("Cache-Control","public, max-age=0, must-revalidate");
  res.setHeader("ETag",tag);
  if(req.headers["if-none-match"]===tag){
    if(candidate)validated++;
    res.writeHead(304).end();return;
  }
  if(candidate&&path==="/app.js"&&req.headers["if-none-match"])updated++;
  res.end(bytes);
});
let browser;
try{
  const archive=execFileSync("git",["archive",old,"public"],{cwd:root,maxBuffer:12_000_000});
  execFileSync("tar",["-xf","-","-C",scratch],{input:archive});
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  const origin="http://127.0.0.1:"+server.address().port+"/";
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??"/usr/bin/chromium",headless:true,
    args:["--disable-background-networking","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"]});
  // Using Playwright routing here would disable HTTP caching and invalidate this test.
  const context=await browser.newContext({locale:"es-EC",viewport:{width:320,height:720},serviceWorkers:"allow"});
  const page=await context.newPage();
  const errors=[];
  page.on("pageerror",err=>errors.push(err.name));
  page.setDefaultTimeout(12000);
  const checkCleared=async()=>{
    await page.evaluate(async name=>{
      for(let i=0;i<120;i++){
        if(!(await caches.has(name)))return;
        await new Promise(resolve=>setTimeout(resolve,50));
      }
      throw Error("Legacy cache still present");
    },legacy);
    assert.deepEqual(await page.evaluate(()=>caches.keys()),[unrelated]);
  };
  const workspace=async()=>page.locator("#books option").filter({hasText:marker}).waitFor({state:"attached"});
  await page.goto(origin);
  await workspace();
  assert.equal(await page.locator("#copy-login-link").count(),0);
  assert.equal(await page.evaluate(async()=> (await navigator.serviceWorker.getRegistrations()).length),0);
  await page.evaluate(async({legacy,unrelated,marker})=>{
    const shell=await caches.open(legacy);
    await shell.put("/",new Response("OLD SHELL"));
    await shell.put("/api/v1/books",new Response(marker));
    await caches.open(unrelated);
    await navigator.serviceWorker.register("/pwa-service-worker.js");
    await navigator.serviceWorker.ready;
  },{legacy,unrelated,marker});
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  candidate=true;
  await page.reload();
  await workspace();
  await page.locator("#copy-login-link").waitFor({state:"attached"});
  await checkCleared();
  assert.ok(updated>0&&validated>0,"Expected warm HTTP cache revalidation for old assets");
  const checkOffline=async()=>{
    offline=true;
    const response=await page.reload();
    assert.equal(response.status(),503);
    assert.equal(response.fromServiceWorker(),true);
    assert.equal(response.headers()["cache-control"],"no-store");
    await page.locator("#pwa-unavailable").waitFor();
    assert.ok(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1));
    assert.doesNotMatch(await page.content(),/PRIVATE-SYNTHETIC-SPACE|OLD SHELL/);
    assert.equal(await page.evaluate(()=>fetch("/api/v1/books").then(()=>true,()=>false)),false);
    offline=false;
    await page.locator("#pwa-unavailable a").focus();
    await page.keyboard.press("Enter");
  };
  await checkOffline();
  await workspace();
  await page.evaluate(async name=>{
    const stale=await caches.open(name);
    await stale.put("/api/v1/books",new Response("DO NOT SERVE"));
  },legacy);
  await visitScreen(page,"logout-button");
  await page.click("#logout-button");
  await page.locator("#login").waitFor();
  assert.equal(logoutCount,1);
  await checkCleared();
  assert.equal(await page.locator("#books option").count(),0);
  await checkOffline();
  await page.locator("#login").waitFor();
  assert.ok(await page.locator("#workspace").isHidden());
  assert.equal(await page.evaluate(async()=> (await fetch("/api/v1/books")).status),401);
  assert.equal(await page.evaluate(()=>[localStorage,sessionStorage].some(s=>JSON.stringify(s).includes("PRIVATE-SYNTHETIC-SPACE"))),false);
  // A separate real upgrade with no fabricated predecessor: first worker registration.
  await context.close();
  const fresh=await browser.newContext({locale:"en-US",serviceWorkers:"allow"});
  const clean=await fresh.newPage();
  clean.setDefaultTimeout(12000);
  clean.on("pageerror",err=>errors.push(err.name));
  candidate=false;
  await clean.goto(origin);
  await clean.locator("#login").waitFor();
  assert.equal(await clean.evaluate(async()=> (await navigator.serviceWorker.getRegistrations()).length),0);
  candidate=true;
  updated=validated=0;
  await clean.reload();
  await clean.locator("#copy-login-link").waitFor({state:"attached"});
  await clean.waitForFunction(()=>!!navigator.serviceWorker.controller);
  assert.ok(updated>0&&validated>0);
  assert.deepEqual(await clean.evaluate(()=>caches.keys()),[]);
  offline=true;
  const unavailable=await clean.goto(origin+"index.html#invitation=PRIVATE");
  assert.equal(unavailable.status(),503);
  assert.equal(unavailable.fromServiceWorker(),true);
  assert.doesNotMatch(await clean.content(),/PRIVATE/);
  assert.equal(await clean.locator("#pwa-unavailable a").getAttribute("href"),"/");
  offline=false;
  await clean.locator("#pwa-unavailable a").click();
  await clean.locator("#login").waitFor();
  assert.equal(clean.url(),origin);
  assert.deepEqual(await clean.evaluate(()=>caches.keys()),[]);
  await fresh.close();
  assert.deepEqual(errors,[]);
  console.log("PWA 00d7758 → candidate verified: warm HTTP cache, synthetic old worker, clean offline return, sign-out and cache isolation.");
}finally{
  await browser?.close();
  if(server.listening){server.closeAllConnections();server.close();}
  rmSync(scratch,{recursive:true,force:true});
}
