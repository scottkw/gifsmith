// dev-browser UAT (QuickJS sandbox, Playwright Page API). Run via:
//   bash scripts/smoke-browser-loop.sh --uat scripts/uat/22-panel-boot.js
// Headless only, fixture keys only. Bound calls are made to fail: a failed first
// Providers()/LastProvider() still loads the panel (02 IN-06). A fetch wrapper inside the page changes
// the calls; main.ts is held until it is in place (dev-browser 0.2.9's routes stall on concurrent calls).
const page = await browser.newPage();
const fail = (msg) => {
  throw new Error("UAT FAIL: " + msg);
};
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));

// $Call.ByID numbers from frontend/bindings.
const PROVIDERS = 727355388;
const LAST_PROVIDER = 3058216590;
// uat.failOnce: those calls fail once. uat.broken: every Providers() fails.
const PATCH = `(() => {
  const real = window.fetch;
  const uat = (window.uat = { failOnce: new Set([${PROVIDERS}, ${LAST_PROVIDER}]), broken: false });
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  window.fetch = (url, init) => {
    const id = String(url).includes("/wails/runtime") ? JSON.parse(init.body).args?.methodID : 0;
    if (uat.failOnce.delete(id) || (uat.broken && id === ${PROVIDERS})) return Promise.resolve(json(500, { message: "down" }));
    return real(url, init);
  };
})()`;

const footer = page.locator("footer");
const content = page.locator("section.content");
const saveKey = async (key) => {
  await page.locator(".card input").fill(key);
  await page.getByRole("button", { name: "Save Key" }).click();
  await footer.filter({ hasText: "GIPHY key saved" }).waitFor({ timeout: 8000 });
};

// 1. One failed Providers() and LastProvider() at boot: the panel still loads.
await page.setViewportSize({ width: 720, height: 480 });
let entry;
await page.route("**/src/main.ts", (route) => void (entry = route));
await page.goto("http://127.0.0.1:9245/", { waitUntil: "commit" });
for (let i = 0; i < 100 && !entry; i++) await page.waitForTimeout(100);
if (!entry) fail("main.ts was not held");
await page.evaluate(PATCH);
await entry.continue();
await content.and(page.locator("[aria-busy=false]")).waitFor({ timeout: 10000 }).catch(() => fail("panel blank after one failed Providers()"));
if (await page.evaluate("window.uat.failOnce.size")) fail("the boot calls were not made to fail");
await page.locator(".card input").waitFor({ timeout: 3000 });

// 2. Providers() failing after boot is caught: no unhandled rejection, the key save still finishes.
await page.evaluate("window.uat.broken = true");
await saveKey("uat-key-123");
if (errors.length) fail("page error: " + errors[0]);
await page.evaluate("window.uat.broken = false");

console.log("UAT OK");
