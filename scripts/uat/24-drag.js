// dev-browser UAT (QuickJS sandbox, Playwright Page API). Run via:
//   bash scripts/smoke-browser-loop.sh --uat scripts/uat/24-drag.js
// Headless only, fixture keys only. One drag from a tile through real Go to Recents: the platform is
// platform.Fake, which reports a drop at once, so no drag session exists and nothing leaves the
// browser. page.mouse stays inside that browser. A fetch wrapper inside the page records the bound calls.
const fail = (msg) => {
  throw new Error("UAT FAIL: " + msg);
};
const eq = (got, want, what) => JSON.stringify(got) === JSON.stringify(want) || fail(`${what}: ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const errors = [];
const SERVICES = "/bindings/gifsmith/internal/services/index.ts";
const ACTIONS = "/bindings/gifsmith/internal/services/actionservice.ts";

const page = await browser.newPage();
page.on("pageerror", (e) => errors.push(String(e)));
await page.setViewportSize({ width: 720, height: 480 });
await page.goto("http://127.0.0.1:9245/");
await page.locator("section.content[aria-busy=false]").waitFor({ timeout: 10000 });

// The $Call.ByID numbers, from the generated binding as Vite serves it.
const id = await page.evaluate(async (path) => {
  const text = await (await fetch(path)).text();
  const of = (name) => Number(text.match(new RegExp(`function ${name}\\([^]*?\\$Call\\.ByID\\((\\d+)`))?.[1]);
  return { drag: of("Drag"), copy: of("Copy") };
}, ACTIONS);
if (!id.drag || !id.copy) fail("no method IDs in the bindings: " + JSON.stringify(id));

await page.evaluate(`(() => {
  const real = window.fetch;
  const uat = (window.uat = { drags: [], ends: [], copies: 0 });
  window.fetch = async (url, init) => {
    if (!String(url).includes("/wails/runtime")) return real(url, init);
    const a = JSON.parse(init.body).args;
    if (a?.methodID === ${id.copy}) uat.copies++;
    if (a?.methodID !== ${id.drag}) return real(url, init);
    uat.drags.push([a.args[0].provider, a.args[0].id, a.args[0].query ?? ""]);
    const res = await real(url, init);
    uat.ends.push(res.ok ? await res.clone().text() : res.status); // a string result is sent as text/plain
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

eq(await page.evaluate("window.uat.copies"), 0, "ActionService.Copy calls");
eq(errors, [], "page errors");
console.log("UAT OK");
