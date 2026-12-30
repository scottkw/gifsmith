// dev-browser UAT (QuickJS sandbox, Playwright Page API). Run via:
//   bash scripts/smoke-browser-loop.sh --uat scripts/uat/23-suggestions.js
// Headless only, fixture keys only. Past searches as chips while typing (SRCH-10) and Tab running
// the first one (SRCH-11), what the row shows, and when a chip selection ends. Searches are seeded through the binding and read again with panel:show;
// bound calls are counted (and Load held) by a fetch wrapper inside the page.
const page = await browser.newPage();
const fail = (msg) => {
  throw new Error("UAT FAIL: " + msg);
};
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));

// $Call.ByID numbers from frontend/bindings.
const SEARCH = 3209641698;
const LOAD = 833687807; // LibraryService.Load

await page.setViewportSize({ width: 720, height: 480 });
await page.goto("http://127.0.0.1:9245/");
await page.locator("section.content[aria-busy=false]").waitFor({ timeout: 10000 });
await page.evaluate(`(() => {
  const real = window.fetch.bind(window);
  const uat = (window.uat = { searches: [], hold: 0, held: [] }); // hold: the methodID whose calls wait
  window.fetch = async (url, init) => {
    const call = String(url).includes("/wails/runtime") ? JSON.parse(init.body).args : null;
    if (call?.methodID === ${SEARCH}) uat.searches.push({ p: call.args[0], q: call.args[1], t: performance.now() });
    if (call && call.methodID === uat.hold) await new Promise((r) => uat.held.push(r));
    return real(url, init);
  };
})()`);

const input = page.locator("header input[role=combobox]");
const row = page.locator("[role=listbox][aria-label='Recent searches']");
const chips = row.locator("[role=option]");
const names = () => chips.evaluateAll((els) => els.map((el) => el.title));
const active = () => input.getAttribute("aria-activedescendant");
const searches = () => page.evaluate("window.uat.searches");
const reset = () => page.evaluate("void (window.uat.searches.length = 0)");
const same = (got, want, what) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${what}: ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const wantChips = async (want, what) => {
  await page
    .waitForFunction(
      `JSON.stringify([...document.querySelectorAll('[aria-label="Recent searches"] [role=option]')].map((e) => e.title)) === ${JSON.stringify(JSON.stringify(want))}`,
      null,
      { timeout: 5000 },
    )
    .catch(async () => same(await names(), want, what));
};
const tile0 = () => page.locator("#tile-0[aria-selected=true] img").waitFor({ timeout: 10000 });
const panelShow = () => page.evaluate("window._wails.dispatchWailsEvent({ name: 'panel:show', data: null })");
const save = (p, q) =>
  page.evaluate(
    `import('/bindings/gifsmith/internal/services/index.ts').then((m) => m.LibraryService.SaveSearch(${JSON.stringify(p)}, ${JSON.stringify(q)}))`,
  );
const clear = async () => {
  if (await input.inputValue()) await input.press("Escape");
  if (await input.inputValue()) fail("Esc did not clear the query");
};
// Types q over an empty box and waits past the debounce, so its own search has landed.
const typed = async (q) => {
  await clear();
  await input.pressSequentially(q, { delay: 30 });
  await page.waitForTimeout(800);
};
const focused = async (what) => {
  if (!(await page.evaluate("document.activeElement?.getAttribute('role') === 'combobox'"))) fail(what + ": the input lost focus");
};
const provider = async (key, placeholder) => {
  await clear();
  await page.keyboard.press(key);
  await page.waitForFunction(`document.querySelector('input[role=combobox]').placeholder === ${JSON.stringify(placeholder)}`, null, {
    timeout: 5000,
  });
};
const saveKey = async () => {
  await page.locator(".card input").fill("uat-key-123");
  await page.locator(".card input").press("Enter");
  await tile0();
};

await saveKey();
// The Clips check spends a GIPHY request in the background: let it end before counting.
await page.waitForFunction(
  `import('/bindings/gifsmith/internal/services/index.ts').then((m) => m.GifService.Providers()).then((l) => l.some((p) => p.clips === 'enabled'))`,
  null,
  { timeout: 8000 },
);

// 1. What typing "cat" costs with no saved searches: the Search calls, and the requests Go counted.
const spent = () =>
  page.evaluate(`import('/bindings/gifsmith/internal/services/index.ts').then((m) => m.SettingsService.RequestsLeft()).then((l) => 100 - l.giphy)`);
