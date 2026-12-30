import assert from "node:assert/strict";

// Exercise the same menu path that a person can use. Do not unhide panels
// from a test or depend on another screen being present in the viewport.
export async function visitScreen(page, id) {
  // A page reload may finish before session restoration has selected a book.
  const body=page.locator("body[data-screen]");
  await body.waitFor();
  const target=page.locator("#"+id);
  if (await body.getAttribute("data-screen") !== id || await target.evaluate(node=>node.matches("details:not([open])"))) {
    const menu=page.locator("#navigation");
    if (id==="workspace-title" && await page.locator("#screen-home").isVisible()) {
      await page.locator("#screen-home").click();
    } else {
      if (!await menu.isVisible()) await page.locator("#nav-toggle").click();
      const selector='[data-target="'+id+'"]';
      const link=menu.locator(selector);
      const group=menu.locator("details:has("+selector+")");
      if (!await group.evaluate(node=>node.open)) await group.locator(":scope > summary").click();
      await link.click();
    }
  }
  await page.locator('body[data-screen="'+id+'"]').waitFor();
  if (id!=="workspace-title") {
    await target.waitFor();
    assert.ok(await target.evaluate(node=>node.tagName!=="DETAILS" || node.open),id+" is open");
  }
  return target;
}

export async function selectBook(page, key) {
  await page.locator("#books:enabled").waitFor({state:"attached"});
  await visitScreen(page,"workspace-title");
  await page.selectOption("#books",key);
}

// A route can be hidden by navigation alone. Check access independently.
export async function assertUnavailable(page,id) {
  assert.ok(await page.locator("#"+id).isHidden());
  assert.ok(await page.locator("#"+id).evaluate(node=>!!node.closest("[hidden]")),id+" denied by role");
  assert.ok(await page.locator('#navigation [data-target="'+id+'"]').evaluate(link=>link.hidden),id+" not in menu");
}
