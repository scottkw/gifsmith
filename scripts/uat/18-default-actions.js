// dev-browser UAT (QuickJS sandbox, Playwright Page API). Run via:
//   bash scripts/smoke-browser-loop.sh --uat scripts/uat/18-default-actions.js
// Headless only, against the -tags server build (platform.Fake: nothing reaches the pasteboard).
// Page A is the panel, page B the Settings window's page. ↵/⌘↵ run the actions chosen in General;
// choosing the other key's action swaps them, on Klipy as anywhere else (KLPY-01); a Clip with nothing
// to link falls back to the file actions (04 IN-F10). Fixture keys only.
const fail = (msg) => {
  throw new Error("UAT FAIL: " + msg);
};
const errors = [];
const A = await browser.newPage();
A.on("pageerror", (e) => errors.push("A: " + String(e)));
await A.setViewportSize({ width: 720, height: 480 });
await A.goto("http://127.0.0.1:9245/");
await A.locator("section.content[aria-busy=false]").waitFor({ timeout: 10000 });
await A.keyboard.press("Meta+4");
await A.waitForFunction("document.querySelector('input[role=combobox]').placeholder === 'Search The Finer Gifs Club'", null, { timeout: 5000 });
const input = A.locator("header input[role=combobox]");
const hints = A.locator("footer .hints");
const toast = (text, tone = "success") => A.locator(`footer .center${tone ? "." + tone : ""}`, { hasText: text }).waitFor({ timeout: 5000 });
await input.fill("dwight");
await A.locator("#tile-0[aria-selected=true] img").waitFor({ timeout: 10000 });
const hintText = async () => (await hints.innerText()).replace(/\s+/g, " ").trim();
if ((await hintText()) !== "↵ Copy ⌘↵ Paste ⌘K Actions") fail("default hints " + (await hintText()));

const B = await browser.newPage();
B.on("pageerror", (e) => errors.push("B: " + String(e)));
await B.setViewportSize({ width: 640, height: 520 });
await B.goto("http://127.0.0.1:9245/settings.html");
await B.getByRole("heading", { name: "General" }).waitFor({ timeout: 10000 });
const primary = B.getByRole("combobox", { name: "Primary action (↵)" });
const secondary = B.getByRole("combobox", { name: "Secondary action (⌘↵)" });
if ((await primary.inputValue()) !== "copy" || (await secondary.inputValue()) !== "paste") fail("defaults " + (await primary.inputValue()) + "/" + (await secondary.inputValue()));
const opts = await primary.evaluate((el) => [...el.options].map((o) => o.text).join(","));
if (opts !== "Copy GIF,Paste GIF,Copy Link,Paste Link,Copy Markdown,Paste Markdown,Download GIF") fail("options " + opts);
if ((await B.locator("[role=tabpanel]").innerText()).includes("Klipy")) fail("General still mentions Klipy");
await saveScreenshot(await B.screenshot(), "gifsmith-18-default-actions.png");

// Primary → Copy Link: the panel's hint follows and ↵ copies the link.
await primary.selectOption("copyLink");
await A.waitForFunction("document.querySelector('footer .hints')?.innerText.replace(/\\s+/g, ' ').trim() === '↵ Copy Link ⌘↵ Paste ⌘K Actions'", null, { timeout: 3000 }).catch(async () =>
  fail("hints after Primary Copy Link: " + (await hintText())),
);
await A.bringToFront();
await input.press("Enter");
await toast("Copied link");
await input.press("ArrowRight"); // clears the toast
await input.press("ArrowLeft");

// Secondary → Copy Link (the primary's action): the two swap.
await secondary.selectOption("copyLink");
await B.waitForFunction("document.querySelector('select[aria-labelledby=primary-label]').value === 'paste'", null, { timeout: 3000 }).catch(async () =>
  fail("primary after the swap is " + (await primary.inputValue())),
);
if ((await secondary.inputValue()) !== "copyLink") fail("secondary after the swap is " + (await secondary.inputValue()));

