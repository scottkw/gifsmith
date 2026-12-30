// dev-browser UAT (QuickJS sandbox, Playwright Page API). Run via:
//   FAKE_HOTKEY_FAIL=Cmd+Ctrl+Option+G bash scripts/smoke-browser-loop.sh --uat scripts/uat/17-hotkeys-open-unbound.js
// Headless only. The fake Registrar refuses the default ⌃⌥⌘G, so Open is unbound from launch (H4b).
// Reset to Default must stay available as the way back (WR-06); here it is refused again.
const fail = (msg) => {
  throw new Error("UAT FAIL: " + msg);
};
const errors = [];
const B = await browser.newPage();
B.on("pageerror", (e) => errors.push(String(e)));
await B.setViewportSize({ width: 640, height: 520 });
await B.goto("http://127.0.0.1:9245/settings.html");
await B.getByRole("tab", { name: "Hotkeys" }).click();
await B.getByRole("heading", { name: "Hotkeys" }).waitFor({ timeout: 10000 });

const open = B.getByRole("button", { name: "Open Gifsmith shortcut", exact: true });
if ((await open.innerText()).trim() !== "Not set") fail("Open shows " + (await open.innerText()));
await B.getByText("macOS couldn't register ⌃⌥⌘G. Try a different shortcut.").waitFor({ timeout: 5000 });

// A cancelled recording leaves the slot unbound, so it still says why.
await open.click();
await B.getByText("Type shortcut…").waitFor({ timeout: 3000 });
await B.keyboard.press("Escape");
await B.getByText("Type shortcut…").waitFor({ state: "detached", timeout: 3000 });
await B.getByText("macOS couldn't register ⌃⌥⌘G. Try a different shortcut.").waitFor({ timeout: 2000 });

const reset = B.getByRole("button", { name: "Reset to Default, Open Gifsmith shortcut" });
if (await reset.isDisabled()) fail("Reset to Default is disabled while Open is unbound");
// The refused retry renders the text already on screen, so wait for the call itself and its refusal.
await B.evaluate(() => {
  const real = window.fetch.bind(window);
  window.calls = [];
  window.fetch = (url, init) => {
    const body = String(init?.body);
    window.calls.push(body);
    if (window.failCall && body.includes(window.failCall)) return Promise.reject(new TypeError("offline"));
    return real(url, init).then((res) => {
      if (body.includes('["open","Cmd+Ctrl+Option+G"]')) window.retryRefused = !res.ok;
      return res;
    });
  };
});
await reset.click();
await B.waitForFunction(() => window.retryRefused !== undefined, null, { timeout: 5000 });
if (!(await B.evaluate(() => window.retryRefused))) fail("the retried default was not refused");
await B.getByText("macOS couldn't register ⌃⌥⌘G. Try a different shortcut.").waitFor({ timeout: 5000 });
if ((await open.innerText()).trim() !== "Not set") fail("after the refused reset Open shows " + (await open.innerText()));
if (await reset.isDisabled()) fail("Reset to Default disabled after the refused retry");
await saveScreenshot(await B.screenshot(), "gifsmith-17-hotkeys-open-unbound.png");

// A pane switch that unmounts a recording field still resumes the hotkeys (no blur to rely on).
const resumeID = await B.evaluate(async () => {
  const src = await (await fetch("/bindings/gifsmith/internal/services/settingsservice.ts")).text();
  return /function ResumeHotkeys\([\s\S]*?ByID\((\d+)/.exec(src)[1];
});
const fav = B.getByRole("button", { name: "Open Favorites shortcut", exact: true });
await fav.click();
await B.getByText("Type shortcut…").waitFor({ timeout: 3000 });
await B.evaluate(() => {
  window.calls = [];
  // Chromium blurs a removed focused element; engines need not, so swallow it.
  window.addEventListener("blur", (e) => e.stopImmediatePropagation(), { capture: true, once: true });
  window._wails.dispatchWailsEvent({ name: "settings:reveal" });
});
await B.getByRole("heading", { name: "General" }).waitFor({ timeout: 5000 });
await B.waitForTimeout(500);
if (!(await B.evaluate((id) => window.calls.some((b) => b.includes(id)), resumeID))) fail("unmounting a recording field did not resume the hotkeys");
await B.getByRole("tab", { name: "Hotkeys" }).click();

// A Test that fails to arm says so; it does not blame another app.
await fav.click();
await B.keyboard.press("Control+Alt+Meta+KeyF");
const favTest = B.getByRole("button", { name: "Test Open Favorites shortcut" });
await B.waitForFunction(() => document.querySelector('[aria-label="Test Open Favorites shortcut"]')?.disabled === false);
await B.evaluate(() => (window.failCall = '"args":["favorites"]')); // TestHotkey is the only such call
await favTest.click();
const favMsg = B.locator("#hk-favorites-msg");
await B.waitForFunction(() => document.getElementById("hk-favorites-msg").textContent.trim() !== "");
if ((await favMsg.innerText()).trim() !== "Couldn't test this shortcut. Try again.") fail("a Test that failed to arm says: " + (await favMsg.innerText()));
await B.evaluate(() => (window.failCall = ""));

// Once Open binds, the message goes.
await open.click();
await B.keyboard.press("Control+Alt+Meta+KeyH");
await B.getByText("macOS couldn't register ⌃⌥⌘G. Try a different shortcut.").waitFor({ state: "detached", timeout: 5000 });
if ((await open.innerText()).trim() !== "⌃⌥⌘H") fail("after binding another combo Open shows " + (await open.innerText()));

if (errors.length) fail("page errors: " + errors.join("; "));
console.log("UAT OK");
