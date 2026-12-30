// dev-browser UAT (QuickJS sandbox, Playwright Page API). Run via:
//   bash scripts/smoke-browser-loop.sh --uat scripts/uat/21-login-item.js
// Headless only, against the -tags server build's in-memory login item. The page's fetch is wrapped
// so a bound call can be answered, failed or held (method IDs from bindings/.../settingsservice.ts).
const fail = (msg) => {
  throw new Error("UAT FAIL: " + msg);
};
const OFF_BY_MACOS = "macOS has this switched off. Turn on Gifsmith in System Settings → General → Login Items.";
const errors = [];
const B = await browser.newPage();
B.on("pageerror", (e) => errors.push(String(e)));
await B.setViewportSize({ width: 640, height: 520 });
await B.goto("http://127.0.0.1:9245/settings.html");
const login = B.getByRole("checkbox", { name: "Open Gifsmith at login" });
await login.waitFor({ timeout: 10000 });
if (await login.isChecked()) fail("Open at login checked by default");

// status: "live" | "fail" | "stall" (never answers) | true | false | { hold: value }
// set: "live" | "refuse" | "hold" (refused when released). snapshot: "live" | "hold".
await B.evaluate(`(() => {
  const real = window.fetch.bind(window);
  const f = (window.__fake = { status: "live", set: "live", snapshot: "live", calls: 0, axCalls: 0, held: { status: [], set: [], snapshot: [] } });
  const json = (status, v) => new Response(JSON.stringify(v), { status, headers: { "Content-Type": "application/json" } });
  const hold = (q) => new Promise((done) => f.held[q].push(done));
  window.fetch = async (u, o) => {
    const body = String(o?.body ?? "");
    if (body.includes("3542966547")) f.axCalls++; // AccessibilityStatus, polled while Off
    if (body.includes("1301912701")) {
      f.calls++;
      const mode = f.status;
      if (mode === "fail") return new Response("x", { status: 500 });
      if (mode === "stall") return new Promise(() => {});
      if (typeof mode === "boolean") return json(200, mode);
      if (mode !== "live") { await hold("status"); return json(200, mode.hold); }
    }
    if (body.includes("374994992") && f.set !== "live") {
      if (f.set === "hold") await hold("set");
      return json(422, { kind: "RuntimeError", message: "x", cause: { kind: "login_item_off" } });
    }
    if (body.includes("1374333671") && f.snapshot === "hold") {
      const r = await real(u, o);
      await hold("snapshot");
      return r;
    }
    return real(u, o);
  };
})()`);

const set = (k, v) => B.evaluate(`window.__fake.${k} = ${JSON.stringify(v)}`);
const calls = () => B.evaluate("window.__fake.calls");
const callsAfter = (n, why, timeout = 3000) => B.waitForFunction(`window.__fake.calls > ${n}`, null, { timeout }).catch(() => fail(why));
const nextCall = async (why, timeout) => callsAfter(await calls(), why, timeout);
const held = (q) => B.waitForFunction(`window.__fake.held.${q}.length > 0`, null, { timeout: 5000 });
const release = (q) => B.evaluate(`window.__fake.held.${q}.splice(0).forEach((done) => done())`);
const boxIs = (want, why) => B.waitForFunction(`document.querySelector("input[type=checkbox]").checked === ${want}`, null, { timeout: 3000 }).catch(() => fail(why));
const emit = (name) => B.evaluate(`window._wails.dispatchWailsEvent({ name: '${name}' })`);
const message = B.getByRole("alert").filter({ hasText: OFF_BY_MACOS });
const stays = async (ms, why) => {
  await B.waitForTimeout(300);
  const n = await calls();
  await B.waitForTimeout(ms);
  if ((await calls()) !== n) fail(why + ": " + ((await calls()) - n) + " status calls");
};

// An outside change shows with no click, and focus stays put.
const primary = B.getByRole("combobox", { name: "Primary action (↵)" });
await primary.focus();
const focused = () => primary.evaluate((el) => el === document.activeElement);
await set("status", true);
await boxIs(true, "the box did not follow an outside turn-on");
if (!(await focused())) fail("focus moved on turn-on");
await set("status", false);
await boxIs(false, "the box did not follow an outside turn-off");
if (!(await focused())) fail("focus moved on turn-off");

// Window focus reads at once, not at the next tick.
await nextCall("no poll");
const beforeFocus = await calls();
await B.evaluate("window.dispatchEvent(new Event('focus'))");
await callsAfter(beforeFocus, "window focus did not read", 500);

// A failed read keeps the last value.
await set("status", true);
await boxIs(true, "turn-on before the failed read");
await set("status", "fail");
await nextCall("no failing read");
await nextCall("no poll after a failed read");
if (!(await login.isChecked())) fail("a failed read unticked the box");
await set("status", false);
await boxIs(false, "turn-off after the failed read");

// A read from before a click, answering after it: the box keeps the clicked state. Later reads
// stall, so nothing could repair a flip.
await set("status", { hold: false });
await held("status");
await set("status", "stall");
await login.click();
await B.waitForTimeout(500);
await release("status");
await B.waitForTimeout(300);
if (!(await login.isChecked())) fail("a late read undid the click");
await set("status", "live");
await login.click();
await boxIs(false, "unticking");
await B.waitForTimeout(500);

