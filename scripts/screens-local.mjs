import {visitScreen} from "./visit-screen.mjs";
// Run only alongside a private local synthetic D1 instance.
import {setPreference} from "./preference-control.mjs";
import {createRequire} from "node:module";
import {readFileSync, mkdirSync} from "node:fs";
import {totpAt} from "../src/identity/crypto.ts";
const {chromium}=createRequire(import.meta.url)("playwright-core");
const port=process.env.FINANSAS_SMOKE_PORT;
if(!/^\d{1,5}$/.test(port)) throw Error("Synthetic local Worker port required");
const origin="http://127.0.0.1:"+port;
const fixture=JSON.parse(readFileSync(".wrangler/local-fixture/account.json","utf8"));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??"/usr/bin/chromium"});
try {
  const page=await browser.newPage({viewport:{width:1440,height:940},reducedMotion:"reduce"});
  await page.route("**/*", route=>new URL(route.request().url()).origin===origin ? route.continue():route.abort());
  page.setDefaultTimeout(10000);
  await page.goto(origin);
  await page.fill("#login [name=username]","piloto");
  await page.fill("#login [name=password]",fixture.password);
  await page.fill("#login [name=code]",await totpAt(Uint8Array.from(Buffer.from(fixture.totpHex,"hex")),Math.floor(Date.now()/30000)));
  await page.click("#login button[type=submit]");
  await page.selectOption("#books","synthetic-family:synthetic-home");
  await page.locator("#daily-home .dh-card").waitFor();
  await page.evaluate(()=>window.scrollTo(0,0));
  const dir=".wrangler/screens";
  mkdirSync(dir,{recursive:true});
  const snap=name=>page.screenshot({path:dir+"/"+name+".png",animations:"disabled"});
  for(const theme of ["forest","porcelain"]){
    await setPreference(page,"#appearance",theme);
    await page.mouse.move(2,2);
    await snap(theme);
  }
  await page.setViewportSize({width:1024,height:768});
  await snap("tablet");
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(()=>window.scrollTo(0,0));
  await snap("mobile");
  await page.click("#companion-toggle");
  await page.getByText("Elegir personaje",{exact:true}).click();
  await page.mouse.move(1,1);
  await snap("characters");
  await page.keyboard.press("Escape");
  await visitScreen(page,"entry");
  await page.locator("#entry [name=amount]").focus();
  await page.click("#companion-toggle");
  await snap("guide");
  await page.keyboard.press("Escape");
  await visitScreen(page,"logout-button");
  await page.click("#logout-button");
  await page.locator("#login").waitFor();
} finally {await browser.close();}
