// dev-browser UAT (QuickJS sandbox, Playwright Page API). Run via:
//   FAKE_HOTKEY_FAIL=Cmd+Ctrl+Option+G bash scripts/smoke-browser-loop.sh --uat scripts/uat/21-setup-hotkey.js
const fail = (msg) => {
  throw new Error("UAT FAIL: " + msg);
};
const errors = [];
const A = await browser.newPage();
A.on("pageerror", (e) => errors.push("A: " + String(e)));
await A.setViewportSize({ width: 720, height: 480 });
await A.goto("http://127.0.0.1:9245/");
const field = A.locator(".card input");
await field.waitFor({ timeout: 10000 });
const line = A.locator(".card .steps p").nth(2);
const shows = (want, why) => A.waitForFunction(`document.querySelectorAll(".card .steps p")[2].textContent.trim() === ${JSON.stringify(want)}`, null, { timeout: 5000 }).catch(async () => fail(why + ": " + (await line.textContent())));
const withCombo = (c) => `3. Reopen Gifsmith with ${c}, paste the key here, and press Save Key.`;
const MENU = "3. Reopen Gifsmith from the menu bar, paste the key here, and press Save Key.";
const oneLine = async (why) => {
  const h = await line.evaluate((el) => el.getBoundingClientRect().height);
  if (h !== 21) fail(why + " is " + h + "px high");
};
await shows(MENU, "unbound");
await oneLine("menu bar line");
await field.fill("bad-key-123");
await field.press("Enter");
const message = A.locator("#setup-message");
await message.filter({ hasText: "GIPHY rejected that key." }).waitFor({ timeout: 8000 });
const B = await browser.newPage();
B.on("pageerror", (e) => errors.push("B: " + String(e)));
await B.setViewportSize({ width: 640, height: 520 });
await B.goto("http://127.0.0.1:9245/settings.html");
await B.getByRole("tab", { name: "Hotkeys" }).click();
const open = B.getByRole("button", { name: "Open Gifsmith shortcut", exact: true });
const rebind = async (keys) => { await open.click(); await B.keyboard.press(keys); };
await rebind("Control+Alt+Shift+Meta+Space");
await shows(withCombo("⌃⌥⇧⌘Space"), "rebind");
await oneLine("longest combo");
if ((await field.inputValue()) !== "bad-key-123") fail("typed key lost");
if (!(await field.evaluate((el) => el === document.activeElement))) fail("key field lost focus");
if (!(await message.innerText()).includes("GIPHY rejected that key.")) fail("error message lost");
const card = await A.locator(".card").boundingBox();
const foot = await A.locator("footer").boundingBox();
if (card.y + card.height > foot.y) fail("card runs into the footer");
await saveScreenshot(await A.screenshot(), "gifsmith-21-setup-hotkey.png");
// panel:show re-reads
await A.evaluate(`(() => {
  const real = window.fetch.bind(window);
  window.__mode = "stale";
  window.__held = [];
  window.fetch = async (u, o) => {
    const r = await real(u, o);
    if (!String(o?.body ?? "").includes("1374333671") || !window.__mode) return r;
    const s = await r.json();
    s.hotkeys.open = "";
    if (window.__mode === "hold") await new Promise((d) => window.__held.push(d));
    return new Response(JSON.stringify(s), { status: 200, headers: { "Content-Type": "application/json" } });
  };
})()`);
const show = () => A.evaluate("window._wails.dispatchWailsEvent({ name: 'panel:show' })");
await show();
await shows(MENU, "panel:show did not re-read");
await A.evaluate("window.__mode = ''");
await show();
await shows(withCombo("⌃⌥⇧⌘Space"), "second show");
await A.evaluate("window.__mode = 'hold'");
await show();
await A.waitForFunction("window.__held.length === 1", null, { timeout: 3000 });
await rebind("Control+Alt+Meta+KeyJ");
await shows(withCombo("⌃⌥⌘J"), "rebind during a read");
await A.evaluate("window.__held.shift()()");
await A.waitForTimeout(300);
await shows(withCombo("⌃⌥⌘J"), "a late read overwrote the rebind");
if (errors.length) fail("page error: " + errors[0]);
console.log("UAT OK");
