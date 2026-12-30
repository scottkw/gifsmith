// dev-browser UAT (QuickJS sandbox, Playwright Page API). Run via:
//   bash scripts/smoke-browser-loop.sh --uat scripts/uat/24-drag-progress.js
// Headless only, fixture keys only. What the panel shows while a dragged file loads (DRAG-04) and while
// the drag image is out (DRAG-02). A fetch wrapper inside the page holds every Drag call and answers it
// itself, so no case needs a real download or a real drag; the other actions reach Go (platform.Fake:
// nothing touches the pasteboard). page.mouse and page.keyboard stay inside this browser.
const fail = (msg) => {
  throw new Error("UAT FAIL: " + msg);
};
const eq = (got, want, what) => JSON.stringify(got) === JSON.stringify(want) || fail(`${what}: ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const errors = [];
const SERVICES = "/bindings/gifsmith/internal/services/index.ts";
const BINDINGS = "/bindings/gifsmith/internal/services/";
const FINER = "Search The Finer Gifs Club";
const READY = "Ready. Drag it again.";
const LOADING = "Downloading…";
const NO_START = "Couldn't start the drag. Try again.";

const page = await browser.newPage();
page.on("pageerror", (e) => errors.push(String(e)));
await page.setViewportSize({ width: 720, height: 480 });
await page.goto("http://127.0.0.1:9245/");
await page.locator("section.content[aria-busy=false]").waitFor({ timeout: 10000 });

// The $Call.ByID numbers, from the generated bindings as Vite serves them.
const names = await page.evaluate(async (dir) => {
  const out = {};
  for (const [file, list] of [
    ["actionservice.ts", ["Drag", "Copy", "CopySquare", "Paste", "PasteSquare", "Download"]],
    ["panelservice.ts", ["Hide", "OpenSettings"]],
    ["gifservice.ts", ["Search"]],
  ]) {
    const text = await (await fetch(dir + file)).text();
    for (const name of list) out[Number(text.match(new RegExp(`function ${name}\\([^]*?\\$Call\\.ByID\\((\\d+)`))?.[1])] = name;
  }
  return out;
}, BINDINGS);
if (Object.keys(names).length !== 9) fail("not all method IDs in the bindings: " + JSON.stringify(names));

await page.evaluate(`(() => {
  const real = window.fetch;
  const names = ${JSON.stringify(names)};
  const uat = (window.uat = { drags: [], held: [], calls: [], searches: 0 });
  window.fetch = async (url, init) => {
    if (!String(url).includes("/wails/runtime")) return real(url, init);
    const a = JSON.parse(init.body).args;
    const name = names[a?.methodID];
    if (name === "Drag") {
      uat.drags.push(a.args[0].id);
      return new Promise((resolve) =>
        uat.held.push((status, body) => resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }))),
      );
    }
    if (name && name !== "Search") uat.calls.push(name);
    const res = await real(url, init);
    if (name === "Search") uat.searches++;
    return res;
  };
})()`);
await page.evaluate(async (services) => {
  const m = await import(services);
  await m.SettingsService.SaveKey("giphy", "uat-key-123");
}, SERVICES);
await page.waitForFunction("!document.querySelectorAll('[role=tab]')[1].hasAttribute('aria-disabled')", null, { timeout: 8000 });

const input = page.locator("header input[role=combobox]");
const msg = () => page.evaluate("document.querySelector('footer .center .msg').textContent.trim()");
// With no status the footer shows the selected GIF's title: want "" means that.
const IDLE = /^(Office moment|GIPHY clip) \d+$/;
const says = (want, what) =>
  page
    .waitForFunction(
      `(() => { const t = document.querySelector('footer .center .msg').textContent.trim(); return ${want ? `t === ${JSON.stringify(want)}` : `${IDLE}.test(t)`}; })()`,
      null,
      { timeout: 3000 },
    )
    .catch(async () => fail(`${what}: footer "${await msg()}", want "${want || "the title"}"`));
const idle = async () => IDLE.test(await msg());
const tone = () => page.evaluate("[...document.querySelector('footer .center').classList].filter((c) => c === 'error' || c === 'success').join()");
// The whole message is on screen: nothing ellipsized.
const whole = async (what) => (await page.evaluate("(() => { const e = document.querySelector('footer .msg'); return e.scrollWidth <= e.clientWidth; })()")) || fail(`${what}: "${await msg()}" is cut off at 720px`);
// Which tiles show the busy overlay.
const overlays = () => page.evaluate("[...document.querySelectorAll('.tile .overlay')].map((o) => Number(o.closest('.tile').id.slice(5)))");
const sel = () => page.evaluate("Number(document.querySelector('.tile[aria-selected=true]')?.id.slice(5) ?? -1)");
const calls = () => page.evaluate("window.uat.calls");
const forget = () => page.evaluate("window.uat.calls.length = 0");
const count = () => page.evaluate("window.uat.held.length");
const answer = (n, end) => page.evaluate(`window.uat.held[${n}](200, ${JSON.stringify(end)})`);
const reject = (n, kind) => page.evaluate(`window.uat.held[${n}](422, { message: "x", kind: "RuntimeError", cause: { kind: ${JSON.stringify(kind)} } })`);
const event = (name) => page.evaluate(`window._wails.dispatchWailsEvent({ name: ${JSON.stringify(name)}, data: null })`);
const setHidden = (hidden) =>
  page.evaluate(`Object.defineProperty(document, 'hidden', { configurable: true, get: () => ${hidden} }); document.dispatchEvent(new Event('visibilitychange'))`);
const wait = (ms) => page.waitForTimeout(ms);
// Presses tile n and moves 10px with the button held. Returns the number of its Drag call.
const down = async (n) => {
  const before = await count();
  const box = await page.locator(`#tile-${n}`).boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 10, y);
  await page.waitForFunction(`window.uat.held.length === ${before + 1}`, null, { timeout: 3000 }).catch(() => fail(`no Drag call for tile ${n}`));
  return before;
};
const up = () => page.mouse.up();
const tab = async (n, placeholder) => {
  await page.keyboard.press(`Meta+${n}`);
  await page.waitForFunction(`document.querySelector('input[role=combobox]').placeholder === ${JSON.stringify(placeholder)}`, null, { timeout: 5000 });
};
// Finer Gifs searched for "dwight", settled, no status.
const base = async () => {
  await setHidden(false);
  if ((await input.getAttribute("placeholder")) !== FINER) await tab(4, FINER);
  if ((await input.inputValue()) !== "dwight") {
    const n = await page.evaluate("window.uat.searches");
    await input.fill("dwight");
    await page.waitForFunction(`window.uat.searches > ${n}`, null, { timeout: 5000 });
  }
  await page.locator("#tile-3 img").waitFor({ timeout: 10000 });
  await page.waitForFunction("!document.querySelector('.tile .overlay')", null, { timeout: 5000 });
  await input.press("ArrowRight");
  await input.press("ArrowLeft");
  await says("", "base");
  await forget();
};
const busy = async (n, what) => {
  await says(LOADING, what);
  eq(await overlays(), [n], `${what}: overlay`);
};
const nothing = async (what) => eq([(await idle()) || (await msg()), await overlays()], [true, []], what);
const square = async () => {
  await input.press("Meta+k");
  const filter = page.locator("[role=dialog][aria-label=Actions] input");
  await filter.fill("square");
  await filter.press("Enter");
};

