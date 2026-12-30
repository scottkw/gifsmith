// dev-browser UAT (QuickJS sandbox, Playwright Page API). Run via:
//   bash scripts/smoke-browser-loop.sh --uat scripts/uat/21-klipy-ad.js
// Headless only, against the -tags server build (platform.Fake: nothing reaches the pasteboard).
// KLPY-03: fixture items 2 and 3 are ads. They carry the "Ad" badge and ", ad" in their names in
// every view, grid size and image state, and stay where Klipy put them. Fixture key only.
const fail = (msg) => {
  throw new Error("UAT FAIL: " + msg);
};
const errors = [];
const page = await browser.newPage();
page.on("pageerror", (e) => errors.push(String(e)));
await page.setViewportSize({ width: 720, height: 480 });
await page.goto("http://127.0.0.1:9245/");
await page.locator("section.content[aria-busy=false]").waitFor({ timeout: 10000 });
const input = page.locator("header input[role=combobox]");
const placeholder = (want) =>
  page.waitForFunction(`document.querySelector('input[role=combobox]').placeholder === ${JSON.stringify(want)}`, null, {
    timeout: 5000,
  });

// [accessible name, badges as "text x,y aria-hidden" from the tile's top left corner]
const AD = "Ad 4,4 true";
const FIRST_FOUR = [
  ["Klipy moment 1", ""],
  ["Klipy moment 2, ad", AD],
  ["Klipy moment 3, ad", AD],
  ["Klipy moment 4", ""],
];
const labelled = async (state, want = FIRST_FOUR) => {
  const end = Date.now() + 5000;
  let got;
  do {
    got = await page.evaluate(
      (n) =>
        Array.from({ length: n }, (_, i) => {
          const tile = document.querySelector("#tile-" + i);
          if (!tile) return null;
          const at = tile.getBoundingClientRect();
          const badges = [...tile.querySelectorAll(".badge")].map((b) => {
            const r = b.getBoundingClientRect();
            const text = r.width && r.height ? b.textContent.trim() : "invisible";
            return `${text} ${Math.round(r.x - at.x)},${Math.round(r.y - at.y)} ${b.getAttribute("aria-hidden")}`;
          });
          return [tile.getAttribute("aria-label"), badges.join(";")];
        }),
      want.length,
    );
    if (JSON.stringify(got) === JSON.stringify(want)) return;
    await page.waitForTimeout(50);
  } while (Date.now() < end);
  fail(`${state}: tiles ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

// 1. Trending with every image request held back: the badge does not wait for the image.
const held = [];
let hold = true;
await page.route("**/media/klipy-*", (route) => (hold ? held.push(route) : route.continue()));
await page.keyboard.press("Meta+3");
const field = page.locator(".card input");
await field.waitFor({ timeout: 5000 });
await field.fill("uat-key-123");
await field.press("Enter");
await page.locator("#tile-3 img").waitFor({ timeout: 10000 });
for (let i = 0; i < 100 && held.length < 4; i++) await page.waitForTimeout(50);
const loaded = () => page.evaluate(() => [...document.querySelectorAll(".tile img")].filter((i) => i.naturalWidth).length);
if (held.length < 4 || (await loaded())) fail(`before the images load: ${held.length} requests held, ${await loaded()} images loaded`);
await labelled("before the images load");

hold = false;
for (const route of held) await route.continue();
await page.waitForFunction(() => [0, 1, 2, 3].every((i) => document.querySelector(`#tile-${i} img`)?.naturalWidth), null, { timeout: 10000 });
await labelled("images loaded");
await page.unroute("**/media/klipy-*");

// 2. Reduce Motion: the unselected tiles are stills.
await page.emulateMedia({ reducedMotion: "reduce" });
await page.locator("#tile-1 canvas").waitFor({ timeout: 3000 });
await page.locator("#tile-2 canvas").waitFor({ timeout: 3000 });
await labelled("Reduce Motion");
await saveScreenshot(await page.screenshot(), "gifsmith-21-klipy-ad.png");
await page.emulateMedia({ reducedMotion: "no-preference" });

// 3. The three grid sizes, set on the Settings page.
const settings = await browser.newPage();
settings.on("pageerror", (e) => errors.push("settings: " + String(e)));
await settings.setViewportSize({ width: 640, height: 520 });
await settings.goto("http://127.0.0.1:9245/settings.html");
await settings.getByRole("tab", { name: "Search", exact: true }).click();
await settings.getByRole("heading", { name: "Search" }).waitFor({ timeout: 10000 });
const trendingSize = settings.getByRole("radiogroup", { name: "Trending", exact: true });
for (const [name, cols] of [["Small", 5], ["Large", 3], ["Medium", 4]]) {
  await trendingSize.getByRole("radio", { name, exact: true }).check();
  await page.bringToFront();
  await page
    .waitForFunction((n) => getComputedStyle(document.querySelector("#grid .tiles")).gridTemplateColumns.split(" ").length === n, cols, { timeout: 5000 })
    .catch(() => fail(`${name} grid: not ${cols} columns`));
  await labelled(`${name} grid`);
}

// 4. A broken image on the first ad: the badge stays.
await page.route("**/media/klipy-2-sm.gif", (route) => route.abort());
await page.reload();
await page.locator("section.content[aria-busy=false]").waitFor({ timeout: 10000 });
await page.keyboard.press("Meta+3");
await placeholder("Search KLIPY");
// Short waits: the sandbox can hold the abort above back until a running wait ends.
const icon = page.locator("#tile-1 svg.broken");
for (let i = 0; i < 200 && !(await icon.isVisible()); i++) await page.waitForTimeout(50);
if (!(await icon.isVisible())) fail("no broken-image icon on the first ad");
await labelled("broken image");
await page.unroute("**/media/klipy-2-sm.gif");

// 5. A search. Its fixture items look like Trending's, so wait for the Search call itself.
await page.evaluate(() => {
  const real = window.fetch.bind(window);
  window.__searches = 0;
  window.fetch = async (u, o) => {
    const r = await real(u, o);
    if (String(o?.body ?? "").includes("3209641698")) window.__searches++; // GifService.Search
    return r;
  };
});
await input.fill("cats");
await page.waitForFunction(() => window.__searches === 1, null, { timeout: 8000 }).catch(() => fail("search: no Search call"));
await page.waitForTimeout(300);
await page.locator("#tile-0[aria-selected=true]").waitFor({ timeout: 5000 });
await labelled("search");

// 6. Details on item 3, favorite it, then item 4.
const details = page.locator("#details");
const inDetails = async (state, title, line, badge) => {
  await details.locator("h2", { hasText: title }).waitFor({ timeout: 2000 });
  await details
    .locator(".provider", { hasText: line })
    .waitFor({ timeout: 2000 })
    .catch(() => {});
  const got = [
    (await details.locator(".provider").innerText()).trim(),
    await details.locator(".preview").evaluate((el) =>
      [...el.querySelectorAll(".badge")]
        .map((b) => {
          const at = el.getBoundingClientRect();
          const r = b.getBoundingClientRect();
          return `${b.textContent.trim()} ${Math.round(r.x - at.x)},${Math.round(r.y - at.y)} ${b.getAttribute("aria-hidden")}`;
        })
        .join(";"),
    ),
  ];
  if (JSON.stringify(got) !== JSON.stringify([line, badge])) fail(`${state}: ${JSON.stringify(got)}, want ${JSON.stringify([line, badge])}`);
};
await input.press("ArrowRight");
await input.press("ArrowRight");
await page.locator("#tile-2[aria-selected=true]").waitFor({ timeout: 2000 });
await input.press("Meta+i");
await inDetails("Details", "Klipy moment 3", "Klipy · Ad", AD);
await input.press("Meta+Shift+F");
await inDetails("Details of a favorite", "Klipy moment 3", "Klipy · Ad · In Favorites", AD);
await saveScreenshot(await page.screenshot(), "gifsmith-21-klipy-ad-details.png");
await input.press("ArrowRight");
await inDetails("Details of a plain item", "Klipy moment 4", "Klipy", "");
await input.press("Escape");
await details.waitFor({ state: "detached", timeout: 2000 });

// 7. Favorites (every item there is a favorite, so no ", favorite").
const only = (n) => page.waitForFunction((want) => document.querySelectorAll(".tile").length === want, n, { timeout: 5000 });
await page.keyboard.press("Meta+5");
await placeholder("Search Favorites");
await input.fill(""); // the searched query carries over as a title filter
await only(1);
await labelled("Favorites", [["Klipy moment 3, Klipy, ad", AD]]);

// 8. Copy item 3 as a GIF: it lands in Recents, still labelled. Last: needs Klipy file actions.
await input.press("Enter");
await page
  .locator("footer .center.success", { hasText: "Copied — press ⌘V to paste" })
  .waitFor({ timeout: 10000 })
  .catch(async () => fail("copy of item 3: footer says " + JSON.stringify(await page.locator("footer .center").innerText())));
await labelled("Favorites after the copy", [["Klipy moment 3, Klipy, ad", AD]]);
await page.keyboard.press("Meta+6");
await placeholder("Search Recents");
await only(1);
await labelled("Recents", [["Klipy moment 3, Klipy, ad, favorite", AD]]);

if (errors.length) fail("page error: " + errors[0]);
console.log("UAT OK");
