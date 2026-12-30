// dev-browser UAT (QuickJS sandbox, Playwright Page API). Run via:
//   bash scripts/smoke-browser-loop.sh --uat scripts/uat/23-menu-error.js
// Headless only, fixture keys only (platform.Fake: nothing reaches the pasteboard). A failed copy from
// the menu bar lands on the entry that failed, in Recents, with the reason in the footer (MENU-03). Go's
// two events are sent into the page; a fetch wrapper there records the bound calls and holds lookups.
const page = await browser.newPage();
const fail = (msg) => {
  throw new Error("UAT FAIL: " + msg);
};
const eq = (got, want, what) => JSON.stringify(got) === JSON.stringify(want) || fail(`${what}: ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));

// $Call.ByID numbers from frontend/bindings.
const DETAILS = 1694078136;
const COPY = 1012912345;
const SEARCH = 3209641698;
const TRENDING = 1523759459;
const SERVICES = "/bindings/gifsmith/internal/services/index.ts";

await page.setViewportSize({ width: 720, height: 480 });
await page.goto("http://127.0.0.1:9245/");
await page.locator("section.content[aria-busy=false]").waitFor({ timeout: 10000 });
await page.evaluate(`(() => {
  const real = window.fetch.bind(window);
  const clock = Date.now;
  const uat = (window.uat = { skew: 0, hold: false, held: [], asked: [], copied: [], pages: 0, holdPages: false, heldPages: [] });
  Date.now = () => clock() + uat.skew;
  window.fetch = async (url, init) => {
    const call = String(url).includes("/wails/runtime") ? JSON.parse(init.body).args : null;
    if (call?.methodID === ${COPY}) uat.copied.push(call.args[0].id);
    if (call?.methodID === ${SEARCH} || call?.methodID === ${TRENDING}) {
      uat.pages++;
      if (uat.holdPages) await new Promise((r) => uat.heldPages.push(r));
    }
    if (call?.methodID === ${DETAILS}) {
      uat.asked.push(call.args);
      if (uat.hold) await new Promise((r) => uat.held.push(r));
    }
    return real(url, init);
  };
})()`);

const input = page.locator("header input[role=combobox]");
const msg = page.locator("footer .center .msg");
const placeholder = (want) =>
  page.waitForFunction(`document.querySelector('input[role=combobox]').placeholder === ${JSON.stringify(want)}`, null, { timeout: 5000 });
const text = async () => ((await msg.count()) ? (await msg.textContent()).trim() : "");
const says = (want, what) =>
  page
    .waitForFunction(`(document.querySelector('footer .center .msg')?.textContent.trim() ?? '') === ${JSON.stringify(want)}`, null, { timeout: 5000 })
    .catch(async () => fail(`${what}: footer "${await text()}", want "${want}"`));
const tile0 = () => page.locator("#tile-0[aria-selected=true] img").waitFor({ timeout: 10000 });
const bound = (js) => page.evaluate(`import(${JSON.stringify(SERVICES)}).then(async (m) => { ${js} })`);
// What Go does when a menu copy fails: it shows the panel, naming the tab it goes to, then sends the reason.
const show = () => page.evaluate(() => window._wails.dispatchWailsEvent({ name: "panel:show", data: "recents" }));
const menuFail = (data) =>
  page.evaluate((d) => {
    window._wails.dispatchWailsEvent({ name: "panel:show", data: "recents" });
    window._wails.dispatchWailsEvent({ name: "panel:copy-error", data: d });
  }, data);
const selectedLabel = () => page.evaluate("document.querySelector('.tile[aria-selected=true]')?.getAttribute('aria-label') ?? ''");
// The panel is on Recents, on this entry, with nothing over it, and says why in the destructive colour.
const lands = async (label, message, what) => {
  await placeholder("Search Recents");
  await page
    .waitForFunction(
      `(() => { const t = document.querySelector('.tile[aria-selected=true]'), g = document.querySelector('#grid');
        if (!t || t.getAttribute('aria-label') !== ${JSON.stringify(label)}) return false;
        const a = t.getBoundingClientRect(), b = g.getBoundingClientRect();
        return a.top >= b.top - 1 && a.bottom <= b.bottom + 1; })()`,
      null,
      { timeout: 5000 },
    )
    .catch(async () => fail(`${what}: selected "${await selectedLabel()}" (or not in view), want "${label}"`));
  await says(message, what);
  eq((await page.locator("[role=tab][aria-selected=true]").innerText()).trim().split(/\s+/)[0], "Recents", what + ": tab");
  eq(await input.inputValue(), "", what + ": search box");
  if (!(await page.evaluate("document.activeElement === document.querySelector('header input[role=combobox]')"))) fail(what + ": the box has no focus");
  eq(await page.locator("[aria-label=Preview], #details, [role=dialog]").count(), 0, what + ": layers and menus open");
  if (!(await page.locator("footer .center.error").count())) fail(what + ": not in the destructive colour");
  eq(
    await msg.evaluate((e) => getComputedStyle(e).color),
    await page.evaluate("(() => { const s = document.createElement('span'); s.style.color = 'var(--destructive)'; document.body.append(s); const c = getComputedStyle(s).color; s.remove(); return c; })()"),
    what + ": colour",
  );
};
const saveKey = async () => {
  await page.locator(".card input").fill("uat-key-123");
  await page.locator(".card input").press("Enter");
  await tile0(); // the provider's first answer
};
await saveKey();
// The Clips check spends a GIPHY request in the background: let it end.
await page.waitForFunction(`import(${JSON.stringify(SERVICES)}).then((m) => m.GifService.Providers()).then((l) => l.some((p) => p.clips === 'enabled'))`, null, { timeout: 8000 });

// Recents: giphy-1 … giphy-18 and the removed gone-1, then a Clip, a Klipy and a Finer Gifs entry.
const labels = await bound(`
  const giphy = (await m.GifService.Details("giphy", ["giphy-1"])).items[0];
  const clip = (await m.GifService.Details("clips", ["clip-1"])).items[0];
  await m.SettingsService.SaveKey("klipy", "uat-key-123");
  const klipy = (await m.GifService.Trending("klipy", "")).items.find((g) => !g.ad);
  await m.SettingsService.RemoveKey("klipy"); // ⌘3 then shows its setup card
  const finer = (await m.GifService.Search("finergifs", "dwight", "")).items[0];
  const ids = [...Array.from({ length: 18 }, (_, i) => "giphy-" + (i + 1)), "gone-1"];
  for (const g of [finer, klipy, clip, ...ids.map((id) => ({ ...giphy, id })).reverse()]) await m.ActionService.Copy(g);
  return { klipy: [klipy.id, klipy.title + ", Klipy"], finer: [finer.id, finer.title + ", Finer Gifs"] };
`);
await page.evaluate("window.uat.copied.length = 0");
const gif = (n) => `GIPHY moment ${n}, GIPHY`;
const FAILED = "Download failed. Press ↵ to try again.";
const DETAILS_TEXT = "GIF details incomplete. Pick another.";
const GONE = "No longer in Recents. Pick another.";

// 1. From the GIPHY tab, text in the box, a preview and the menu open: the third recent.
await input.fill("cats");
await page.waitForTimeout(800); // past the debounce
await page.locator("header .busy").waitFor({ state: "detached", timeout: 10000 });
await tile0();
await input.press("Meta+y");
await page.locator("[aria-label=Preview]").waitFor({ timeout: 2000 });
await input.press("Meta+k");
await page.locator("[role=dialog]").waitFor({ timeout: 2000 });
await menuFail({ provider: "giphy", id: "giphy-3", kind: "download_failed" });
await lands(gif(3), FAILED, "from the GIPHY tab");
// The lookups land and nothing was done yet: the message stays.
await page.locator("#tile-2 img").waitFor({ timeout: 8000 });
await page.waitForTimeout(800);
eq(await text(), FAILED, "after the details arrived");
await input.press("ArrowRight");
if ((await text()) === FAILED) fail("an arrow key left the message");
eq(await selectedLabel(), gif(4), "→ after the message");
await input.press("Enter");
await page.locator("footer .center.success").waitFor({ timeout: 8000 });
eq(await page.evaluate("window.uat.copied"), ["giphy-4"], "↵ on a loaded entry");
await page.evaluate("window.uat.copied.length = 0");

// 2. Recents already open with a filter that leaves the entry out; the entry is far down the list.
await input.fill("office");
await menuFail({ provider: "giphy", id: "giphy-16", kind: "not_media" });
await lands(gif(16), "Not a GIF, nothing saved. Try another.", "over a filtered Recents");
await input.press("o");
if ((await text()).includes("nothing saved")) fail("a letter left the message");
await input.press("Backspace");

// 3. An entry that is no longer there: nothing is selected, so ↵ cannot copy another GIF as if it were
// the retry. From Recents with the fifth selected, and from another tab. Section 1 made giphy-4 the first.
const nothing = async (what) => {
  await placeholder("Search Recents");
  await says(GONE, what);
  await page.locator(".tile").first().waitFor({ timeout: 5000 });
  await page.waitForTimeout(500); // the lists have been read again
  eq(await page.locator(".tile[aria-selected=true]").count(), 0, what + ": selected tiles");
  eq(await text(), GONE, what + ": footer");
};
const gone = { provider: "giphy", id: "giphy-999", kind: "not_in_recents" };
for (let i = 0; i < 4; i++) await input.press("ArrowRight");
eq(await selectedLabel(), gif(5), "the fifth entry");
await page.evaluate("window.uat.copied.length = 0");
await menuFail(gone);
await nothing("a gone entry, Recents open");
await input.press("Enter");
await page.waitForTimeout(500);
eq(await page.evaluate("window.uat.copied"), [], "↵ after a gone entry");
await input.press("ArrowDown");
eq(await selectedLabel(), gif(4), "↓ with nothing selected");
for (let i = 0; i < 15; i++) await input.press("ArrowRight");
await page.keyboard.press("Meta+4");
await placeholder("Search The Finer Gifs Club");
await menuFail(gone);
await nothing("a gone entry, from another tab");
await input.press("Enter");
await page.waitForTimeout(500);
eq(await page.evaluate("window.uat.copied"), [], "↵ after a gone entry, from another tab");
await input.press("ArrowRight");
eq(await selectedLabel(), gif(4), "→ with nothing selected");

// 4. A setup card holds the focus. ↵ then copies the Klipy entry.
await page.keyboard.press("Meta+3");
await page.locator(".card input").waitFor({ timeout: 5000 });
await page.waitForFunction("document.activeElement === document.querySelector('.card input')", null, { timeout: 2000 });
await menuFail({ provider: "klipy", id: labels.klipy[0], kind: "download_failed" });
await lands(labels.klipy[1], FAILED, "from a setup card");
await input.press("Enter");
await page.locator("footer .center.success").waitFor({ timeout: 8000 });
eq(await page.evaluate("window.uat.copied"), [labels.klipy[0]], "↵ on the Klipy entry");

// 5. An entry without details: ↵ asks GIPHY once, and the menu's message gives way to the tile's state.
// The box was emptied, so the GIPHY tab fetches trending: that answer is held and lands after the
// failure, on the library tab, where it must leave the selection and the message alone.
await page.evaluate("window.uat.holdPages = true");
await page.keyboard.press("Meta+1");
await placeholder("Search GIPHY");
await page.waitForFunction("window.uat.heldPages.length > 0", null, { timeout: 5000 });
await menuFail({ provider: "giphy", id: "gone-1", kind: "download_failed" });
await lands("GIF 19, GIPHY, Not available from GIPHY", FAILED, "an entry without details");
await page.evaluate("window.uat.holdPages = false; window.uat.heldPages.splice(0).forEach((r) => r())");
await page.waitForTimeout(800); // the answer lands
await lands("GIF 19, GIPHY, Not available from GIPHY", FAILED, "after the held answer");
await page.evaluate("window.uat.asked.length = 0; window.uat.copied.length = 0; window.uat.hold = true");
await input.press("Enter");
await says("Loading this GIF…", "↵ on an entry without details");
await page.evaluate("window.uat.hold = false; window.uat.held.splice(0).forEach((r) => r())");
await says("GIPHY didn't return this GIF. It may be gone.", "after the lookup");
await page.waitForTimeout(500);
eq(await page.evaluate("window.uat.asked"), [["giphy", ["gone-1"]]], "lookups for ↵");
eq(await page.evaluate("window.uat.copied"), [], "↵ on an entry without details copied");

// 6. An event without a provider or an ID changes nothing.
await page.keyboard.press("Meta+4");
await placeholder("Search The Finer Gifs Club");
for (const data of [null, { id: "giphy-3", kind: "busy" }, { provider: "giphy", kind: "busy" }, { provider: "giphy", id: 3, kind: "busy" }]) {
  await menuFail(data);
}
await page.waitForTimeout(500);
await placeholder("Search The Finer Gifs Club");
eq(await text(), "", "an event without provider or ID");

// 7. Every message that can occur shows whole beside each attribution. Noon plus a bit, so that a
// request limit's time has its widest two-digit hour.
await page.evaluate("(() => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(12, 40, 0, 0); window.uat.skew = d.getTime() - Date.now(); })()");
const at = await page.evaluate("new Date(Date.now() + 120000).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })");
const media = (what, mp4) => [
  [{ kind: "download_failed" }, FAILED],
  [{ kind: "not_media" }, `Not ${mp4 ? "an MP4" : "a GIF"}, nothing saved. Try another.`],
  [{ kind: "invalid_item" }, DETAILS_TEXT],
  [{ kind: "not_in_recents" }, GONE],
  [{ kind: "busy" }, "Another copy is still running. Try again."],
  [{ kind: "too_large" }, `Too large to download. Try another ${what}.`],
  [{ kind: "not_allowed" }, `This ${mp4 ? "MP4" : "GIF"} can't be downloaded. Try another.`],
  [{ kind: "copy_failed" }, "Couldn't copy to the clipboard. Try again."],
  [{ kind: "folder_unwritable" }, FAILED],
];
const lookups = (what) => [
  [{ kind: "network" }, "Can't reach GIPHY. Check your connection."],
  [{ kind: "timeout" }, "GIPHY is taking too long."],
  [{ kind: "rate_limited", retryAfterSec: 120 }, "GIPHY limit reached. Try again at TIME."],
  [{ kind: "rate_limited" }, "GIPHY limit reached. Try again later."],
  [{ kind: "not_returned" }, `GIPHY didn't return this ${what}. It may be gone.`],
  [{ kind: "key_missing" }, "Add your GIPHY key on the GIPHY tab (⌘1)."],
  [{ kind: "key_rejected" }, "GIPHY rejected your key. Change it in Settings."],
  [{ kind: "clips_disabled", status: 403 }, "Your GIPHY key isn't approved for Clips."],
  [{ kind: "http", status: 500 }, "GIPHY isn't responding (HTTP 500)."],
  [{ kind: "http", status: 200 }, "GIPHY isn't responding."],
];
const entries = [
  // [name, what its tile's name ends on, provider, id, messages]. The removed GIF has the widest hints.
  ["GIPHY", ", GIPHY", "giphy", "giphy-2", [...media("GIF", false), ...lookups("GIF")]],
  ["GIPHY without details", "Not available from GIPHY", "giphy", "gone-1", [...media("GIF", false), ...lookups("GIF")]],
  ["Clips", ", Clips, MP4", "clips", "clip-1", [...media("clip", true), ...lookups("clip")]],
  ["Klipy", ", Klipy", "klipy", labels.klipy[0], media("GIF", false)],
  ["Finer Gifs", ", Finer Gifs", "finergifs", labels.finer[0], media("GIF", false)],
];
const cut = [];
for (const [name, tile, provider, id, messages] of entries) {
  for (const [failure, want] of messages) {
    const sentence = want.replace("TIME", at);
    await menuFail({ provider, id, ...failure });
    await says(sentence, `${name} ${failure.kind}`);
    // Measured on the right entry: its tile selected, its attribution and hints beside the message.
    await page
      .waitForFunction(`document.querySelector('.tile[aria-selected=true]')?.getAttribute('aria-label').endsWith(${JSON.stringify(tile)})`, null, { timeout: 5000 })
      .catch(async () => fail(`${name} ${failure.kind}: selected "${await selectedLabel()}"`));
    const hints = await page.locator("footer .hints").innerText();
    if (hints.includes("Try Again") !== (name === "GIPHY without details")) fail(`${name} ${failure.kind}: hints ${hints}`);
    const [room, needs] = await msg.evaluate((m) => [m.clientWidth, m.scrollWidth]);
    if (needs > room || (await page.evaluate("document.querySelector('footer').scrollWidth > 720"))) cut.push(`${name}: "${sentence}" needs ${needs}px of ${room}`);
  }
}
if (cut.length) fail("cut off:\n" + [...new Set(cut)].join("\n"));
await saveScreenshot(await page.screenshot(), "gifsmith-23-menu-error.png");

