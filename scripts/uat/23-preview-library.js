// dev-browser UAT (QuickJS sandbox, Playwright Page API). Run via:
//   bash scripts/smoke-browser-loop.sh --uat scripts/uat/23-preview-library.js
// Headless only, fixture keys only (platform.Fake: nothing reaches the pasteboard). The ⌘Y preview over
// Favorites and Recents entries that have no details (08-06): ← → step onto them, they say why, ⌘Y
// does not open on one and does close over one. A fetch wrapper inside the page records the bound
// calls and holds or fails GifService.Details; the clock is moved so that held answers age out.
const page = await browser.newPage();
const fail = (msg) => {
  throw new Error("UAT FAIL: " + msg);
};
const eq = (got, want, what) => JSON.stringify(got) === JSON.stringify(want) || fail(`${what}: ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));

// $Call.ByID numbers from frontend/bindings.
const DETAILS = 1694078136;
// ActionService Copy, CopySquare, CopyText, Paste, PasteSquare, PasteText, Download, OpenPage.
const ACTIONS = [1012912345, 4162051114, 1904424890, 1552752055, 3482571520, 228149936];
const SERVICES = "/bindings/gifsmith/internal/services/index.ts";

await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
await page.setViewportSize({ width: 720, height: 480 });
await page.goto("http://127.0.0.1:9245/");
await page.locator("section.content[aria-busy=false]").waitFor({ timeout: 10000 });
await page.evaluate(`(() => {
  const real = window.fetch.bind(window);
  const clock = Date.now;
  const uat = (window.uat = { skew: 0, fail: null, hold: false, held: [], asked: [], copied: [] });
  Date.now = () => clock() + uat.skew;
  window.fetch = async (url, init) => {
    const call = String(url).includes("/wails/runtime") ? JSON.parse(init.body).args : null;
    if (${JSON.stringify(ACTIONS)}.includes(call?.methodID)) uat.copied.push(call.methodID);
    if (call?.methodID === ${DETAILS}) {
      const [p, ids] = call.args;
      uat.asked.push([p, ids]);
      if (uat.hold) await new Promise((r) => uat.held.push(r));
      if (uat.fail)
        return new Response(JSON.stringify({ message: "rejected", kind: "RuntimeError", cause: { provider: p, ...uat.fail } }), {
          status: 422,
          headers: { "Content-Type": "application/json" },
        });
    }
    return real(url, init);
  };
})()`);

const input = page.locator("header input[role=combobox]");
const region = page.locator("[role=region][aria-label=Preview]");
const details = page.locator("#details");
const menu = page.locator("[role=dialog][aria-label=Actions]");
const msg = page.locator("footer .center .msg");
const squash = (s) => s.replace(/\s+/g, " ").trim();
const text = async () => ((await msg.count()) ? squash(await msg.textContent()) : "");
const hints = async () => squash(await page.locator("footer .hints").innerText());
const says = (want, what) =>
  page
    .waitForFunction(`(document.querySelector('footer .center .msg')?.textContent.trim() ?? '') === ${JSON.stringify(want)}`, null, { timeout: 5000 })
    .catch(async () => fail(`${what}: footer "${await text()}", want "${want}"`));
const counts = (pos, what) =>
  page
    .waitForFunction(`document.querySelector('footer .center .msg')?.textContent.trim().startsWith(${JSON.stringify(pos + " · ")})`, null, { timeout: 8000 })
    .catch(async () => fail(`${what}: footer "${await text()}", want ${pos}`));
const placeholder = (want) =>
  page.waitForFunction(`document.querySelector('input[role=combobox]').placeholder === ${JSON.stringify(want)}`, null, { timeout: 5000 });
const tab = async (n, want) => {
  await page.keyboard.press(`Meta+${n}`);
  await placeholder(want);
};
const finer = () => tab(4, "Search The Finer Gifs Club");
const favorites = () => tab(5, "Search Favorites");
const recents = () => tab(6, "Search Recents");
const selected = () => page.evaluate("Number(document.querySelector('.tile[aria-selected=true]')?.id.slice(5) ?? -1)");
const bound = (js) => page.evaluate(`import(${JSON.stringify(SERVICES)}).then(async (m) => { ${js} })`);
const release = () => page.evaluate("window.uat.hold = false; window.uat.held.splice(0).forEach((r) => r())");
const asked = () => page.evaluate("window.uat.asked");
const forgetAsked = () => page.evaluate("window.uat.asked.length = 0");
const open = async (what) => {
  await input.press("Meta+y");
  await region.waitFor({ timeout: 2000 }).catch(() => fail(what + ": ⌘Y did not open the preview"));
};
const gone = (loc, what) => loc.waitFor({ state: "detached", timeout: 2000 }).catch(() => fail(what + " stayed open"));
const notOpened = async (what) => {
  await input.press("Meta+y");
  await page.waitForTimeout(200);
  if (await region.count()) fail(what + ": ⌘Y opened the preview");
};
const focused = async (what) => {
  if (!(await page.evaluate("document.activeElement === document.querySelector('header input[role=combobox]')"))) fail(what + ": the box has no focus");
};
// What the preview's box holds.
const box = () =>
  page.evaluate(`(() => {
    const b = document.querySelector('[aria-label=Preview] .box');
    if (!b) return null;
    const pulse = b.querySelector('.pulse');
    return {
      icon: !!b.querySelector('.held svg'),
      lines: [...b.querySelectorAll('.held span')].map((e) => e.textContent),
      pulse: pulse ? getComputedStyle(pulse).animationName !== 'none' ? 'moving' : 'still' : '',
      media: b.querySelectorAll('img, video, canvas').length,
      extras: b.querySelectorAll('.loading, .play, .dead').length,
      badges: [...b.querySelectorAll('.badge')].map((e) => e.textContent.trim()),
    };
  })()`);
const held = (lines, badges = []) => ({ icon: true, lines, pulse: "", media: 0, extras: 0, badges });
const pulsing = (badges = [], pulse = "moving") => ({ icon: false, lines: [], pulse, media: 0, extras: 0, badges });
const GONE = "GIPHY didn't return this GIF. It may be gone.";
const BROKEN = "GIPHY isn't responding (HTTP 500).";
const OFFERED = "↵ Try Again ⌘K Actions Esc Back";
const WAITING = "⌘K Actions Esc Back";
const shots = async (name) => {
  for (const scheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.waitForFunction(`document.documentElement.dataset.theme === '${scheme}'`, null, { timeout: 3000 });
    await saveScreenshot(await page.screenshot(), `gifsmith-23-preview-${name}-${scheme}.png`);
  }
  await page.emulateMedia({ colorScheme: "light" });
};

await page.locator(".card input").fill("uat-key-123");
await page.locator(".card input").press("Enter");
await page.locator("#tile-0[aria-selected=true] img").waitFor({ timeout: 10000 }); // the provider's first answer
await page.waitForFunction(`import(${JSON.stringify(SERVICES)}).then((m) => m.GifService.Providers()).then((l) => l.some((p) => p.clips === 'enabled'))`, null, { timeout: 8000 });
await bound(`
  await m.SettingsService.SaveKey("klipy", "uat-key-123");
  window.base = {
    giphy: (await m.GifService.Details("giphy", ["giphy-1"])).items[0],
    clips: (await m.GifService.Details("clips", ["clip-1"])).items[0],
    klipy: (await m.GifService.Trending("klipy", "")).items.find((g) => !g.ad),
  };
`);
// Makes a list exactly ids, in this order within each provider: real items with their IDs changed.
const seed = (list, ids) =>
  bound(`
    const ids = ${JSON.stringify(ids)};
    const item = (id) =>
      id === "klipy" ? window.base.klipy : { ...window.base[id.startsWith("clip-") ? "clips" : "giphy"], id };
    if (${JSON.stringify(list)} === "favorites") {
      for (const e of (await m.LibraryService.Load()).favorites) await m.LibraryService.SetFavorite(e.gif, false);
      for (const id of [...ids].reverse()) await m.LibraryService.SetFavorite(item(id), true);
    } else {
      await m.LibraryService.ClearRecents();
      for (const id of [...ids].reverse()) await m.ActionService.Copy(item(id));
    }
  `);
// Shows these favorites (or recents) with nothing held from before: ten minutes pass first.
const show = async (list, ids) => {
  await finer(); // S8: asks for nothing
  await seed(list, ids);
  await page.evaluate("window.uat.skew += 660000; window.uat.copied.length = 0");
  await (list === "favorites" ? favorites : recents)();
  await page.waitForFunction(`document.querySelectorAll('#grid .tile').length === ${ids.length}`, null, { timeout: 8000 });
};
const settled = () => page.waitForFunction("!document.querySelector('#grid .tile .pulse')", null, { timeout: 8000 });

// 1. ⌘Y does not open on a removed GIF, from the grid or from Details; Details keeps its own name.
await show("favorites", ["giphy-1", "gone-1", "klipy"]);
await settled();
await input.press("ArrowRight");
await says(GONE, "the removed GIF selected");
await notOpened("from the grid");
eq(await hints(), "↵ Try Again ⌘K Actions ⌘⌫ Remove", "grid hints, empty box");
await input.press("ArrowLeft");
await input.press("Meta+i");
await details.waitFor({ timeout: 2000 });
await input.press("ArrowRight");
await says(GONE, "Details on the removed GIF");
await notOpened("from Details");
if (!(await details.count())) fail("⌘Y closed Details");
await page.getByRole("button", { name: "Close Details (Esc)" }).click();
await gone(details, "Details, clicked on Esc Back,");
await focused("Esc Back in Details");

// 2. A second failure: flaky-1 is asked alone, and fails.
await finer();
await seed("favorites", ["giphy-1", "gone-1", "flaky-1", "klipy"]);
await forgetAsked();
await favorites();
await page.locator("#tile-2 .held").waitFor({ timeout: 8000 });
eq(await asked(), [["giphy", ["flaky-1"]]], "lookups for flaky-1");
await open("on a loaded GIF");
await input.press("ArrowRight");
await says(GONE, "→ onto the removed GIF");
eq(await box(), held(["Not available from GIPHY"]), "box over the removed GIF");
eq(await hints(), OFFERED, "hints over the removed GIF");
eq(await selected(), 1, "grid selection under the preview");
await focused("over a placeholder");
await shots("gone");
await page.emulateMedia({ reducedMotion: "reduce" });
await page.waitForTimeout(200);
eq(await box(), held(["Not available from GIPHY"]), "Reduce Motion, removed GIF");
await page.evaluate("window.uat.copied.length = 0");
await forgetAsked();
for (const keys of ["Meta+p", "Meta+Enter", "Meta+Shift+C", "Meta+s", "Meta+o", "Meta+i"]) await input.press(keys);
await page.waitForTimeout(300);
eq([await box(), await asked(), await page.evaluate("window.uat.copied"), await details.count()], [held(["Not available from GIPHY"]), [], [], 0], "other keys over a placeholder");
await says(GONE, "other keys over a placeholder");
await page.emulateMedia({ reducedMotion: "no-preference" });

// ⌘K and a right-click: the placeholder's menu.
const rows = async () => {
  await menu.waitFor({ timeout: 2000 });
  const r = (await menu.locator("[role=option]").allInnerTexts()).map(squash);
  await menu.locator("input[role=combobox]").press("Escape");
  await menu.waitFor({ state: "detached", timeout: 2000 });
  return r;
};
await input.press("Meta+k");
eq(await rows(), ["Try Again ↵", "Remove from Favorites ⌘⇧F"], "⌘K over a placeholder, Favorites");
await region.locator(".box").click({ button: "right" });
eq(await rows(), ["Try Again ↵", "Remove from Favorites ⌘⇧F"], "right-click over a placeholder");
if (!(await region.count())) fail("the menu closed the preview");

// 3. → to the failed one; ↵ tries again, the box pulses and fills, and the preview never closed.
await input.press("ArrowRight");
await says(BROKEN, "→ onto the failed GIF");
eq(await box(), held(["GIPHY isn't responding"]), "box over the failed GIF");
eq(await hints(), OFFERED, "hints over the failed GIF");
await shots("failed");
await page.evaluate("window.theRegion = document.querySelector('[aria-label=Preview]'); window.uat.hold = true");
await forgetAsked();
await input.press("Enter");
await says("Loading this GIF…", "↵ over the failed GIF");
eq(await box(), pulsing(), "box while looking up");
eq(await hints(), WAITING, "hints while looking up");
await shots("loading");
await page.emulateMedia({ reducedMotion: "reduce" });
eq(await box(), pulsing([], "still"), "Reduce Motion, loading");
await input.press("Meta+p");
await page.emulateMedia({ reducedMotion: "no-preference" });
await release();
await counts("3 of 4", "after the details arrived");
await page.waitForFunction("(document.querySelector('[aria-label=Preview] img')?.getAttribute('src') ?? '').endsWith('/media/flaky-1.gif')", null, { timeout: 8000 });
if (!(await page.evaluate("window.theRegion === document.querySelector('[aria-label=Preview]')"))) fail("the preview closed when the details arrived");
eq(await asked(), [["giphy", ["flaky-1", "gone-1"]]], "Try Again lookups");
eq(await page.evaluate("window.uat.copied"), [], "↵ over a placeholder copied");
await input.press("ArrowRight");
await counts("4 of 4", "the last of four, one a placeholder");

// 4. ⌘Y closes over a failed, a removed and a loading placeholder; the entry stays selected.
const closes = async (i, what) => {
  await input.press("Meta+y");
  await gone(region, what + ": the preview, after ⌘Y,");
  eq(await selected(), i, what + ": selection");
  await focused(what);
};
await input.press("ArrowLeft");
await input.press("ArrowLeft");
await says(GONE, "back on the removed GIF");
await closes(1, "removed");
await show("favorites", ["giphy-1", "giphy-2"]);
await settled();
await finer();
await seed("favorites", ["giphy-1", "giphy-2", "flaky-2"]);
await favorites();
await page.locator("#tile-2 .held").waitFor({ timeout: 8000 });
await input.press("ArrowRight");
await open("on giphy-2");
await input.press("ArrowRight");
await says(BROKEN, "the failed GIF");
await closes(2, "failed");
await notOpened("on a failed tile");
await page.evaluate("window.uat.hold = true");
await input.press("Enter");
await says("Loading this GIF…", "looking up in the grid");
await notOpened("on a loading tile");
await input.press("ArrowLeft");
await open("beside a loading tile");
await input.press("ArrowRight");
await says("Loading this GIF…", "→ onto a loading GIF");
await closes(2, "loading");
await release();
await settled();

// The footer's Esc button, over a placeholder in the preview.
await show("favorites", ["giphy-1", "gone-1"]);
await settled();
await open("Esc button");
await input.press("ArrowRight");
await says(GONE, "Esc button");
await page.getByRole("button", { name: "Close Preview (Esc)" }).click();
await gone(region, "the preview, clicked on Esc Back,");
eq(await selected(), 1, "selection after Esc Back");
await focused("Esc Back");

// 5. A rate limit with a time: no Try Again, so no ↵ hint, and ↵ asks nothing.
await show("favorites", ["giphy-1"]);
await settled();
await finer();
await seed("favorites", ["giphy-1", "giphy-2"]);
await page.evaluate(`window.uat.fail = { kind: "rate_limited", retryAfterSec: 600 }`);
await favorites();
await page.locator("#tile-1 .held").waitFor({ timeout: 8000 });
await open("beside a rate-limited tile");
await input.press("ArrowRight");
await page.waitForFunction("document.querySelector('footer .center .msg')?.textContent.startsWith('GIPHY limit reached. Try again at ')", null, { timeout: 5000 });
eq(await hints(), WAITING, "hints over a rate-limited GIF");
await forgetAsked();
await input.press("Enter");
await page.waitForTimeout(300);
eq(await asked(), [], "↵ while rate limited");
await page.evaluate("window.uat.fail = null");
await input.press("Escape");
await gone(region, "the preview, after Esc,");

// 6. A Clip that is still loading: the badge and the pulse, then the video, without closing.
await show("favorites", ["giphy-1"]);
await settled();
await finer();
await seed("favorites", ["giphy-1", "clip-1"]);
await page.evaluate("window.uat.hold = true");
await favorites();
await page.locator("#tile-1 .pulse").waitFor({ timeout: 8000 });
await open("beside a loading Clip");
await input.press("ArrowRight");
await says("Loading this clip…", "→ onto a loading Clip");
eq(await box(), pulsing(["MP4"]), "box over a loading Clip");
await page.evaluate("window.theRegion = document.querySelector('[aria-label=Preview]')");
await release();
await region.locator("video").waitFor({ timeout: 8000 });
await counts("2 of 2", "the Clip's details arrived");
if (!(await page.evaluate("window.theRegion === document.querySelector('[aria-label=Preview]')"))) fail("the preview closed when the Clip arrived");
await input.press("Escape");

// 7. In Recents: both remove rows, and a favorite keeps its star.
await seed("favorites", ["gone-2"]);
await show("recents", ["gone-2", "giphy-1"]);
await settled();
await input.press("ArrowRight");
await open("on a loaded recent");
await input.press("ArrowLeft");
await says(GONE, "the removed recent");
if (!(await region.locator(".fav").count())) fail("no star over a favorite placeholder");
await input.press("Meta+k");
eq(await rows(), ["Try Again ↵", "Remove from Favorites ⌘⇧F", "Remove from Recents ⌘⌫", "Clear Recents"], "⌘K over a placeholder, Recents");
await input.press("Escape");

// 8. ⌘⌫ over a placeholder. Empty box: the entry goes and the next one shows.
const undo = (t) => page.locator("footer .center", { hasText: t }).locator("button", { hasText: "Undo" });
const tiles = () => page.locator("#grid .tile").count();
const onRemoved = async (what, filter = "") => {
  if (await input.inputValue()) await input.press("Escape");
  await show("favorites", ["giphy-1", "gone-1", "giphy-2"]);
  await settled();
  if (filter) await input.fill(filter);
  // With filter text the selection starts at the first title match; the placeholder is one to the right.
  await says("GIPHY moment 1", what);
  await open(what);
  await input.press("ArrowRight");
  await says(GONE, what);
};
const caret = (from, to) => input.evaluate((e, [a, b]) => e.setSelectionRange(a, b), [from, to]);
const removed = async (what, q) => {
  await input.press("Meta+Backspace");
  await undo("Removed from Favorites").waitFor({ timeout: 5000 });
  eq([await tiles(), await region.count(), await input.inputValue()], [2, 1, q], what + ": tiles, preview, text");
  await region.locator("img").first().waitFor({ timeout: 8000 }).catch(() => fail(what + ": the next entry does not show"));
  await input.press("Meta+z");
  await says(GONE, what + ": after ⌘Z");
  eq([await tiles(), await region.count(), await selected()], [3, 1, 1], what + ": after ⌘Z");
};
await onRemoved("empty box");
await removed("empty box", "");
// Filter text with the caret at its start: the same, and the text stays.
await onRemoved("caret at the start", "moment");
await caret(0, 0);
await removed("caret at the start", "moment");
await input.press("Meta+k");
eq(await rows(), ["Try Again ↵", "Remove from Favorites ⌘⇧F"], "⌘K with filter text");
await input.press("Escape");
await gone(region, "the preview, after Esc,");
eq(await hints(), "↵ Try Again ⌘K Actions", "grid hints with filter text");
// Caret at the end, or the text selected: the text is edited, the preview closes, nothing is removed.
for (const [what, from, to] of [["caret at the end", 6, 6], ["text selected", 0, 6]]) {
  await onRemoved(what, "moment");
  await caret(from, to);
  await input.press("Meta+Backspace");
  await gone(region, what + ": the preview");
  eq([await input.inputValue(), await tiles(), await undo("Removed from Favorites").count()], ["", 3, 0], what + ": text, tiles, Undo");
}

if (errors.length) fail("page error: " + errors[0]);
console.log("UAT OK");
