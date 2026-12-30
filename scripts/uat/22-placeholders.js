// dev-browser UAT (QuickJS sandbox, Playwright Page API). Run via:
//   bash scripts/smoke-browser-loop.sh --uat scripts/uat/22-placeholders.js
// Headless only, fixture keys only. Favorites and Recents load GIPHY's details when shown (07-04),
// and every way that can fail stays in its place as a tile that says why. A fetch wrapper inside the
// page records the bound calls, holds or fails GifService.Details, and can cut saved GIPHY and Clips
// entries down to their IDs (07-05's library files); main.ts is held until it is in place. The clock
// is moved by shifting Date.now, so no case waits 10 minutes. Every saved entry is titled "SAVED …":
// that text anywhere would be a saved detail leaking through.
const fail = (msg) => {
  throw new Error("UAT FAIL: " + msg);
};
const eq = (got, want, what) => JSON.stringify(got) === JSON.stringify(want) || fail(`${what}: ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const errors = [];

// $Call.ByID numbers from frontend/bindings.
const DETAILS = 1694078136;
const SEARCH = 3209641698;
const LOAD = 833687807; // LibraryService.Load
// ActionService Copy, CopySquare, CopyText, Paste, PasteSquare, PasteText.
const COPIES = [1012912345, 4162051114, 1904424890, 1552752055, 3482571520, 228149936];
const SERVICES = "/bindings/gifsmith/internal/services/index.ts";

const PATCH = `(() => {
  const real = window.fetch;
  const clock = Date.now;
  const uat = (window.uat = { skew: 0, fail: null, hold: false, held: [], asked: [], calls: [], copied: [], holdSearch: false, strip: false, ...(window.uatPreset || {}) });
  Date.now = () => clock() + uat.skew;
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  // What 07-05's Go hands out for a saved GIPHY or Clips entry: provider, id and isClip.
  const cut = (e) => (e.gif.provider === "giphy" || e.gif.provider === "clips")
    ? { ...e, gif: { provider: e.gif.provider, id: e.gif.id, isClip: e.gif.provider === "clips", title: "", previewUrl: "", downloadUrl: "" } }
    : e;
  window.fetch = async (url, init) => {
    if (!String(url).includes("/wails/runtime")) return real(url, init);
    const body = JSON.parse(init.body).args;
    const id = body?.methodID;
    uat.calls.push(id);
    if (${JSON.stringify(COPIES)}.includes(id)) uat.copied.push([id, body.args[0].query ?? ""]);
    if (id === ${SEARCH} && uat.holdSearch) await new Promise((resolve) => uat.held.push(resolve));
    if (id === ${LOAD} && uat.holdLoad) await new Promise((resolve) => uat.held.push(resolve));
    if (id === ${DETAILS}) {
      const [p, ids] = body.args;
      uat.asked.push([p, ids]);
      if (uat.hold) await new Promise((resolve) => uat.held.push(resolve));
      if (uat.fail) return json(422, { message: "rejected", kind: "RuntimeError", cause: { provider: p, ...uat.fail } });
      return real(url, init);
    }
    const res = await real(url, init);
    if (!uat.strip || !res.ok) return res;
    const answer = await res.clone().json().catch(() => null);
    if (!answer?.favorites || !answer?.recents) return res;
    return json(200, { ...answer, favorites: answer.favorites.map(cut), recents: answer.recents.map(cut) });
  };
})()`;

const page = await browser.newPage();
page.on("pageerror", (e) => errors.push(String(e)));
await page.setViewportSize({ width: 720, height: 480 });
let entry;
await page.route("**/src/main.ts", (route) => void (entry = route));
const load = async (arrive, preset = {}) => {
  entry = undefined;
  await arrive();
  for (let i = 0; i < 100 && !entry; i++) await page.waitForTimeout(100);
  if (!entry) fail("main.ts was not held");
  await page.evaluate(`window.uatPreset = ${JSON.stringify(preset)}`);
  await page.evaluate(PATCH);
  await entry.continue();
  await page.locator("section.content[aria-busy=false]").waitFor({ timeout: 10000 });
};

const input = page.locator("header input[role=combobox]");
const center = page.locator("footer .center .msg");
const content = page.locator("section.content");
const menu = page.locator("[role=dialog][aria-label=Actions]");
const tiles = page.locator("#grid .tile");
const placeholder = (want) =>
  page.waitForFunction(`document.querySelector('input[role=combobox]').placeholder === ${JSON.stringify(want)}`, null, { timeout: 5000 });
const tab = async (n, want) => {
  await page.keyboard.press(`Meta+${n}`);
  await placeholder(want);
};
const finer = () => tab(4, "Search The Finer Gifs Club");
const favorites = () => tab(5, "Search Favorites");
const recentsTab = () => tab(6, "Search Recents");
const squash = (s) => s.replace(/\s+/g, " ").trim();
const msg = async () => ((await center.count()) ? squash(await center.innerText()) : "");
const hints = async () => squash(await page.locator("footer .hints").innerText());
const says = (want, what) =>
  page
    .waitForFunction(`(document.querySelector('footer .center .msg')?.textContent.trim() ?? '') === ${JSON.stringify(want)}`, null, { timeout: 5000 })
    .catch(async () => fail(`${what}: footer "${await msg()}", want "${want}"`));
const tileText = async (i) => (await page.locator(`#tile-${i}`).innerText()).replace(/\bMP4\b/, "").trim().split(/\n+/).filter(Boolean);
const label = (i) => page.locator(`#tile-${i}`).getAttribute("aria-label");
const asked = () => page.evaluate("window.uat.asked");
const forgetAsked = () => page.evaluate("window.uat.asked.length = 0");
const spent = async () => 100 - (await page.evaluate((s) => import(s).then((m) => m.SettingsService.RequestsLeft()), SERVICES)).giphy;
const settle = () => page.waitForTimeout(500);
// Every tile showing has its picture (or, for a failed one, its reason).
const loaded = (n) =>
  page
    .waitForFunction(`document.querySelectorAll('#grid .tile img').length === ${n}`, null, { timeout: 8000 })
    .catch(async () => fail(`${await page.locator("#grid .tile img").count()} tiles with a picture, want ${n}`));
const pulses = (n) =>
  page
    .waitForFunction(`document.querySelectorAll('#grid .tile .pulse').length === ${n}`, null, { timeout: 5000 })
    .catch(async () => fail(`${await page.locator("#grid .tile .pulse").count()} loading tiles, want ${n}`));
const release = () => page.evaluate("window.uat.hold = false; window.uat.held.splice(0).forEach((r) => r())");

// Makes favorites (or, through Copy, recents) exactly ids, newest first, out of real fixture items
// with their IDs changed. "clip-…" and "flaky-clip" IDs are Clips.
let base; // one real item of each kind, looked up once
const seed = async (list, ids) => {
  base ??= await page.evaluate(async (services) => {
    const m = await import(services);
    return {
      giphy: (await m.GifService.Details("giphy", ["giphy-1"])).items[0],
      clips: (await m.GifService.Details("clips", ["clip-1"])).items[0],
    };
  }, SERVICES);
  await page.evaluate(
    async ([services, base, list, ids]) => {
      const m = await import(services);
      const item = (id) => {
        const provider = id.startsWith("clip-") ? "clips" : "giphy";
        return { ...base[provider], id, title: "SAVED " + id };
      };
      const lib = await m.LibraryService.Load();
      if (list === "favorites") {
        for (const e of lib.favorites) await m.LibraryService.SetFavorite(e.gif, false);
        for (const id of [...ids].reverse()) await m.LibraryService.SetFavorite(item(id), true);
      } else {
        await m.LibraryService.ClearRecents();
        for (const id of [...ids].reverse()) await m.ActionService.Copy(item(id));
      }
    },
    [SERVICES, base, list, ids],
  );
};
// A fresh panel (nothing held) on the Favorites tab with these favorites.
const fresh = async (ids, preset = {}, recents) => {
  await finer(); // the panel reopens on Finer Gifs, which asks for nothing
  await seed("favorites", ids);
  if (recents) await seed("recents", recents);
  await settle();
  await load(() => page.reload({ waitUntil: "commit" }), preset);
  await favorites();
};
// Ten minutes pass and the tab is shown again: everything held is asked for again.
const later = async (failure) => {
  await page.evaluate(`window.uat.fail = ${JSON.stringify(failure)}; window.uat.skew += 660000`);
  await finer();
  await forgetAsked();
  await favorites();
};

await load(() => page.goto("http://127.0.0.1:9245/", { waitUntil: "commit" }));
await page.locator(".card input").fill("uat-key-123");
await page.getByRole("button", { name: "Save Key" }).click();
await page.locator("#tile-0").waitFor({ timeout: 8000 });

console.log("part 1");
// 1. Three favorites: three pulsing tiles, then two GIFs and the removed one in its place. One
// request, and the tiles do not move. Both with entries that carry saved details and with entries
// that carry none.
const boxes = () => tiles.evaluateAll((els) => els.map((e) => JSON.stringify(e.getBoundingClientRect())));
for (const strip of [false, true]) {
  const how = strip ? "entries without details" : "entries with saved details";
  await fresh(["giphy-1", "gone-1", "giphy-3"], { hold: true, strip });
  await pulses(3);
  eq([await label(0), await label(1)], ["GIF 1, GIPHY, loading", "GIF 2, GIPHY, loading"], how + ": loading names");
  await says("Loading this GIF…", how);
  eq(await hints(), "⌘K Actions ⌘⌫ Remove", how + ": loading hints");
  const before = await boxes();
  const count = await spent();
  await release();
  await loaded(2);
  await page.locator("#tile-1 .held").waitFor({ timeout: 3000 });
  eq(await tileText(1), ["Not available from GIPHY"], how + ": removed GIF label");
  eq(await label(1), "GIF 2, GIPHY, Not available from GIPHY", how + ": removed GIF name");
  eq([await label(0), await label(2)], ["GIPHY moment 1, GIPHY", "GIPHY moment 3, GIPHY"], how + ": loaded names");
  eq(await boxes(), before, how + ": tiles moved");
  await settle();
  eq(await asked(), [["giphy", ["giphy-1", "gone-1", "giphy-3"]]], how + ": lookups");
  eq((await spent()) - count, 1, how + ": requests");
  if ((await page.locator("body").innerText()).includes("SAVED")) fail(how + ": a saved title shows");
}

console.log("part 2");
// 2. The reasons, one after another: tile label, footer sentence (whole, beside the GIPHY mark and
// hints), hints, menu rows and name.
const rows = async () => {
  await input.press("Meta+k");
  await menu.waitFor({ timeout: 2000 });
  const r = (await menu.locator("[role=option]").allInnerTexts()).map(squash);
  await menu.locator("input[role=combobox]").press("Escape");
  await menu.waitFor({ state: "detached", timeout: 2000 });
  return r;
};
const whole = async (what) => {
  const fit = await page.evaluate(() => {
    const m = document.querySelector("footer .center .msg");
    const f = document.querySelector("footer");
    return { cut: m.scrollWidth > m.clientWidth, wide: f.scrollWidth > f.clientWidth };
  });
  eq(fit, { cut: false, wide: false }, what + ": footer cut off");
};
// Noon plus a bit, so that "until …" has its widest two-digit hour.
const noonSkew = () => page.evaluate("(() => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(12, 40, 0, 0); return d.getTime() - (Date.now() - window.uat.skew); })()");
const at = (secs) => page.evaluate(`new Date(Date.now() + ${secs} * 1000).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })`);
await fresh(["giphy-1"]);
await loaded(1); // a lookup still in flight would land with the moved clock's time
await page.evaluate(`window.uat.skew = ${await noonSkew()}`);
const reasons = [
  [{ kind: "network" }, ["Can't reach GIPHY"], "Can't reach GIPHY. Check your connection.", true],
  [{ kind: "timeout" }, ["GIPHY is taking too long"], "GIPHY is taking too long.", true],
  [{ kind: "rate_limited", retryAfterSec: 120 }, ["Limit reached", "until TIME"], "GIPHY limit reached. Try again at TIME.", false],
  [{ kind: "rate_limited" }, ["Limit reached", "Try again later"], "GIPHY limit reached. Try again later.", true],
  [{ kind: "key_missing" }, ["Add a GIPHY key"], "Add your GIPHY key on the GIPHY tab (⌘1).", true],
  [{ kind: "key_rejected" }, ["GIPHY rejected your key"], "GIPHY rejected your key. Change it in Settings.", true],
  [{ kind: "http", status: 500 }, ["GIPHY isn't responding"], "GIPHY isn't responding (HTTP 500).", true],
  [{ kind: "http", status: 200 }, ["GIPHY isn't responding"], "GIPHY isn't responding.", true],
];
for (const [failure, lines, sentence, offered] of reasons) {
  const what = `${failure.kind} ${failure.retryAfterSec ?? failure.status ?? ""}`;
  await later(failure);
  await page.locator("#tile-0 .held").waitFor({ timeout: 5000 });
  const time = await at(120);
  const want = lines.map((l) => l.replace("TIME", time));
  eq(await tileText(0), want, what + ": label");
  eq(await label(0), `GIF 1, GIPHY, ${want.join(", ")}`, what + ": name");
  await says(sentence.replace("TIME", time), what);
  await whole(what);
  eq(await hints(), (offered ? "↵ Try Again " : "") + "⌘K Actions ⌘⌫ Remove", what + ": hints");
  eq(await rows(), [...(offered ? ["Try Again ↵"] : []), "Remove from Favorites ⌘⇧F"], what + ": menu rows");
  if (!(await page.locator('footer img[alt="Powered by GIPHY"]').count())) fail(what + ": no GIPHY mark");
  // Asked once per show, and by nothing else.
  await page.waitForTimeout(300);
  eq((await asked()).length, 1, what + ": lookups");
}

console.log("part 3");
// 3. A Clips entry: its own lookup, "this clip", and the badge stays.
await fresh(["clip-1"], { hold: true });
await pulses(1);
await says("Loading this clip…", "loading clip");
await page.evaluate(`window.uat.fail = { kind: "clips_disabled", status: 403 }`);
await release();
await page.locator("#tile-0 .held").waitFor({ timeout: 5000 });
eq(await tileText(0), ["Key not approved for Clips"], "clips label");
eq(await label(0), "GIF 1, Clips, Key not approved for Clips, MP4", "clips name");
await says("Your GIPHY key isn't approved for Clips.", "clips");
await whole("clips");
await fresh(["gone-1", "clip-0"]);
await page.locator("#tile-1 .held").waitFor({ timeout: 5000 });
await input.press("ArrowDown");
await says("GIPHY didn't return this clip. It may be gone.", "removed clip");
await whole("removed clip");

console.log("part 4");
// 4. Rate limited: no Try Again before the time, there afterwards without any show or key.
await fresh(["giphy-1"], { fail: { kind: "rate_limited", retryAfterSec: 3 } });
await page.locator("#tile-0 .held").waitFor({ timeout: 5000 });
eq(await hints(), "⌘K Actions ⌘⌫ Remove", "rate limited hints");
await forgetAsked();
await input.press("Enter");
await page.waitForTimeout(300);
eq(await asked(), [], "Enter while rate limited");
await page
  .locator("footer .hints", { hasText: "Try Again" })
  .waitFor({ timeout: 6000 })
  .catch(() => fail("no Try Again after the rate-limit time passed"));
await says("GIPHY limit reached.", "after the time");
eq(await tileText(0), ["Limit reached"], "label after the time");
eq(await asked(), [], "asked without a show or Try Again");

console.log("part 5");
// 5. Try Again takes the other failed ones of its provider along, and only those.
await fresh(["giphy-1"]);
await loaded(1);
await seed("favorites", ["flaky-1", "flaky-2", "giphy-1"]);
await finer();
await forgetAsked();
await favorites(); // the two new ones are asked for; giphy-1 is still held
await page.locator("#tile-1 .held").waitFor({ timeout: 8000 });
await says("GIPHY isn't responding (HTTP 500).", "flaky");
await forgetAsked();
await input.press("Enter");
await loaded(3);
eq(await asked(), [["giphy", ["flaky-1", "flaky-2"]]], "Try Again lookups");

console.log("part 6");
// 6. On a placeholder only Try Again, Favorites and Remove do anything.
await fresh(["gone-1", "giphy-2"]);
await loaded(1);
await page.locator("#tile-0 .held").waitFor({ timeout: 3000 });
const sentence = "GIPHY didn't return this GIF. It may be gone.";
await says(sentence, "removed");
await whole("removed");
await page.evaluate("window.uat.calls.length = 0");
for (const keys of ["Meta+Enter", "Meta+Shift+C", "Meta+Shift+M", "Meta+o", "Meta+s", "Meta+i"]) {
  await input.press(keys);
  await page.waitForTimeout(150);
  eq(await page.evaluate("window.uat.calls"), [], keys + " on a placeholder made calls");
  eq(await msg(), sentence, keys + " footer");
  if (await page.locator("#details").count()) fail(keys + " opened Details");
}
// ↵ and a double-click are Try Again, never a copy: one lookup each and nothing else.
for (const act of [() => input.press("Enter"), () => page.locator("#tile-0").dblclick()]) {
  await page.evaluate("window.uat.calls.length = 0");
  await act();
  await page.waitForTimeout(600);
  eq(await page.evaluate("window.uat.calls"), [DETAILS], "Try Again made these calls");
}
await input.press("Meta+Shift+f");
const undo = (text) => page.locator("footer .center", { hasText: text }).locator("button", { hasText: "Undo" });
await undo("Removed from Favorites").waitFor({ timeout: 5000 });
await input.press("Meta+z");
await page.locator("#tile-1").waitFor({ timeout: 5000 });
await page.locator("#tile-0[aria-selected=true] .held").waitFor({ timeout: 5000 });
await input.press("Meta+Backspace");
await undo("Removed from Favorites").waitFor({ timeout: 5000 });
eq(await tiles.count(), 1, "⌘⌫ on a placeholder");
await input.press("Meta+z");
await page.locator("#tile-1").waitFor({ timeout: 5000 });

console.log("part 7");
// 7. The menu on a Recents placeholder, and ⌘⇧F there adds it.
await fresh([], {}, ["gone-2"]);
await recentsTab();
await page.locator("#tile-0 .held").waitFor({ timeout: 5000 });
eq(await rows(), ["Try Again ↵", "Add to Favorites ⌘⇧F", "Remove from Recents ⌘⌫", "Clear Recents"], "Recents placeholder menu");
await input.press("Meta+Shift+f");
await page.locator("#tile-0 .fav").waitFor({ timeout: 5000 });
eq(await label(0), "GIF 1, GIPHY, Not available from GIPHY, favorite", "favorite placeholder name");

console.log("part 8");
// 8. Details: → onto a placeholder shows its state, and the pane fills in when the answer lands.
await fresh(["giphy-1", "gone-1"]);
await loaded(1);
await input.press("Meta+i");
await page.locator("#details").waitFor({ timeout: 3000 });
await input.press("ArrowRight");
await page.locator("#details h2", { hasText: "Details unavailable" }).waitFor({ timeout: 3000 });
eq(squash(await page.locator("#details .sentence").innerText()), sentence, "Details sentence");
eq(squash(await page.locator("#details .preview").innerText()), "Not available from GIPHY", "Details preview");
eq(squash(await page.locator("#details .provider").innerText()), "GIPHY · In Favorites", "Details provider line");
eq(await page.locator("#details dl, #details button").count(), 0, "Details fields on a placeholder");
eq(await hints(), "↵ Try Again ⌘K Actions Esc Back", "Details hints");
await page.locator("#details .preview").click({ button: "right" });
await menu.waitFor({ timeout: 3000 });
eq((await menu.locator("[role=option]").allInnerTexts()).map(squash), ["Try Again ↵", "Remove from Favorites ⌘⇧F"], "Details menu");
await menu.locator("input[role=combobox]").press("Escape");
await page.evaluate("window.uat.hold = true");
await input.press("Enter");
await page.locator("#details h2", { hasText: "Loading…" }).waitFor({ timeout: 3000 });
eq(await hints(), "⌘K Actions Esc Back", "Details loading hints");
await release();
await page.locator("#details h2", { hasText: "Details unavailable" }).waitFor({ timeout: 3000 });
await input.press("Escape");
// An entry still loading: the pane fills in without closing.
await fresh(["giphy-1"]);
await loaded(1);
await seed("favorites", ["giphy-1", "giphy-9"]);
await page.evaluate("window.uat.hold = true");
await page.keyboard.press("Meta+5");
await pulses(1);
await input.press("Meta+i");
await input.press("ArrowRight");
await page.locator("#details h2", { hasText: "Loading…" }).waitFor({ timeout: 3000 });
await release();
await page.locator("#details h2", { hasText: "GIPHY moment 9" }).waitFor({ timeout: 5000 });
await input.press("Escape");

console.log("part 9");
// 9. Leaving and reopening asks failed ones once more, not loaded or unavailable ones.
await fresh(["giphy-1", "gone-1"]);
await loaded(1);
await seed("favorites", ["giphy-4", "giphy-1", "gone-1"]);
await page.evaluate(`window.uat.fail = { kind: "network" }`);
await finer();
await favorites();
await page.locator("#tile-0 .held").waitFor({ timeout: 5000 });
await page.evaluate("window.uat.fail = null");
await finer();
await forgetAsked();
await favorites();
await loaded(2);
await settle();
eq(await asked(), [["giphy", ["giphy-4"]]], "reopened tab");

console.log("part 10");
// 10. Small grid: every kind of placeholder keeps its icon and label inside the tile and clear of
// the MP4 badge and the star. The screenshots set all kinds side by side, light and dark.
await finer();
await seed("favorites", ["giphy-1", "clip-1"]);
await seed("recents", ["giphy-1", "clip-1"]);
const setPref = (name, value) => page.evaluate(([s, n, v]) => import(s).then((m) => m.SettingsService.SetPref(n, v)), [SERVICES, name, value]);
await setPref("gridSearch", "small");
await load(() => page.reload({ waitUntil: "commit" }), { hold: true });
await recentsTab();
await page.waitForFunction("!!document.querySelector('#grid .tiles') && getComputedStyle(document.querySelector('#grid .tiles')).gridTemplateColumns.split(' ').length === 5", null, { timeout: 5000 });
const kinds = [];
const measure = async (what) => {
  const bad = await page.evaluate(() =>
    [...document.querySelectorAll("#grid .tile")].flatMap((t) => {
      const box = t.getBoundingClientRect();
      const marks = [...t.querySelectorAll(".badge, .fav")].map((e) => e.getBoundingClientRect());
      return [...t.querySelectorAll(".held span, .held svg")]
        .filter((e) => {
          const r = e.getBoundingClientRect();
          const out = r.left < box.left || r.right > box.right || r.top < box.top || r.bottom > box.bottom;
          const under = marks.some((m) => r.right > m.left && r.left < m.right && r.bottom > m.top && r.top < m.bottom);
          return out || under || e.scrollWidth > e.clientWidth + 1;
        })
        .map((e) => t.getAttribute("aria-label") + " " + e.textContent);
    }),
  );
  eq(bad, [], what + ": outside its tile or under a badge");
  eq(await page.locator("#grid .tile .fav").count(), 2, what + ": stars");
  eq(await page.locator("#grid .tile .badge").count(), 1, what + ": MP4 badge");
  kinds.push(...(await tiles.evaluateAll((els) => els.map((e) => e.outerHTML))));
};
await pulses(2);
await measure("loading");
await page.evaluate("window.uat.fail = { kind: 'network' }");
await release();
await page.locator("#tile-1 .held").waitFor({ timeout: 5000 });
await measure("network");
await page.evaluate(`window.uat.skew = ${await noonSkew()}`);
const small = [
  { kind: "timeout" },
  { kind: "rate_limited", retryAfterSec: 1200 },
  { kind: "rate_limited" },
  { kind: "key_missing" },
  { kind: "key_rejected" },
  { kind: "clips_disabled", status: 403 },
  { kind: "http", status: 500 },
  null, // an answer without them: not available
];
for (const failure of small) {
  if (!failure) await seed("recents", ["gone-1", "clip-0"]);
  if (!failure) await seed("favorites", ["gone-1", "clip-0"]);
  await page.evaluate(`window.uat.fail = ${JSON.stringify(failure)}; window.uat.skew += 660000`);
  await finer();
  await recentsTab();
  await page.locator("#tile-1 .held").waitFor({ timeout: 5000 });
  await settle();
  await measure(failure ? failure.kind : "gone");
}
// One of each kind from the clips tiles (badge and star), five to a row.
await page.evaluate((html) => {
  const clips = html.filter((h) => h.includes("MP4"));
  const sheet = document.createElement("div");
  sheet.id = "sheet";
  sheet.style.cssText = "position:fixed;inset:0;z-index:9;background:var(--bg);overflow:hidden";
  const tiles = document.querySelector("#grid .tiles").cloneNode(false);
  tiles.style.cssText += ";padding:16px";
  tiles.innerHTML = clips.join("");
  sheet.append(tiles);
  document.body.append(sheet);
}, kinds);
await setPref("theme", "light");
await settle();
await saveScreenshot(await page.screenshot(), "gifsmith-22-small-light.png");
await setPref("theme", "dark");
await settle();
await saveScreenshot(await page.screenshot(), "gifsmith-22-small-dark.png");
await page.evaluate("document.getElementById('sheet').remove()");
await saveScreenshot(await page.screenshot(), "gifsmith-22-small-panel.png");
await setPref("theme", "");
await setPref("gridSearch", "medium");

console.log("part 11");
// 11. Filter text asks for everything the tab does not hold, once; what cannot be judged by its title
// stays; the first title match is selected.
const many = [...Array.from({ length: 249 }, (_, i) => `giphy-${i + 1}`), "gone-1"];
const header = () => page.locator(".header").first().innerText();
const selectedName = () => page.locator("#grid .tile[aria-selected=true]").getAttribute("aria-label");
await fresh(many, { hold: true });
await page.locator("#grid .tile .pulse").first().waitFor({ timeout: 5000 });
await settle();
eq((await asked()).map(([, ids]) => ids.length), [100], "opening 250 favorites");
const counted = await spent();
await input.press("z");
await settle();
eq((await asked()).map(([, ids]) => ids.length), [100, 100, 50], "the first letter");
eq(await header(), "GIPHY · Searching…", "header while looking up");
await input.press("z");
await input.press("z");
await settle();
eq((await asked()).length, 3, "later letters asked");
if (await content.locator("h2", { hasText: "No matches" }).count()) fail("No matches while a lookup is pending");
await input.fill("moment 24");
await release();
await page.locator(".header", { hasText: "GIPHY · 12" }).waitFor({ timeout: 8000 }).catch(async () => fail("header " + (await header())));
eq((await spent()) - counted, 3, "requests for 250 favorites");
eq(await selectedName(), "GIPHY moment 24, GIPHY", "selected after the answers");
await input.fill("zzz");
eq(await header(), "GIPHY · 1", "only the unavailable one is left");
if (await content.locator("h2", { hasText: "No matches" }).count()) fail("No matches with an unavailable entry");

// The first title match is selected, not a placeholder before it.
await fresh(["gone-1", "giphy-1", "giphy-2"]);
await loaded(2);
await input.fill("moment 2");
eq([await tiles.count(), await selectedName()], [2, "GIPHY moment 2, GIPHY"], "first title match");
// With a filter the footer offers no Remove and never Copy or Paste, and the menu row has no shortcut.
await input.press("ArrowLeft");
await says(sentence, "filtered");
eq(await hints(), "↵ Try Again ⌘K Actions", "filtered hints");
eq(await rows(), ["Try Again ↵", "Remove from Favorites ⌘⇧F"], "filtered menu");
// ⌘⌫ with the caret at the end edits the text; at the start it removes, and ⌘Z restores.
await input.press("Meta+Backspace");
eq([await input.inputValue(), await tiles.count()], ["", 3], "⌘⌫ at the end of the filter");
await input.fill("moment 2");
await input.press("ArrowLeft");
await says(sentence, "filtered again");
await input.evaluate((el) => el.setSelectionRange(0, 0));
await input.press("Meta+Backspace");
await undo("Removed from Favorites").waitFor({ timeout: 5000 });
eq([await input.inputValue(), await tiles.count()], ["moment 2", 1], "⌘⌫ at the start of the filter");
await input.press("Meta+z");
await page.locator("#tile-1").waitFor({ timeout: 5000 });
eq(await selectedName(), "GIF 1, GIPHY, Not available from GIPHY", "⌘Z reselects the restored placeholder");

// An open menu closes when an answer takes its entry out of the list, so no row acts on another one.
await fresh(["giphy-1", "giphy-2"], { hold: true });
await pulses(2);
await input.fill("moment 2");
await input.press("Meta+k");
await menu.waitFor({ timeout: 2000 });
await release();
await menu.waitFor({ state: "detached", timeout: 5000 }).catch(() => fail("the menu stayed for an entry that left"));
eq(await selectedName(), "GIPHY moment 2, GIPHY", "selection after the menu closed");

// The selected entry stays selected when others leave; a failed one stays; text carried to the other
// tab asks for that tab's missing entries.
await fresh(["giphy-1", "giphy-2", "giphy-3"], { hold: true }, ["giphy-4", "giphy-5"]);
await pulses(3);
await input.fill("moment 3");
await input.press("ArrowRight");
await input.press("ArrowRight");
await page.locator("#tile-2[aria-selected=true]").waitFor({ timeout: 2000 });
await release();
await loaded(1);
eq([await tiles.count(), await selectedName()], [1, "GIPHY moment 3, GIPHY"], "selection when others leave");
await forgetAsked();
await recentsTab();
await page.locator(".header", { hasText: "GIPHY" }).waitFor({ timeout: 5000 });
await settle();
eq(await asked(), [["giphy", ["giphy-4", "giphy-5"]]], "text carried to Recents");
await later({ kind: "network" });
await input.fill("zzz");
await settle();
eq(await tiles.count(), 3, "failed entries under a filter");

console.log("part 12");
// 12. A copy of a search result carries the search that found it ([Menu name]); a copy from
// trending, Favorites or Recents carries none. Seen in the page's own calls.
await finer();
await seed("favorites", ["giphy-1"]);
await seed("recents", ["giphy-2"]);
await load(() => page.reload({ waitUntil: "commit" }));
await tab(1, "Search GIPHY");
await page.locator("#tile-0 img").waitFor({ timeout: 8000 });
const [COPY, SQUARE, TEXT, PASTE, PASTE_SQUARE, PASTE_TEXT] = COPIES;
// Runs every copy and paste on the selected tile and returns [call, search text] for each.
const everyCopy = async () => {
  await page.evaluate("window.uat.copied.length = 0");
  const done = async (n) => {
    await page.waitForFunction(`window.uat.copied.length === ${n}`, null, { timeout: 5000 }).catch(() => fail(`copy ${n} was not called`));
    await page.waitForFunction("!document.querySelector('#grid .overlay')", null, { timeout: 8000 });
    await page.waitForTimeout(150);
  };
  const fromMenu = async (row) => {
    await input.press("Meta+k");
    await menu.waitFor({ timeout: 2000 });
    await menu.locator("[role=option]", { hasText: row }).first().click();
  };
  const runs = [
    () => input.press("Enter"),
    () => input.press("Meta+Enter"),
    () => input.press("Meta+Shift+C"),
    () => input.press("Meta+Shift+M"),
    () => fromMenu("Copy Square GIF"),
    () => fromMenu("Paste Square GIF"),
    () => fromMenu("Paste Link"),
    () => fromMenu("Paste Markdown"),
  ];
  for (let i = 0; i < runs.length; i++) {
    await runs[i]();
    await done(i + 1);
  }
  return page.evaluate("window.uat.copied");
};
// A ↵ while a copy is still running is ignored.
const copyDone = () => page.locator("footer .center.success").waitFor({ timeout: 8000 });
const all = (query) => [COPY, PASTE, TEXT, TEXT, SQUARE, PASTE_SQUARE, PASTE_TEXT, PASTE_TEXT].map((id) => [id, query]);
eq(await everyCopy(), all(""), "trending copies");
await input.fill(" office ");
await settle();
await page.locator("#tile-0 img").waitFor({ timeout: 8000 });
eq(await everyCopy(), all("office"), "search copies");
// While a new search is loading, the old tiles still belong to the old search.
await page.evaluate("window.uat.holdSearch = true");
await input.fill("cats");
await page.waitForFunction("window.uat.held.length === 1", null, { timeout: 5000 });
await page.evaluate("window.uat.copied.length = 0");
await input.press("Enter");
await page.waitForFunction("window.uat.copied.length === 1", null, { timeout: 5000 });
eq(await page.evaluate("window.uat.copied"), [[COPY, "office"]], "copy of an old tile during a new search");
await copyDone();
await page.evaluate("window.uat.holdSearch = false; window.uat.held.splice(0).forEach((r) => r())");
await input.fill("");
for (const [open, name] of [
  [favorites, "Favorites"],
  [recentsTab, "Recents"],
]) {
  await open();
  await input.fill("moment"); // a library filter is not a search; typing also clears the last toast
  await page.locator("#tile-0 img").waitFor({ timeout: 8000 });
  await page.evaluate("window.uat.copied.length = 0");
  await input.press("Enter");
  await page.waitForFunction("window.uat.copied.length === 1", null, { timeout: 5000 });
  eq(await page.evaluate("window.uat.copied"), [[COPY, ""]], name + " copy");
  await copyDone();
  await input.fill("");
}

console.log("part 13");
// 13. Without a key each entry says so, at no request; saving one asks again without a new show.
const service = (name, args) => page.evaluate(([s, n, a]) => import(s).then((m) => m.SettingsService[n](...a)), [SERVICES, name, args]);
await fresh(["giphy-1", "giphy-2"]);
await loaded(2);
await service("RemoveKey", ["giphy"]);
await finer();
await load(() => page.reload({ waitUntil: "commit" }));
await favorites();
await page.locator("#tile-1 .held").waitFor({ timeout: 5000 });
eq(await tileText(0), ["Add a GIPHY key"], "without a key");
await says("Add your GIPHY key on the GIPHY tab (⌘1).", "without a key");
await forgetAsked();
await service("SaveKey", ["giphy", "uat-key-123"]);
await loaded(2);
eq(await asked(), [["giphy", ["giphy-1", "giphy-2"]]], "lookups after the key was saved");

console.log("part 14");
// 14. A tab opened over a list read earlier asks only for what the fresh list holds, once.
await fresh([], {}, ["giphy-30"]);
await seed("recents", ["giphy-31", "giphy-30"]); // the panel still holds the one-entry list
await forgetAsked();
await recentsTab();
await loaded(2);
await settle();
eq(await asked(), [["giphy", ["giphy-31", "giphy-30"]]], "lookups for a list that changed since it was read");

console.log("part 15");
// 15. An arrow key before the list has been read again keeps its selection when the list lands.
await page.keyboard.press("Meta+1");
await page.evaluate("window.uat.holdLoad = true");
await recentsTab();
await input.press("ArrowRight");
await page.locator("#tile-1[aria-selected=true]").waitFor({ timeout: 5000 });
eq(await page.evaluate("window.uat.held.length"), 1, "held library reads");
await page.evaluate("window.uat.holdLoad = false; window.uat.held.splice(0).forEach((r) => r())");
await settle();
eq(await page.locator(".tile[aria-selected=true]").getAttribute("id"), "tile-1", "selected after the list was read");

if (errors.length) fail("page errors: " + errors.join("; "));
console.log("UAT OK");
