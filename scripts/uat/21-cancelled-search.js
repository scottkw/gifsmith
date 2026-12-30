// dev-browser UAT (QuickJS sandbox, Playwright Page API). Run via:
//   bash scripts/smoke-browser-loop.sh --uat scripts/uat/21-cancelled-search.js
const fail = (msg) => {
  throw new Error("UAT FAIL: " + msg);
};
const failures = [];
const run = async (name, q, mode, wantStatus) => {
  const P = await browser.newPage();
  const errors = [];
  P.on("pageerror", (e) => errors.push(String(e)));
  await P.goto("http://127.0.0.1:9245/");
  await P.locator("section.content[aria-busy=false]").waitFor({ timeout: 10000 });
  await P.keyboard.press("Meta+4");
  await P.waitForFunction("document.querySelector('input[role=combobox]').placeholder === 'Search The Finer Gifs Club'", null, { timeout: 5000 });
  await P.evaluate(`(() => {
    window.__done = 0;
    window.__status = 0;
    let n = 0;
    const real = window.fetch.bind(window);
    window.fetch = async (u, o) => {
      if (!String(o?.body ?? "").includes("3209641698") || ++n > 1) return real(u, o);
      if ("${mode}" === "before") await new Promise((d) => setTimeout(d, 1500));
      const r = await real(u, o);
      if ("${mode}" === "late") await new Promise((d) => setTimeout(d, 1500));
      window.__status = r.status;
      setTimeout(() => window.__done++, 300);
      return r;
    };
  })()`);
  const input = P.locator("header input[role=combobox]");
  await input.fill(q);
  await P.waitForTimeout(800);
  await input.fill("dwight");
  await P.waitForFunction("window.__done === 1", null, { timeout: 15000 });
  const status = await P.evaluate("window.__status");
  if (status !== wantStatus) failures.push(`${name}: Go answered ${status}, want ${wantStatus}`);
  if (errors.length) failures.push(`${name}: ${errors[0].slice(0, 160)}`);
  await P.close();
};
await run("cancel while Go is searching", "slow", "plain", 200);
await run("Go already failed", "boom", "late", 422);
await run("cancel overtakes the call", "boom", "before", 422);
if (failures.length) fail(failures.join("; "));
console.log("UAT OK");
