// dev-browser UAT (QuickJS sandbox, Playwright Page API). Run via:
//   bash scripts/smoke-browser-loop.sh --uat scripts/uat/23-preview-media.js
// Headless only, fixture keys only (platform.Fake: nothing reaches the pasteboard). The preview's
// media (PREV-01, PREV-03): Clips play muted, slow files show a spinner, broken files leave no hole,
// and nothing goes on playing or loading once it is off the page. dev-browser's routes stall on
// images, so media is delayed or broken by a src hook inside the page.
const page = await browser.newPage();
const fail = (msg) => {
  throw new Error("UAT FAIL: " + msg);
};
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));

const input = page.locator("header input[role=combobox]");
const region = page.locator("[role=region][aria-label=Preview]");
const media = page.locator("[aria-label=Preview] img, [aria-label=Preview] video");
const video = page.locator("[aria-label=Preview] video");
const spinner = page.locator("[aria-label=Preview] .loading");
const center = page.locator("footer .center");
const same = (got, want, what) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${what}: ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const until = async (js, what) => {
  await page.waitForFunction(js, null, { timeout: 8000 }).catch(async () =>
    fail(`${what}; preview: ${await page.evaluate("document.querySelector('[aria-label=Preview] .box')?.innerHTML ?? 'closed'")}`),
  );
};
const rect = (loc) => loc.evaluate((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
// Waits for the preview's media to be exactly these [tag, file, alt or aria-label].
const shows = (want, what) =>
  until(
    `JSON.stringify([...document.querySelectorAll('[aria-label=Preview] img, [aria-label=Preview] video')]
      .map((e) => [e.tagName, (e.getAttribute('src') ?? '').split('/').pop(), e.getAttribute('alt') ?? e.getAttribute('aria-label')])) === ${JSON.stringify(JSON.stringify(want))}`,
    `${what}: want ${JSON.stringify(want)}`,
  );
const open = async () => {
  await input.press("Meta+y");
  await region.waitFor({ timeout: 2000 }).catch(() => fail("⌘Y did not open the preview"));
};
const shut = async (what) => {
  await input.press("Escape");
  await region.waitFor({ state: "detached", timeout: 2000 }).catch(() => fail(what + ": the preview stayed open"));
};
const tile0 = () => page.locator("#tile-0[aria-selected=true] img").waitFor({ timeout: 10000 });
// Selects tile i of the grid (0 first).
const goTo = async (i) => {
  await page.locator("#tile-" + i).click();
  await until(`document.querySelector('#tile-${i}').getAttribute('aria-selected') === 'true'`, "select tile " + i);
};
const broken = (file) => page.evaluate(`window.rules[${JSON.stringify(file)}] = 'broken'`);
const late = (file, ms) => page.evaluate(`window.rules[${JSON.stringify(file)}] = ${ms}`);
const heal = () => page.evaluate("Object.keys(window.rules).forEach((k) => delete window.rules[k])");

await page.setViewportSize({ width: 720, height: 480 });
await page.goto("http://127.0.0.1:9245/");
await page.locator("section.content[aria-busy=false]").waitFor({ timeout: 10000 });

// Hooks: rules[file] = 'broken' sends that media file to one the fixture answers 500, a number sets
// its src that many ms later (unless the src was removed meanwhile, as a real request would be
// dropped). window.media keeps every img and video the preview ever had. Bound calls are recorded.
await page.evaluate(`(() => {
  const rules = (window.rules = {});
  const attr = Element.prototype.setAttribute;
  const drop = Element.prototype.removeAttribute;
  for (const P of [HTMLImageElement.prototype, HTMLMediaElement.prototype]) {
    const owner = P === HTMLImageElement.prototype ? HTMLImageElement.prototype : HTMLMediaElement.prototype;
    const d = Object.getOwnPropertyDescriptor(owner, 'src');
    const set = (el, v) => {
      const token = (el.token = {});
      const file = String(v).split('/').pop();
      if (rules[file] === 'broken') d.set.call(el, String(v).replace(file, 'broken-' + file));
      else if (rules[file]) setTimeout(() => el.token === token && d.set.call(el, v), rules[file]);
      else d.set.call(el, v);
    };
    Object.defineProperty(P, 'src', { ...d, set(v) { set(this, v); } });
    P.setAttribute = function (n, v) { if (n === 'src') set(this, v); else attr.call(this, n, v); };
    P.removeAttribute = function (n) { if (n === 'src') this.token = {}; drop.call(this, n); };
  }
  window.media = [];
  new MutationObserver(() => {
    for (const el of document.querySelectorAll('[aria-label=Preview] img, [aria-label=Preview] video'))
      if (!window.media.includes(el)) window.media.push(el);
  }).observe(document.body, { childList: true, subtree: true });
  // When the spinner first became visible after the last key press, or 0.
  window.spin = { at: 0, from: 0 };
  addEventListener('keydown', () => (window.spin = { at: 0, from: performance.now() }), true);
  const watch = () => {
    const s = document.querySelector('[aria-label=Preview] .loading');
    if (s && !window.spin.at && getComputedStyle(s).visibility === 'visible') window.spin.at = performance.now() - window.spin.from;
    requestAnimationFrame(watch);
  };
  watch();
  const real = window.fetch.bind(window);
  window.calls = [];
  window.fetch = (url, init) => {
    const call = String(url).includes('/wails/runtime') ? JSON.parse(init.body).args : null;
    if (call) window.calls.push({ m: call.methodID, id: call.args?.[0]?.id });
    return real(url, init);
  };
})()`);
// Nothing off the page may still play or load.
const released = async (what) => {
  await page.waitForTimeout(100);
  same(
    await page.evaluate(`window.media.filter((e) => !e.isConnected && (e.hasAttribute('src') || (e.tagName === 'VIDEO' && (!e.paused || e.networkState !== 0))))
      .map((e) => e.tagName + ' ' + (e.getAttribute('src') ?? e.currentSrc))`),
    [],
    what + ": left loading or playing",
  );
};

await page.keyboard.press("Meta+1");
await page.locator(".card input").fill("uat-key-123");
await page.locator(".card input").press("Enter");
await tile0();
await until("!document.querySelector('footer .center').textContent.includes('key saved')", "the key toast stayed");

// 1. A fast item never shows the spinner.
await open();
await shows([["IMG", "giphy-1.gif", "GIPHY moment 1"]], "fast item");
await page.waitForTimeout(500);
same(await page.evaluate("window.spin.at"), 0, "spinner for a fast item (ms)");
await input.press("ArrowRight");
await shows([["IMG", "giphy-2.gif", "GIPHY moment 2"]], "fast step");
await page.waitForTimeout(500);
same(await page.evaluate("window.spin.at"), 0, "spinner after a fast step (ms)");
await released("after a step");
await shut("fast item");
await released("after Esc");

// 2. The full GIF 1200 ms late: the small one at once, the spinner after 300 ms, one image once there.
await goTo(2);
await late("giphy-3.gif", 1200);
await open();
if (!(await media.first().evaluate((e) => e.complete && e.naturalWidth > 0 && getComputedStyle(e).opacity === "1"))) fail("the small GIF is not there at once");
await page.waitForFunction("window.spin.at > 0", null, { timeout: 3000 }).catch(() => fail("no spinner for a slow GIF"));
const at = await page.evaluate("window.spin.at");
if (at < 280 || at > 600) fail("spinner after " + at + " ms, want 300");
same(await spinner.getAttribute("aria-label"), "Loading", "spinner name");
same(await spinner.getAttribute("role"), "status", "spinner role");
same(await rect(spinner), [16, 408, 24, 24], "spinner circle, bottom left");
same(
  await spinner.evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e).borderRadius, getComputedStyle(e).color, e.firstElementChild.className.split(" ")[0], e.firstElementChild.offsetWidth]),
  ["rgba(0, 0, 0, 0.6)", "50%", "rgb(255, 255, 255)", "spinner", 16],
  "spinner look",
);
await saveScreenshot(await page.screenshot(), "gifsmith-23-preview-loading.png");
await shows([["IMG", "giphy-3.gif", "GIPHY moment 3"]], "after the late GIF");
same(await spinner.count(), 0, "spinner after the GIF arrived");
await shut("late GIF");
await heal();

