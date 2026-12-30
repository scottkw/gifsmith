// dev-browser UAT (QuickJS sandbox, Playwright Page API). Run via:
//   bash scripts/smoke-browser-loop.sh --uat scripts/uat/12-library.js
// Headless only, fixture keys only. The server build keeps its library files in bin/uat-config
// (wiped by the smoke script each run), never the user's Application Support folder.
// Copies land in Recents (⌘6), grouped by provider in slot order, newest first. GIPHY entries load
// from GIPHY when shown and are held for 10 minutes, so they still work while GIPHY is rate-limited;
// a reloaded panel says so in their place, and the other providers' entries still copy. ⌘⇧F favorites (⌘5),
// ⌘⌫ removes with a 5 s Undo (⌘Z), Clear Recents undoes as a whole, and ⌘⌫ / ⌘Z stay native
// text editing on a provider tab and in a filter being typed.
const page = await browser.newPage();
const fail = (msg) => {
  throw new Error("UAT FAIL: " + msg);
};
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));

await page.setViewportSize({ width: 720, height: 480 });
await page.goto("http://127.0.0.1:9245/");
await page.locator("section.content[aria-busy=false]").waitFor({ timeout: 10000 });
const input = page.locator("header input[role=combobox]");
const center = page.locator("footer .center");
const placeholder = (want) =>
  page.waitForFunction(`document.querySelector('input[role=combobox]').placeholder === ${JSON.stringify(want)}`, null, {
    timeout: 5000,
  });
const headers = () => page.locator(".header").allInnerTexts();
const label = (i) => page.locator(`#tile-${i}`).getAttribute("aria-label");
const COPIED = "Copied — press ⌘V to paste";
// Enter on the selected tile; waits for the copy toast, then clears it with a fresh status.
const copySelected = async () => {
  await input.press("Enter");
  await page.locator("footer .center.success", { hasText: COPIED }).waitFor({ timeout: 10000 });
};
const recents = async () => {
  await page.keyboard.press("Meta+6");
  await placeholder("Search Recents");
};

const content = page.locator("section.content");
const undoToast = (text) => page.locator("footer .center", { hasText: text }).locator("button", { hasText: "Undo" });

// 0. Empty Favorites: state message, no attribution, a star on the pill.
await page.keyboard.press("Meta+5");
await placeholder("Search Favorites");
await content.filter({ hasText: "No favorites yet" }).waitFor({ timeout: 5000 });
const emptyBody = "Press ⌘⇧F on any GIF to save it here. GIPHY and Clips favorites are loaded from GIPHY when you view them.";
if (!(await content.innerText()).includes(emptyBody)) fail("Favorites empty body: " + (await content.innerText()));
if ((await page.locator("footer .attribution").innerText()).trim() || (await page.locator("footer .attribution img").count()))
  fail("attribution shown with no items");
if (!(await page.locator("[role=tab]", { hasText: "Favorites" }).locator("svg[aria-hidden=true]").count())) fail("no star on Favorites");
await page.keyboard.press("Meta+6");
await content.filter({ hasText: "No recent GIFs" }).waitFor({ timeout: 5000 });

// 1. Copy a Finer Gifs result, then ⌘6.
await page.keyboard.press("Meta+4");
await placeholder("Search The Finer Gifs Club");
await input.fill("dwight");
await page.locator("#tile-0[aria-selected=true] img").waitFor({ timeout: 10000 });
await copySelected();
await input.fill("");
await recents();
const pill = page.locator("[role=tab][aria-selected=true]");
if (!(await pill.innerText()).startsWith("Recents")) fail("active pill is " + (await pill.innerText()));
await page.locator(".header", { hasText: "Finer Gifs" }).waitFor({ timeout: 5000 });
if (JSON.stringify(await headers()) !== JSON.stringify(["Finer Gifs · 1"])) fail("headers " + JSON.stringify(await headers()));
if ((await label(0)) !== "Office moment 1, Finer Gifs") fail("tile 0 label " + (await label(0)));
if ((await page.locator("#tile-0").getAttribute("aria-selected")) !== "true") fail("first Recents tile not selected");
if (!(await page.locator("footer").innerText()).includes("GIFs from The Finer Gifs Club")) fail("Finer attribution on Recents");
if (!(await page.locator("footer .hints").innerText()).includes("⌘⌫ Remove")) fail("library footer hints");

