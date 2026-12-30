// dev-browser UAT (QuickJS sandbox, Playwright Page API). Run via:
//   bash scripts/smoke-browser-loop.sh --uat scripts/uat/24-drag.js
// Headless only, fixture keys only. What starts a drag, what does not (DRAG-03), and what a drop leaves
// behind, through real Go: the platform is platform.Fake, which reports a drop at once, so no drag session
// exists and nothing leaves the browser. page.mouse stays inside that browser. A fetch wrapper inside the
// page records the bound calls and can hold or fail them.
const fail = (msg) => {
  throw new Error("UAT FAIL: " + msg);
};
const eq = (got, want, what) => JSON.stringify(got) === JSON.stringify(want) || fail(`${what}: ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const errors = [];
const SERVICES = "/bindings/gifsmith/internal/services/index.ts";
const BINDINGS = "/bindings/gifsmith/internal/services/";

const page = await browser.newPage();
page.on("pageerror", (e) => errors.push(String(e)));
await page.setViewportSize({ width: 720, height: 480 });
await page.goto("http://127.0.0.1:9245/");
await page.locator("section.content[aria-busy=false]").waitFor({ timeout: 10000 });

// The $Call.ByID numbers, from the generated bindings as Vite serves them.
const names = await page.evaluate(async (dir) => {
  const out = {};
  for (const [file, list] of [
    ["actionservice.ts", ["Drag", "Copy", "CopySquare", "Download"]],
    ["gifservice.ts", ["Details", "Search"]],
    ["libraryservice.ts", ["SaveSearch"]],
  ]) {
    const text = await (await fetch(dir + file)).text();
    for (const name of list) out[Number(text.match(new RegExp(`function ${name}\\([^]*?\\$Call\\.ByID\\((\\d+)`))?.[1])] = name;
  }
  return out;
}, BINDINGS);
if (Object.keys(names).length !== 7) fail("not all method IDs in the bindings: " + JSON.stringify(names));

await page.evaluate(`(() => {
  const real = window.fetch;
  const names = ${JSON.stringify(names)};
  const uat = (window.uat = { drags: [], ends: [], calls: [], hold: {}, held: [], fail: false });
  window.fetch = async (url, init) => {
    if (!String(url).includes("/wails/runtime")) return real(url, init);
    const a = JSON.parse(init.body).args;
    const name = names[a?.methodID];
    if (name) uat.calls.push(name);
    if (name === "Drag") uat.drags.push([a.args[0].provider, a.args[0].id, a.args[0].query ?? ""]);
    if (uat.hold[name]) await new Promise((resolve) => uat.held.push(resolve));
    if (name === "Details" && uat.fail)
      return new Response(JSON.stringify({ message: "x", kind: "RuntimeError", cause: { provider: a.args[0], kind: "network" } }), {
        status: 422,
        headers: { "Content-Type": "application/json" },
      });
    const res = await real(url, init);
    if (name === "Drag") uat.ends.push(res.ok ? await res.clone().text() : res.status); // a string result is sent as text/plain
    return res;
  };
})()`);

// Keys for the Clips and Klipy tiles; saving GIPHY's runs the Clips probe.
await page.evaluate(async (services) => {
  const m = await import(services);
  await m.SettingsService.SaveKey("giphy", "uat-key-123");
  await m.SettingsService.SaveKey("klipy", "uat-key-123");
}, SERVICES);
await page.waitForFunction("!document.querySelectorAll('[role=tab]')[1].hasAttribute('aria-disabled')", null, { timeout: 8000 });

const input = page.locator("header input[role=combobox]");
const tab = async (n, placeholder) => {
  await page.keyboard.press(`Meta+${n}`);
  await page.waitForFunction(`document.querySelector('input[role=combobox]').placeholder === ${JSON.stringify(placeholder)}`, null, { timeout: 5000 });
};
const label = (n) => page.locator(`#tile-${n}`).getAttribute("aria-label");
const tile = (n) => page.locator(`#tile-${n} img`).waitFor({ timeout: 10000 });
// Presses tile n, moves dx px to the right with the button held, and lets go.
const move = async (n, dx) => {
  const box = await page.locator(`#tile-${n}`).boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y);
  await page.mouse.up();
};
const drags = () => page.evaluate("window.uat.drags");
const calledTimes = (name) => page.evaluate((n) => window.uat.calls.filter((c) => c === n).length, name);
// One drag of tile n: exactly one call, answered "dropped", with that provider and query.
const drag = async (n, provider, query, what) => {
  await page.evaluate("window.uat.drags.length = window.uat.ends.length = 0");
  await move(n, 5);
  await page.waitForFunction("window.uat.ends.length > 0", null, { timeout: 8000 }).catch(() => fail(`${what}: no drag call answered`));
  await page.waitForTimeout(150); // a second call would be here by now
  const got = await drags();
  eq([got.length, got[0]?.[0], got[0]?.[2]], [1, provider, query], `${what}: calls, provider, query`);
  eq(await page.evaluate("window.uat.ends"), ["dropped"], `${what}: answer`);
  eq(await page.locator(`#tile-${n}`).getAttribute("aria-selected"), "true", `${what}: the dragged tile is selected`);
  return got[0];
};

// Finer Gifs, searched.
await tab(4, "Search The Finer Gifs Club");
await input.fill("dwight");
await tile(3);
await move(1, 4);
await page.waitForTimeout(300);
eq(await drags(), [], "a press moved 4px");
const dragged = await label(1);
const call = await drag(1, "finergifs", "dwight", "Finer Gifs tile");
eq(call[1], "office-2", "the pressed tile's GIF");

// Recents starts with it, and the search is a past one. The box also filters Recents: empty it first.
await input.fill("");
await tab(6, "Search Recents");
await tile(0);
eq(await label(0), `${dragged}, Finer Gifs`, "first in Recents"); // a library tile also names its provider
await tab(4, "Search The Finer Gifs Club");
await page
  .locator('[aria-label="Search again for dwight"]')
  .waitFor({ timeout: 5000 })
  .catch(() => fail('"dwight" is not a past search'));

await tab(2, "Search GIPHY Clips");
await tile(0);
if (!(await label(0)).endsWith(", MP4")) fail("first Clips tile is not a clip");
await drag(0, "clips", "", "Clip tile");

await tab(3, "Search KLIPY");
await tile(0);
await drag(0, "klipy", "", "Klipy tile");

// A favorite (⌘⇧F on a Finer Gifs tile), dragged from Favorites, then the last of those from Recents.
await tab(4, "Search The Finer Gifs Club");
await input.fill("dwight");
await tile(3);
await input.press("Meta+Shift+F");
await page.waitForTimeout(300);
await input.fill("");
await tab(5, "Search Favorites");
await tile(0);
await drag(0, "finergifs", "", "Favorites tile");
await tab(4, "Search The Finer Gifs Club");
await tab(6, "Search Recents");
await tile(0);
await drag(0, "clips", "", "Recents tile"); // Recents is in sections by provider, Clips before the others dragged

eq(await calledTimes("Copy"), 0, "ActionService.Copy calls");

// --- helpers for what is not a drag ---
let at = [0, 0];
// Presses the middle of a selector, or the given point, with the left button unless told otherwise.
const press = async (target, button = "left") => {
  if (typeof target === "string") {
    const box = await page.locator(target).first().boundingBox();
    target = [box.x + box.width / 2, box.y + box.height / 2];
  }
  at = target;
  await page.mouse.move(at[0], at[1]);
  await page.mouse.down({ button });
};
const moveBy = (dx, dy = 0) => page.mouse.move(at[0] + dx, at[1] + dy);
const forget = () => page.evaluate("window.uat.drags.length = window.uat.ends.length = window.uat.calls.length = 0");
const wait = (ms) => page.waitForTimeout(ms);
const made = async () => (await drags()).length;
const none = async (what) => {
  await wait(100);
  eq(await made(), 0, `${what}: drag calls`);
};
const once = async (what) => {
  await page.waitForFunction("window.uat.drags.length > 0", null, { timeout: 3000 }).catch(() => fail(`${what}: no drag call`));
  await wait(100);
  eq(await made(), 1, `${what}: drag calls`);
};
const hold = (name) => page.evaluate(`window.uat.hold.${name} = true`);
const release = () => page.evaluate("window.uat.hold = {}; window.uat.held.splice(0).forEach((r) => r())");
const selected = () => page.evaluate("document.querySelector('[role=option][aria-selected=true].tile')?.id ?? null");
const msg = () => page.evaluate("document.querySelector('footer .center .msg').textContent.trim()");
const says = (want, what) =>
  page
    .waitForFunction(`document.querySelector('footer .center .msg').textContent.trim() === ${JSON.stringify(want)}`, null, { timeout: 5000 })
    .catch(async () => fail(`${what}: footer "${await msg()}", want "${want}"`));
const overlays = () => page.locator(".tile .overlay").count();
const menu = page.locator("[role=dialog][aria-label=Actions]");
const setHidden = (hidden) =>
  page.evaluate(`Object.defineProperty(document, 'hidden', { configurable: true, get: () => ${hidden} }); document.dispatchEvent(new Event('visibilitychange'))`);
const search = async (q) => {
  const before = await calledTimes("Search");
  await input.fill(q);
  await page.waitForFunction(`window.uat.calls.filter((c) => c === "Search").length > ${before}`, null, { timeout: 5000 });
  await wait(150);
  await tile(3);
};
// A fresh press on tile n still drags.
const stillDrags = async (what, n = 1) => {
  await forget();
  await press(`#tile-${n}`);
  await moveBy(10);
  await page.mouse.up();
  await once(`${what}, then a fresh press`);
  await forget();
};
await tab(4, "Search The Finer Gifs Club");
await search("dwight");
await forget();

// --- the threshold, and on across other tiles ---
await press("#tile-1");
await moveBy(4);
await page.mouse.up();
await none("4px");
eq(await selected(), "tile-1", "4px: a click");
await search("dwi"); // "dwight", saved by the drop above, is now a chip
await page.locator("#chip-0").waitFor({ timeout: 5000 });
await input.press("ArrowUp");
eq(await page.locator("#chip-0").getAttribute("aria-selected"), "true", "a chip selected");
await forget();
const pressed = await label(2);
await press("#tile-2");
await moveBy(5);
const far = await page.locator("#tile-6").boundingBox();
await page.mouse.move(far.x + 20, far.y + 20);
await page.mouse.move(far.x + 60, far.y + 40);
await page.mouse.up();
await once("5px, then across other tiles");
eq([(await drags())[0][1], (await label(2)) === pressed, await selected()], ["office-3", true, "tile-2"], "the pressed GIF is dragged and selected");
eq(await page.locator("#chip-0").getAttribute("aria-selected"), "false", "the chip is no longer selected");
await search("dwight");
await forget();

// --- other buttons, and Control with the left one ---
await press("#tile-1", "middle");
await moveBy(20);
await page.mouse.up({ button: "middle" });
await none("middle button");
await press("#tile-1", "right");
await moveBy(20);
await page.mouse.up({ button: "right" });
await none("right button");
eq(await menu.count(), 1, "right button: the action menu");
await page.keyboard.press("Escape");
await page.keyboard.down("Control");
await press("#tile-1");
await moveBy(20);
await page.mouse.up();
await page.keyboard.up("Control");
await none("Control-click");
eq(await menu.count(), 1, "Control-click: the action menu");
await page.keyboard.press("Escape");
// The rule by itself, without the context menu that comes with a Control-click.
await page.evaluate(`(() => {
  const t = document.querySelector('#tile-1');
  const r = t.getBoundingClientRect();
  const at = { bubbles: true, button: 0, buttons: 1, ctrlKey: true, clientX: r.x + 30, clientY: r.y + 30 };
  t.dispatchEvent(new MouseEvent('mousedown', at));
  t.dispatchEvent(new MouseEvent('mousemove', { ...at, clientX: at.clientX + 20 }));
  t.dispatchEvent(new MouseEvent('mouseup', { ...at, buttons: 0 }));
})()`);
await none("Control held, no context menu");

// --- what ends a press before it is a drag ---
const scrolled = () => page.evaluate("document.querySelector('#grid').scrollTop");
for (const [what, end] of [
  ["a wheel scroll", () => page.mouse.wheel(0, 60)],
  ["a scroll without a wheel", () => page.evaluate("document.querySelector('#grid').scrollTop += 30")],
  ["contextmenu", () => page.evaluate("document.querySelector('footer').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))")],
  ["a window blur", () => page.evaluate("window.dispatchEvent(new FocusEvent('blur'))")],
  ["the panel hidden", async () => (await setHidden(true), await setHidden(false))],
  ["panel:show", () => page.evaluate("window._wails.dispatchWailsEvent({ name: 'panel:show', data: null })")],
]) {
  await page.evaluate("document.querySelector('#grid').scrollTop = 0");
  await wait(150);
  await forget();
  await press("#tile-1");
  await end();
  await wait(150);
  if (what.includes("scroll") && !(await scrolled())) fail(`${what}: the grid did not scroll`);
  await moveBy(20);
  await page.mouse.up();
  await none(what);
  await page.evaluate("document.querySelector('#grid').scrollTop = 0");
  await wait(150);
  await stillDrags(what);
}

// --- where no drag can start ---
const nowhere = async (what, target, dx = 20, dy = 0) => {
  await forget();
  await press(target);
  await moveBy(dx, dy);
  await page.mouse.up();
  await none(what);
};
await nowhere("the footer", "footer .center");
const [a, b] = [await page.locator("#tile-0").boundingBox(), await page.locator("#tile-1").boundingBox()];
await nowhere("a gap between tiles", [(a.x + a.width + b.x) / 2, a.y + a.height / 2]);
await search("dwi");
await page.locator("#chip-0").waitFor({ timeout: 5000 });
await nowhere("a chip", "#chip-0", 0, 40);
await search("dwight");
await hold("Search");
await input.fill("");
await input.fill("jim");
await page.locator(".skeleton div").first().waitFor({ timeout: 5000 });
await nowhere("a skeleton tile", ".skeleton div");
await release();
await tile(3);
await search("dwight");
// The preview and Details cover the tiles.
for (const [key, layer] of [["Meta+y", "[role=region][aria-label=Preview]"], ["Meta+i", ".details-layer"]]) {
  await input.press(key);
  await page.locator(layer).waitFor({ timeout: 2000 });
  await nowhere(`${key} open`, layer);
  await input.press("Escape");
  await page.locator(layer).waitFor({ state: "detached", timeout: 2000 });
}
// Inside the menu never; on a tile beside it the same press closes it and drags.
await input.press("Meta+k");
await nowhere("a menu row", "[role=dialog][aria-label=Actions] [role=option]", 0, 40);
if (!(await menu.count())) await input.press("Meta+k");
await menu.waitFor({ timeout: 2000 });
const beside = await page.evaluate(`[...document.querySelectorAll('#grid .tile')].map((t) => t.id).find((id) => {
  const r = document.getElementById(id).getBoundingClientRect();
  return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('.tile')?.id === id;
})`);
await forget();
await press(`#${beside}`);
await moveBy(10);
await page.mouse.up();
await once("a tile beside the open menu");
eq(await menu.count(), 0, "a tile beside the open menu: closed");

// --- a broken preview and Reduce Motion drag like any tile ---
await page.locator("#tile-1 img").evaluate((e) => e.dispatchEvent(new Event("error")));
await page.locator("#tile-1 .broken").waitFor({ timeout: 2000 });
await stillDrags("a broken preview");
await page.emulateMedia({ reducedMotion: "reduce" });
await page.locator("#tile-2 canvas").waitFor({ timeout: 3000 });
await stillDrags("Reduce Motion", 2);
await page.emulateMedia({ reducedMotion: "no-preference" });

// --- while a copy, a crop or a download runs ---
const crop = async () => {
  await input.press("Meta+k");
  const filter = menu.locator("input");
  await filter.fill("square");
  await filter.press("Enter");
};
for (const [name, text, start] of [
  ["Copy", "Copying…", () => input.press("Enter")],
  ["CopySquare", "Cropping…", crop],
  ["Download", "Downloading…", () => input.press("Meta+s")],
]) {
  await press("#tile-1"); // select it, no drag
  await page.mouse.up();
  await hold(name);
  await forget();
  await start();
  await says(text, `${name} held`);
  await press("#tile-2");
  await moveBy(20);
  await page.mouse.up();
  await none(`while ${name} runs`);
  eq([await msg(), await overlays()], [text, 1], `while ${name} runs: nothing new is shown`);
  await release();
  await page.waitForFunction("!document.querySelector('.tile .overlay')", null, { timeout: 8000 });
}

// --- the button let go where the page cannot see it: a move without a button ---
const movedWithoutButton = () => page.evaluate("window.dispatchEvent(new MouseEvent('mousemove', { buttons: 0 }))");
await forget();
await press("#tile-1");
await movedWithoutButton();
await moveBy(20);
await page.mouse.up();
await none("let go outside, before the drag");
await stillDrags("let go outside");
await hold("Drag");
await press("#tile-1");
await moveBy(10);
await once("let go outside, while it loads");
await movedWithoutButton();
await input.press("Enter");
await page.waitForFunction('window.uat.calls.includes("Copy")', null, { timeout: 2000 }).catch(() => fail("let go outside: the drag still locks"));
await page.mouse.up();
await release();
await page.waitForFunction("!document.querySelector('.tile .overlay')", null, { timeout: 8000 });

// --- a slip released at once, then a double-click; a double-click alone ---
await hold("Drag");
await forget();
await press("#tile-2");
await moveBy(10);
await page.mouse.up();
await once("a slip");
await page.locator("#tile-2").dblclick();
await wait(300);
eq(await calledTimes("Copy"), 1, "a slip, then a double-click: Copy calls");
await release();
await wait(300);
await forget();
await page.locator("#tile-3").dblclick();
await wait(300);
eq([await calledTimes("Copy"), await made()], [1, 0], "a double-click alone: Copy and drag calls");
await stillDrags("a double-click");

// --- after a drop one click selects ---
await page.locator("#tile-3").click();
eq(await selected(), "tile-3", "a click after a drop");

// --- a drop on a trending list saves no past search ---
await input.fill(""); // before the switch: the box's text would search GIPHY
await tab(1, "Search GIPHY");
await tile(0);
await forget();
await drag(0, "giphy", "", "Trending tile");
eq(await calledTimes("SaveSearch"), 0, "trending: SaveSearch calls");

// --- library entries without details do not drag ---
await page.evaluate(async (services) => {
  const m = await import(services);
  const base = (await m.GifService.Details("giphy", ["giphy-1"])).items[0];
  const lib = await m.LibraryService.Load();
  for (const e of lib.favorites) await m.LibraryService.SetFavorite(e.gif, false);
  for (const id of ["gone-1", "giphy-1"]) await m.LibraryService.SetFavorite({ ...base, id }, true);
}, SERVICES);
const placeholder = async (what, n, sentence) => {
  await page.locator(`#tile-${n}`).click();
  await says(sentence, what);
  await forget();
  await press(`#tile-${n}`);
  await moveBy(20);
  await page.mouse.up();
  await none(what);
  eq([await msg(), await overlays()], [sentence, 0], `${what}: the sentence stays, no overlay`);
};
await hold("Details");
await tab(5, "Search Favorites");
await page.locator("#tile-0 .pulse").waitFor({ timeout: 5000 });
await placeholder("loading", 0, "Loading this GIF…");
// Details that arrive during the press do not make it a drag; the next press does.
await forget();
await press("#tile-0");
await release();
await tile(0);
await moveBy(20);
await page.mouse.up();
await none("details arrived during the press");
await stillDrags("details arrived", 0);
await placeholder("gone", 1, "GIPHY didn't return this GIF. It may be gone.");
await page.evaluate("window.uat.fail = true");
await page.evaluate(async (services) => {
  const m = await import(services);
  const lib = await m.LibraryService.Load();
  await m.LibraryService.SetFavorite({ ...lib.favorites[0].gif, id: "giphy-3" }, true);
}, SERVICES);
await tab(4, "Search The Finer Gifs Club");
await tab(5, "Search Favorites");
await page.locator("#tile-2").waitFor({ timeout: 5000 });
await placeholder("failed", 0, "Can't reach GIPHY. Check your connection.");

eq(errors, [], "page errors");
console.log("UAT OK");
