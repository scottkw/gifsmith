// dev-browser UAT (QuickJS sandbox, Playwright Page API). Run via:
//   bash scripts/smoke-browser-loop.sh --uat scripts/uat/22-late-answer.js
// Headless only, fixture keys only. Something asked for on a provider tab that lands after ⌘5 leaves
// the library tab's selection, menu and filter text alone. A fetch wrapper inside the page holds the
// bound call until the library tab is set up, then answers it (for real, or with an empty page).
const fail = (msg) => {
  throw new Error("UAT FAIL: " + msg);
};
const eq = (got, want, what) => JSON.stringify(got) === JSON.stringify(want) || fail(`${what}: ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const errors = [];

// $Call.ByID numbers from frontend/bindings.
const SEARCH = 3209641698;
const REMOVE_SEARCH = 3689119347;
const SAVE_KEY = 3690506785;
const SERVICES = "/bindings/gifsmith/internal/services/index.ts";

const PATCH = `(() => {
  const real = window.fetch;
  const uat = (window.uat = { hold: 0, release: null });
  window.fetch = (url, init) => {
    if (!uat.hold || !String(url).includes("/wails/runtime") || JSON.parse(init.body).args?.methodID !== uat.hold) return real(url, init);
    uat.hold = 0;
    return new Promise((resolve) => (uat.release = (empty) =>
      resolve(empty ? new Response('{"items":[],"next":""}', { headers: { "Content-Type": "application/json" } }) : real(url, init))));
  };
})()`;

const page = await browser.newPage();
page.on("pageerror", (e) => errors.push(String(e)));
await page.setViewportSize({ width: 720, height: 480 });
await page.goto("http://127.0.0.1:9245/");
await page.locator("section.content[aria-busy=false]").waitFor({ timeout: 10000 });
await page.evaluate(PATCH);

const input = page.locator("header input[role=combobox]");
const menu = page.locator("[role=dialog][aria-label=Actions]");
const placeholder = (want) =>
  page.waitForFunction(`document.querySelector('input[role=combobox]').placeholder === ${JSON.stringify(want)}`, null, { timeout: 5000 });
const tab = async (n, want) => {
  await page.keyboard.press(`Meta+${n}`);
  await placeholder(want);
};
const giphy = () => tab(1, "Search GIPHY");
const favorites = () => tab(5, "Search Favorites");
const selected = () => page.locator("#grid .tile[aria-selected=true]").getAttribute("id");
const settle = () => page.waitForTimeout(800);
const hold = (id) => page.evaluate(`window.uat.hold = ${id}; window.uat.release = null`);
const held = () => page.waitForFunction("window.uat.release", null, { timeout: 5000 });
const release = async (empty) => {
  await page.evaluate(`window.uat.release(${!!empty})`);
  await settle();
};
// On Favorites: the third tile, with the menu open.
const third = async () => {
  await page.locator("#tile-2 img").waitFor({ timeout: 8000 });
  await page.locator("#tile-2").click();
  await page.locator("#tile-2[aria-selected=true]").waitFor({ timeout: 2000 });
  await input.press("Meta+k");
  await menu.waitFor({ timeout: 2000 });
};
const kept = async (what) => {
  eq([await selected(), await menu.count()], ["tile-2", 1], what + ": selected tile and open menus");
  await menu.locator("input[role=combobox]").press("Escape");
  await menu.waitFor({ state: "detached", timeout: 2000 });
};

await giphy();
await page.locator(".card input").fill("uat-key-123");
await page.getByRole("button", { name: "Save Key" }).click();
await page.locator("#tile-0 img").waitFor({ timeout: 8000 });
await page.evaluate(async (services) => {
  const m = await import(services);
  for (const g of (await m.GifService.Trending("giphy", "")).items.slice(0, 3)) await m.LibraryService.SetFavorite(g, true);
  await m.LibraryService.SaveSearch("giphy", "cats");
}, SERVICES);

// 1. A search's answer, with results or empty, lands on Favorites. The provider tab, shown again,
// selects its first tile.
for (const empty of [false, true]) {
  await input.fill("");
  await settle();
  await hold(SEARCH);
  await input.fill("moment"); // also filters Favorites: all three match
  await held();
  await favorites();
  await third();
  await release(empty);
  await kept(empty ? "an empty answer" : "an answer");
  await giphy();
  await settle();
  eq(empty ? await page.locator("#grid .tile").count() : await selected(), empty ? 0 : "tile-0", "the provider tab afterwards");
}

// 2. ⌘⌫ on a recent-search chip, answered on Favorites.
await input.fill("");
await page.locator("[role=listbox][aria-label='Recent searches'] [role=option]").first().waitFor({ timeout: 5000 });
await page.locator("#tile-0 img").waitFor({ timeout: 8000 });
await input.press("ArrowUp");
eq(await input.getAttribute("aria-activedescendant"), "chip-0", "↑ from the first row");
await hold(REMOVE_SEARCH);
await input.press("Meta+Backspace");
await held();
await favorites();
await third();
await release();
await kept("a chip removal");

// 2b. The key state changes on Favorites over the Clips tab: the filter text is not sent as a search.
await tab(2, "Search GIPHY Clips");
await page.locator("#tile-0 img").waitFor({ timeout: 8000 });
await favorites();
await input.fill("moment");
await hold(SEARCH);
await page.evaluate(`window._wails.dispatchWailsEvent({ name: "providers:changed" })`);
await settle();
eq(await page.evaluate("[window.uat.hold, !!window.uat.release]"), [SEARCH, false], "a filter sent as a Clips search");
await hold(0);
await input.fill("");

// 3. A key check that passes on Favorites leaves the filter text.
await tab(3, "Search KLIPY");
await page.locator(".card input").fill("uat-key-123");
await hold(SAVE_KEY);
await page.getByRole("button", { name: "Save Key" }).click();
await held();
await favorites();
await input.fill("moment");
await release();
await page.locator("footer", { hasText: "Klipy key saved" }).waitFor({ timeout: 8000 });
eq(await input.inputValue(), "moment", "the filter after the key was saved");

if (errors.length) fail("page errors: " + errors.join("; "));
console.log("UAT OK");