// 8. A failure spends no request on a tab nobody sees (WR-02). Both tabs' answers are over 10 minutes
// old; Go's first event names Recents, so neither is asked for again, however long the second takes.
await page.evaluate("window.uat.skew = 0");
const later = () => page.evaluate("window.uat.skew += 11 * 60000; window.uat.asked.length = 0; window.uat.pages = 0");
const failure = { provider: "clips", id: "clip-1", kind: "download_failed" };
const sendFailure = (data) => page.evaluate((d) => window._wails.dispatchWailsEvent({ name: "panel:copy-error", data: d }), data);
await page.keyboard.press("Meta+1");
await placeholder("Search GIPHY");
await page.locator("header .busy").waitFor({ state: "detached", timeout: 10000 });
await tile0();
await later();
await show();
await page.waitForTimeout(500);
await sendFailure(failure);
await page.waitForTimeout(500);
eq(await page.evaluate("window.uat.pages"), 0, "Search and Trending calls for a failed menu copy, panel on an old GIPHY tab");

await page.keyboard.press("Meta+5");
await placeholder("Search Favorites");
await bound(`const g = (await m.GifService.Details("giphy", ["giphy-30"])).items[0]; await m.LibraryService.SetFavorite(g, true);`);
await show(); // reads the lists again: the favorite is there
await page.keyboard.press("Meta+5");
await show();
await page.locator("#tile-0 img").waitFor({ timeout: 8000 });
await later();
await show();
await page.waitForTimeout(500); // the library read lands before the failure, as it may in the app
eq(await page.evaluate("window.uat.asked.flatMap((a) => a[1]).includes('giphy-30')"), false, "Details calls for Favorites, which the failure leaves");
await sendFailure(failure);
await placeholder("Search Recents");
await page.waitForTimeout(500);
eq(await page.evaluate("window.uat.asked.flatMap((a) => a[1]).includes('giphy-30')"), false, "Details calls for Favorites after the failure");

if (errors.length) fail("page error: " + errors[0]);
console.log("UAT OK");
