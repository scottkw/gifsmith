// dev-browser UAT (QuickJS sandbox, Playwright Page API). Run via:
//   bash scripts/smoke-browser-loop.sh --uat scripts/uat/22-panel-boot.js
// Headless only, fixture keys only. Bound calls are made to fail or wait: a failed first
// Providers()/LastProvider() still loads the panel (02 IN-06), and a Clips re-check or start that
// answers after a new key was saved is dropped (02 IN-04, 07-01). The calls are changed by a fetch wrapper inside
// the page; main.ts is held until it is in place (dev-browser 0.2.9's routes stall on concurrent calls).
const page = await browser.newPage();
const fail = (msg) => {
  throw new Error("UAT FAIL: " + msg);
};
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));

// $Call.ByID numbers from frontend/bindings.
const PROVIDERS = 727355388;
const LAST_PROVIDER = 3058216590;
const CHECK_CLIPS = 1016896621;
const TRENDING = 1523759459;
// uat.failOnce: those calls fail once. uat.broken: every Providers() fails. uat.unknown: Providers() says Clips unknown, CheckClips waits
// in uat.held until the script answers it with reject() or lets it through with pass(). uat.holdTrending: GIPHY's
// trending answer waits in uat.trending the same way.
const PATCH = `(() => {
  const real = window.fetch;
  const uat = (window.uat = { failOnce: new Set([${PROVIDERS}, ${LAST_PROVIDER}]), broken: false, unknown: false, held: [], holdTrending: false, trending: [] });
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  window.fetch = (url, init) => {
    const args = String(url).includes("/wails/runtime") ? JSON.parse(init.body).args : null;
    const id = args?.methodID ?? 0;
    if (uat.failOnce.delete(id) || (uat.broken && id === ${PROVIDERS})) return Promise.resolve(json(500, { message: "down" }));
    if (uat.unknown && id === ${PROVIDERS})
      return Promise.resolve(json(200, ["giphy", "clips", "klipy", "finergifs"].map((p) => ({ id: p, configured: p !== "klipy", clips: "unknown" }))));
    const hold = (list, p) =>
      new Promise((resolve) =>
        list.push({
          reject: () => resolve(json(422, { message: "rejected", kind: "RuntimeError", cause: { kind: "key_rejected", provider: p } })),
          pass: () => real(url, init).then(resolve),
        }),
      );
    if (uat.unknown && id === ${CHECK_CLIPS}) return hold(uat.held, "clips");
    if (uat.holdTrending && id === ${TRENDING} && args.args[0] === "giphy") return hold(uat.trending, "giphy");
    return real(url, init);
  };
})()`;

const input = page.locator("header input[role=combobox]");
const footer = page.locator("footer");
const content = page.locator("section.content");
const rejected = content.locator("h2", { hasText: "GIPHY rejected your saved key" });
const placeholder = (want) =>
  page.waitForFunction(`document.querySelector('input[role=combobox]').placeholder === ${JSON.stringify(want)}`, null, {
    timeout: 5000,
  });
const saveKey = async (key) => {
  await page.locator(".card input").fill(key);
  await page.getByRole("button", { name: "Save Key" }).click();
  await footer.filter({ hasText: "GIPHY key saved" }).waitFor({ timeout: 8000 });
};
const checks = async (n) => {
  await page.waitForFunction(`window.uat.held.length >= ${n}`, null, { timeout: 5000 }).catch(async () =>
    fail(`${await page.evaluate("window.uat.held.length")} CheckClips calls, want ${n}`),
  );
};
const clipsGrid = () => page.waitForFunction("(document.querySelector('#tile-0 img')?.src ?? '').includes('/media/clip-')", null, { timeout: 8000 });
// GIPHY's setup card for a key the fixture stops accepting.
const revoke = async () => {
  await page.keyboard.press("Meta+1");
  await placeholder("Search GIPHY");
  await input.fill("revoked");
  await page.locator(".card input").waitFor({ timeout: 8000 });
};