// 3. Stepping away from a slow item leaves no spinner, and its request is dropped.
await late("giphy-4.gif", 5000);
await goTo(3);
await open();
await spinner.waitFor({ state: "visible", timeout: 3000 }).catch(() => fail("no spinner on the slow item"));
await input.press("ArrowRight");
await shows([["IMG", "giphy-5.gif", "GIPHY moment 5"]], "step away from a slow item");
await page.waitForTimeout(500);
same([await spinner.count(), await page.evaluate("window.spin.at")], [0, 0], "spinner left behind");
await released("after stepping away from a slow item");
// A slow item closed within 300 ms.
await input.press("ArrowLeft");
await shut("slow item");
await released("after closing a slow item");
await heal();

// 4. The full GIF fails: the small one stays, named, no spinner, no message.
await broken("giphy-6.gif");
await goTo(5);
await open();
await shows([["IMG", "giphy-6-200w.gif", "GIPHY moment 6"]], "failed full GIF");
await page.waitForTimeout(500);
same([await spinner.count(), await page.evaluate("window.spin.at")], [0, 0], "spinner for a failed GIF");
same((await region.innerText()).trim(), "", "message for a failed full GIF");
if (!(await media.evaluate((e) => e.naturalWidth > 0 && getComputedStyle(e).opacity === "1"))) fail("the small GIF is not shown");
await shut("failed full GIF");
await heal();

// 5. The small one fails, the full one works: the full one shows.
await broken("giphy-7-200w.gif");
await late("giphy-7.gif", 700);
await goTo(5);
await open();
await input.press("ArrowRight");
await shows([["IMG", "giphy-7.gif", "GIPHY moment 7"]], "failed small GIF");
await until("getComputedStyle(document.querySelector('[aria-label=Preview] img')).opacity === '1'", "the full GIF stayed hidden");
same((await region.innerText()).trim(), "", "message for a failed small GIF");
await shut("failed small GIF");
await heal();