// 2. Back to Finer Gifs, copy the second result: it becomes the newest Recents item.
await page.keyboard.press("Meta+4");
await placeholder("Search The Finer Gifs Club");
await input.fill("dwight");
await page.locator("#tile-1 img").waitFor({ timeout: 10000 });
await input.press("ArrowRight");
await page.locator("#tile-1[aria-selected=true]").waitFor({ timeout: 2000 });
await copySelected();
await input.fill("");
await recents();
await page.locator(".header", { hasText: "Finer Gifs · 2" }).waitFor({ timeout: 5000 });
if ((await label(0)) !== "Office moment 2, Finer Gifs" || (await label(1)) !== "Office moment 1, Finer Gifs")
  fail(`order ${await label(0)} / ${await label(1)}, want the newest first`);

// 3. Save the GIPHY fixture key, copy a GIPHY tile: the GIPHY section sits above Finer Gifs.
await page.keyboard.press("Meta+1");
await page.locator(".card input").fill("uat-key-123");
await page.getByRole("button", { name: "Save Key" }).click();
await page.locator("footer", { hasText: "GIPHY key saved" }).waitFor({ timeout: 8000 });
await page.locator("#tile-0[aria-selected=true] img").waitFor({ timeout: 10000 });
await copySelected();
// ⌘⇧F on the GIPHY tile: 2 s toast and the star badge.
await input.press("Meta+Shift+F");
await page.locator("footer .center.success", { hasText: "Added to Favorites" }).waitFor({ timeout: 5000 });
await page.locator("#tile-0 .fav").waitFor({ timeout: 2000 });
if (!(await label(0)).endsWith(", favorite")) fail("favorited tile label " + (await label(0)));
await page.waitForFunction("!document.querySelector('footer .center').textContent.includes('Added to Favorites')", null, { timeout: 3500 });
await recents();
await page.locator(".header", { hasText: "GIPHY · 1" }).waitFor({ timeout: 5000 });
await page.locator("#tile-0 img").waitFor({ timeout: 8000 });
if (!(await page.locator("#tile-0 .fav").count())) fail("no star badge on the favorite in Recents");
if (JSON.stringify(await headers()) !== JSON.stringify(["GIPHY · 1", "Finer Gifs · 2"])) fail("headers " + JSON.stringify(await headers()));
if ((await label(0)) !== "GIPHY moment 1, GIPHY, favorite") fail("tile 0 label " + (await label(0)));
if (!(await page.locator('footer img[alt="Powered by GIPHY"]').count())) fail("GIPHY mark for a selected GIPHY item");

// 4. GIPHY rate-limited: Recents still shows the GIFs it loaded, and copies them.
await page.keyboard.press("Meta+1");
await placeholder("Search GIPHY");
await input.fill("ratelimit");
await page.locator("section.content", { hasText: "GIPHY request limit reached" }).waitFor({ timeout: 10000 });
await recents();
await input.fill(""); // the query is the Recents title filter; clearing it makes no request
await page.locator("#tile-2").waitFor({ timeout: 5000 });
if ((await page.locator(".tile").count()) !== 3) fail(`${await page.locator(".tile").count()} Recents tiles, want 3`);
if (!(await page.locator("#tile-0 img").count())) fail("the loaded GIPHY GIF is gone while GIPHY is rate-limited");
await copySelected();
if (!(await center.innerText()).includes(COPIED)) fail("no copy toast from Recents while rate-limited");

await saveScreenshot(await page.screenshot(), "gifsmith-12-recents.png");

// 5. Favorites: the item without a badge; ⌘⌫ unfavorites with Undo; typing keeps the Undo toast.
await page.keyboard.press("Meta+5");
await placeholder("Search Favorites");
await page.locator(".header", { hasText: "GIPHY · 1" }).waitFor({ timeout: 5000 });
if ((await label(0)) !== "GIPHY moment 1, GIPHY" || (await page.locator(".tile .fav").count())) fail("Favorites tile " + (await label(0)));
await input.press("Meta+Backspace");
await undoToast("Removed from Favorites").waitFor({ timeout: 5000 });
if (!(await page.locator("footer .center .hint").innerText()).includes("⌘Z")) fail("Undo hint");
await content.filter({ hasText: "No favorites yet" }).waitFor({ timeout: 2000 });
await input.press("x");
if (!(await undoToast("Removed from Favorites").count())) fail("typing cleared the Undo toast");
await input.press("Backspace");
await input.press("Meta+z");
await page.locator("#tile-0[aria-selected=true]").waitFor({ timeout: 5000 });
if ((await label(0)) !== "GIPHY moment 1, GIPHY") fail("Undo restored " + (await label(0)));
if (await undoToast("Removed from Favorites").count()) fail("Undo toast still shown after Undo");