// 1. One failed Providers() and LastProvider() at boot: the panel still loads.
await page.setViewportSize({ width: 720, height: 480 });
let entry;
await page.route("**/src/main.ts", (route) => void (entry = route));
// Lets arrive() load the page with the wrapper already in place.
const open = async (arrive, preset = "") => {
  entry = undefined;
  await arrive();
  for (let i = 0; i < 100 && !entry; i++) await page.waitForTimeout(100);
  if (!entry) fail("main.ts was not held");
  await page.evaluate(PATCH);
  if (preset) await page.evaluate(preset);
  await entry.continue();
};
await open(() => page.goto("http://127.0.0.1:9245/", { waitUntil: "commit" }));
await content.and(page.locator("[aria-busy=false]")).waitFor({ timeout: 10000 }).catch(() => fail("panel blank after one failed Providers()"));
if (await page.evaluate("window.uat.failOnce.size")) fail("the boot calls were not made to fail");
await page.locator(".card input").waitFor({ timeout: 3000 });

// 2. Providers() failing after boot is caught: no unhandled rejection, the key save still finishes.
await page.evaluate("window.uat.broken = true");
await saveKey("uat-key-123");
if (errors.length) fail("page error: " + errors[0]);
await page.evaluate("window.uat.broken = false");

// 3. A re-check for the old key answers after the new key was saved: its rejection is dropped.
await open(() => page.reload({ waitUntil: "commit" })); // part 2 left the setup card up
await content.and(page.locator("[aria-busy=false]")).waitFor({ timeout: 10000 });
await page.evaluate("window.uat.unknown = true");
await revoke();
await saveKey("uat-key-456");
await page.keyboard.press("Meta+2");
await checks(1);
await revoke();
await page.evaluate("window.uat.unknown = false");
await saveKey("uat-key-789");
await page.waitForFunction("!document.querySelectorAll('[role=tab]')[1].hasAttribute('aria-disabled')", null, { timeout: 5000 });
await page.evaluate("window.uat.held[0].reject()");
await page.waitForTimeout(300);
await page.keyboard.press("Meta+2");
await placeholder("Search GIPHY Clips");
await clipsGrid().catch(async () => fail("Clips after a late old-key answer: " + (await content.innerText())));

// 4. The new key gets its own re-check while the old one is still in flight.
await page.evaluate("window.uat.unknown = true; window.uat.held.length = 0");
await revoke();
await saveKey("uat-key-aaa");
await page.keyboard.press("Meta+2");
await checks(1);
await revoke();
await saveKey("uat-key-bbb");
await page.keyboard.press("Meta+2");
await checks(2);
await page.evaluate("window.uat.held[0].reject()");
await page.waitForTimeout(300);
if (await rejected.count()) fail("old key's rejection shown on Clips while the new key is being checked");
await page.evaluate("window.uat.unknown = false; window.uat.held[1].pass()");
await clipsGrid().catch(async () => fail("Clips after the new key's re-check: " + (await content.innerText())));

// 5. The panel starts on Clips with an unknown result and GIPHY's trending answer held back; a new
// key is saved in the GIPHY card, then the old answer arrives as key_rejected.
await open(() => page.reload({ waitUntil: "commit" }), "window.uat.failOnce.clear(); window.uat.unknown = true; window.uat.holdTrending = true");
await page.waitForFunction("window.uat.trending.length === 1", null, { timeout: 5000 }).catch(() => fail("no trending call on a Clips start"));
await placeholder("Search GIPHY Clips");
await revoke();
await page.evaluate("window.uat.holdTrending = false");
await saveKey("uat-key-ccc");
await page.evaluate("window.uat.trending[0].reject()");
await page.waitForTimeout(300);
await page.keyboard.press("Meta+2");
await placeholder("Search GIPHY Clips");
await checks(1).catch(async () => fail("the new key got no Clips check: " + (await content.innerText())));
if (await rejected.count()) fail("old key's rejection shown on Clips after a held start");
await page.evaluate("window.uat.unknown = false; window.uat.held[0].pass()");
await clipsGrid().catch(async () => fail("Clips after the new key's start: " + (await content.innerText())));

if (errors.length) fail("page error: " + errors[0]);
console.log("UAT OK");
