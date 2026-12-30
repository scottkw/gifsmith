// dev-browser UAT (QuickJS sandbox, Playwright Page API). Run via:
//   bash scripts/smoke-browser-loop.sh --uat scripts/uat/22-request-waste.js
// Headless only, fixture keys only. The panel spends no request for nothing: a settings change plus
// a search is one fetch (04 IN-F04), and the trending answer asked for on Clips' behalf lands in the
// GIPHY tab (also on the 02 IN-10 path). Provider calls are Go's own count (RequestsLeft). Go still
// caches pages, which hides a repeated fetch from that count, so the panel's Search and Trending
// calls for GIPHY are counted too, by a fetch wrapper inside the page; main.ts is held until it is
// in place. The wrapper also fakes an unknown or checking Clips result and never answers CheckClips.
const fail = (msg) => {
  throw new Error("UAT FAIL: " + msg);
};
const errors = [];
const problems = []; // every broken check, reported together
const check = (ok, msg) => ok || problems.push(msg);

// $Call.ByID numbers from frontend/bindings.
const PROVIDERS = 727355388;
const SEARCH = 3209641698;
const TRENDING = 1523759459;
const CHECK_CLIPS = 1016896621;
const PATCH = `(() => {
  const real = window.fetch;
  const uat = (window.uat = { clips: "", calls: [], checks: 0 });
  const json = (body) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  window.fetch = (url, init) => {
    const args = String(url).includes("/wails/runtime") ? JSON.parse(init.body).args : null;
    const id = args?.methodID;
    if ((id === ${SEARCH} || id === ${TRENDING}) && args.args[0] === "giphy") uat.calls.push(id);
    if (uat.clips && id === ${PROVIDERS})
      return Promise.resolve(json(["giphy", "clips", "klipy", "finergifs"].map((p) => ({ id: p, configured: p !== "klipy", clips: uat.clips }))));
    if (uat.clips && id === ${CHECK_CLIPS}) {
      uat.checks++;
      return new Promise(() => {});
    }
    return real(url, init);
  };
})()`;

const page = await browser.newPage();
page.on("pageerror", (e) => errors.push(String(e)));
await page.setViewportSize({ width: 720, height: 480 });
let entry;
await page.route("**/src/main.ts", (route) => void (entry = route));
// Loads the panel with the wrapper in place and Clips faked as `clips` ("" = as Go says).
const open = async (arrive, clips = "") => {
  entry = undefined;
  await arrive();
  for (let i = 0; i < 100 && !entry; i++) await page.waitForTimeout(100);
  if (!entry) fail("main.ts was not held");
  await page.evaluate(PATCH);
  await page.evaluate(`window.uat.clips = ${JSON.stringify(clips)}`);
  await entry.continue();
  await page.locator("section.content[aria-busy=false]").waitFor({ timeout: 10000 });
};
const reload = (clips) => open(() => page.reload({ waitUntil: "commit" }), clips);
const input = page.locator("header input[role=combobox]");
const placeholder = (want) =>
  page.waitForFunction(`document.querySelector('input[role=combobox]').placeholder === ${JSON.stringify(want)}`, null, {
    timeout: 5000,
  });
const tab = async (n, want) => {
  await page.keyboard.press(`Meta+${n}`);
  await placeholder(want);
};
const settle = () => page.waitForTimeout(800); // past the 450 ms debounce and a fixture answer
const calls = () => page.evaluate("window.uat.calls.length");
const checks = () => page.evaluate("window.uat.checks");
const service = (name, args) =>
  page.evaluate(
    ([name, args]) => import("/bindings/gifsmith/internal/services/index.ts").then((m) => m.SettingsService[name](...args)),
    [name, args],
  );
const spent = async () => 100 - (await service("RequestsLeft", [])).giphy;
const tiles = () => page.locator("#grid .tile").count();

await open(() => page.goto("http://127.0.0.1:9245/", { waitUntil: "commit" }));
await page.locator(".card input").fill("uat-key-123");
await page.getByRole("button", { name: "Save Key" }).click();
await page.locator("#tile-0").waitFor({ timeout: 8000 });
await page.waitForFunction("!document.querySelectorAll('[role=tab]')[1].hasAttribute('aria-disabled')", null, { timeout: 8000 });

