// dev-browser UAT (QuickJS sandbox, Playwright Page API). Run via:
//   bash scripts/smoke-browser-loop.sh --uat scripts/uat/23-preview-media.js
// Headless only, fixture keys only (platform.Fake: nothing reaches the pasteboard). The preview's
// media (PREV-01, PREV-03): Clips play muted, slow files show a spinner, broken files leave no hole,
// and nothing goes on playing or loading once it is off the page. With Reduce Motion it is a still
// with a Play button (⌘P). dev-browser's routes stall on images, so media is delayed or broken by a
// src hook inside the page; a cross-origin canvas cannot be read, so its pixels come from screenshots.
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
// The preview's media as [tag, file, alt or aria-label].
const listed = () =>
  media.evaluateAll((els) => els.map((e) => [e.tagName, (e.getAttribute("src") ?? "").split("/").pop(), e.getAttribute("alt") ?? e.getAttribute("aria-label")]));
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
  window.fired = []; // late files that were still wanted when their time came
  window.videoAsImage = [];
  const attr = Element.prototype.setAttribute;
  const drop = Element.prototype.removeAttribute;
  for (const P of [HTMLImageElement.prototype, HTMLMediaElement.prototype]) {
    const owner = P === HTMLImageElement.prototype ? HTMLImageElement.prototype : HTMLMediaElement.prototype;
    const d = Object.getOwnPropertyDescriptor(owner, 'src');
    const set = (el, v) => {
      const token = (el.token = {});
      const file = String(v).split('/').pop();
      if (el instanceof HTMLImageElement && file.endsWith('.mp4')) window.videoAsImage.push(file);
      if (rules[file] === 'broken') d.set.call(el, String(v).replace(file, 'broken-' + file));
      else if (rules[file]) setTimeout(() => el.token === token && (window.fired.push(file), d.set.call(el, v)), rules[file]);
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
    const res = real(url, init);
    if (!window.noGifUrl || !call) return res;
    return res.then(async (r) => {
      const body = await r.json();
      body.items?.forEach((i) => delete i.gifUrl);
      return new Response(JSON.stringify(body), { status: r.status, headers: { 'Content-Type': 'application/json' } });
    });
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
await shows([["IMG", "", "GIPHY moment 7"]], "the broken small GIF is taken away while the full one loads");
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

// ---- Reduce Motion (PREV-03): a still, a Play button and ⌘P. ----
const canvas = page.locator("[aria-label=Preview] canvas");
const button = (name) => page.locator("[aria-label=Preview]").getByRole("button", { name, exact: true });
const motion = async (reduce) => page.emulateMedia({ reducedMotion: reduce ? "reduce" : "no-preference" });
const setHidden = (hidden) =>
  page.evaluate(`Object.defineProperty(document, 'hidden', { configurable: true, get: () => ${hidden} }); document.dispatchEvent(new Event('visibilitychange'))`);
const provider = async (key, placeholder) => {
  await page.keyboard.press(key);
  await until(`document.querySelector('input[role=combobox]').placeholder === ${JSON.stringify(placeholder)}`, placeholder);
};
// The fixture's first-frame colour of a media file: FNV-1a of its name.
const colour = (name) => {
  let h = 0x811c9dc5;
  for (const ch of name) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0;
  return [h & 255, (h >> 8) & 255, (h >> 16) & 255];
};
// The screen pixel above the fixture's white bar, inside the contained picture.
const pixel = async () => {
  const png = await page.screenshot({ clip: { x: 360, y: 94, width: 1, height: 1 } });
  return page.evaluate(async (bytes) => {
    const bmp = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: "image/png" }));
    const g = new OffscreenCanvas(1, 1).getContext("2d");
    g.drawImage(bmp, 0, 0);
    return [...g.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  }, Array.from(png));
};
const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 8);
const drawn = async (name, what) => {
  let got;
  for (let i = 0; i < 80; i++) {
    got = await pixel();
    if (near(got, colour(name))) return;
    await page.waitForTimeout(100);
  }
  fail(`${what}: pixel ${got}, want ${colour(name)} (${name})`);
};
// Nothing that can move is in the page for the shown item, hidden grid included.
const still = async (file, what) => {
  await button("Play").waitFor({ timeout: 3000 }).catch(() => fail(what + ": no Play button"));
  same(
    await page.evaluate(`[[...document.querySelectorAll('img, video')].map((e) => (e.getAttribute('src') ?? '').split('/').pop())
      .filter((f) => f === ${JSON.stringify(file + ".gif")} || f === ${JSON.stringify(file + "-200w.gif")}),
      document.querySelectorAll('[aria-label=Preview] img, video').length, document.querySelectorAll('[aria-label=Preview] canvas').length]`),
    [[], 0, 1],
    what + ": [moving elements of the item, preview media and videos, canvases]",
  );
  same(await canvas.evaluate((e) => getComputedStyle(e).visibility), "visible", what + ": canvas");
};
const playing = async (what) => {
  await button("Pause").waitFor({ timeout: 3000 }).catch(() => fail(what + ": no Pause button"));
  await until("getComputedStyle(document.querySelector('[aria-label=Preview] canvas')).visibility === 'hidden'", what + ": the still stayed on top");
};
const inputFocused = () => page.evaluate("document.activeElement === document.querySelector('header input[role=combobox]')");
await page.evaluate("addEventListener('keydown', (e) => (window.prevented = e.defaultPrevented))");

