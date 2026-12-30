// dev-browser UAT (QuickJS sandbox, Playwright Page API). Run via:
//   bash scripts/smoke-browser-loop.sh --uat scripts/uat/23-suggestions.js
// Headless only, fixture keys only. Past searches as chips while typing (SRCH-10) and Tab running
// the first one (SRCH-11). Searches are seeded through the binding and read again with panel:show;
// bound calls are counted (and Load held) by a fetch wrapper inside the page.
const page = await browser.newPage();
const fail = (msg) => {
  throw new Error("UAT FAIL: " + msg);
};
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));

// $Call.ByID numbers from frontend/bindings.
const SEARCH = 3209641698;

await page.setViewportSize({ width: 720, height: 480 });
await page.goto("http://127.0.0.1:9245/");
await page.locator("section.content[aria-busy=false]").waitFor({ timeout: 10000 });
await page.evaluate(`(() => {
  const real = window.fetch.bind(window);
  const uat = (window.uat = { searches: [] });
  window.fetch = async (url, init) => {
    const call = String(url).includes("/wails/runtime") ? JSON.parse(init.body).args : null;
    if (call?.methodID === ${SEARCH}) uat.searches.push({ p: call.args[0], q: call.args[1], t: performance.now() });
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

// 1. What typing "cat" costs with no saved searches.
await reset();
await typed("cat");
const without = (await searches()).length;
if (await row.count()) fail("chip row with no saved searches");
await clear();
if (await row.count()) fail("a search was saved by the measurement");

await save("giphy", "cat typing");
await save("giphy", "cats");
await panelShow();
await wantChips(["cats", "cat typing"], "empty box");

await reset();
await typed("cat");
const withSaved = (await searches()).length;
await wantChips(["cats", "cat typing"], "typed cat");
if (withSaved !== without || without !== 1) fail(`Search calls for "cat": ${withSaved} with saved searches, ${without} without`);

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

if (errors.length) fail("page error: " + errors[0]);
console.log("UAT OK");