// 6. Recents with a filter: ⌘⌫ is text editing unless the caret is at the start, where it removes
// the selected item and leaves the query alone; ⌘Z restores it.
await recents();
await input.fill("office");
await page.locator(".header", { hasText: "Finer Gifs · 2" }).waitFor({ timeout: 5000 });
if ((await page.locator(".tile").count()) !== 2) fail("office filter tiles");
if ((await page.locator("footer .hints").innerText()).includes("Remove")) fail("the footer offers ⌘⌫ Remove while ⌘⌫ edits the filter");
for (const [what, prepare] of [
  ["at the end of the filter", () => {}],
  ["on a selected filter", () => input.evaluate((el) => el.select())],
]) {
  await input.fill("office");
  await prepare();
  await input.press("Meta+Backspace");
  await page.waitForTimeout(300);
  if (await undoToast("Removed from Recents").count()) fail(`⌘⌫ ${what} removed an item`);
  if ((await input.inputValue()) !== "") fail(`⌘⌫ ${what} left the filter as ` + (await input.inputValue()));
}
await input.fill("office");
await input.evaluate((el) => el.setSelectionRange(0, 0));
await input.press("Meta+Backspace");
await undoToast("Removed from Recents").waitFor({ timeout: 5000 });
if ((await input.inputValue()) !== "office") fail("⌘⌫ changed the filter text to " + (await input.inputValue()));
await page.locator(".header", { hasText: "Finer Gifs · 1" }).waitFor({ timeout: 2000 });
if ((await label(0)) !== "Office moment 1, Finer Gifs") fail("selection after removal " + (await label(0)));
await input.press("Meta+z");
await page.locator(".header", { hasText: "Finer Gifs · 2" }).waitFor({ timeout: 5000 });
if ((await page.locator("#tile-0").getAttribute("aria-selected")) !== "true" || (await label(0)) !== "Office moment 2, Finer Gifs")
  fail("Undo did not reselect the restored item");

// The menu's filter follows the same rule: ⌘⌫ and ⌘Z edit its text; when it is empty they run the
// menu's Remove from Recents (the library filter still reads "office") and the Undo toast.
const menu = page.locator("[role=dialog][aria-label=Actions]");
const menuFilter = menu.locator("input[role=combobox]");
const two = () => page.locator(".header", { hasText: "Finer Gifs · 2" }).count();
await input.press("Meta+k");
await menu.waitFor({ timeout: 2000 });
await menuFilter.type("xy");
await menuFilter.press("Meta+Backspace");
await page.waitForTimeout(300);
if (!(await two()) || (await undoToast("Removed from Recents").count())) fail("⌘⌫ in a typed menu filter removed an item");
if ((await menuFilter.inputValue()) !== "") fail("⌘⌫ did not edit the menu filter");
await menuFilter.press("Meta+Backspace");
await undoToast("Removed from Recents").waitFor({ timeout: 5000 });
await menu.waitFor({ state: "detached", timeout: 2000 });
await input.press("Meta+k");
await menu.waitFor({ timeout: 2000 });
await menuFilter.type("ab");
await menuFilter.press("Meta+z");
await page.waitForTimeout(300);
if ((await two()) || !(await undoToast("Removed from Recents").count())) fail("⌘Z in a typed menu filter ran the library Undo");
await menuFilter.fill("");
await menuFilter.press("Meta+z");
await page.locator(".header", { hasText: "Finer Gifs · 2" }).waitFor({ timeout: 5000 });
await menuFilter.press("Escape");
await menu.waitFor({ state: "detached", timeout: 2000 });