// 11. A GIF: a still from the small file, then from the full one, no animated element anywhere.
await provider("Meta+1", "Search GIPHY");
await tile0();
await motion(true);
await late("giphy-1.gif", 2000);
await open();
await drawn("giphy-1-200w", "first still");
await still("giphy-1", "a GIF under Reduce Motion");
same(await canvas.evaluate((e) => [e.getAttribute("role"), e.getAttribute("aria-label")]), ["img", "GIPHY moment 1"], "canvas name");
await spinner.waitFor({ state: "visible", timeout: 3000 }).catch(() => fail("no spinner while the full still loads"));
await drawn("giphy-1", "still from the full GIF");
await until("!document.querySelector('[aria-label=Preview] .loading')", "spinner after the full still");
await heal();

// 12. The button: look, place, keyboard attributes; a click plays and pauses and keeps the focus.
const play = button("Play");
same((await play.innerText()).replace(/\s+/g, " ").trim(), "Play ⌘P", "button text");
const b = await rect(play);
same([b[0] + b[2], b[1] + b[3], b[3]], [704, 432, 32], "button: right, bottom, height");
same(
  await play.evaluate((e) => [e.tabIndex, e.getAttribute("aria-keyshortcuts"), e.querySelector("[aria-hidden=true]")?.textContent, ...["backgroundColor", "color", "borderRadius", "paddingLeft", "fontSize", "fontWeight"].map((p) => getComputedStyle(e)[p])]),
  [-1, "Meta+P", "⌘P", "rgba(0, 0, 0, 0.6)", "rgb(255, 255, 255)", "6px", "16px", "14px", "600"],
  "button look",
);
await saveScreenshot(await page.screenshot(), "gifsmith-23-preview-still.png");
await play.click();
await playing("click Play");
same(await listed(), [["IMG", "giphy-1.gif", "GIPHY moment 1"]], "playing GIF");
if (!(await inputFocused())) fail("the Play button took the focus");
await button("Pause").click();
await still("giphy-1", "after Pause");
await released("after Pause");
if (!(await inputFocused())) fail("the Pause button took the focus");
await input.press("Meta+p");
await playing("⌘P");
same(await page.evaluate("window.prevented"), true, "⌘P captured");
await input.press("Meta+p");
await still("giphy-1", "⌘P again");
// Playing again starts from the small one, and the still stays until something shows.
await late("giphy-1-200w.gif", 700);
await late("giphy-1.gif", 1400);
await input.press("Meta+p");
await button("Pause").waitFor({ timeout: 3000 });
same(await canvas.evaluate((e) => getComputedStyle(e).visibility), "visible", "still while nothing has loaded on a replay");
await playing("⌘P a third time");
same((await listed())[0], ["IMG", "giphy-1-200w.gif", ""], "small GIF under a full one still loading");
await shows([["IMG", "giphy-1.gif", "GIPHY moment 1"]], "full GIF after playing again");
await input.press("Meta+p");
await still("giphy-1", "paused after the third play");
await heal();