const cost = async (q) => {
  await clear();
  await page.waitForTimeout(800); // an emptied box may fetch trending: not part of the cost
  await reset();
  const before = await spent();
  await input.pressSequentially(q, { delay: 30 });
  await page.waitForTimeout(800);
  return (await spent()) - before;
};
const spentWithout = await cost("cat");
const without = (await searches()).length;
if (await row.count()) fail("chip row with no saved searches");
await clear();
if (await row.count()) fail("a search was saved by the measurement");

await save("giphy", "cat typing");
await save("giphy", "cats");
await panelShow();
await wantChips(["cats", "cat typing"], "empty box");

const spentWith = await cost("cat");
const withSaved = (await searches()).length;
await wantChips(["cats", "cat typing"], "typed cat");
if (withSaved !== without || without !== 1) fail(`Search calls for "cat": ${withSaved} with saved searches, ${without} without`);
same([spentWithout, spentWith], [1, 1], 'requests left used up by typing "cat", without and with saved searches');

// 2. Tab runs the first chip: one search, at once, focus stays.
await clear();
await input.pressSequentially("ca", { delay: 30 });
await wantChips(["cats", "cat typing"], "typed ca");
await reset();
const t0 = await page.evaluate("performance.now()");
await input.press("Tab");
if ((await input.inputValue()) !== "cats") fail("after Tab the box holds " + (await input.inputValue()));
await focused("Tab");
await tile0();
await page.waitForTimeout(800);
let log = await searches();
same(log.map((s) => `${s.p}:${s.q}`), ["giphy:cats"], "Search calls after Tab");
if (log[0].t - t0 >= 200) fail(`Tab's search started after ${Math.round(log[0].t - t0)} ms`);

// 3. A held Tab does not walk through the suggestions.
await save("giphy", "cats dancing");
await save("giphy", "cats");
await clear();
await panelShow();
await wantChips(["cats", "cats dancing", "cat typing"], "before the held Tab");
await input.pressSequentially("ca", { delay: 30 });
await reset();
await page.keyboard.down("Tab");
await wantChips(["cats dancing"], "after the first Tab");
await page.keyboard.down("Tab"); // repeat
await page.keyboard.down("Tab");
await page.keyboard.up("Tab");
await page.waitForTimeout(800);
if ((await input.inputValue()) !== "cats") fail("a held Tab walked on to " + (await input.inputValue()));
same((await searches()).map((s) => s.q), ["cats"], "Search calls for a held Tab");

// 4. ↵ acts on the GIF while chips show.
await typed("ca");
await wantChips(["cats", "cats dancing", "cat typing"], "before ↵");
await tile0();
if ((await active()) !== "tile-0") fail("selection with chips showing: " + (await active()));
await input.press("Enter");
await page.locator("footer .center.success", { hasText: "Copied" }).waitFor({ timeout: 10000 });
if ((await input.inputValue()) !== "ca") fail("↵ ran a chip: " + (await input.inputValue()));

// 5. Tab does nothing: Shift, an empty box, no match, Details open.
const inert = async (what, key, q) => {
  await reset();
  await input.press(key);
  await page.waitForTimeout(700);
  same(await searches(), [], what + " searched");
  if ((await input.inputValue()) !== q) fail(`${what} changed the box to ${await input.inputValue()}`);
  await focused(what);
};
await inert("Shift+Tab", "Shift+Tab", "ca");
await clear();
await page.waitForTimeout(500);
await inert("Tab with an empty box", "Tab", "");
await typed("zzz");
if (await row.count()) fail("chips for zzz: " + JSON.stringify(await names()));
await inert("Tab with no match", "Tab", "zzz");
await typed("ca");
await tile0();
await input.press("Meta+i");
await page.locator(".details-layer").waitFor({ timeout: 3000 });
await inert("Tab with Details open", "Tab", "ca");
if (!(await page.locator(".details-layer").count())) fail("Tab closed Details");
await input.press("Escape");

// 6. Klipy: chips from the first character.
await provider("Meta+3", "Search KLIPY");
await saveKey();
await save("klipy", "cats");
await panelShow();
await wantChips(["cats"], "Klipy empty box");
await input.pressSequentially("c");
await wantChips(["cats"], "Klipy one character");
await reset();
await input.press("Tab");
await tile0();
same((await searches()).map((s) => `${s.p}:${s.q}`), ["klipy:cats"], "Klipy Tab");