// --- held, first 300 ms and after ---
await base();
let d = await down(1);
await nothing("held: before 300 ms");
await busy(1, "held: after 300 ms");
eq(await page.locator("#tile-1 .overlay [aria-label=Loading]").count(), 1, "held: the overlay's accessible name");
await whole("held: Downloading");
await up();
await answer(d, "dropped");
await says("", "held: dropped");

// --- an answer or drag:started within 300 ms shows neither, ever ---
await base();
d = await down(1);
await event("drag:started");
await wait(500);
await nothing("started within 300 ms");
await up();
await answer(d, "dropped");

await base();
d = await down(1);
await answer(d, "cancelled");
await wait(500);
await nothing("cancelled within 300 ms");
await up();

// --- still held: the selection moves, copy, paste, download and crop wait, the rest works ---
await base();
d = await down(1);
await busy(1, "held keys");
await input.press("ArrowRight");
eq([await sel(), await msg(), await overlays()], [2, LOADING, []], "held: → moves, no overlay");
await input.press("ArrowLeft");
eq([await sel(), await overlays()], [1, [1]], "held: ← brings the overlay back");
for (const key of ["Enter", "Meta+Enter", "Meta+s"]) await input.press(key);
await square();
await wait(200);
eq(await calls(), [], "held: copy, paste, download, crop");
eq(await msg(), LOADING, "held: ignored actions leave the text");
await input.press("Meta+k");
await page.locator("[role=dialog][aria-label=Actions]").waitFor({ timeout: 2000 }).catch(() => fail("held: ⌘K did not open the menu"));
await page.keyboard.press("Escape");
await input.press("x");
eq([await input.inputValue(), await msg()], ["dwightx", LOADING], "held: a letter");
await input.press("Backspace");
await tab(6, "Search Recents");
eq(await msg(), LOADING, "held: another tab");
await tab(4, FINER);
await up();
await answer(d, "cancelled");
await says("", "held: cancelled");

