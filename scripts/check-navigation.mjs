import {setPreference} from "./preference-control.mjs";
import assert from "node:assert/strict";

export async function checkNavigation(page) {
  const menu = page.locator("#navigation");
  const trigger = page.locator("#nav-toggle");
  const active = () => page.evaluate(()=>document.activeElement.id);
  const mobile = async () => {
    await trigger.click();
    await menu.waitFor();
    assert.ok(await menu.evaluate(el=>el.matches(":modal")));
  };
  await mobile();
  await page.keyboard.press("Escape");
  await menu.waitFor({state:"hidden"});
  assert.equal(await active(),"nav-toggle");
  await mobile();
  assert.equal(await menu.locator("details[open]").count(),0);
  await page.click('[data-nav-label="home"]');
  await page.click('[data-nav-label="analysis"]');
  assert.equal(await menu.locator("details[open]").count(),1);
  await page.click('[data-target="budgets"]');
  assert.ok(await menu.isHidden());
  assert.ok(await page.locator("#budgets").evaluate(el=>el.open));
  assert.equal(await page.evaluate(()=>document.activeElement.parentElement.id),"budgets");
  await mobile();
  await page.click("#nav-home");
  assert.ok(!await page.locator("#budgets").evaluate(el=>el.open));
  assert.equal(await page.evaluate(()=>scrollY),0);
  for (const [width,height] of [[320,640],[375,820],[1024,768],[1440,900],[720,450]]) {
    await page.setViewportSize({width,height});
    await page.waitForFunction(desktop=>document.getElementById("navigation").open===desktop,width>=1152);
    if (width===1440) {
      await page.evaluate(()=>{document.documentElement.style.zoom="2";});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Zoom 200%");
      await page.evaluate(()=>{document.documentElement.style.zoom="";});
      await page.click("#nav-close");
      await menu.waitFor({state:"hidden"});
      await trigger.click();
      await menu.waitFor();
      assert.equal(await menu.evaluate(el=>el.matches(":modal")),false);
      await page.click('[data-nav-label="analysis"]');
      assert.ok(await page.locator('[data-target="budgets"]').isHidden());
      await page.click('[data-nav-label="analysis"]');
    }
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Overflow at "+width);
  }
  for(const [size,pixels] of [["large",21],["larger",24],["normal",18]]){
    await setPreference(page,"#text-size",size);
    assert.equal(await page.evaluate(()=>localStorage.getItem("finansas.ui.text-size")),size);
    assert.equal(await page.evaluate(()=>parseFloat(getComputedStyle(document.documentElement).fontSize)),pixels);
    for(const [width,height] of [[320,640],[375,820],[720,450],[1024,768],[1200,800],[1440,900]]){
      await page.setViewportSize({width,height});
      await page.waitForFunction(desktop=>document.getElementById("navigation").open===desktop,width>=1152);
      const overflow=await page.evaluate(()=>Array.from(document.querySelectorAll("body *"))
        .filter(el=>el.getBoundingClientRect().right>innerWidth+1 && el.getBoundingClientRect().width>0)
        .map(el=>el.id||el.tagName).slice(0,8));
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),size+" "+width+" "+overflow.join(","));
    }
  }
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({reducedMotion:"reduce"});
  await mobile();
  assert.equal(await menu.evaluate(el=>getComputedStyle(el).animationName),"none");
  await page.keyboard.press("Escape");
  for (const value of ["ocean","ink","forest"]) {
    await setPreference(page,"#appearance",value);
    assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),value);
    assert.equal(await page.evaluate(()=>localStorage.getItem("finansas.ui.theme")),value);
  }
  await setPreference(page,"#locale","en");
  assert.equal(await page.evaluate(()=>localStorage.getItem("finansas.ui.locale")),"en");
  assert.equal(await page.locator("#text-size option").last().textContent(),"Extra large");
  await mobile();
  assert.equal(await menu.getAttribute("aria-label"),"Navigation");
  assert.equal(await page.innerText("#nav-charts"),"Charts");
  await page.click('[data-nav-label="home"]');
  await page.click('[data-target="entry"]');
  await page.waitForFunction(()=>document.activeElement.id==="entry");
  await setPreference(page,"#locale","es");
  await page.emulateMedia({reducedMotion:"no-preference"});
  console.log("Responsive menu, keyboard, reduced motion, languages and themes verified.");
}