// 7. Finer Gifs: chips before its search starts.
await provider("Meta+4", "Search The Finer Gifs Club");
await save("finergifs", "office");
await panelShow();
await wantChips(["office"], "Finer empty box");
await reset();
await input.pressSequentially("o");
await wantChips(["office"], "Finer one character");
await page.waitForTimeout(700);
same(await searches(), [], "Finer searched for one character");
await input.press("Tab");
await tile0();
if ((await input.inputValue()) !== "office") fail("Finer Tab: " + (await input.inputValue()));

// 8. No chips on the library tabs, with text in the box.
await input.fill("of");
await page.keyboard.press("Meta+6");
if (await row.count()) fail("chips on Recents");
await page.keyboard.press("Meta+5");
if (await row.count()) fail("chips on Favorites");

// 9. What matched is bold, and the first chip says Tab runs it without looking selected.
await provider("Meta+1", "Search GIPHY");
// Leaves exactly these saved searches (newest first) on GIPHY and in the page.
const only = async (list) => {
  await clear(); // first: an edit cancels the idle save still pending for the box
  await page.evaluate(`import('/bindings/gifsmith/internal/services/index.ts').then(async ({ LibraryService: l }) => {
    for (const q of (await l.Load()).searches.giphy ?? []) await l.RemoveSearch('giphy', q);
    for (const q of ${JSON.stringify([...list].reverse())}) await l.SaveSearch('giphy', q);
  })`);
  await panelShow();
  await wantChips(list.slice(0, 8), "seeded");
  await tile0();
};
const css = (loc, props) => loc.evaluate((el, ps) => ps.map((p) => getComputedStyle(el)[p]), props);
await only(["cats", "cat typing"]);
await page.mouse.move(0, 0);
const hinted = () => chips.evaluateAll((els) => els.map((el) => [el.getAttribute("aria-keyshortcuts"), el.innerText.includes("⇥")]));
same(await hinted(), [[null, false], [null, false]], "Tab hint with an empty box");
await input.pressSequentially("CA", { delay: 30 });
await wantChips(["cats", "cat typing"], "typed CA");
same(await hinted(), [["Tab", true], [null, false]], "Tab hint with text");
const first = chips.first();
same(await first.locator("b").innerText(), "ca", "bold part");
const [textColor] = await css(input, ["color"]);
const [secondary] = await css(first, ["color"]);
if (textColor === secondary) fail("--text and --text-secondary resolve to the same colour");
same(await css(first.locator("b"), ["fontWeight", "color", "backgroundColor"]), ["600", textColor, "rgba(0, 0, 0, 0)"], "bold style");
same(await css(first.locator(".label"), ["color"]), [secondary], "rest of the label");
const look = ["outlineStyle", "outlineWidth", "backgroundColor", "color"];
same(await css(first, look), await css(chips.nth(1), look), "the Tab target looks different");
const hint = first.locator(".label + [aria-hidden=true]");
same(await css(hint, ["fontSize", "color"]), ["12px", secondary], "⇥ style");
const gap = (await hint.boundingBox()).x - (await first.locator(".label").boundingBox()).x - (await first.locator(".label").boundingBox()).width;
if (Math.abs(gap - 4) > 0.5) fail("⇥ gap " + gap);
same(await first.getAttribute("aria-label"), "Search again for cats", "accessible name");
await saveScreenshot(await page.screenshot(), "gifsmith-23-suggestions.png");
await tile0();
await input.press("ArrowUp");
same(await active(), "chip-0", "↑ onto a chip");
same(await hinted(), [[null, false], [null, false]], "Tab hint with a chip selected");
same(await css(first, ["outlineStyle", "outlineWidth"]), ["solid", "2px"], "ring");
same(await first.getAttribute("aria-label"), "Search again for cats", "accessible name when selected");

// 10. A chip selection ends on any edit, and ↵ then has a tile to act on.
const select = async () => {
  await tile0();
  await input.press("ArrowUp");
  same(await active(), "chip-0", "↑ onto a chip");
};
const ended = async (what, tile = "tile-0") => {
  await page.waitForTimeout(100);
  same(await active(), tile, what + ": selection");
  same(await row.locator("[aria-selected=true]").count(), 0, what + ": chips still selected");
  same(await page.locator(`#${tile}`).getAttribute("aria-selected"), "true", what + ": tile not selected");
};
const enterCopies = async (what, q) => {
  await input.press("Enter");
  await page.locator("footer .center.success", { hasText: "Copied" }).waitFor({ timeout: 10000 });
  same(await input.inputValue(), q, what + ": ↵ ran a chip");
};
await only(["cats", "cat typing"]);
await input.pressSequentially("ca", { delay: 30 });
await page.waitForTimeout(800);
await select();
await input.press("t");
await ended("a typed character");
await page.waitForTimeout(800);
await select();
await input.press("Backspace");
await ended("Backspace");
await page.waitForTimeout(800);
await select();
await input.evaluate((el) => el.dispatchEvent(new InputEvent("input", { bubbles: true, isComposing: true })));
await ended("a composition update");
await enterCopies("after an edit", "ca");

