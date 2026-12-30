// dev-browser UAT (QuickJS sandbox, Playwright Page API). Run via:
//   bash scripts/smoke-browser-loop.sh --uat scripts/uat/22-panel-boot.js
// Headless only, fixture keys only. Bound calls are made to fail or wait: a failed first
// Providers()/LastProvider() still loads the panel (02 IN-06), and a Clips re-check or start that
// answers after a new key was saved is dropped (02 IN-04, 07-01), and once the one Clips re-check is used up
// the panel offers no Try Again (02 IN-08). The calls are changed by a fetch wrapper inside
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
const SET_LAST_PROVIDER = 2165858912;
// uat.failOnce: those calls fail once. uat.broken: every Providers() fails. uat.unknown: Providers() says Clips unknown, CheckClips waits
// in uat.held until the script answers it with reject() or lets it through with pass(). uat.holdTrending: GIPHY's
// trending answer waits in uat.trending the same way. With uat.check set, CheckClips fails at once with that
// kind and Providers() then says clipsSpent as uat.check.spent; uat.holdRows holds the rows read that follows
// in uat.rows. uat.trendingFails fails GIPHY's trending list; uat.asked counts the trending calls.
// uat.saving counts the saves of the chosen tab still on their way.
const PATCH = `(() => {
  const real = window.fetch;
  const uat = (window.uat = { failOnce: new Set([${PROVIDERS}, ${LAST_PROVIDER}]), broken: false, unknown: false, held: [], holdTrending: false, trending: [],
    check: null, spent: false, holdRows: false, rows: [], trendingFails: false, asked: 0, checked: 0, saving: 0 });
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  window.fetch = (url, init) => {
    const args = String(url).includes("/wails/runtime") ? JSON.parse(init.body).args : null;
    const id = args?.methodID ?? 0;
    if (uat.failOnce.delete(id) || (uat.broken && id === ${PROVIDERS})) return Promise.resolve(json(500, { message: "down" }));
    if (id === ${SET_LAST_PROVIDER}) {
      uat.saving++;
      return real(url, init).finally(() => uat.saving--);
    }
    if (id === ${TRENDING}) uat.asked++;
    const failed = (kind, provider, status) => json(422, { message: "rejected", kind: "RuntimeError", cause: { kind, provider, status } });
    if (uat.trendingFails && id === ${TRENDING} && args.args[0] === "giphy") return Promise.resolve(failed("network", "giphy"));
    if (uat.unknown && id === ${PROVIDERS}) {
      const rows = () => json(200, ["giphy", "clips", "klipy", "finergifs"].map((p) => ({ id: p, configured: p !== "klipy", clips: "unknown", clipsSpent: spent })));
      const spent = uat.spent;
      if (!uat.holdRows || !uat.checked) return Promise.resolve(rows());
      uat.holdRows = false;
      return new Promise((resolve) => uat.rows.push(() => resolve(rows())));
    }
    if (uat.check && id === ${CHECK_CLIPS}) {
      uat.checked++;
      uat.spent = uat.check.spent;
      return Promise.resolve(failed(uat.check.kind, "clips", 500));
    }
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

// 6. 02 IN-08: Try Again only while it can work.
const eq = (got, want, what) => JSON.stringify(got) === JSON.stringify(want) || fail(`${what}: ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const tryAgain = page.getByRole("button", { name: "Try Again" });
const heading = (text) => content.locator("h2", { hasText: text }).waitFor({ timeout: 5000 }).catch(async () => fail(`want "${text}": ` + (await content.innerText())));
const spentBody = "Reopen Gifsmith to check Clips again.";
// A panel that opens on GIPHY or (kept by Go) on Clips, with the Clips result unknown.
const restart = async (preset) => {
  await open(() => page.reload({ waitUntil: "commit" }), "window.uat.failOnce.clear(); window.uat.unknown = true; " + preset);
  await content.and(page.locator("[aria-busy=false]")).waitFor({ timeout: 10000 });
};

// A first check that does not use the re-check up keeps the button; the one that does takes it away.
await restart("window.uat.check = { kind: 'http', spent: false }");
await page.keyboard.press("Meta+2");
await heading("GIPHY Clips isn't responding");
await tryAgain.waitFor({ timeout: 3000 });
await page.evaluate("window.uat.check.spent = true");
await tryAgain.click();
await content.filter({ hasText: spentBody }).waitFor({ timeout: 5000 }).catch(async () => fail("used-up check: " + (await content.innerText())));
await heading("GIPHY Clips isn't responding");
eq(await tryAgain.count(), 0, "button with the re-check used up");
const calls = () => page.evaluate("[window.uat.asked, window.uat.checked]");
let before = await calls();
await input.press("Enter");
await page.waitForTimeout(300);
eq(await calls(), before, "Enter with the re-check used up");
// Choosing Clips again, and a start on Clips, ask the vendor nothing: not even GIPHY's trending list.
const saved = () => page.waitForFunction("window.uat.saving === 0", null, { timeout: 5000 });
await page.keyboard.press("Meta+1");
await saved(); // or the two saves could land in the other order
await page.keyboard.press("Meta+2");
await content.filter({ hasText: spentBody }).waitFor({ timeout: 5000 });
await saved(); // the restart below opens the saved tab
eq((await calls())[0], before[0], "trending calls after choosing Clips again");
await restart("window.uat.spent = true; window.uat.check = { kind: 'http', spent: true }");
await content.filter({ hasText: spentBody }).waitFor({ timeout: 5000 }).catch(async () => fail("start on a used-up check: " + (await content.innerText())));
await page.waitForTimeout(300);
eq((await calls())[0], 0, "trending calls on a Clips start with the re-check used up");

// A rate limit does not use the re-check up.
await restart("window.uat.check = { kind: 'rate_limited', spent: true }");
await heading("GIPHY Clips request limit reached");
await tryAgain.waitFor({ timeout: 3000 });
eq(await content.filter({ hasText: spentBody }).count(), 0, "spent text on a rate limit");

// GIPHY failing before the check keeps Try Again.
await page.evaluate("window.uat.unknown = false");
await page.keyboard.press("Meta+4"); // the panel reopens on Finer Gifs: an empty GIPHY tab
await page.waitForTimeout(500);
await restart("window.uat.trendingFails = true");
await page.keyboard.press("Meta+2");
await heading("Can't reach GIPHY");
await tryAgain.waitFor({ timeout: 3000 });

// The rows read after a failed check is held, a new key is saved, then it answers: the old error
// does not show and the new key's check runs.
await restart("window.uat.holdRows = true; window.uat.check = { kind: 'http', spent: true }");
await page.keyboard.press("Meta+2");
await page.waitForFunction("window.uat.rows.length === 1", null, { timeout: 5000 }).catch(() => fail("no rows read after the failed check"));
await page.evaluate("window.uat.check = null; window.uat.spent = false; window.uat.held.length = 0");
await revoke();
await saveKey("uat-key-ddd");
await page.keyboard.press("Meta+2");
await checks(1).catch(async () => fail("the new key got no Clips check: " + (await content.innerText())));
await page.evaluate("window.uat.rows[0]()");
await page.waitForTimeout(400);
eq(await content.locator("h2").count(), 0, "the old key's error after its rows answered late");
await page.evaluate("window.uat.unknown = false; window.uat.held[0].pass()");
await clipsGrid().catch(async () => fail("Clips after the new key's check: " + (await content.innerText())));

if (errors.length) fail("page error: " + errors[0]);
console.log("UAT OK");
