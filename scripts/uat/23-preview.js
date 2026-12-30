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

if (errors.length) fail("page error: " + errors[0]);
console.log("UAT OK");
