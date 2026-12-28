// Exercise the same disclosure and select controls as a keyboard user.
export async function setPreference(page,selector,value) {
  const menu=page.locator("#preferences");
  if(await menu.count() && !await menu.evaluate(el=>el.open))
    await menu.locator("summary").click();
  await page.selectOption(selector,value);
  if(await menu.count() && await menu.evaluate(el=>el.open))
    await menu.locator("summary").click();
}