// 13. A step, Esc and a hidden panel go back to a still.
await input.press("Meta+p");
await playing("before the step");
await input.press("ArrowRight");
await still("giphy-2", "→ while playing");
await drawn("giphy-2", "still of the next item");
await released("after → while playing");
await input.press("Meta+p");
await playing("before Esc");
await shut("Esc while playing");
await released("after Esc while playing");
await page.locator("#tile-1 img").waitFor({ timeout: 3000 }).catch(() => fail("the selected tile does not animate again"));
await open();
await still("giphy-2", "⌘Y after Esc");
await input.press("Meta+p");
await playing("before hiding");
await setHidden(true);
await region.waitFor({ state: "detached", timeout: 2000 }).catch(() => fail("a hidden panel: the preview stayed open"));
await released("after a hidden panel");
await setHidden(false);
await open();
await still("giphy-2", "⌘Y after a hidden panel");

// 14. Reduce Motion off and on while open, from a still and while playing.
const animates = async (what) => {
  await canvas.waitFor({ state: "detached", timeout: 3000 }).catch(() => fail(what + ": the still stayed"));
  await shows([["IMG", "giphy-2.gif", "GIPHY moment 2"]], what);
  await until("getComputedStyle(document.querySelector('[aria-label=Preview] img')).opacity === '1'", what + ": the GIF stayed hidden");
  same([await canvas.count(), await button("Play").count(), await button("Pause").count()], [0, 0, 0], what + ": canvas and button");
};
await motion(false);
await animates("Reduce Motion off");
await motion(true);
await still("giphy-2", "Reduce Motion on again");
await drawn("giphy-2", "still after Reduce Motion on again");
await released("after Reduce Motion on");
await input.press("Meta+p");
await playing("before turning Reduce Motion off");
await motion(false);
await animates("Reduce Motion off while playing");
await motion(true);
await still("giphy-2", "Reduce Motion on after playing");

// 15. Without Reduce Motion ⌘P does nothing and does not reach the browser, preview open or not.
await motion(false);
await animates("before ⌘P without Reduce Motion");
await page.evaluate("window.prevented = false");
await input.press("Meta+p");
same(await page.evaluate("window.prevented"), true, "⌘P without Reduce Motion captured");
await page.waitForTimeout(200);
await animates("⌘P without Reduce Motion");
await shut("after ⌘P");
await page.evaluate("window.prevented = false");
await input.press("Meta+p");
same(await page.evaluate("window.prevented"), true, "⌘P with the preview closed captured");
if (await region.count()) fail("⌘P opened the preview");

// 16. Broken files under Reduce Motion: a failed full GIF keeps the small still; nothing at all
// gives the sentence, no button, and ⌘P does nothing.
await motion(true);
await broken("giphy-10.gif");
await broken("giphy-11.gif");
await broken("giphy-11-200w.gif");
await goTo(9);
await open();
await drawn("giphy-10-200w", "still with a failed full GIF");
await until("!document.querySelector('[aria-label=Preview] .loading')", "spinner for a failed full still");
await page.waitForTimeout(200);
await drawn("giphy-10-200w", "the small still is kept");
same([(await sentence.count()) + (await media.count()), await button("Play").count()], [0, 1], "failed full still: sentence or media, Play");
await input.press("ArrowRight");
await expectDead("Couldn't load this GIF. Press ← → for another.");
same([await canvas.count(), await button("Play").count()], [0, 0], "broken item: canvas, Play button");
await input.press("Meta+p");
await page.waitForTimeout(300);
same([await media.count(), await button("Pause").count(), await sentence.count()], [0, 0, 1], "⌘P on a broken item");
await shut("broken still");
await released("after a broken still");
await heal();

// The still's own load is dropped with the preview: the late file is never asked for.
await late("giphy-12.gif", 800);
await goTo(11);
await open();
await drawn("giphy-12-200w", "still before closing on a slow full GIF");
await page.evaluate("void (window.fired.length = 0)");
await shut("slow still");
await page.waitForTimeout(1100);
same(await page.evaluate("window.fired"), [], "still loading after Esc");
await heal();

// 17. A Clip: the still from its GIF; ⌘P plays the muted video, ⌘P releases it.
await provider("Meta+2", "Search GIPHY Clips");
await tile0();
await late("clip-1.gif", 2000);
await open();
await drawn("clip-1-200w", "Clip still, first from previewUrl");
await drawn("clip-1", "Clip still from gifUrl");
await still("clip-1", "a Clip under Reduce Motion");
same(await canvas.getAttribute("aria-label"), "GIPHY clip 1, MP4", "Clip canvas name");
await heal();
await input.press("Meta+p");
await until("document.querySelector('[aria-label=Preview] video')?.currentTime > 0", "⌘P did not play the Clip");
await playing("playing Clip");
same(await video.evaluate((v) => [v.paused, v.muted, v.loop, v.controls]), [false, true, true, false], "Clip under Reduce Motion");
await input.press("Meta+p");
await still("clip-1", "Clip paused");
await released("after pausing a Clip");

