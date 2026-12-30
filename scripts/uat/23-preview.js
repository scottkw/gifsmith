// dev-browser UAT (QuickJS sandbox, Playwright Page API). Run via:
//   bash scripts/smoke-browser-loop.sh --uat scripts/uat/23-preview.js
// Headless only, fixture keys only (platform.Fake: nothing reaches the pasteboard). ⌘Y shows the
// selected GIF large (PREV-01), ← → step there (PREV-02), the actions work on the one shown, and
// every other key or a hidden panel leaves the preview. Bound calls are read by a fetch wrapper.
const page = await browser.newPage();
const fail = (msg) => {
  throw new Error("UAT FAIL: " + msg);
};
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));

const input = page.locator("header input[role=combobox]");
const region = page.locator("[role=region][aria-label=Preview]");
const media = page.locator("[aria-label=Preview] img, [aria-label=Preview] video");
const box = page.locator("[aria-label=Preview] .box");
const center = page.locator("footer .center");
const same = (got, want, what) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${what}: ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const until = async (js, what) => {
  await page.waitForFunction(js, null, { timeout: 8000 }).catch(async () => fail(`${what}; footer: ${await center.textContent()}`));
};
const footerText = async () => (await center.textContent()).trim();
const wantFooter = (want, what = "footer") =>
  until(`document.querySelector('footer .center').textContent.trim() === ${JSON.stringify(want)}`, `${what}: want ${want}`);
const selectedTile = () => page.evaluate("Number(document.querySelector('.tile[aria-selected=true]')?.id.slice(5) ?? -1)");
const scrollTop = () => page.evaluate("document.querySelector('#grid').scrollTop");
const tile0 = () => page.locator("#tile-0[aria-selected=true] img").waitFor({ timeout: 10000 });
const saveKey = async (slot) => {
  await page.keyboard.press(slot);
  await page.locator(".card input").fill("uat-key-123");
  await page.locator(".card input").press("Enter");
  await tile0();
  // The "key saved" status would hide the position line.
  await until("!document.querySelector('footer .center').textContent.includes('key saved')", "the key toast stayed");
};
// The one media element left once the full rendition has loaded.
const shows = (file, what) =>
  until(
    `(() => { const m = document.querySelectorAll('[aria-label=Preview] img, [aria-label=Preview] video');
      return m.length === 1 && m[0].getAttribute('src').endsWith(${JSON.stringify("/media/" + file)}) })()`,
    `${what ?? "preview media"}: want only ${file}`,
  );
const open = async () => {
  await input.press("Meta+y");
  await region.waitFor({ timeout: 2000 }).catch(() => fail("⌘Y did not open the preview"));
};
const shut = async (what) => region.waitFor({ state: "detached", timeout: 2000 }).catch(() => fail(what + ": the preview stayed open"));
const closed = async (what) => {
  if (await region.count()) fail(what + ": the preview is open");
};
const focusKept = async (what) => {
  if (!(await page.evaluate("document.activeElement === document.querySelector('header input[role=combobox]')"))) fail(what + ": focus left the search input");
  if (await input.getAttribute("aria-activedescendant")) fail(what + ": aria-activedescendant set under the preview");
};

await page.setViewportSize({ width: 720, height: 480 });
await page.goto("http://127.0.0.1:9245/");
await page.locator("section.content[aria-busy=false]").waitFor({ timeout: 10000 });
await saveKey("Meta+1");