// Klipy works like GIPHY: the chosen actions, every file row, and downloads.
await A.bringToFront();
await A.keyboard.press("Meta+3");
const field = A.locator(".card input");
await field.waitFor({ timeout: 5000 });
await field.fill("uat-key-123");
await field.press("Enter");
await A.locator("#tile-0[aria-selected=true] img").waitFor({ timeout: 10000 });
if ((await hintText()) !== "↵ Paste ⌘↵ Copy Link ⌘K Actions") fail("Klipy hints " + (await hintText()));
const dialog = A.locator("[role=dialog][aria-label=Actions]");
await input.press("Meta+k");
await dialog.waitFor({ timeout: 2000 });
const labels = (await dialog.locator("[role=option]").allInnerTexts()).map((t) => t.split("\n")[0].trim());
const want = "Copy GIF,Paste GIF,Copy Link,Paste Link,Copy Markdown,Paste Markdown,Download GIF,Copy Square GIF,Paste Square GIF,Add to Favorites,Preview,Show Details";
if (labels.join(",") !== want) fail("Klipy menu rows " + labels.join(","));
await dialog.locator("input[role=combobox]").press("Escape");
await dialog.waitFor({ state: "detached", timeout: 2000 });
await input.press("Enter"); // platform.Fake has no Accessibility: paste copies and says so
await toast("Copied — press ⌘V to paste", "");
await input.press("ArrowRight");
await input.press("ArrowLeft");
await input.press("Meta+s");
await toast("Downloaded to");
await A.locator("footer button", { hasText: "Show in Finder" }).waitFor({ timeout: 3000 });
// The busy overlay and the error copy name Klipy, as they name GIPHY.
await A.evaluate(`(() => {
  const real = window.fetch.bind(window);
  window.fetch = async (u, o) => {
    if (!String(o?.body ?? "").includes("2459290364")) return real(u, o);
    await new Promise((d) => (window.__release = d));
    return new Response(JSON.stringify({ kind: "RuntimeError", message: "x", cause: { kind: "not_media" } }), { status: 422, headers: { "Content-Type": "application/json" } });
  };
})()`);
await input.press("Meta+s");
await A.locator("#tile-0 .overlay").waitFor({ timeout: 3000 });
await toast("Downloading…", "");
await A.evaluate("window.__release()");
await toast("Klipy sent something that isn't a GIF. Nothing was saved. Try another GIF.", "error");
if (await A.locator("#tile-0 .overlay").count()) fail("overlay left after the error");

await B.getByRole("tab", { name: "Downloads", exact: true }).click();
await B.getByRole("heading", { name: "Downloads" }).waitFor({ timeout: 3000 });
if ((await B.locator("[role=tabpanel]").innerText()).includes("Klipy")) fail("Downloads still mentions Klipy");

// A Clip with no GIF URL has nothing to link: ↵ and ⌘↵ fall back to the file actions on it, and the
// chosen text actions stay on the clip beside it (04 IN-F10). The first Clips result loses its URL.
await B.getByRole("tab", { name: "General", exact: true }).click();
await B.getByRole("heading", { name: "General" }).waitFor({ timeout: 3000 });
await primary.selectOption("copyLink");
await secondary.selectOption("pasteMarkdown");
await A.bringToFront();
await A.reload(); // the footer still offers Automatic Paste from the Klipy paste
await A.locator("section.content[aria-busy=false]").waitFor({ timeout: 10000 });
await A.keyboard.press("Meta+1");
await field.waitFor({ timeout: 5000 });
await field.fill("uat-key-123");
await field.press("Enter");
await A.waitForFunction("!document.querySelectorAll('[role=tab]')[1].hasAttribute('aria-disabled')", null, { timeout: 5000 });
await A.evaluate(`(() => {
  const real = window.fetch.bind(window);
  window.fetch = async (u, o) => {
    const res = await real(u, o);
    if (!String(o?.body ?? "").includes('"methodID":1523759459,"args":["clips"')) return res;
    const page = await res.json();
    page.items[0].gifUrl = "";
    return new Response(JSON.stringify(page), { headers: { "Content-Type": "application/json" } });
  };
})()`);
await A.keyboard.press("Meta+2");
await A.locator("#tile-1 img").waitFor({ timeout: 10000 });
await A.locator("#tile-0[aria-selected=true]").waitFor({ timeout: 2000 });
if ((await hintText()) !== "↵ Copy ⌘↵ Paste ⌘K Actions") fail("hints on a Clip with no GIF URL: " + (await hintText()));
await input.press("Meta+k");
await dialog.waitFor({ timeout: 2000 });
const rows = (await dialog.locator("[role=option]").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
if (rows[0] !== "Copy MP4 ↵" || rows[1] !== "Paste MP4 ⌘↵") fail("menu on a Clip with no GIF URL: " + rows.join(","));
await dialog.locator("input[role=combobox]").press("Escape");
await dialog.waitFor({ state: "detached", timeout: 2000 });
await input.press("ArrowRight");
if ((await hintText()) !== "↵ Copy Link ⌘↵ Paste Markdown ⌘K Actions") fail("hints on a Clip with a GIF: " + (await hintText()));
await input.press("ArrowLeft");
await input.press("Enter");
await toast("Copied MP4");
await input.press("ArrowRight");
await input.press("ArrowLeft");
await input.press("Meta+Enter");
await toast("press ⌘V to paste", "");

if (errors.length) fail("page error: " + errors[0]);
console.log("UAT OK");
