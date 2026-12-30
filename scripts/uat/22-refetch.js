// dev-browser UAT (QuickJS sandbox, Playwright Page API). Run via:
//   bash scripts/smoke-browser-loop.sh --uat scripts/uat/22-refetch.js
// Headless only, fixture keys only. GIPHY and Clips results older than 10 minutes are cleared and
// fetched again when the tab or the panel is shown, not while they are on screen; younger ones, and
// Klipy and Finer Gifs at any age, are shown again without a request ([Reload], GPHY-01). The clock
// is moved by shifting Date.now. A fetch wrapper inside the page records, holds or fails the bound
// calls; requests are Go's own count (RequestsLeft), so every number is exact.
const fail = (msg) => {
  throw new Error("UAT FAIL: " + msg);
};
const eq = (got, want, what) => JSON.stringify(got) === JSON.stringify(want) || fail(`${what}: ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const errors = [];

// $Call.ByID numbers from frontend/bindings.
const SEARCH = 3209641698;
const TRENDING = 1523759459;
const DETAILS = 1694078136;
const SERVICES = "/bindings/gifsmith/internal/services/index.ts";

const PATCH = `(() => {
  const real = window.fetch;
  const clock = Date.now;
  const uat = (window.uat = { skew: 0, fail: null, hold: false, held: [], calls: [] });
  Date.now = () => clock() + uat.skew;
  window.fetch = async (url, init) => {
    if (!String(url).includes("/wails/runtime")) return real(url, init);
    const body = JSON.parse(init.body).args;
    const id = body?.methodID;
    if (![${SEARCH}, ${TRENDING}, ${DETAILS}].includes(id)) return real(url, init);
    uat.calls.push(id);
    if (uat.hold) await new Promise((resolve) => uat.held.push(resolve));
    if (uat.fail)
      return new Response(JSON.stringify({ message: "rejected", kind: "RuntimeError", cause: { provider: body.args[0], ...uat.fail } }), {
        status: 422,
        headers: { "Content-Type": "application/json" },
      });
    return real(url, init);
  };
})()`;

const page = await browser.newPage();
page.on("pageerror", (e) => errors.push(String(e)));
await page.setViewportSize({ width: 720, height: 480 });
await page.goto("http://127.0.0.1:9245/");
await page.locator("section.content[aria-busy=false]").waitFor({ timeout: 10000 });
await page.evaluate(PATCH);

const input = page.locator("header input[role=combobox]");
const content = page.locator("section.content");
const tiles = page.locator("#grid .tile");
const pictures = page.locator("#grid .tile img");
const skeleton = content.locator(".skeleton");
const placeholder = (want) =>
  page.waitForFunction(`document.querySelector('input[role=combobox]').placeholder === ${JSON.stringify(want)}`, null, { timeout: 5000 });
const tab = async (n, want) => {
  await page.keyboard.press(`Meta+${n}`);
  await placeholder(want);
};
const giphy = () => tab(1, "Search GIPHY");
const clips = () => tab(2, "Search GIPHY Clips");
const klipy = () => tab(3, "Search KLIPY");
const finer = () => tab(4, "Search The Finer Gifs Club");
const favorites = () => tab(5, "Search Favorites");
const settle = () => page.waitForTimeout(800); // past the 450 ms debounce and a fixture answer
const spent = async (key = "giphy") => 100 - (await page.evaluate((s) => import(s).then((m) => m.SettingsService.RequestsLeft()), SERVICES))[key];
const calls = () => page.evaluate("window.uat.calls.length");
const minutes = (n) => page.evaluate(`window.uat.skew += ${n * 60000}`);
const show = () => page.evaluate(`window._wails.dispatchWailsEvent({ name: "panel:show" })`);
const release = () => page.evaluate("window.uat.hold = false; window.uat.held.splice(0).forEach((r) => r())");
const gridUp = () => page.locator("#tile-0 img").waitFor({ timeout: 8000 });
const shown = () => pictures.evaluateAll((els) => els.map((e) => e.getAttribute("src")));
const selected = () => page.locator("#grid .tile[aria-selected=true]").getAttribute("id");
const right = async () => {
  await input.press("ArrowRight");
  await input.press("ArrowRight");
  eq(await selected(), "tile-2", "selection before ageing");
};
const saveKey = async (name) => {
  await page.locator(".card input").fill("uat-key-123");
  await page.getByRole("button", { name: "Save Key" }).click();
  await page.locator("footer", { hasText: `${name} key saved` }).waitFor({ timeout: 8000 });
  await gridUp();
};

await giphy();
await saveKey("GIPHY");
await page.waitForFunction("!document.querySelectorAll('[role=tab]')[1].hasAttribute('aria-disabled')", null, { timeout: 8000 });
await klipy();
await saveKey("Klipy");

// Runs `again`, which shows an 11-minute-old result set, with its call held back: the skeleton and no
// old tile, then exactly one request, the first tile selected.
const refetched = async (again, key, what) => {
  const before = await spent(key);
  const count = await calls();
  await page.evaluate("window.uat.hold = true");
  await again();
  await skeleton.waitFor({ timeout: 3000 }).catch(() => fail(what + ": no skeleton"));
  eq(await tiles.count(), 0, what + ": old tiles during the fetch");
  await release();
  await gridUp();
  await settle();
  eq(await selected(), "tile-0", what + ": selection");
  eq([(await calls()) - count, (await spent(key)) - before], [1, 1], what + ": calls and requests");
};
const unasked = async (again, what) => {
  const before = [await calls(), await spent(), await spent("klipy")];
  await again();
  await settle();
  eq([await calls(), await spent(), await spent("klipy")], before, what + ": calls, GIPHY and Klipy requests");
};

// 1. GIPHY trending and a search, Clips: 9 minutes is shown again, 11 is fetched again.
for (const [open, name, query] of [
  [giphy, "GIPHY trending", ""],
  [giphy, "GIPHY search", "cats"],
  [clips, "Clips", ""],
]) {
  await finer();
  await open();
  await gridUp();
  await input.fill(query);
  await settle();
  await gridUp();
  await right();
  await finer();
  await minutes(9);
  const before = await calls();
  await unasked(open, name + " at 9 minutes");
  eq(await calls(), before, name + " at 9 minutes");
  // The switch put the selection back on the first tile; move it again.
  await right();
  await finer();
  await minutes(2);
  await refetched(open, "giphy", name + " at 11 minutes");
  eq(await input.inputValue(), query, name + ": the query left the box");
}

// 2. A panel show does the same.
await giphy();
await input.fill("");
await settle();
await gridUp();
await right();
await minutes(9);
await unasked(show, "panel show at 9 minutes");
eq(await selected(), "tile-2", "panel show at 9 minutes moved the selection");
await minutes(2);
await refetched(show, "giphy", "panel show at 11 minutes");

// 2b. A library hotkey on a hidden panel: the show event names the tab that follows, so no page is
// asked for the provider tab left behind. That tab fetches when it is next shown.
await minutes(11);
await unasked(async () => {
  await page.evaluate(`window._wails.dispatchWailsEvent({ name: "panel:show", data: "favorites" });
    window._wails.dispatchWailsEvent({ name: "panel:open-tab", data: { tab: "favorites", wasVisible: false } });`);
  await placeholder("Search Favorites");
}, "Open Favorites over old results");
await refetched(giphy, "giphy", "GIPHY after the Favorites hotkey");

// 3. Nothing changes while the results stay on screen, whatever else happens.
await right();
const onScreen = await shown();
await minutes(11);
await unasked(async () => {
  await page.evaluate(`window._wails.dispatchWailsEvent({ name: "providers:changed" })`);
  await input.press("ArrowLeft");
}, "11 minutes on screen");
eq([await shown(), await selected()], [onScreen, "tile-1"], "11 minutes on screen");
await clips();
await gridUp();
await minutes(11);
await unasked(() => page.evaluate(`window._wails.dispatchWailsEvent({ name: "providers:changed" })`), "Clips on screen");

// 4. A new search over old results starts from the skeleton too.
await giphy();
await gridUp();
await minutes(11);
await refetched(() => input.fill("dogs"), "giphy", "a new search at 11 minutes");
await input.fill("");
await settle();

// 5. A refetch that fails shows the normal error; the old results do not come back.
await finer();
await minutes(11);
await page.evaluate(`window.uat.fail = { kind: "network" }`);
await giphy();
await content.locator("h2", { hasText: "Can't reach GIPHY" }).waitFor({ timeout: 5000 });
eq(await tiles.count(), 0, "old tiles beside the error");
await page.evaluate("window.uat.fail = null");

// 6. Klipy and Finer Gifs are never fetched again for their age.
// Each tab first holds results for the same text, so only age could cost a request.
await finer();
await input.fill("dwight");
await gridUp();
for (const open of [klipy, giphy]) {
  await open();
  await settle();
}
for (const [open, name] of [
  [klipy, "Klipy"],
  [finer, "Finer Gifs"],
]) {
  await giphy();
  await settle();
  await minutes(11);
  const count = await calls();
  const before = await spent("klipy");
  await open();
  await gridUp();
  await show();
  await settle();
  eq([(await calls()) - count, (await spent("klipy")) - before], [0, 0], name + " aged");
}

// 7. The library: a panel show after 11 minutes turns GIPHY tiles into placeholders and fills them
// again. Order, filter text, selection and scroll position stay; the Klipy tile is not touched.
await page.evaluate(async (services) => {
  const m = await import(services);
  const item = (await m.GifService.Details("giphy", ["giphy-1"])).items[0];
  for (let n = 40; n >= 1; n--) await m.LibraryService.SetFavorite({ ...item, id: `giphy-${n}` }, true);
  await m.LibraryService.SetFavorite((await m.GifService.Trending("klipy", "")).items[4], true);
}, SERVICES);
const library = async () => ({
  names: await tiles.evaluateAll((els) => els.map((e) => e.getAttribute("aria-label"))),
  selected: await selected(),
  top: await page.locator("#grid").evaluate((e) => e.scrollTop),
  text: await input.inputValue(),
});
const filled = () =>
  page.waitForFunction("document.querySelectorAll('#grid .tile img').length === document.querySelectorAll('#grid .tile').length", null, { timeout: 8000 });
for (const text of ["", "moment"]) {
  await finer();
  await minutes(11);
  await input.fill("");
  await settle();
  await favorites();
  await input.fill(text);
  await page.locator("#grid .tile img").first().waitFor({ timeout: 8000 });
  await filled();
  for (let i = 0; i < 6; i++) await input.press("ArrowDown");
  await page.waitForTimeout(400);
  await filled();
  const before = await library();
  if (before.top < 100 || !before.selected) fail("the grid did not scroll: " + JSON.stringify(before));
  await minutes(9);
  await unasked(show, "library at 9 minutes");
  await minutes(2);
  const count = await calls();
  const requests = await spent();
  await page.evaluate("window.uat.hold = true");
  await show();
  await page.locator("#grid .tile .pulse").first().waitFor({ timeout: 3000 }).catch(() => fail("no placeholders at 11 minutes"));
  eq(await page.locator("#grid .tile img").count(), await page.locator('#grid .tile img[src*="klipy"]').count(), "old GIPHY pictures at 11 minutes");
  const during = await library();
  eq([during.selected, during.top, during.text, during.names.length], [before.selected, before.top, before.text, before.names.length], "place while loading");
  await release();
  await filled();
  await settle();
  eq(await library(), before, `library after the refetch (filter "${text}")`);
  eq([(await calls()) - count, (await spent()) - requests], [1, 1], "library refetch: calls and requests");
}

if (errors.length) fail("page errors: " + errors.join("; "));
console.log("UAT OK");
