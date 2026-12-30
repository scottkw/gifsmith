// dev-browser UAT (QuickJS sandbox, Playwright Page API). Run via:
//   bash scripts/smoke-browser-loop.sh --uat scripts/uat/22-key-save-focus.js
// Saving the GIPHY key removes the setup card and its focused field. The keyboard must work at once,
// also while the save's own provider read (told apart by its caller, keySaved) is still out: ⌘2 opens Clips, and
// that late answer does not empty the Clips grid. Fixture keys only.
const fail = (msg) => {
  throw new Error("UAT FAIL: " + msg);
};
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.setViewportSize({ width: 720, height: 480 });
await page.goto("http://127.0.0.1:9245/");
await page.locator("section.content[aria-busy=false]").waitFor({ timeout: 10000 });
await page.keyboard.press("Meta+1");
const field = page.locator("section input").first();
await field.waitFor({ timeout: 5000 });
// 727355388 is GifService.Providers.
await page.evaluate(`(() => {
  const real = window.fetch.bind(window);
  window.held = null;
  window.fetch = async (u, o) => {
    const body = String(o?.body ?? "");
    const hold = body.includes("727355388") && new Error().stack.includes("keySaved");
    const res = await real(u, o);
    if (hold) await new Promise((go) => (window.held = go));
    return res;
  };
})()`);
await field.fill("uat-key-123");
await field.press("Enter");
await page.waitForFunction("window.held && !document.querySelectorAll('[role=tab]')[1].hasAttribute('aria-disabled')", null, { timeout: 8000 });
const focused = await page.evaluate("document.activeElement === document.querySelector('header input[role=combobox]')");
if (!focused) fail("no focus in the search input once the card is gone");
await page.keyboard.press("Meta+2");
await page.waitForFunction("document.querySelector('header input[role=combobox]').placeholder === 'Search GIPHY Clips'", null, { timeout: 2000 });
await page.locator("#tile-0[aria-selected=true] img").waitFor({ timeout: 5000 });
await page.evaluate("window.held()");
await page.waitForTimeout(500);
if (!(await page.locator("#tile-0[aria-selected=true] img").count())) fail("the late answer emptied the Clips grid");
if (errors.length) fail("page error: " + errors[0]);
console.log("UAT OK");
