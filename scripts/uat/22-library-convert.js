// dev-browser UAT (QuickJS sandbox, Playwright Page API). Run via:
//   UAT_SEED_V1_FAVORITES=mixed bash scripts/smoke-browser-loop.sh --uat scripts/uat/22-library-convert.js
// Headless only, fixture keys only. favorites.json is seeded in release 1.0.x's format. The running
// app opens it converted: same order and times, GIPHY and Clips as IDs, Finer Gifs in full. A copy
// with a search text then names its recent, and an entry known by its ID alone is favorited and
// removed. The harness then checks the files: version 2, with the seed kept byte for byte as .v1.bak.
const page = await browser.newPage();
const fail = (msg) => {
  throw new Error("UAT FAIL: " + msg);
};
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));

await page.setViewportSize({ width: 720, height: 480 });
await page.goto("http://127.0.0.1:9245/");
await page.locator("section.content[aria-busy=false]").waitFor({ timeout: 10000 });
const call = (service, name, ...args) =>
  page.evaluate(
    ([service, name, args]) => import("/bindings/gifsmith/internal/services/index.ts").then((m) => m[service][name](...args)),
    [service, name, args],
  );

const snap = await call("LibraryService", "Load");
if (snap.unreadable.length) fail("unreadable " + JSON.stringify(snap.unreadable));
const got = snap.favorites.map((e) => `${e.gif.provider}:${e.gif.id}@${e.at}`).join(" ");
const want = "giphy:giphy-2@5000 finergifs:office-2@4000 clips:clip-1@3000 giphy:giphy-1@2000 finergifs:office-1@1000";
if (got !== want) fail(`favorites ${got}, want ${want}`);
for (const { gif } of snap.favorites) {
  if (gif.isClip !== (gif.provider === "clips")) fail(`isClip of ${gif.id} is ${gif.isClip}`);
  if (gif.provider === "finergifs") {
    if (!gif.title.startsWith("Office moment") || !gif.previewUrl.endsWith(`/media/${gif.id}.gif`) || !gif.downloadUrl)
      fail("Finer Gifs entry lost fields: " + JSON.stringify(gif));
  } else if (gif.title || gif.previewUrl || gif.downloadUrl) fail("GIPHY data kept: " + JSON.stringify(gif));
}

// The panel lists it: not "Couldn't load Favorites", and not an empty list.
await page.keyboard.press("Meta+5");
await page.locator(".header", { hasText: "Finer Gifs · 2" }).waitFor({ timeout: 5000 });
await page.locator(".header", { hasText: "GIPHY · 2" }).waitFor({ timeout: 5000 });
await saveScreenshot(await page.screenshot(), "gifsmith-22-library-convert.png");

// The search that found a GIF is the recent's name; a copy without one keeps it.
await call("SettingsService", "SaveKey", "giphy", "uat-key-123");
const [gif] = (await call("GifService", "Details", "giphy", ["giphy-3"])).items;
const newest = async () => (await call("LibraryService", "Load")).recents[0];
for (const query of [" office ", ""]) {
  await call("ActionService", "Copy", { ...gif, query });
  const e = await newest();
  if (e.gif.id !== "giphy-3" || e.query !== "office" || e.gif.title || e.gif.downloadUrl)
    fail(`recent after a copy with ${JSON.stringify(query)}: ${JSON.stringify(e)}`);
}

// Only the ID is needed to favorite and to remove.
const bare = { provider: "giphy", id: "giphy-9" };
const added = await call("LibraryService", "SetFavorite", bare, true);
if (added.favorites[0].gif.id !== "giphy-9" || added.favorites[0].query) fail("ID-only favorite " + JSON.stringify(added.favorites[0]));
const removed = await call("LibraryService", "SetFavorite", bare, false);
if (removed.favorites.length !== 5) fail(`${removed.favorites.length} favorites after removing it, want 5`);

if (errors.length) fail("page errors: " + errors.join("; "));
console.log("UAT OK");
