// Run against a local Worker only. CDP installs into a disposable profile and uninstalls on exit.
const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
const {mkdtempSync,rmSync}=require("node:fs");
const {tmpdir}=require("node:os");
const {join}=require("node:path");

async function verify(){
  const port=process.env.FINANSAS_SMOKE_PORT ?? "8787";
  assert.match(port,/^\d{1,5}$/);
  const base=new URL("http://127.0.0.1:"+port+"/").href;
  const root=mkdtempSync(join(tmpdir(),"finansas-install-"));
  const params={manifestId:base};
  let context;
  try {
    context=await chromium.launchPersistentContext(join(root,"profile"),{
      headless:false,args:["--ozone-platform=headless"],
      executablePath:process.env.CHROMIUM_PATH ?? "/usr/bin/chromium",
      env:{...process.env,HOME:root,XDG_CONFIG_HOME:join(root,"config"),
        XDG_DATA_HOME:join(root,"data"),XDG_CACHE_HOME:join(root,"cache")},
    });
    const page=await context.newPage();
    const tab=await context.newCDPSession(page);
    await page.goto(base);
    assert.equal(page.url(),base);
    assert.deepEqual((await tab.send("Page.getInstallabilityErrors")).installabilityErrors,[]);
    await tab.send("PWA.install",{...params,installUrlOrBundleUrl:base});
    try {
      await tab.send("PWA.getOsAppState",params);
      await tab.send("PWA.changeAppUserSettings",{...params,displayMode:"standalone"});
      const [app]=await Promise.all([context.waitForEvent("page",{timeout:12000}),tab.send("PWA.launch",params)]);
      await app.locator("#login [name=username]").waitFor({timeout:12000});
      assert.equal(await app.title(),"Sistema Control Finansas");
      assert.equal(app.url(),base);
      assert.equal(await app.evaluate(()=>matchMedia("(display-mode: standalone)").matches),true);
      await app.close();
    } finally {
      await tab.send("PWA.uninstall",params);
    }
    console.log("Local Chromium installation, standalone login and uninstall verified.");
  } finally {
    await context?.close();
    rmSync(root,{recursive:true,force:true});
  }
}
verify().catch(error=>{console.error(error.message);process.exitCode=1;});