// A new result set: the reply is held until a chip is selected over the old grid.
await only(["cats", "cat typing"]);
await page.evaluate(`window.uat.hold = ${SEARCH}`);
await input.pressSequentially("cat", { delay: 30 });
await page.waitForFunction("window.uat.held.length === 1", null, { timeout: 5000 });
await select();
await page.evaluate("window.uat.hold = 0; window.uat.held.splice(0).forEach((r) => r())");
await page.locator("header .busy").waitFor({ state: "detached", timeout: 10000 });
await ended("a new result set");

// A click or a right-click on a tile.
await only(["cats", "cat typing"]);
await input.pressSequentially("ca", { delay: 30 });
await page.waitForTimeout(800);
await select();
await page.locator("#tile-2").click();
await ended("a click", "tile-2");
await enterCopies("after a click", "ca");
await input.press("ArrowLeft");
await input.press("ArrowLeft");
await select();
await page.locator("#tile-1").click({ button: "right" });
await page.locator("[role=dialog]").waitFor({ timeout: 3000 });
await ended("a right-click", "tile-1");
await page.keyboard.press("Escape");
await enterCopies("after a right-click", "ca");

// The chosen search moves (the library is read again after ↑), or stays where it was.
const reread = async (move) => {
  await only(["cats", "cat typing"]);
  await page.evaluate(`window.uat.hold = ${LOAD}`);
  if (move) await save("giphy", "dogs");
  await panelShow();
  await page.waitForFunction("window.uat.held.length === 1", null, { timeout: 5000 });
  await select();
  await input.press("ArrowRight");
  await page.evaluate("window.uat.hold = 0; window.uat.held.splice(0).forEach((r) => r())");
};
await reread(false);
await page.waitForTimeout(300);
same(await active(), "chip-1", "an unchanged library ended the selection");
await reread(true);
await wantChips(["dogs", "cats", "cat typing"], "after the reread");
await ended("a moved search");

// 11. ⌘⌫ on a filtered row keeps to the chips that are shown.
await only(["dogs", "cats", "cat typing"]);
await input.pressSequentially("ca", { delay: 30 });
await page.waitForTimeout(800);
await select();
await input.press("ArrowRight");
await input.press("Meta+Backspace");
await wantChips(["cats"], "after ⌘⌫");
same(await active(), "chip-0", "selection after ⌘⌫ on the last shown chip");
await input.press("Meta+Backspace");
await row.waitFor({ state: "detached", timeout: 5000 });
await ended("⌘⌫ on the only chip");

// 12. Eight long searches: sideways scroll, back to the start when the box changes.
const long = Array.from({ length: 8 }, (_, i) => `long search number ${i} ${"wide ".repeat(8)}end`);
await only(long);
await input.pressSequentially("lon", { delay: 30 });
await wantChips(long, "long searches");
const scroll = () => row.evaluate((el) => [el.scrollLeft, el.scrollWidth > el.clientWidth]);
await row.evaluate((el) => void (el.scrollLeft = 100000));
const [end, overflows] = await scroll();
if (!overflows || !end) fail("the row does not scroll sideways");
await input.press("g");
await page.waitForTimeout(100);
await wantChips(long, "long searches after g");
same((await scroll())[0], 0, "scrollLeft after a change");
const label = first.locator(".label");
same(await label.evaluate((el) => [el.clientWidth <= 160, el.scrollWidth > el.clientWidth]), [true, true], "ellipsis");
same([await first.getAttribute("title"), await first.getAttribute("aria-label")], [long[0], "Search again for " + long[0]], "full text");

// 13. The row is there only while something matches.
await only(["cats"]);
const layout = [];
for (const c of ["c", "a", "t", "x", "y"]) {
  await input.press(c);
  await page.waitForTimeout(100);
  layout.push([await row.count(), Math.round((await page.locator(".view").boundingBox()).height)]);
}
same(layout, [[1, 332], [1, 332], [1, 332], [0, 364], [0, 364]], "row and .view height while typing catxy");

if (errors.length) fail("page error: " + errors[0]);
console.log("UAT OK");
