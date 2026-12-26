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
  await page.click('[data-target="budgets"]');
  assert.ok(await menu.isHidden());
  assert.ok(await page.locator("#budgets").evaluate(el=>el.open));
  assert.equal(await page.evaluate(()=>document.activeElement.parentElement.id),"budgets");
  await page.click("#budgets > summary");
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
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({reducedMotion:"reduce"});
  await mobile();
  assert.equal(await menu.evaluate(el=>getComputedStyle(el).animationName),"none");
  await page.keyboard.press("Escape");
  for (const value of ["ocean","ink","forest"]) {
    await page.selectOption("#appearance",value);
    assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),value);
    assert.equal(await page.evaluate(()=>localStorage.getItem("finansas.ui.theme")),value);
  }
  await page.selectOption("#locale","en");
  await mobile();
  assert.equal(await menu.getAttribute("aria-label"),"Navigation");
  await page.click('[data-target="entry"]');
  await page.waitForFunction(()=>document.activeElement.id==="entry");
  await page.selectOption("#locale","es");
  await page.emulateMedia({reducedMotion:"no-preference"});
  console.log("Responsive menu, keyboard, reduced motion, languages and themes verified.");
}