// Another message takes the text's place for its time only; a second button is not a release.
await base();
d = await down(1);
await busy(1, "held: before a favorite");
await input.press("Meta+Shift+f");
await page.waitForFunction(`!document.querySelector('footer .center').textContent.includes(${JSON.stringify(LOADING)})`, null, { timeout: 2000 }).catch(() => fail("held: ⌘⇧F said nothing"));
await busy(1, "held: after a favorite");
await page.mouse.down({ button: "right" });
await page.mouse.up({ button: "right" });
await page.keyboard.press("Escape");
await forget();
await input.press("Enter");
await wait(200);
eq(await calls(), [], "held: Enter after a right-click");
await up();
await answer(d, "cancelled");
await says("", "held: cancelled after a right-click");

// --- drag:started clears the progress; then no key changes anything ---
await base();
d = await down(1);
await busy(1, "out");
await event("drag:started");
await nothing("out: overlay and text");
const view = () =>
  page.evaluate(`(() => {
    const i = document.querySelector('header input[role=combobox]');
    return [i.value, i.placeholder, document.querySelector('.tile[aria-selected=true]')?.id, document.querySelector('#grid')?.scrollTop,
      !!document.querySelector('[role=dialog]'), !!document.querySelector('[role=region][aria-label=Preview]'), document.activeElement === i,
      document.querySelector('footer .center').textContent.trim()];
  })()`);
let before = await view();
await forget();
for (const key of ["ArrowRight", "ArrowDown", "x", "Backspace", "Escape", "Enter", "Meta+Enter", "Meta+s", "Meta+k", "Meta+y", "Meta+Comma", "Meta+1", "Meta+6", "Tab"])
  await page.keyboard.press(key);
await wait(200);
eq(await view(), before, "out: keys changed the panel");
eq(await calls(), [], "out: keys called Go");
await up();
await answer(d, "cancelled");
await wait(100);
await nothing("out: cancelled says nothing");

// A menu opened while the file loaded closes when the image is out, and no key reaches it.
await base();
d = await down(1);
await input.press("Meta+k");
await event("drag:started");
await page.keyboard.press("ArrowDown");
await page.keyboard.press("Enter");
eq([(await view())[4], await calls()], [false, []], "out: the open menu");
await up();
await answer(d, "cancelled");
await wait(100);
eq((await view())[6], true, "out: focus after an open menu");