// 18. play() still pending: pause, a step, closing and hiding drop it, and nothing starts later.
for (const [what, leave] of [
  ["⌘P", () => input.press("Meta+p")],
  ["→", () => input.press("ArrowRight")],
  ["Esc", () => input.press("Escape")],
  ["a hidden panel", () => setHidden(true)],
]) {
  await setHidden(false);
  await goTo(2).catch(() => {});
  if (!(await region.count())) await open();
  await late("clip-3-720p.mp4", 1000);
  await button("Play").click();
  await video.waitFor({ state: "attached", timeout: 3000 });
  await page.evaluate("void (window.pending = document.querySelector('[aria-label=Preview] video').play().then(() => 'played', (e) => e.name))");
  await leave();
  same(await page.evaluate("window.pending"), "AbortError", "pending play() after " + what);
  await page.waitForTimeout(1200);
  await released("a pending play() after " + what);
  await heal();
  await setHidden(false);
  if (await region.count()) await shut("after " + what);
}

// 19. A Clip whose GIFs fail may still have a video: Play stays until that fails too.
await broken("clip-4-200w.gif");
await broken("clip-4.gif");
await goTo(3);
await open();
await button("Play").waitFor({ timeout: 3000 }).catch(() => fail("no Play for a Clip with broken GIFs"));
await until("!document.querySelector('[aria-label=Preview] .loading')", "spinner for a Clip with broken GIFs");
same(await sentence.count(), 0, "sentence before the video was tried");
await input.press("Meta+p");
await until("document.querySelector('[aria-label=Preview] video')?.currentTime > 0", "Clip with broken GIFs did not play");
await shut("Clip with broken GIFs");
await broken("clip-4-720p.mp4");
await open();
await input.press("Meta+p");
await expectDead("Couldn't load this MP4. Press ← → for another.");
same([await button("Play").count(), await button("Pause").count()], [0, 0], "button on a dead Clip");
await shut("dead Clip");
await released("after a dead Clip");
await heal();

// 20. A Clip without a gifUrl: the still is its preview.
await page.evaluate("window.noGifUrl = true");
await input.fill("cats");
await until("document.querySelector('#tile-0 img')?.getAttribute('src').includes('clip-1-200w') && !document.querySelector('header .busy')", "Clips search");
await page.waitForTimeout(700);
await broken("clip-1.gif");
await open();
await drawn("clip-1-200w", "still without gifUrl");
await until("!document.querySelector('[aria-label=Preview] .loading')", "spinner without gifUrl");
await shut("Clip without gifUrl");
same(await page.evaluate("window.videoAsImage"), [], "the MP4 asked for as an image");
await page.evaluate("window.noGifUrl = false");
await input.fill("");
await heal();

// 21. Finer Gifs has one file: a still, Play, no spinner. A broken one: the tiles and the preview say so.
await provider("Meta+4", "Search The Finer Gifs Club");
await input.fill("dwight");
await until("(document.querySelector('#tile-0 img')?.src ?? '').includes('/media/office-1.gif')", "Finer search");
await page.waitForTimeout(700);
await open();
await drawn("office-1", "Finer still");
await until("!document.querySelector('[aria-label=Preview] .loading')", "spinner for a one-file still");
await input.press("Meta+p");
await playing("Finer ⌘P");
same(await listed(), [["IMG", "office-1.gif", "Office moment 1"]], "playing Finer GIF");
await shut("Finer");
await input.fill("brokenmedia");
await page.locator("#tile-1 svg.broken").waitFor({ timeout: 8000 }).catch(() => fail("a tile still that fails is not marked broken"));
await page.waitForTimeout(700);
await open();
await expectDead("Couldn't load this GIF. Press ← → for another.");
same(await button("Play").count(), 0, "Play on a broken one-file item");
// Motion back on: the files are tried again, as media this time, and fail again.
await motion(false);
await page.waitForTimeout(700);
await expectDead("Couldn't load this GIF. Press ← → for another.");
await shut("broken Finer");

if (errors.length) fail("page error: " + errors[0]);
console.log("UAT OK");