// The same after a refused click, which sends no settings:changed.
await set("status", { hold: true });
await held("status");
await set("status", "stall");
await set("set", "refuse");
await login.click();
await message.waitFor({ timeout: 3000 });
await release("status");
await B.waitForTimeout(300);
if (await login.isChecked()) fail("a late read ticked the box after a refused click");

// Refused while a read says "on": the box ends off with the message, and unchanged reads keep it.
await set("status", false);
await set("set", "hold");
await login.click();
await held("set");
if (!(await login.isChecked())) fail("the click did not tick the box");
await set("status", true);
await nextCall("no read during the toggle");
await nextCall("no second read during the toggle");
await set("status", false);
await release("set");
await message.waitFor({ timeout: 3000 });
if (await login.isChecked()) fail("a read during the toggle won over the refusal");
await nextCall("no poll after the refusal");
await B.waitForTimeout(2300);
if (await login.isChecked()) fail("box ticked after the refusal");
if (!(await message.isVisible())) fail("an unchanged read cleared the message");
const fit = await B.evaluate(`(() => {
  const p = document.querySelector(".settings-section [role=alert]");
  const control = p.closest(".control").getBoundingClientRect();
  const box = p.getBoundingClientRect();
  const pane = document.querySelector("[role=tabpanel]");
  const page = document.documentElement;
  return { height: box.height, width: control.width, over: p.scrollWidth - p.clientWidth, out: box.right - control.right, pane: pane.scrollWidth - pane.clientWidth, page: page.scrollWidth - page.clientWidth };
})()`);
if (fit.height < 32 || fit.width !== 272 || fit.over > 0 || fit.out > 0 || fit.pane > 0 || fit.page > 0) fail("message box " + JSON.stringify(fit));
await saveScreenshot(await B.screenshot(), "gifsmith-21-login-item.png");

// The read that turns it on clears the message.
await set("set", "live");
await set("status", true);
await boxIs(true, "the box did not tick after the refusal");
if (await B.getByRole("alert").count()) fail("the old message stayed on a changed box");

// Hidden: no reads, window focus included. Shown again: at once, then every 2 s.
await emit("settings:hide");
await B.evaluate("window.dispatchEvent(new Event('focus'))");
await stays(2500, "polling after settings:hide");
const beforeShow = await calls();
await emit("settings:show");
await callsAfter(beforeShow, "no read on settings:show", 1800);
await B.waitForTimeout(100);
await nextCall("polling did not restart");
await boxIs(true, "the box after settings:show");

// ⌘H hides the app with no settings:hide: only visibilitychange says so. Both polls stop, and
// both read at once on the way back (04 IN-06).
const docHidden = (v) =>
  B.evaluate(`(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => ${v} });
    document.dispatchEvent(new Event("visibilitychange"));
  })()`);
const axCalls = () => B.evaluate("window.__fake.axCalls");
const axAfter = (n, why, timeout) => B.waitForFunction(`window.__fake.axCalls > ${n}`, null, { timeout }).catch(() => fail(why));
await axAfter(await axCalls(), "no Accessibility poll while visible", 3000);
await docHidden(true);
await B.waitForTimeout(300);
const axHidden = await axCalls();
await stays(4500, "login poll after visibilitychange hidden");
if ((await axCalls()) !== axHidden) fail("Accessibility poll after visibilitychange hidden: " + ((await axCalls()) - axHidden) + " calls");
const loginShown = await calls();
const axShown = await axCalls();
await docHidden(false);
await callsAfter(loginShown, "no login read on becoming visible", 1800);
await axAfter(axShown, "no Accessibility read on becoming visible", 1800);
await axAfter(await axCalls(), "Accessibility polling did not restart", 3000);

// Another pane: no reads, even on focus or settings:show.
await B.getByRole("tab", { name: "Keys", exact: true }).click();
await B.evaluate("window.dispatchEvent(new Event('focus'))");
await emit("settings:show");
await stays(2500, "polling on the Keys pane");

// Back on General: the last read value is there at once, with the new read still unanswered. The
// server's own item is off, so only the kept value can tick it.
await B.getByRole("tab", { name: "General" }).click();
await boxIs(true, "the box before leaving General");
await nextCall("no poll back on General");
await B.getByRole("tab", { name: "Keys", exact: true }).click();
await set("status", "stall");
const beforeReturn = await calls();
await B.getByRole("tab", { name: "General" }).click();
if (!(await login.isChecked())) fail("returning to General showed an older value");
await callsAfter(beforeReturn, "no read on returning to General", 1800);

// IN-01: a settings:show re-read that started before a change never overwrites it.
await set("snapshot", "hold");
await emit("settings:show");
await held("snapshot");
await set("snapshot", "live");
const dark = B.getByRole("radio", { name: "Dark" });
await dark.click();
await B.waitForFunction("document.documentElement.dataset.theme === 'dark'", null, { timeout: 3000 });
await release("snapshot");
await B.waitForTimeout(300);
if (!(await dark.isChecked())) fail("a late settings:show re-read overwrote the theme");

if (errors.length) fail("page error: " + errors[0]);
console.log("UAT OK");
