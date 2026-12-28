// Local Chromium test for client-side installation guidance. No real OS prompts, network or clipboard.
import {setPreference} from "./preference-control.mjs";
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const {chromium}=createRequire(import.meta.url)("playwright-core");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??"/usr/bin/chromium",headless:true});
const asset=path=>readFileSync(new URL("../public"+path,import.meta.url));
try{
  const page=await browser.newPage({viewport:{width:320,height:700},reducedMotion:"reduce"});
  page.setDefaultTimeout(8000);
  const errors=[];
  page.on("pageerror",error=>errors.push(error.name));
  await page.route("**/*",route=>{
    const url=new URL(route.request().url()),path=url.pathname;
    if(url.origin!=="http://127.0.0.1")return route.abort();
    if(path==="/")return route.fulfill({contentType:"text/html",body:asset("/index.html")});
    if(path==="/app.js")return route.fulfill({contentType:"text/javascript",body:`
      import {createInstallation} from "./install.js";
      const get=id=>document.getElementById(id);
      get("workspace").hidden=false;
      const ui=createInstallation(()=>get("locale").value);
      window.addEventListener("beforeinstallprompt",ui.capture);
      window.addEventListener("appinstalled",ui.installed);
      window.installMode=(ua,tablet=false,standalone=false)=>{
        for(const [key,value] of Object.entries({userAgent:ua,platform:tablet?"MacIntel":"",maxTouchPoints:tablet?5:0,standalone})){
          Object.defineProperty(navigator,key,{value,configurable:true});
        }
        ui.reset();ui.offer();
      };
      get("locale").onchange=ui.render;
      Object.defineProperty(navigator,"clipboard",{value:{
        writeText:async value=>{
          if(window.deny)throw new Error("PRIVATE");
          window.copied=value;
        }
      }});
      window.promptInstall=mode=>{
        const prompt=new Event("beforeinstallprompt",{cancelable:true});
        prompt.prompt=async()=>{
          if(mode==="fail")throw new Error("PRIVATE");
          if(mode==="installed"){
            dispatchEvent(new Event("appinstalled"));
            throw new Error("PRIVATE");
          }
          if(mode==="again")window.promptInstall("installed");
        };
        prompt.userChoice=Promise.resolve({outcome:"dismissed"});
        dispatchEvent(prompt);
      };
      ui.render();
    `});
    if(!/^\/[\w.-]+\.(js|css|png)$/.test(path))return route.abort();
    return route.fulfill({contentType:({js:"text/javascript",css:"text/css",png:"image/png"})[path.split(".").pop()],body:asset(path)});
  });
  const root="http://127.0.0.1/";
  await page.goto(root+"?source=PRIVATE#invitation=PRIVATE");
  const panel=page.locator("#install-panel"),install=page.locator("#install-button"),status=page.locator("#install-status");
  const copy=page.locator("#copy-login-link"),manual=page.locator("#manual-login-link");
  for(const [agent,tablet,es,en,width] of [
    ["iPhone Safari",false,/Compartir/,/Share/,320],
    ["Macintosh Safari",true,/app web/,/Web App/,780],
    ["Android Chrome wv",false,/tres puntos/,/three-dot/,320],
    ["Macintosh Safari",false,/Dock/,/Dock/,1280],
    ["Chrome Edg",false,/Chrome o Edge/,/Chrome or Edge/,1280],
    ["Firefox",false,/Marcadores/,/bookmark/,320]
  ]){
    await page.setViewportSize({width,height:720});
    await page.evaluate(([ua,touch])=>window.installMode(ua,touch),[agent,tablet]);
    assert.ok(await page.locator("#install-title").evaluate(el=>el===document.activeElement));
    for(const [lang,pattern] of [["es",es],["en",en]]){
      await setPreference(page,"#locale",lang);
      assert.match(await page.innerText("#install-help"),pattern);
      assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      assert.ok(await install.isHidden());
    }
  }
  await copy.focus();
  await page.keyboard.press("Enter");
  await page.getByText("Sign-in link copied.",{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.copied),root);
  await page.evaluate(()=>window.deny=true);
  await copy.click();
  await manual.waitFor();
  assert.equal(await manual.inputValue(),root);
  assert.ok(await manual.evaluate(el=>el.readOnly&&el===document.activeElement&&el.selectionEnd===el.value.length));
  assert.doesNotMatch(await panel.textContent(),/PRIVATE/);
  await page.evaluate(()=>window.installMode("iPhone",false,true));
  assert.ok(!await panel.evaluate(el=>el.open));
  await panel.locator("summary").click();
  await page.evaluate(()=>window.promptInstall("fail"));
  assert.ok(await install.isHidden());
  assert.match(await status.innerText(),/already installed/);
  await page.evaluate(()=>window.installMode("Chrome"));
  assert.ok(await manual.isHidden());
  await page.evaluate(()=>window.promptInstall("fail"));
  await install.focus();
  await page.keyboard.press("Enter");
  await status.filter({hasText:"could not open"}).waitFor();
  assert.ok(await status.evaluate(el=>el===document.activeElement));
  await page.evaluate(()=>window.promptInstall("again"));
  await install.click();
  await install.waitFor();
  assert.ok(await install.isEnabled());
  await install.click();
  await status.filter({hasText:"already installed"}).waitFor();
  assert.ok(await install.isHidden());
  assert.doesNotMatch(await panel.textContent(),/PRIVATE/);
  assert.deepEqual(errors,[]);
  console.log("Install guidance verified in Chromium: iPhone, iPad, Android, desktop, clipboard fallback, standalone and prompt races.");
}finally{await browser.close();}