// 1. 04 IN-F04: the rating changes on the Settings page; a GIPHY search, then away and back, is one fetch.
const settings = await browser.newPage();
settings.on("pageerror", (e) => errors.push("settings: " + String(e)));
await settings.goto("http://127.0.0.1:9245/settings.html");
await settings.getByRole("tab", { name: "Search" }).click();
await settings.waitForFunction("document.querySelectorAll('select option').length > 40", null, { timeout: 8000 });
await settings.getByRole("combobox", { name: "Content rating" }).selectOption("g");
await settings.waitForTimeout(500);
let before = [await calls(), await spent()];
await page.bringToFront();
await input.fill("cats");
await page.waitForFunction("(document.querySelector('#tile-0')?.getAttribute('aria-label') || '').startsWith('[rating=g] ')", null, { timeout: 8000 });
await tab(4, "Search The Finer Gifs Club");
await settle();
await tab(1, "Search GIPHY");
await settle();
let made = [(await calls()) - before[0], (await spent()) - before[1]];
check(made[0] === 1 && made[1] === 1, `04 IN-F04: ${made[0]} GIPHY fetches and ${made[1]} provider calls after the change, want 1 and 1`);

// 2. Clips start with an empty GIPHY tab: one trending call, and GIPHY shows that page without another.
await input.fill("");
await settle();
await tab(2, "Search GIPHY Clips"); // the panel reopens on Clips
await settle();
await service("SetPref", ["giphyRating", "pg"]); // Go drops its GIPHY pages: trending is a real call again
before = [0, await spent()];
await reload("unknown");
await page.waitForFunction("window.uat.checks > 0", null, { timeout: 5000 }).catch(() => problems.push("no Clips check on start"));
await tab(1, "Search GIPHY");
await settle();
made = [(await calls()) - before[0], (await spent()) - before[1]];
check(made[0] === 1 && made[1] === 1, `Clips start: ${made[0]} trending fetches and ${made[1]} provider calls, want 1 and 1`);
check((await tiles()) > 0, "Clips start: the GIPHY tab has no tiles");

// 3. With GIPHY results already there, opening Clips asks for none.
await reload("unknown"); // reopens on GIPHY, which fetches its trending page
await page.locator("#tile-0").waitFor({ timeout: 8000 });
await settle();
before = [await calls(), await spent()];
await tab(2, "Search GIPHY Clips");
await page.waitForFunction("window.uat.checks > 0", null, { timeout: 5000 }).catch(() => problems.push("no Clips check with GIPHY results"));
await settle();
made = [(await calls()) - before[0], (await spent()) - before[1]];
check(made[0] === 0 && made[1] === 0, `Clips with results: ${made[0]} trending fetches and ${made[1]} provider calls, want none`);

// 4. 02 IN-10: a probe that ends unknown while Clips is on screen starts the same way, GIPHY first,
// and two such events at once make one trending call.
await tab(4, "Search The Finer Gifs Club"); // the panel reopens on Finer Gifs: an empty GIPHY tab
await settle();
await reload("checking");
await tab(2, "Search GIPHY Clips");
await settle();
check((await calls()) === 0 && (await checks()) === 0, "a checking probe already fetched");
await page.evaluate(`window.uat.clips = "unknown";
  window._wails.dispatchWailsEvent({ name: "providers:changed" });
  window._wails.dispatchWailsEvent({ name: "providers:changed" });`);
await page.waitForFunction("window.uat.checks > 0", null, { timeout: 5000 }).catch(() => problems.push("no Clips check after the probe ended"));
await settle();
check((await calls()) === 1, `probe ended unknown: ${await calls()} trending fetches, want 1`);
check((await checks()) === 1, `probe ended unknown: ${await checks()} Clips checks, want 1`);
await tab(1, "Search GIPHY");
await settle();
check((await calls()) === 1 && (await tiles()) > 0, `probe ended unknown: GIPHY then made ${await calls()} fetches, ${await tiles()} tiles`);

if (errors.length) fail("page error: " + errors[0]);
if (problems.length) fail(problems.join(" | "));
console.log("UAT OK");