// --- cancelled: the view from before, and keys work again ---
await base();
eq(await page.evaluate("document.querySelector('#grid').scrollHeight > document.querySelector('#grid').clientHeight + 40"), true, "the grid scrolls");
await page.evaluate("document.querySelector('#grid').scrollTop = 40");
await wait(100);
const lower = await page.evaluate(`(() => {
  const g = document.querySelector('#grid').getBoundingClientRect();
  return [...document.querySelectorAll('#grid .tile')].map((t) => [Number(t.id.slice(5)), t.getBoundingClientRect()])
    .filter(([, r]) => r.top > g.top + 8 && r.bottom < g.bottom)[1][0];
})()`);
d = await down(lower);
await event("drag:started");
before = await view();
eq([before[2], before[3] > 0], [`tile-${lower}`, true], "cancelled: scrolled, the dragged tile selected");
await up();
await answer(d, "cancelled");
await wait(400);
eq(await view(), before, "cancelled: the view from before");
await nothing("cancelled: no message");
await input.press("ArrowRight");
eq(await sel(), lower + 1, "cancelled: → moves the selection");
await page.evaluate("document.querySelector('#grid').scrollTop = 0");

// --- let go early ---
await base();
d = await down(1);
await up();
await busy(1, "released, still loading");
await answer(d, "released");
await says(READY, "released");
eq([await tone(), await overlays()], ["", []], "released: neutral, no overlay");
await whole("released: Ready");
await wait(6000);
eq(await msg(), READY, "released: Ready has no timer");
await input.press("ArrowRight");
eq((await idle()) || (await msg()), true, "released: an arrow key clears Ready");

await base();
d = await down(1);
await up();
await answer(d, "released");
await says(READY, "released within 300 ms");
await wait(500);
eq([await msg(), await overlays()], [READY, []], "released within 300 ms: stays");
await input.press("x");
eq((await idle()) || (await msg()), true, "released: a letter clears Ready");

// --- let go, still loading, then something else: the old drag ends in silence ---
const called = async (name, what) =>
  page.waitForFunction(`window.uat.calls.includes(${JSON.stringify(name)})`, null, { timeout: 2000 }).catch(async () => fail(`${what}: calls ${JSON.stringify(await calls())}`));
const others = [
  ["an arrow key", () => input.press("ArrowRight")],
  ["a letter", () => input.press("x")],
  ["Enter", async () => (await input.press("Enter"), await called("Copy", "Enter copies at once"))],
  ["⌘Enter", async () => (await input.press("Meta+Enter"), await called("Paste", "⌘Enter pastes at once"))],
  ["⌘S", async () => (await input.press("Meta+s"), await called("Download", "⌘S downloads at once"))],
  ["a crop", async () => (await square(), await called("CopySquare", "a crop runs at once"))],
  ["a double-click", async () => (await page.locator("#tile-1").dblclick(), await called("Copy", "a double-click copies at once"))],
  ["the panel hidden", () => setHidden(true)],
  ["the panel shown again", () => event("panel:show")],
];
const DOWNLOAD_FAILED = "Couldn't download this GIF. Check your connection, then try again.";
for (const [what, other] of others) {
  for (const end of ["released", "download_failed"]) {
    await base();
    d = await down(1);
    await up();
    await busy(1, `${what}: before`);
    await other();
    await page
      .waitForFunction(`!document.querySelector('.tile .overlay') && document.querySelector('footer .msg').textContent.trim() !== '${LOADING}'`, null, { timeout: 3000 })
      .catch(async () => fail(`${what}: progress stayed: "${await msg()}", overlay ${await overlays()}`));
    await (end === "released" ? answer(d, end) : reject(d, end));
    await wait(100);
    const got = await msg();
    if (got === READY || got === DOWNLOAD_FAILED || got === LOADING) fail(`${what}, then ${end}: footer "${got}"`);
    eq(await overlays(), [], `${what}, then ${end}: overlay`);
  }
}

// --- the same GIF again before the answer: the new press takes over ---
await base();
let old = await down(1);
await up();
await busy(1, "same GIF: first");
d = await down(1);
eq([await msg(), await overlays()], [LOADING, [1]], "same GIF: the progress stays");
await answer(old, "released");
await wait(100);
eq([await msg(), await overlays()], [LOADING, [1]], "same GIF: the first answer changes nothing");
await event("drag:started");
await nothing("same GIF: drag:started belongs to the second");
await input.press("ArrowRight");
eq(await sel(), 1, "same GIF: the second drag is out");
await up();
await answer(d, "dropped");