// 6. Both fail: the alert icon and the sentence; → goes on, ↵ still copies.
await broken("giphy-8.gif");
await broken("giphy-8-200w.gif");
await goTo(6);
await open();
await input.press("ArrowRight");
const sentence = page.locator("[aria-label=Preview] .dead");
const expectDead = async (text) => {
  await sentence.waitFor({ timeout: 8000 }).catch(() => fail("no broken-media sentence: " + text));
  same((await sentence.innerText()).trim(), text, "broken-media sentence");
  same(await media.count(), 0, "media of a broken item");
  same(await spinner.count(), 0, "spinner of a broken item");
  const icon = page.locator("[aria-label=Preview] .dead svg");
  const [ir, tr] = [await rect(icon), await rect(page.locator("[aria-label=Preview] .dead p"))];
  same([ir[2], ir[3], ir[0] + ir[2] / 2, tr[0] + tr[2] / 2, tr[1] - ir[1] - ir[3]].map(Math.round), [16, 16, 360, 360, 8], "icon and sentence, centred, 8px apart");
  same(
    await sentence.evaluate((e) => {
      const probe = (v) => {
        const s = e.appendChild(document.createElement("span"));
        s.style.color = `var(${v})`;
        const c = getComputedStyle(s).color;
        s.remove();
        return c;
      };
      return [getComputedStyle(e).fontSize, getComputedStyle(e).color === probe("--text-secondary"), getComputedStyle(e.querySelector("svg")).stroke === probe("--text-tertiary")];
    }),
    ["14px", true, true],
    "broken-media look",
  );
};
await expectDead("Couldn't load this GIF. Press ← → for another.");
await saveScreenshot(await page.screenshot(), "gifsmith-23-preview-broken.png");
await page.evaluate("void (window.calls.length = 0)");
await input.press("Enter");
await until("window.calls.some((c) => c.m === 1012912345 && c.id === 'giphy-8')", "↵ on a broken item did not call Copy");
await input.press("ArrowRight");
await shows([["IMG", "giphy-9.gif", "GIPHY moment 9"]], "→ from a broken item");
same(await sentence.count(), 0, "sentence after →");
await shut("broken item");
await heal();

// 7. A Clip plays by itself, muted and looped, without controls.
await page.keyboard.press("Meta+2");
await until("document.querySelector('input[role=combobox]').placeholder === 'Search GIPHY Clips'", "Clips tab");
await until("(document.querySelector('#tile-0 img')?.src ?? '').includes('/media/clip-')", "Clips grid");
await tile0();
await open();
await video.waitFor({ timeout: 3000 }).catch(() => fail("no video for a Clip"));
await video.evaluate((v) => {
  window.wrapped = false;
  let last = 0;
  v.addEventListener("timeupdate", () => {
    if (v.currentTime < last) window.wrapped = true;
    last = v.currentTime;
  });
});
await until("document.querySelector('[aria-label=Preview] video')?.currentTime > 0.2", "the Clip does not play");
same(
  await video.evaluate((v) => [v.paused, v.muted, v.loop, v.controls, v.hasAttribute("playsinline"), v.poster.split("/").pop(), v.getAttribute("src").split("/").pop()]),
  [false, true, true, false, true, "clip-1-200w.gif", "clip-1-720p.mp4"],
  "clip video",
);
await until("window.wrapped", "the Clip did not start again");
same([await spinner.count(), await video.evaluate((v) => v.paused)], [0, false], "looping Clip");
await input.press("ArrowRight");
await until("document.querySelector('[aria-label=Preview] video')?.currentTime > 0", "the next Clip does not play");
await released("after stepping from a playing Clip");
await shut("playing Clip");
await released("after closing a playing Clip");

// 8. A slow video shows the spinner over the poster.
await late("clip-3-720p.mp4", 1200);
await goTo(2);
await open();
await spinner.waitFor({ state: "visible", timeout: 3000 }).catch(() => fail("no spinner for a slow Clip"));
await until("document.querySelector('[aria-label=Preview] video')?.currentTime > 0", "the slow Clip does not play");
same(await spinner.count(), 0, "spinner once the Clip plays");
await shut("slow Clip");
await heal();

// 9. The video fails: the Clip's GIF takes its place, no message.
await broken("clip-4-720p.mp4");
await goTo(3);
await open();
await shows([["IMG", "clip-4-200w.gif", "GIPHY clip 4, MP4"]], "failed video");
same([await spinner.count(), (await region.innerText()).trim()], [0, "MP4"], "failed video: spinner, text");
await released("after the video failed");
await shut("failed video");
await heal();

// 10. Video and GIF both fail: the MP4 sentence.
await broken("clip-5-720p.mp4");
await broken("clip-5-200w.gif");
await goTo(3);
await open();
await input.press("ArrowRight");
await expectDead("Couldn't load this MP4. Press ← → for another.");
await shut("broken Clip");
await released("after a broken Clip");
await heal();

if (errors.length) fail("page error: " + errors[0]);
console.log("UAT OK");
