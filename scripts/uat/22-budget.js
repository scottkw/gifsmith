// dev-browser UAT (QuickJS sandbox, Playwright Page API). Run via:
//   UAT_SEED_BUDGET=60,80 bash scripts/smoke-browser-loop.sh --uat scripts/uat/22-budget.js
// Headless only, fixture keys only. The request estimate (BUDG-01): the panel note's thresholds and
// views and its fit beside the spinner and a long query. The seed leaves GIPHY 40 and Klipy 20.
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
const note = page.locator("header .note");
const placeholder = (want) =>
  page.waitForFunction(`document.querySelector('input[role=combobox]').placeholder === ${JSON.stringify(want)}`, null, {
    timeout: 5000,
  });
const tab = async (n, want) => {
  await page.keyboard.press(`Meta+${n}`);
  await placeholder(want);
};
// What Go counted.
const left = () =>
  page.evaluate(() => import("/bindings/gifsmith/internal/services/index.ts").then((m) => m.SettingsService.RequestsLeft()));
// One uncached provider call, as the Keys pane's Test button makes.
const testKey = () =>
  page.evaluate(() => import("/bindings/gifsmith/internal/services/index.ts").then((m) => m.SettingsService.TestKey("giphy")));
const noteText = async () => ((await note.count()) ? (await note.innerText()).trim() : "");
const shows = (want) =>
  page
    .waitForFunction(`(document.querySelector('header .note')?.textContent.trim() ?? '') === ${JSON.stringify(want)}`, null, { timeout: 5000 })
    .catch(async () => fail(`note "${await noteText()}", want "${want}" (Go: ${JSON.stringify(await left())})`));
const spendTo = async (n) => {
  for (let i = 0; i < 100 && (await left()).giphy > n; i++) await testKey();
  if ((await left()).giphy !== n) fail(`GIPHY estimate ${(await left()).giphy}, want ${n}`);
};
const warns = () => note.evaluate((el) => el.classList.contains("warn") && !!el.querySelector("svg"));
const saveKey = async (label) => {
  await page.locator(".card input").fill("uat-key-123");
  await page.getByRole("button", { name: "Save Key" }).click();
  await page.locator("footer", { hasText: `${label} key saved` }).waitFor({ timeout: 8000 });
  await page.locator("#tile-0").waitFor({ timeout: 8000 });
};

// 1. A setup card shows no note, whatever the estimate (Klipy has 20 left and no key).
if (JSON.stringify(await left()) !== JSON.stringify({ giphy: 40, klipy: 20 })) fail("seed: " + JSON.stringify(await left()));
await tab(3, "Search KLIPY");
await page.locator(".card input").waitFor({ timeout: 5000 });
if (await note.count()) fail("note on a setup card");

// 2. Both keys saved: the save and the Clips probe are counted; above 25 the note takes no space.
await tab(1, "Search GIPHY");
await saveKey("GIPHY");
await page.waitForFunction("!document.querySelectorAll('[role=tab]')[1].hasAttribute('aria-disabled')", null, { timeout: 8000 });
if ((await left()).giphy !== 38) fail("after saving the GIPHY key and its Clips probe: " + (await left()).giphy);
if (await note.count()) fail("note above 25");
await spendTo(26);
if (await note.count()) fail("note at 26");

// 3. One search moves the number without a reload, and the note appears at 25.
await input.fill("cats");
await page.locator("#tile-0").waitFor({ timeout: 8000 });
await shows("about 25 left");
if (await warns()) fail("warning at 25");
const label = "About 25 of 100 GIPHY and Clips requests left this hour (estimate)";
if ((await note.getAttribute("title")) !== label || (await note.getAttribute("aria-label")) !== label) fail("note label " + (await note.getAttribute("title")));
if ((await input.getAttribute("aria-describedby")) !== "request-note") fail("the input does not point at the note");
if ((await note.getAttribute("tabindex")) !== null || (await note.getAttribute("aria-live")) !== null) fail("the note is focusable or live");
await spendTo(11);
await shows("about 11 left");
if (await warns()) fail("warning at 11");
await spendTo(10);
await shows("about 10 left");
if (!(await warns())) fail("no warning icon and class at 10");
const [color, destructive] = await note.evaluate((el) => {
  const probe = document.body.appendChild(document.createElement("span"));
  probe.style.color = "var(--destructive)";
  const c = [getComputedStyle(el).color, getComputedStyle(probe).color];
  probe.remove();
  return c;
});
if (color !== destructive) fail(`warning colour ${color}, want ${destructive}`);
await saveScreenshot(await page.screenshot(), "gifsmith-22-note-warning.png");

// 4. Views: Clips shares GIPHY's count, Klipy has its own, Finer Gifs has none; a library tab
// follows what it holds, filtered or not.
await tab(2, "Search GIPHY Clips");
await page.locator("#tile-0").waitFor({ timeout: 8000 });
await shows(`about ${(await left()).giphy} left`);
await tab(3, "Search KLIPY");
if (await note.count()) fail("note on Klipy's setup card");
await saveKey("Klipy");
await shows("about 19 left");
await tab(4, "Search The Finer Gifs Club");
if (await note.count()) fail("note on Finer Gifs");
if ((await input.getAttribute("aria-describedby")) !== null) fail("aria-describedby without a note");
await tab(5, "Search Favorites");
if (await note.count()) fail("note on empty Favorites");
await tab(1, "Search GIPHY");
await page.locator("#tile-0").waitFor({ timeout: 8000 });
await input.press("Meta+Shift+F");
await page.locator("#tile-0 .fav").waitFor({ timeout: 5000 });
await tab(5, "Search Favorites");
await shows(`about ${(await left()).giphy} left`);
await input.fill("zzz");
await page.locator("section.content", { hasText: "No matches" }).waitFor({ timeout: 3000 });
await shows(`about ${(await left()).giphy} left`);
await input.fill("");
await tab(6, "Search Recents");
if (await note.count()) fail("note on Recents with no GIPHY entry");

// 5. At 0 the note says so and a search is still sent.
await tab(1, "Search GIPHY");
await spendTo(0);
await shows("about 0 left");
await input.fill("dogs");
await page.waitForFunction("(document.querySelector('#tile-0')?.getAttribute('aria-label') || '').length > 0 && !document.querySelector('.spinner.busy')", null, {
  timeout: 8000,
});
if ((await page.locator("section.content h2").count()) !== 0) fail("a search at 0 left did not show results");
await shows("about 0 left");

// 6. Overflow (E1 backstop): warning note, spinner and a 60-character query at 720px.
const long = "slow " + "abcdefghij".repeat(6).slice(0, 55);
await input.fill(long);
await page.locator("header .spinner.busy").waitFor({ timeout: 5000 });
const fit = await page.evaluate(() => {
  const box = (s) => document.querySelector(s).getBoundingClientRect();
  const n = document.querySelector("header .note");
  return {
    header: box("header.search").right,
    note: box("header .note").right,
    noteLeft: box("header .note").left,
    spinner: box("header .spinner.busy").right,
    input: box("header input").right,
    cut: n.scrollWidth > n.clientWidth || n.scrollHeight > n.clientHeight,
    height: box("header .note").height,
    wide: document.documentElement.scrollWidth,
  };
});
if (fit.note > fit.header - 15 || fit.spinner > fit.noteLeft || fit.input > fit.spinner || fit.cut || fit.height > 20 || fit.wide > 720)
  fail("overflow " + JSON.stringify(fit));
await saveScreenshot(await page.screenshot(), "gifsmith-22-note-overflow.png");

if (errors.length) fail("page error: " + errors[0]);
console.log("UAT OK");