// Clear Recents from ⌘K, then Undo restores everything.
await input.fill("");
await page.locator("#tile-2").waitFor({ timeout: 5000 });
const dialog = page.locator("[role=dialog][aria-label=Actions]");
await input.press("Meta+k");
await dialog.waitFor({ timeout: 2000 });
const rows = (await dialog.locator("[role=option]").allInnerTexts()).map((t) => t.split("\n")[0].trim());
if (!rows.includes("Remove from Recents") || !rows.includes("Clear Recents")) fail("Recents menu rows " + JSON.stringify(rows));
await dialog.locator("input[role=combobox]").type("clear");
await dialog.locator("input[role=combobox]").press("Enter");
await undoToast("Cleared Recents").waitFor({ timeout: 5000 });
await content.filter({ hasText: "No recent GIFs" }).waitFor({ timeout: 2000 });
await input.press("Meta+z");
await page.locator("#tile-2").waitFor({ timeout: 5000 });
if ((await page.locator(".tile").count()) !== 3 || (await page.locator("#tile-0").getAttribute("aria-selected")) !== "true")
  fail("Clear Recents Undo did not restore all three with the first selected");

// No matches: the Esc hint; Esc clears the filter.
await input.fill("zzz");
await content.filter({ hasText: "No matches" }).waitFor({ timeout: 2000 });
if (!(await content.innerText()).includes("Nothing in Recents matches “zzz”. Press Esc to clear the search.")) fail("no-match body");
await input.press("Escape");
await page.locator("#tile-2").waitFor({ timeout: 2000 });

// 03 IN-05: ⌘6 on the open Recents tab selects its first item.
await page.locator("#tile-2").click();
await page.locator("#tile-2[aria-selected=true]").waitFor({ timeout: 2000 });
await page.keyboard.press("Meta+6");
await page
  .locator("#tile-0[aria-selected=true]")
  .waitFor({ timeout: 3000 })
  .catch(() => fail("03 IN-05: ⌘6 on Recents kept the old selection"));

// 03 IN-01: a library read made before ⌘⌫ and answered after it does not bring the tile back. The
// fetch wrapper holds the answer of LibraryService.Load (its $Call.ByID) until the removal is applied.
await page.evaluate(() => {
  const real = window.fetch;
  window.uat = { release: null };
  window.fetch = (url, init) => {
    if (!String(url).includes("/wails/runtime") || JSON.parse(init.body).args?.methodID !== 833687807) return real(url, init);
    window.fetch = real;
    const answer = real(url, init);
    return new Promise((resolve) => (window.uat.release = () => resolve(answer)));
  };
});
await page.keyboard.press("Meta+6");
await page.waitForFunction("window.uat.release", null, { timeout: 3000 });
await page.waitForTimeout(400); // past the slow-load threshold
await input.press("Meta+Backspace");
await undoToast("Removed from Recents").waitFor({ timeout: 5000 });
await page.waitForFunction("document.querySelectorAll('.tile').length === 2", null, { timeout: 3000 });
await page.evaluate("window.uat.release()");
await page.waitForTimeout(400);
if ((await page.locator(".tile").count()) !== 2) fail("03 IN-01: a late library read restored the removed tile");
if (await page.locator(".skeleton").count()) fail("03 IN-01: a skeleton stayed");
await input.press("Meta+z");
await page.locator("#tile-2").waitFor({ timeout: 5000 });

// 7. Provider tab: ⌘⌫ and ⌘Z with no Undo toast are native editing in the input, never captured.
await page.keyboard.press("Meta+4");
await placeholder("Search The Finer Gifs Club");
await input.fill("dwight");
await page.locator("#tile-0[aria-selected=true] img").waitFor({ timeout: 10000 });
await input.press("Meta+Backspace");
if ((await input.inputValue()) === "dwight") fail("⌘⌫ on a provider tab did not edit the input");
if (await page.locator("footer .center", { hasText: "Removed" }).count()) fail("⌘⌫ on a provider tab removed something");

// 8. A reloaded panel holds nothing: the GIPHY entry says why in its place, Finer Gifs still copy.
await page.reload();
await page.locator("section.content[aria-busy=false]").waitFor({ timeout: 10000 });
await recents();
await page.locator("#tile-0 .held", { hasText: "Limit reached" }).waitFor({ timeout: 8000 });
if (!(await label(0)).startsWith("GIF 1, GIPHY, Limit reached")) fail("rate-limited GIPHY entry: " + (await label(0)));
if ((await page.locator(".tile").count()) !== 3) fail("an entry vanished while rate-limited");
await input.press("ArrowDown");
await page.locator("#tile-1[aria-selected=true] img").waitFor({ timeout: 5000 });
await copySelected();
if (errors.length) fail("page errors: " + errors.join("; "));
console.log("UAT OK");