// 1. ⌘Y on tile 0: the low rendition at once, the full one on top once it has loaded.
let held;
await page.route("**/media/giphy-1.gif", (route) => (held ? route.continue() : void (held = route)));
await open();
await focusKept("open");
same(await media.count(), 2, "media while the full GIF loads");
same(
  await media.evaluateAll((els) => els.map((e) => [e.getAttribute("src").split("/").pop(), e.alt, getComputedStyle(e).opacity])),
  [["giphy-1-200w.gif", "", "1"], ["giphy-1.gif", "GIPHY moment 1", "0"]],
  "renditions while loading",
);
if (!(await media.first().evaluate((e) => e.complete && e.naturalWidth > 0))) fail("the low rendition is not there at once");
for (let i = 0; i < 50 && !held; i++) await page.waitForTimeout(100);
if (!held) fail("the full GIF was never asked for");
await held.continue();
await shows("giphy-1.gif");
same(await media.evaluate((e) => [e.alt, getComputedStyle(e).opacity, getComputedStyle(e).objectFit, e.draggable]), ["GIPHY moment 1", "1", "contain", false], "full GIF");

// 2. Geometry: layer 720×448 at 0,0, box 704×432 at 8,8, the footer and the mark below; no transition.
const rect = (loc) => loc.evaluate((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
same(await rect(region), [0, 0, 720, 448], "layer");
same(await rect(box), [8, 8, 704, 432], "media box");
same(await rect(media), [8, 8, 704, 432], "media element");
same(await rect(page.locator("footer")), [0, 448, 720, 32], "footer");
if (!(await page.locator('footer img[alt="Powered by GIPHY"]').isVisible())) fail("no GIPHY mark under the preview");
same(
  await region.evaluate((e) => [e, ...e.querySelectorAll("*")].every((n) => getComputedStyle(n).transitionDuration === "0s" && getComputedStyle(n).animationName === "none")),
  true,
  "no transition",
);
same(await page.locator("section.content").evaluate((e) => [getComputedStyle(e).visibility, getComputedStyle(e).display !== "none"]), ["hidden", true], "grid under the preview");
if (!(await page.locator("#grid #tile-0").count())) fail("the grid was unmounted");
// Painted over the grid and the search field.
if (!(await page.evaluate("[[100, 24], [360, 240]].every(([x, y]) => !!document.elementFromPoint(x, y).closest('[aria-label=Preview]'))")))
  fail("something is painted above the preview");
same((await page.locator("footer .hints").innerText()).replace(/\s+/g, " ").trim(), "↵ Copy ⌘K Actions Esc Back", "footer hints");
await page.getByRole("button", { name: "Close Preview (Esc)" }).waitFor({ timeout: 2000 });
await saveScreenshot(await page.screenshot(), "gifsmith-23-preview.png");

// 3. → twice and ← once: image, footer and grid selection follow; the ends and ↑ ↓ do nothing.
const total = Number(/^1 of (\d+)\+ · GIPHY moment 1$/.exec(await footerText())?.[1]);
if (total !== 24) fail("first footer " + (await footerText()));
await input.press("ArrowRight");
await input.press("ArrowRight");
await input.press("ArrowLeft");
await wantFooter("2 of 24+ · GIPHY moment 2");
await shows("giphy-2.gif");
same(await selectedTile(), 1, "grid selection");
await focusKept("after stepping");
await input.press("ArrowUp");
await input.press("ArrowDown");
same([await selectedTile(), await footerText()], [1, "2 of 24+ · GIPHY moment 2"], "↑ ↓");
await input.press("ArrowLeft");
await input.press("ArrowLeft");
await wantFooter("1 of 24+ · GIPHY moment 1", "← on the first item");
same(await selectedTile(), 0, "← on the first item");

// 4. Mouse: a click and a double-click on the media do nothing; the Esc Back button closes.
await box.click();
await box.dblclick();
await page.waitForTimeout(300);
same(await footerText(), "1 of 24+ · GIPHY moment 1", "click on the media");
await page.getByRole("button", { name: "Close Preview (Esc)" }).click();
await shut("Esc Back by mouse");
if (!(await page.evaluate("document.activeElement === document.querySelector('header input[role=combobox]')"))) fail("focus after Esc Back");

// 5. ⌘Y toggles; Esc keeps query, selection and scroll; a second Esc clears the query.
await input.fill("cats");
await until("document.querySelector('#tile-0 img') && document.querySelector('footer .center').textContent.includes('GIPHY moment 1')", "the search");
await page.waitForTimeout(800); // past the debounce
await open();
await input.press("Meta+y");
await shut("⌘Y again");
for (let i = 0; i < 3; i++) await input.press("ArrowDown");
await until("document.querySelector('#grid').scrollTop > 0", "scroll down");
await page.waitForTimeout(100);
const before = [await selectedTile(), await scrollTop()];
await open();
same(await scrollTop(), before[1], "scroll under the preview");
await input.press("Escape");
await shut("Esc");
same([await selectedTile(), await scrollTop()], before, "selection and scroll after Esc");
same(await input.inputValue(), "cats", "query after Esc");
same(await input.getAttribute("aria-activedescendant"), `tile-${before[0]}`, "aria-activedescendant after Esc");
await input.press("Escape");
same(await input.inputValue(), "", "second Esc");
await tile0();

// 6. Stepping into the last rows loads the next page: + stays, the total grows, the item stays.
await open();
let at = 1;
while (at < 24 && /of 24\+/.test(await footerText())) {
  await input.press("ArrowRight");
  at++;
}
await until("/ of 48\\+ /.test(document.querySelector('footer .center').textContent)", "the second page did not load");
await wantFooter(`${at} of 48+ · GIPHY moment ${at}`, "item after the page landed");
await shows(`giphy-${at}.gif`);
// …to the last page: no +, and → stops at the end.
while (at < 48) {
  await input.press("ArrowRight");
  at++;
}
await until("/ of 60 /.test(document.querySelector('footer .center').textContent)", "the last page did not load");
while (at < 60) {
  await input.press("ArrowRight");
  at++;
}
await wantFooter("60 of 60 · GIPHY moment 60");
await input.press("ArrowRight");
same(await footerText(), "60 of 60 · GIPHY moment 60", "→ on the last item");
await input.press("Escape");
await shut("Esc on the last page");

// 7. A failed next page: the last loaded item shows the paging note instead of the position.
await input.fill("pageboom");
await until("document.querySelector('footer .center').textContent.includes('GIPHY moment 1')", "pageboom search");
await page.waitForTimeout(800);
await open();
for (let i = 1; i < 23; i++) await input.press("ArrowRight");
await wantFooter("23 of 24+ · GIPHY moment 23", "the item before the last with a failed page");
await page.waitForTimeout(500); // the second page has failed by now
await input.press("ArrowRight");
await wantFooter("Couldn't load more.", "paging note on the last loaded item");
await input.press("ArrowLeft");
await wantFooter("23 of 24+ · GIPHY moment 23");
await input.press("Escape");
await shut("Esc after pageboom");

// 8. Nothing selected, nothing opens: empty result, skeleton, a selected chip.
await input.press("Escape");
await tile0();
await input.fill("empty");
await page.locator("section.content", { hasText: "No GIFs found" }).waitFor({ timeout: 8000 });
await input.press("Meta+y");
await closed("⌘Y on an empty result");
await input.fill("slow cats");
await page.locator(".skeleton").waitFor({ timeout: 3000 });
await input.press("Meta+y");
await closed("⌘Y during the skeleton");
await input.fill("");
await tile0();
await closed("after the skeleton");
await page.locator("[aria-label='Recent searches'] [role=option]").first().waitFor({ timeout: 5000 });
await input.press("ArrowUp");
await until("document.querySelector('input[role=combobox]').getAttribute('aria-activedescendant') === 'chip-0'", "chip selection");
await input.press("Meta+y");
await closed("⌘Y on a chip");


// ---- Part 2: the actions act on the item shown, and every other key leaves the preview cleanly. ----
// $Call.ByID numbers from frontend/bindings.
const ID = { copy: 1012912345, paste: 1552752055, copyText: 1904424890, download: 2459290364, openPage: 393537743, setFavorite: 729267301 };
// Records every bound call and counts those unanswered; uat.hold keeps one method's answer back; uat.title renames the first result.
await page.evaluate(`(() => {
  const real = window.fetch.bind(window);
  const uat = (window.uat = { calls: [], pending: 0, hold: 0, release: null, title: "" });
  window.fetch = async (url, init) => {
    const call = String(url).includes("/wails/runtime") ? JSON.parse(init.body).args : null;
    if (call) uat.calls.push({ m: call.methodID, id: call.args?.[0]?.id });
    if (call && call.methodID === uat.hold) await new Promise((r) => (uat.release = r));
    uat.pending++;
    const res = await real(url, init).finally(() => uat.pending--);
    if (!uat.title || call?.args?.[1] !== "longtitle") return res;
    const body = await res.json();
    body.items[0].title = uat.title;
    return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
  };
})()`);
const dialog = page.locator("[role=dialog][aria-label=Actions]");
const filter = page.locator("[role=dialog][aria-label=Actions] input[role=combobox]");
const panelShow = () => page.evaluate("window._wails.dispatchWailsEvent({ name: 'panel:show', data: null })");
const setHidden = (hidden) =>
  page.evaluate(`Object.defineProperty(document, 'hidden', { configurable: true, get: () => ${hidden} }); document.dispatchEvent(new Event('visibilitychange'))`);
const menuRows = async () =>
  (await page.locator("[role=dialog][aria-label=Actions] [role=option]").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
// The call Go received for one key, with the ID it was about.
const sends = async (key, method, id, what) => {
  await page.evaluate("void (window.uat.calls.length = 0)");
  await input.press(key);
  await until(`window.uat.calls.some((c) => c.m === ${method})`, `${what}: no call`);
  same(await page.evaluate(`window.uat.calls.find((c) => c.m === ${method}).id`), id, what + " item");
  await page.waitForTimeout(150); // one action at a time: let it finish
};
const title = async () => (await footerText()).replace(/^\d+ of \d+\+? · /, "");
const pos = (n, of, name) => wantFooter(`${n} of ${of} · ${name}`);
const provider = async (key, placeholder) => {
  await page.keyboard.press(key);
  await until(`document.querySelector('input[role=combobox]').placeholder === ${JSON.stringify(placeholder)}`, placeholder);
  // ⌘5 and ⌘6 read the library again and select its first item when the answer lands.
  await until("window.uat.pending === 0", placeholder + ": calls still out");
};
// A first page still in flight would replace the results, and with them close the preview.
const settled = async () => {
  await until("!document.querySelector('header .busy')", "the search did not land");
  await tile0();
};
// The grid with an empty box and tile 0 selected: a tab switch resets the selection.
const freshPage = async (slot = "Meta+1", placeholder = "Search GIPHY") => {
  await panelShow();
  await provider("Meta+4", "Search The Finer Gifs Club");
  await input.fill("");
  await provider(slot, placeholder);
  await input.fill("");
  await settled();
};
await input.press("Escape"); // leaves the chip selection behind
await freshPage();

// 9. The menu row: above Show Details, it opens the preview; in the preview it is left out.
await input.press("Meta+k");
await dialog.waitFor({ timeout: 2000 });
let rows = await menuRows();
same(rows.slice(-2), ["Preview ⌘Y", "Show Details ⌘I"], "menu rows in the grid");
same(await page.locator("#action-preview").getAttribute("aria-keyshortcuts"), "Meta+Y", "Preview keys");
await page.locator("#action-preview").click();
await region.waitFor({ timeout: 2000 }).catch(() => fail("the Preview row did not open the preview"));
await input.press("Meta+k");
await dialog.waitFor({ timeout: 2000 });
rows = await menuRows();
if (rows.some((r) => r.startsWith("Preview")) || !rows.includes("Show Details ⌘I")) fail("menu in the preview " + rows.join(","));
let d = await rect(dialog);
if (Math.abs(d[0] + d[2] - 704) > 1 || Math.abs(d[1] - 100) > 1) fail("menu in the preview at " + JSON.stringify(d));
if (!(await page.evaluate(`(() => { const r = document.querySelector('[role=dialog]').getBoundingClientRect();
    return !!document.elementFromPoint(r.x + 20, r.y + 20).closest('[role=dialog]') })()`))) fail("the menu is under the preview");
await filter.press("Escape");
await dialog.waitFor({ state: "detached", timeout: 2000 });
if (!(await region.count())) fail("Esc in the menu closed the preview too");
await box.click({ button: "right" });
await dialog.waitFor({ timeout: 2000 }).catch(() => fail("right-click on the media opened no menu"));
await filter.press("Meta+y");
await dialog.waitFor({ state: "detached", timeout: 2000 });
await shut("⌘Y with the menu open");

// 10. On the second item every action sends that item, not the one the preview opened on.
await open();
await input.press("ArrowRight");
await shows("giphy-2.gif");
await page.evaluate(`window.uat.hold = ${ID.copy}`);
await input.press("Enter");
await page.locator("[aria-label=Preview] .overlay [aria-label=Loading]").waitFor({ timeout: 2000 }).catch(() => fail("no busy overlay over the media box"));
same(await rect(page.locator("[aria-label=Preview] .overlay")), [8, 8, 704, 432], "overlay");
same(await page.evaluate("window.uat.calls.filter((c) => c.m === " + ID.copy + ").map((c) => c.id)"), ["giphy-2"], "↵ item");
await page.evaluate("window.uat.hold = 0; window.uat.release()");
await page.locator("[aria-label=Preview] .overlay").waitFor({ state: "detached", timeout: 2000 });
await sends("Meta+Shift+C", ID.copyText, "giphy-2", "⌘⇧C");
await sends("Meta+Shift+M", ID.copyText, "giphy-2", "⌘⇧M");
await sends("Meta+s", ID.download, "giphy-2", "⌘S");
await sends("Meta+o", ID.openPage, "giphy-2", "⌘O");
await sends("Meta+Shift+F", ID.setFavorite, "giphy-2", "⌘⇧F");
await page.locator("[aria-label=Preview] .fav").waitFor({ timeout: 2000 }).catch(() => fail("no star after ⌘⇧F"));
let r = await rect(page.locator("[aria-label=Preview] .fav"));
same([r[0] + r[2], r[1]], [712 - 4, 8 + 4], "star corner");
if (!(await region.count())) fail("download or favorite closed the preview");
await sends("Meta+Enter", ID.paste, "giphy-2", "⌘↵");

// 11. A new result set closes it (the search lands after ⌘Y).
await freshPage();
await input.pressSequentially("cats", { delay: 20 });
await input.press("Meta+y");
await region.waitFor({ timeout: 300 }).catch(() => fail("⌘Y before the debounce did not open"));
await shut("the new result set");
await tile0();

// 12. Every edit of the query closes it, and still edits.
const edit = async (what, act, want) => {
  await input.fill("cats");
  await page.waitForTimeout(800);
  await tile0();
  await input.press("End");
  await open();
  await act();
  await closed(what + " (at once, not when the search lands)");
  same(await input.inputValue(), want, what + ": the text");
};
await edit("a letter", () => input.press("x"), "catsx");
await edit("a space", () => input.press("Space"), "cats ");
await edit("Backspace", () => input.press("Backspace"), "cat");
await edit("⌘⌫", () => input.press("Meta+Backspace"), "");
await edit("a paste", () => input.evaluate((el) => {
  el.value += " dog";
  el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromPaste" }));
}), "cats dog");
await edit("a composition update", () => input.evaluate((el) => {
  el.value += "に";
  el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertCompositionText", isComposing: true }));
}), "catsに");
// ⌘Z with no Undo toast is plain text undo.
await input.fill("cats");
await input.press("End");
await input.press("x");
await page.waitForTimeout(800);
await tile0();
await open();
await input.press("Meta+z");
await shut("native undo");
same(await input.inputValue(), "cats", "native undo: the text");
await input.fill("");
await settled();
await open();
await input.press("Meta+Backspace");
await page.waitForTimeout(300);
if (!(await region.count())) fail("⌘⌫ in an empty box closed the preview");

// 13. ⌘1–⌘6, ⌘, and a hidden panel close it; it never comes back by itself.
await input.press("Meta+2");
await shut("⌘2");
for (const [key, what] of [["Meta+1", "⌘1 on the open tab"], ["Meta+5", "⌘5"], ["Meta+,", "⌘,"]]) {
  await freshPage();
  await open();
  await input.press(key);
  await shut(what);
}
await freshPage();
await open();
await setHidden(false);
await page.waitForTimeout(200);
if (!(await region.count())) fail("a visibility change to visible closed the preview");
await setHidden(true);
await shut("a hidden panel");
await setHidden(false);
await panelShow();
await page.waitForTimeout(200);
await closed("after the panel came back");
if (!(await page.locator("#tile-0").isVisible())) fail("no grid after the panel came back");
await open();
await panelShow();
await shut("panel:show");

// 14. ⌘I shows Details for the same item, ⌘Y the preview again, one Esc the grid.
await open();
await input.press("ArrowRight");
await input.press("Meta+i");
await page.locator("#details h2", { hasText: "GIPHY moment 2" }).waitFor({ timeout: 2000 });
await closed("⌘I from the preview");
await input.press("Meta+y");
await region.waitFor({ timeout: 2000 }).catch(() => fail("⌘Y from Details did not open the preview"));
if (await page.locator("#details").count()) fail("Details stayed under the preview");
await shows("giphy-2.gif");
await input.press("Escape");
await shut("Esc after Details");
if (await page.locator("#details").count()) fail("Esc went back to Details");
same(await selectedTile(), 1, "selection after ⌘I and ⌘Y");

// 15. Klipy: the Ad badge at the top left.
await saveKey("Meta+3");
await open();
await input.press("ArrowRight");
await until("document.querySelector('[aria-label=Preview] .badge')?.textContent === 'Ad'", "no Ad badge");
r = await rect(page.locator("[aria-label=Preview] .badge"));
same([r[0], r[1]], [12, 12], "Ad badge corner");
same(await media.last().getAttribute("alt"), "Klipy moment 2, ad", "Klipy alt");
await shows("klipy-2-hd.gif");
await input.press("Meta+Shift+F"); // a Klipy favorite, for the sections below
await page.locator("[aria-label=Preview] .fav").waitFor({ timeout: 2000 });
await input.press("Escape");

// 16. Favorites: position through the sections; removing shows the next, else the previous, else closes.
await freshPage();
await input.press("ArrowRight");
await input.press("ArrowRight");
await input.press("Meta+Shift+F"); // Favorites: GIPHY 3, GIPHY 2, then Klipy 2
await page.locator("#tile-2 .fav").waitFor({ timeout: 2000 });
await provider("Meta+5", "Search Favorites");
await page.locator("#tile-2").waitFor({ timeout: 5000 });
await open();
await pos(1, 3, "GIPHY moment 3");
await input.press("ArrowRight");
await input.press("ArrowRight");
await pos(3, 3, "Klipy moment 2"); // the first Klipy entry after two GIPHY entries
if (await page.locator("[aria-label=Preview] .fav").count()) fail("a star on Favorites");
await input.press("ArrowLeft");
await pos(2, 3, "GIPHY moment 2");
await input.press("Meta+Shift+F"); // the middle one: the next shows
await until("document.querySelector('[aria-label=Preview] img')?.getAttribute('src').includes('klipy-2')", "unfavorite did not show the next");
await input.press("Meta+Shift+F"); // the last one: the previous
await shows("giphy-3.gif", "unfavorite on the last one");
await input.press("ArrowRight");
await input.press("ArrowLeft"); // clears the toast
await pos(1, 1, "GIPHY moment 3");
await input.press("ArrowRight");
await input.press("ArrowLeft");
await pos(1, 1, "GIPHY moment 3");
await input.press("Meta+Shift+F"); // the only one: it closes
await shut("unfavorite on the only one");
await input.press("Meta+z");
await page.locator("#tile-0").waitFor({ timeout: 5000 });
await closed("after Undo");

// 17. Recents: ⌘⌫ removes the item shown; ⌘Z brings it back.
await freshPage();
for (let i = 1; i <= 3; i++) {
  await input.press("Enter"); // newest first: 3, 2, 1
  await page.waitForTimeout(300);
  await input.press("ArrowRight");
}
await provider("Meta+6", "Search Recents");
await until("document.querySelectorAll('.tile').length >= 3", "Recents");
const names = await page.locator(".tile").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label").split(",")[0]));
const n = names.length;
await open();
await pos(1, n, names[0]);
await input.press("Meta+Backspace");
await until("document.querySelector('footer .center').textContent.includes('Removed from Recents')", "no Undo toast");
await until(`document.querySelectorAll('.tile').length === ${n - 1}`, "⌘⌫ removed nothing");
if (!(await region.count())) fail("⌘⌫ closed the preview");
same(await media.last().getAttribute("alt"), names[1], "after ⌘⌫ the next shows");
if ((await page.locator("footer .hints").innerText()).includes("Remove")) fail("a Remove hint in the preview");
await input.press("Meta+z");
await until(`document.querySelectorAll('.tile').length === ${n}`, "⌘Z did not restore");
same(await media.last().getAttribute("alt"), names[0], "⌘Z shows the restored item");
await input.press("ArrowRight");
await input.press("ArrowLeft"); // clears nothing that matters
// With filter text: the caret at the start removes and keeps the text; elsewhere the text is edited.
await input.press("Escape");
await input.fill("moment");
await input.evaluate((el) => el.setSelectionRange(0, 0));
await open();
await input.press("Meta+Backspace");
await until(`document.querySelectorAll('.tile').length === ${n - 1}`, "⌘⌫ at the caret start removed nothing");
if (!(await region.count())) fail("⌘⌫ at the caret start closed the preview");
same(await input.inputValue(), "moment", "⌘⌫ at the caret start: the text");
same(await media.last().getAttribute("alt"), names[1], "⌘⌫ at the caret start: the next shows");
await input.press("Escape");
await shut("Esc on Recents");
for (const [what, prepare] of [
  ["the caret at the end", () => input.press("End")],
  ["the text selected", () => input.evaluate((el) => el.select())],
]) {
  await input.fill("moment");
  await prepare();
  await open();
  await input.press("Meta+Backspace");
  await shut("⌘⌫ with " + what);
  same(await input.inputValue(), "", what + ": the text");
  await page.waitForTimeout(300);
  same(await page.locator(".tile").count(), n - 1, what + ": nothing removed");
}

// 18. A Clip: a silent looping video with a poster, released when it leaves the page.
await freshPage("Meta+2", "Search GIPHY Clips");
await open();
const video = page.locator("[aria-label=Preview] video");
await video.waitFor({ timeout: 3000 });
same(
  await video.evaluate((v) => [v.muted, v.autoplay, v.loop, v.playsInline, v.controls, v.getAttribute("src").split("/").pop(), v.poster.split("/").pop(), v.getAttribute("aria-label")]),
  [true, true, true, true, false, "clip-1-720p.mp4", "clip-1-200w.gif", "GIPHY clip 1, MP4"],
  "clip video",
);
same(await page.locator("[aria-label=Preview] .badge").textContent(), "MP4", "MP4 badge");
r = await rect(page.locator("[aria-label=Preview] .badge"));
same([r[0], r[1]], [12, 12], "MP4 badge corner");
// A clip made in the page stands in for the video, so this does not depend on the fixture's codec.
const playReal = () =>
  page.evaluate(`(async () => {
    const v = (window.uat.video = document.querySelector('[aria-label=Preview] video'));
    const c = document.createElement('canvas');
    c.width = c.height = 16;
    const g = c.getContext('2d');
    const rec = new MediaRecorder(c.captureStream(30), { mimeType: 'video/webm' });
    const chunks = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    const done = new Promise((r) => (rec.onstop = r));
    rec.start();
    for (let i = 0; i < 12; i++) {
      g.fillStyle = i % 2 ? 'red' : 'blue';
      g.fillRect(0, 0, 16, 16);
      await new Promise((r) => setTimeout(r, 40));
    }
    rec.stop();
    await done;
    v.src = URL.createObjectURL(new Blob(chunks, { type: 'video/webm' }));
    await v.play();
  })()`);
const released = async (what) => {
  await page.waitForTimeout(100);
  same(await page.evaluate("[window.uat.video.paused, window.uat.video.isConnected, window.uat.video.hasAttribute('src')]"), [true, false, false], what);
};
for (const [what, leave] of [
  ["Esc", () => input.press("Escape")],
  ["→", () => input.press("ArrowRight")],
  ["a hidden panel", () => setHidden(true)],
]) {
  await setHidden(false);
  if (!(await region.count())) await open();
  await video.waitFor({ timeout: 3000 });
  await playReal();
  same(await page.evaluate("window.uat.video.paused"), false, "the test clip plays");
  await leave();
  await released("the video after " + what);
}
await setHidden(false);
await shut("a hidden panel on a Clip");
same(await page.locator("video").count(), 0, "videos left in the page");

// 19. Wide, tall and tiny GIFs stay inside the box, undistorted, with the footer; a long title is cut at its end.
await provider("Meta+4", "Search The Finer Gifs Club");
for (const [word, size, shot] of [["widemedia", [48, 32], "wide"], ["tallmedia", [32, 48], "tall"], ["dwight", [32, 32], "tiny"]]) {
  await input.fill(word);
  await until(`(document.querySelector('#tile-0 img')?.getAttribute('src') ?? '').includes('/media/${shot === "tiny" ? "office" : shot}-1')`, word);
  await page.waitForTimeout(700);
  await open();
  await until("document.querySelector('[aria-label=Preview] img')?.naturalWidth > 0", word + " did not load");
  same(await media.count(), 1, word + ": one URL, one image");
  same(await media.evaluate((e) => [e.naturalWidth, e.naturalHeight]), size, word + " source");
  same(await rect(media), [8, 8, 704, 432], word + ": the image box is the media box");
  same(await media.evaluate((e) => getComputedStyle(e).objectFit), "contain", word + " fit");
  same(await page.evaluate("[document.documentElement.scrollWidth, document.documentElement.scrollHeight]"), [720, 480], word + ": page scrollbars");
  same(await rect(page.locator("footer")), [0, 448, 720, 32], word + ": footer");
  await saveScreenshot(await page.screenshot(), `gifsmith-23-preview-${shot}.png`);
  await input.press("Escape");
  await shut("Esc after " + word);
}
await provider("Meta+1", "Search GIPHY");
await page.evaluate("window.uat.title = 'A very long title '.repeat(20).trim()");
await input.fill("longtitle");
await until("document.querySelector('footer .center').textContent.includes('A very long title')", "long title search");
await open();
if (!(await footerText()).startsWith("1 of 24+ · A very long title")) fail("long title: " + (await footerText()));
same(
  await page.locator("footer .msg").evaluate((e) => [e.scrollWidth > e.clientWidth, getComputedStyle(e).textOverflow]),
  [true, "ellipsis"],
  "long title is cut at its end",
);
same(await rect(page.locator("footer")), [0, 448, 720, 32], "long title: footer");

if (errors.length) fail("page error: " + errors[0]);
console.log("UAT OK");