// --- another GIF before the answer: only the second is seen ---
await base();
old = await down(1);
await up();
await busy(1, "another GIF: first");
d = await down(2);
await nothing("another GIF: the first one's progress goes");
await busy(2, "another GIF: second");
await reject(old, "download_failed");
await wait(100);
eq([await msg(), await overlays()], [LOADING, [2]], "another GIF: the first answer changes nothing");
await up();
await answer(d, "released");
await says(READY, "another GIF: the second answer");

// --- the panel hidden while held ---
await base();
d = await down(1);
await busy(1, "hidden while held");
await setHidden(true);
await nothing("hidden while held");
await up();
await setHidden(false);
await event("panel:show");
await nothing("shown again");
await answer(d, "hidden");
await wait(100);
await nothing("answer hidden");

await base();
d = await down(1);
await setHidden(true);
await wait(500);
await nothing("hidden within 300 ms: nothing appears later");
await up();
await answer(d, "hidden");

// --- hidden before drag:started arrives (the pointer was outside when the file was ready) ---
await base();
d = await down(1);
await busy(1, "hidden before drag:started");
await setHidden(true);
await event("drag:started");
await up();
await answer(d, "cancelled");
await setHidden(false); // a cancelled drag brings the panel back without panel:show
await wait(100);
await nothing("hidden before drag:started: the progress came back with the panel");
await input.press("ArrowRight");
eq(await sel(), 2, "hidden before drag:started: keys work");

// --- Enter copies, then a drag within 400 ms: the panel is not hidden ---
await base();
await input.press("Enter");
await wait(700);
eq((await calls()).includes("Hide"), true, "a copy hides the panel");
await base();
await input.press("Enter");
await page.locator("footer .center.success").waitFor({ timeout: 5000 });
d = await down(2);
await wait(600);
eq((await calls()).filter((c) => c === "Hide"), [], "a drag cancels the pending hide");
await up();
await answer(d, "released");

// --- failures, held and released, a GIF and a Clip ---
const texts = (provider, what, file, another) => [
  ["download_failed", `Couldn't download this ${file}. Check your connection, then try again.`],
  ["not_media", `${provider} sent something that isn't ${what}. Nothing was saved. Try another ${another}.`],
  ["too_large", `Too large to download. Try another ${another}.`],
  ["not_allowed", `This ${file} can't be downloaded. Try another.`],
  ["drag_failed", NO_START],
  ["busy", ""],
];
const failures = async (rows, tabName) => {
  for (const [kind, want] of rows) {
    for (const held of [true, false]) {
      d = await down(1);
      if (!held) await up();
      await reject(d, kind);
      const what = `${tabName} ${kind}, ${held ? "held" : "released"}`;
      await says(want, what);
      eq([await tone(), await overlays()], [want ? "error" : "", []], `${what}: colour, overlay`);
      if (kind === "drag_failed") await whole(what);
      if (held) await up();
      await input.press("ArrowRight");
      await says("", `${what}: cleared by the next key`);
    }
  }
};
await base();
await failures(texts("The Finer Gifs Club", "a GIF", "GIF", "GIF"), "GIF");
// After the progress showed, too.
await base();
d = await down(1);
await busy(1, "a failure after 300 ms");
await reject(d, "download_failed");
await says(DOWNLOAD_FAILED, "a failure after 300 ms");
eq(await overlays(), [], "a failure after 300 ms: overlay");
await up();

await setHidden(false);
await tab(2, "Search GIPHY Clips");
await page.locator("#tile-3 img").waitFor({ timeout: 10000 });
await failures(texts("GIPHY Clips", "an MP4", "MP4", "clip"), "Clip");
d = await down(1);
await up();
await answer(d, "released");
await says(READY, "a Clip released");
await whole("a Clip released, beside the GIPHY mark");

eq(errors, [], "page errors");
console.log("UAT OK");
