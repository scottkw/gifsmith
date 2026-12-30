// dev-browser UAT (QuickJS sandbox, Playwright Page API). Run via:
//   FAKE_UPDATE=tamper bash scripts/smoke-browser-loop.sh --uat scripts/uat/20-update-fail.js
// Headless only, against the -tags server build: the fixture offers 9.9.0 with a digest that does
// not match the download, so Go deletes the file and opens nothing (U-E3).
const fail = (msg) => {
  throw new Error("UAT FAIL: " + msg);
};
const errors = [];

const B = await browser.newPage();
B.on("pageerror", (e) => errors.push("B: " + String(e)));
await B.setViewportSize({ width: 640, height: 520 });
await B.goto("http://127.0.0.1:9245/settings.html");
await B.getByRole("heading", { name: "General" }).waitFor({ timeout: 10000 });

const row = B.locator(".row").filter({ has: B.locator("#updates") });
await B.getByRole("button", { name: "Check for Updates…", exact: true }).click();
await row.getByText("Gifsmith 9.9.0 is available. You have 1.1.0.", { exact: true }).waitFor({ timeout: 5000 });
await B.getByRole("button", { name: "Download and Open…", exact: true }).click();
const alert = row.locator("[role=alert]");
await alert.filter({ hasText: "The download didn't pass the signature check, so Gifsmith deleted it. Nothing was opened." }).waitFor({ timeout: 10000 });
await B.getByRole("button", { name: "Download and Open…", exact: true }).waitFor({ timeout: 3000 });
if (await row.locator("progress").count()) fail("a progress bar remains after the failure");
await row.getByText("Gifsmith 9.9.0 is available. You have 1.1.0.", { exact: true }).waitFor({ timeout: 3000 });
await saveScreenshot(await B.screenshot(), "gifsmith-20-update-fail.png");

// 04 IN-07: events and call results arrive on separate channels, so a manual attempt's own start
// event can come after its failure. The calls are refused here (no Go, no events), then the events
// are sent late by hand. Method IDs from bindings/.../updateservice.ts.
await B.evaluate(`(() => {
  const real = window.fetch.bind(window);
  window.fetch = async (u, o) => {
    const body = String(o?.body ?? "");
    const kind = body.includes("1115872461") ? "update_check_failed" : body.includes("3960671023") ? "update_download_failed" : "";
    if (!kind) return real(u, o);
    return new Response(JSON.stringify({ kind: "RuntimeError", message: "x", cause: { kind } }), { status: 422, headers: { "Content-Type": "application/json" } });
  };
})()`);
const update = async (state, done = 0) => {
  const data = { state, current: "1.1.0", latest: "9.9.0", done, total: 100 };
  await B.evaluate(`window._wails.dispatchWailsEvent({ name: "update:status", data: ${JSON.stringify(data)} })`);
  await B.waitForTimeout(100);
};
const lateKeeps = async (button, message, events) => {
  await B.getByRole("button", { name: button, exact: true }).click();
  await alert.filter({ hasText: message }).waitFor({ timeout: 5000 });
  for (const [state, done] of events) await update(state, done);
  if (!(await alert.filter({ hasText: message }).count())) fail(`late ${events[0][0]} event cleared: ${message}`);
};
await lateKeeps("Check for Updates…", "Couldn't check for updates.", [["checking"], ["available"]]);
// An automatic attempt afterwards still retires the error.
await update("checking");
if (await alert.filter({ hasText: "Couldn't check" }).count()) fail("a new attempt kept the old error");
await update("available");
// A download's progress repeats the state; none of it retires the failure.
await lateKeeps("Download and Open…", "Couldn't download Gifsmith 9.9.0.", [["downloading", 0], ["downloading", 50], ["available"]]);
await update("downloading");
if (await alert.filter({ hasText: "Couldn't download" }).count()) fail("a new download kept the old error");

if (errors.length) fail("page error: " + errors[0]);
console.log("UAT OK");
