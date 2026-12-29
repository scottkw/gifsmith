# Pitfalls Research

**Domain:** Gifsmith v1.1 "Drag & Discover": adding drag-out, suggestions, preview, budget indicator, tray Recents, Klipy preparation and cleanup to a shipped Wails v3 menu bar app
**Researched:** 2026-12-29
**Confidence:** MEDIUM overall. v1.0 research is in git history.

**Tags:** [SRC] read in this repo or in pinned `v3.0.0-beta.30` / `@wailsio/runtime` source (HIGH). [DOC] official vendor or Apple docs, read today through a summarising fetch tool (the GSD confidence seam rates that LOW; re-read the page before relying on exact wording). [UNVERIFIED] inference or weak secondary source; prove it in a spike. No app was launched and no native behaviour was exercised.

**Phase kinds used below** (names are suggestions):

| Tag | Kind of phase |
|-----|---------------|
| P0 | Cleanup and known bugs (plus any Wails upgrade decision) |
| P1 | Native drag spike, run by the user (go/no-go) |
| P2 | Drag-out build |
| P3 | Discovery: suggestions, preview, budget indicator |
| P4 | Tray Recents and Klipy preparation |

## Is drag-out feasible?

Nothing found makes it infeasible. AppKit's `beginDraggingSession(with:event:source:)` needs a mouse-down event [DOC], and Wails already retains one on the window delegate (`leftMouseEvent`) [SRC]. Wails has no drag-out of its own [SRC]. Four things are unproven and belong in P1:

1. A session starts from a non-activating panel after the async JS to Go to main-thread hop.
2. The session survives hiding its own source window.
3. Download latency is tolerable (the file must exist before the drag starts).
4. Slack, Discord and browser composers accept the file and keep it animated.

If 1 or 2 fails, try in order: a local `NSEvent` monitor of our own, `alphaValue = 0` instead of `orderOut:`, then a smaller design (drag from the Details pane only, or drop the feature). Do not promise a file promise as the fallback: web and Electron targets may ignore promise-only drags [UNVERIFIED].

---

## Critical Pitfalls

### Pitfall 1: The drag starts late, with no button held, or for the wrong GIF

**What goes wrong:**
JS detects the gesture, calls a bound method, Go downloads for 0.2 to 45 s (`fetchTimeout`), then hops to the main thread. By then the user may have released, or pressed again on another tile. The result is a drag image stuck to the pointer, a drag of GIF A started by the press on GIF B, or nothing with no explanation.

**Why it happens:**
The drag looks synchronous in AppKit examples (inside `mouseDown:`/`mouseDragged:`), but here it is several hops away.

**How to avoid:**
- On the main thread, immediately before `beginDraggingSession`: require `[NSEvent pressedMouseButtons] & 1`, and require that the stored mouse-down is the same one seen when the gesture began (compare event number or timestamp).
- If the check fails, keep the file and say "Ready, drag again". The second drag is instant.
- Start the fetch on mouse-down or when the threshold is crossed, and show the existing tile busy overlay. Add prefetch on selection only if the spike shows lag.
- Capture the `Gif` object at mouse-down, never the tile index. A debounced search landing or the virtualizer recycling a row changes what the index means.
- The bound method returns once the session has started; it does not wait for the drop.

**Warning signs:** A ghost image that only clears on the next click; drags that work on the second try only; works on fast Wi-Fi, fails tethered.

**Phase to address:** P1, P2

---

### Pitfall 2: Reusing `stage()` deletes the clipboard's file (and other staging collisions)

**What goes wrong:**
`ActionService.stage` calls `Sweep(path)`, which removes every other staged entry [SRC]. That is safe only because it has just rewritten the pasteboard. A drag writes no pasteboard, so reusing it leaves the clipboard pointing at a deleted file. Related traps [SRC]:
- Staging directories are keyed by `provider:id`. The Klipy `expire` timer's `Remove(dir)` would delete a drag file of the same GIF.
- `put()` writes a fixed `final + ".part"` path. A fetch outside the `busy` lock can truncate another in flight.
- `CopyText` and quit call `Clear()`, which removes everything, including a file a drop target has not read yet.
- Fetching without any sweep accumulates one directory per dragged GIF, which breaks the recorded "only the most recent staged file" posture.

**Why it happens:**
"Download the file and hand out its path" is exactly what `stage` appears to do.

**How to avoid:**
- Give drag its own slot: a second `staging.Store` in a **sibling** directory (not a subdirectory, or `Sweep` removes it), holding the latest dragged file only.
- Clear it at launch and quit, and when the next drag replaces it. Copy actions leave it alone.
- Run the fetch under `a.busy`, or give the drag slot its own mutex.
- Test: copy A, drag B, assert A's path still exists; Klipy paste A, drag A, fire the timer, assert the drag file exists.

**Warning signs:** "Copy, then drag something else, then ⌘V pastes nothing."

**Phase to address:** P2

---

### Pitfall 3: The file disappears or moves before the target has read it

**What goes wrong:**
`draggingSession:endedAtPoint:` means the drop was accepted, not that the file was read. Finder copies afterwards. A web or Electron composer may read the file only when the user presses Send, after a confirm dialog [UNVERIFIED]. Apps that store a path reference (some editors and video tools) break whenever it is deleted. Separately, if the source mask allows Move, Finder can move the staged file out; Delete lets the Trash take it.

**Why it happens:**
The paste path's "delete after 30 s" or "delete on next copy" gets copied onto drag, and `NSDragOperationEvery` is the lazy mask.

**How to avoid:**
- `sourceOperationMaskForDraggingContext:` returns `NSDragOperationCopy` outside the app and `NSDragOperationNone` inside it.
- Never delete on drag end. Keep non-Klipy drag files until the next drag or quit.
- Klipy (once cleared): apply the 30 s grace after an accepted drop, and record in the clearance notes that a slow upload may fail.
- Test by dragging into Discord or Slack, waiting a minute, then sending.

**Warning signs:** Attachment preview appears but upload fails; a zero-byte file on the Desktop; "file not found" in an editor project the next day.

**Phase to address:** P2 (lifetime rule), P1 (matrix)

---

### Pitfall 4: The panel covers the target, hides at the wrong time, or gets stuck

**What goes wrong:**
- The panel is 720x480, floating, upper-middle of the screen: it sits on top of where the user wants to drop [SRC].
- `HideOnFocusLost` fires if the target activates mid-drag (Dock or ⌘Tab spring-loading), ordering out the source window during a session [SRC].
- If focus loss is suppressed during the drag and the drag is cancelled, the panel may already have resigned key. No further resign event will come, so click-away no longer dismisses it.
- Wails' panel registers for `NSFilenamesPboardType`, so it accepts our own file [SRC]. The runtime already blocks navigation on in-page file drops [SRC], but the native drop path still fires.
- **Deadlock:** `draggingSession` callbacks run on the main thread. `Shell.Show/Hide` hold `s.mu` while calling window methods that need the main thread [SRC]. An `//export` callback that calls them synchronously can hang the app. A Go panic there aborts the process.

**Why it happens:**
The panel was designed around "lose focus means go away", and the existing comment that window callbacks must not take `mu` is easy to miss.

**How to avoid:**
- Hide in `draggingSession:movedToPoint:` once the pointer leaves the panel frame, without going through `s.mu` on the main thread.
- Suppress `HideOnFocusLost` with a `RegisterHook` on `WindowLostFocus` that cancels only while a drag is active; hooks run before listeners [SRC].
- On end: accepted means stay hidden; rejected or Esc means show **and** `Focus()` (restoring key status and click-away). Run this from a new goroutine.
- Ignore or queue the Open hotkey while a drag is active (`Toggle` reads `IsVisible`, which is false after hiding).
- Always clear the "drag active" flag, including on a failed start. A stuck flag means the panel never auto-hides again.

**Warning signs:** Panel stays on screen after Esc-cancelling a drag; beachball at drop; click-away stops working after one drag.

**Phase to address:** P1, P2

---

### Pitfall 5: The drop is static, a text path, or rejected

**What goes wrong:**
- HTML5 dragging the tile's `<img>` sends WebKit's image representation of the small preview, often as a still, and bypasses staging, the allowlist and the Klipy gate.
- Adding the `NSImage` (or TIFF) to the drag pasteboard lets targets prefer the still image.
- File promises are ignored by some targets [UNVERIFIED].
- Text targets (terminals, code editors) insert the staging path, which later dies.
- Clips drop as MP4: a video attachment, not a GIF.

**Why it happens:**
Extra representations feel like better compatibility.

**How to avoid:**
- One `NSURL` file URL per drag item, the payload already proven for copy (D-12). The image goes in the dragging frame contents only.
- Keep `draggable="false"` on every `<img>`, including any new preview.
- Downscale the drag image (first frame). `initWithContentsOfFile:` on a multi-MB GIF on the main thread can stall.
- Record a drag matrix beside `01-PASTE-MATRIX.md`: Finder, Mail, Messages, Notes, TextEdit, then Slack, Discord, a browser composer. Mark untested ones as untested. The user runs it, or a Tart VM over VNC for the built-in apps; agents must not send desktop input on the primary Mac.
- Sandboxed targets get access to a dragged file URL through AppKit [UNVERIFIED for this cache path]; Mail, Messages and Notes in the matrix cover it.

**Warning signs:** Dropped file named `image.tiff` or `.webloc`; a still in the target; a path typed into a text field.

**Phase to address:** P1, P2

---

### Pitfall 6: Click, double-click, right-click or scroll becomes a drag (or the reverse)

**What goes wrong:**
A click with 1 px of jitter starts a download and drag; double-click-to-copy stops working; ⌃-click opens the menu and drags; dragging the scrollbar drags a GIF. After a native session takes over, the page gets no `mouseup` or `click`, so gesture flags stay set, and WebKit may think the button is still down [UNVERIFIED].

**How to avoid:**
- Arm only on a tile, only for `button === 0` without `ctrlKey`; start after about 4 to 5 px of movement while `buttons & 1`.
- Disarm on `mouseup`, `contextmenu`, `blur`, `scroll`, and when a new `panel:show` arrives. Reset from a Go "drag ended" event too.
- `main`'s `onmousedown` calls `preventDefault()` [SRC]; keep it, and use mouse or pointer movement, not `dragstart`.
- `movableByWindowBackground` is on for panels [SRC]; a sibling probe found `WKWebView.mouseDownCanMoveWindow` is `NO`, so the panel should not move. Confirm in the spike.
- Unit-test the threshold as a pure function; drive click versus drag against the server build with `platform.Fake` recording drag calls.

**Warning signs:** Selection click feels sticky; first click after a drag does nothing; hover state frozen.

**Phase to address:** P2

---

### Pitfall 7: Suggestions steal Enter

**What goes wrong:**
The core loop is type, Enter, copied, with tile 0 selected when results land [SRC]. A suggestion list that takes the selection, arrives late, or auto-highlights its first row turns Enter into "run another search". Also:
- A row appearing while typing shrinks the grid from 364 to 332 px, moving tiles and possibly tripping the page sentinel, which spends a request [SRC].
- Chips use `{#each searches as q (q)}` [SRC]. Duplicate strings from a vendor, or a recent search repeated as a suggestion, throw Svelte's duplicate-key error and break the panel.
- The chip index is positional; a list replaced under a selected chip runs a different query, or `undefined`.
- Stale suggestions after a provider switch send GIPHY's words to Klipy.

**How to avoid:**
- Suggestions are never auto-selected. Enter acts on a suggestion only after the user moved onto it. Reuse the chip row and `chipKey`; Tab is currently unused [SRC].
- Any change to the query or provider resets `chip = -1` and discards suggestions; fetch through `latest('suggest', …)`.
- Merge and dedupe recents with suggestions before rendering.
- Reserve the row or keep one stable height.
- Keep IME composition excluded (already true in `routeKey`); do not fetch while composing.
- UAT: type, press Enter at once, and again after suggestions land; both copy the first GIF.

**Warning signs:** "I pressed Enter and got a different search."

**Phase to address:** P3

---

### Pitfall 8: Suggestions burn the budget, or a suggestion error breaks the provider

**What goes wrong:**
- One autocomplete per debounce roughly halves a 100-per-hour key. GIPHY counts "searches/API calls" and exempts nothing [DOC]; Klipy test keys are "100 API requests per hour" [DOC]. Per-endpoint counting is not documented; assume yes.
- Routing suggestions through `GifService.call` makes a failure call `Keys.MarkRejected`, and Klipy's client remaps **404** to `key_rejected` [SRC]. A wrong path or an unknown term would show the "key rejected" card.
- Klipy puts both the key and the term in the URL path (`/autocomplete/{q}`) [DOC]. `.`, `..` or `/` in a term changes the path.
- Whether a GIPHY beta key may call the suggestion endpoints is not stated [UNVERIFIED]. Clips already showed that endpoints can be gated.

**How to avoid:**
- While typing, filter the stored recent searches (zero requests, works for Finer Gifs too).
- Fetch provider suggestions only after results have landed and typing paused (the 1.5 s idle point), cache per provider and query, and stop when the budget is low.
- Route through `search.Service`'s 429 block and `httpx`; never through the key-rejection path. All failures are silent except that a 429 still blocks the budget.
- `url.PathEscape` the term and reject `.` and `..`. Never log the URL.
- Probe each endpoint once with a real key before writing UI.

**Warning signs:** Retry countdown after a few minutes of normal use; a setup card appearing while typing.

**Phase to address:** P3

---

### Pitfall 9: The budget indicator disagrees with the vendor

**What goes wrong:**
The app cannot see the same key used elsewhere; the vendor window may be fixed or rolling; production keys have no 100 cap; the count resets on relaunch; cancelled requests were still sent; GIPHY and Clips share one key. Showing "63 left" and then a 429 destroys trust. Blocking searches on the local estimate is worse.

**How to avoid:**
- Count at the one API choke point, `httpx.GetJSON`, **before** `Do`, so failures, cancellations, key tests, the Clips probe and suggestions are included. Cache hits and media downloads are excluded.
- One count per key: map Clips to GIPHY (`budget()` already does), reset on key change, none for Finer Gifs.
- Persist timestamps for a rolling hour.
- Word it as an estimate. A 429 is the authority: show zero and the existing countdown. More than 100 successes in an hour without a 429 means a production key; stop showing a limit.
- Never refuse a request because of the estimate.
- Check one real response for remaining-quota headers; none are documented [UNVERIFIED].

**Warning signs:** 429 while the indicator says plenty remains.

**Phase to address:** P3

---

### Pitfall 10: The preview leaks memory, ignores Reduce Motion, or keeps playing

**What goes wrong:**
- A full-size animated GIF decodes to width × height × 4 × frames (480×270 over 100 frames is about 50 MB; large originals are several times that). Arrowing through previews stacks fetches and decodes.
- `prefers-reduced-motion` does nothing to a GIF; only the existing first-frame canvas does [SRC].
- The panel is hidden, not destroyed, and there is no `panel:hide` event [SRC]: an open preview keeps decoding, and a Clip video may keep playing (with sound if not muted).
- Space types into the search box, which always has focus. A separate window or `QLPreviewPanel` takes focus and hides the panel.
- New state gets forgotten by `panel:show`, the Esc chain, `toggleMenu`'s `tile || detail` check and `setResults` [SRC].

**How to avoid:**
- In-panel overlay, mutually exclusive with Details, on ⌘Y (unused [SRC]).
- One media element, keyed by item, removed (not hidden) on close; add a hide signal from Go or verify `visibilitychange` fires on `orderOut:`.
- Reduce Motion: show the still, with an explicit way to play.
- Clips: `muted loop playsinline`; autoplay in this WKWebView is unverified.
- Show `mediumUrl` while the large rendition loads. Load vendor URLs unaltered.

**Warning signs:** WebContent memory climbs with each preview; audio after Esc.

**Phase to address:** P3

---

### Pitfall 11: Tray Recents pastes into the wrong app, fails silently, deadlocks or races

**What goes wrong:**
- `Previous()` is the app captured at the last panel show [SRC]. A tray "paste" would activate that stale app and type ⌘V into it.
- With no panel, a failed or busy copy (`ErrBusy`, expired URL, gated Klipy, a slow download) is invisible, and the user pastes old clipboard content.
- `library.Store` methods hold `mu`. A change callback invoked under it that calls `Snapshot()` to rebuild deadlocks [SRC].
- `Menu.items` has no lock [SRC]; rebuilds from actions, library edits and `SetOpenAccelerator`'s `Update()` race.
- `Menu.Clear()` drops items without releasing their `NSMenuItem`; `Destroy()` releases them [SRC].
- `Update()` waits for the main thread, so holding a mutex across it that a main-thread callback also wants hangs.
- Tray updates may not show while the menu is open (Wails #6154, open).
- Titles up to 500 runes [SRC]; thumbnails would mean media downloads and stored copies.

**How to avoid:**
- Click copies only. Never paste from the tray.
- Call `ActionService.Copy` (gate, lock, staging, Recents apply); on failure show the panel with the error; on success give a visible cue.
- Simplest safe menu: create a fixed number of slots once and only set label and hidden. If rebuilding, use one mutex for all tray writes and `Destroy()`.
- Notify after unlocking the library store, on a goroutine.
- Group by provider (no blending), truncate titles to about 40 runes, text only.

**Warning signs:** `-race` failures in `shell`; menu freezes the app; text appears in an app the user was not using.

**Phase to address:** P4

---

### Pitfall 12: A new surface slips past the Klipy gate or breaks vendor terms

**What goes wrong:**
- `gated()` is called by each file action [SRC]. Drag, tray copy and any prefetch are new paths to a Klipy file that will skip it unless wired in. A frontend-only check is not a gate.
- "Prepare ad labelling" turns into rendering Klipy's ad `content` HTML [DOC]. Wails says to treat any embedded iframe as having access to your bound methods (3.0.0 release notes), and beta.30 has a known macOS child-frame advisory.
- Removing or reshuffling ad items breaks Klipy's "do not reorder, insert, remove, suppress" rule [DOC].
- GIPHY's docs say "Do not cache API responses or media URLs or cache or store copies of GIPHY's media assets" [DOC]. v1.0 already caches responses in memory and stores media URLs in Recents and Favorites [SRC]; a suggestion cache and tray thumbnails would deepen that.
- Mixed provider content in one tray list or suggestion row.

**How to avoid:**
- `gated(g)` is the first line of the Go drag method and applies to prefetch and tray copy. Test each with `KlipyFileActionsCleared` both ways; the constant stays `false`.
- Ad label: carry `type == "ad"` as a flag and draw our own badge. No ad HTML, no `ad-*` parameters, no spoofed User-Agent. Klipy documents no label wording [DOC]; the question is already with them.
- Per provider everywhere. "Powered By GIPHY" stays visible under the preview and suggestions.
- Put the GIPHY caching wording to the user as an explicit decision; do not silently extend it.

**Warning signs:** A Klipy file in the drag directory while the constant is false; any `{@html}` or `<iframe>` in the diff.

**Phase to address:** P2 (drag gate), P4 (tray, ads), P3 (suggestion cache)

---

### Pitfall 13: Cleanup breaks shipped behaviour, or the "fix" does not fix

**What goes wrong:**
- **The cancel bug:** the deferred note says to swallow the error where the promise is cancelled. That cannot work: the runtime raises it with its own `Promise.reject(new CancelledRejectionError(...))`, not on the promise you hold [SRC, `cancellable.js`].
- Several findings were written against older code and some are already fixed (IN-12's `.catch` is there today [SRC]). Finding IDs repeat across reviews: Phase 4's IN-09 is login-item rollback, while "IN-09" in PROJECT.md is the Phase 2 Klipy ad question.
- "Add the mutex" findings (IN-B01, IN-B09) touch code reached from window hooks. A lock held across a main-thread call, taken again from a callback, deadlocks.
- Release findings (IN-B03, B06, B07) only run on a tag; a mistake surfaces at release time, on runners where stapling is already flaky.
- UAT scripts are not run in CI [SRC]; tightening weak assertions (IN-F01 to F03) may expose real failures that look like regressions.
- The retrospective: "Fix passes kept adding new warnings."

**How to avoid:**
- Cancel fix: stop calling `.cancel()` in `latest()`/`cancel()` and rely on the existing slot-identity check. The request was already counted; letting it finish lets the response be cached, so it saves budget too. (Alternative: a global `unhandledrejection` filter for that one error class.) Do not loosen the UAT page-error check; loop `18-backstops` about 20 times.
- Triage all 30 against HEAD first: fix, already fixed, or won't fix with a reason.
- One commit per finding; before removing anything (`panel:status` has a listener and no emitter [SRC], `hasModifier` is test-only), say why it existed.
- Run `go test -race`, frontend tests and all 35 UAT scripts before and after. Dry-run the release workflow if release files changed.
- Do cleanup first, so feature diffs sit on a clean base and `App.svelte` (1,269 lines) is not edited by two efforts at once.

**Warning signs:** A new flaky UAT; a diff that deletes a guard or comment about ordering.

**Phase to address:** P0

---

## Technical Debt Patterns

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| Drag calls `stage()` | No new code | Clipboard file deleted | Never |
| HTML5 `draggable="true"` | No cgo | Wrong rendition, gate bypass | Never |
| Fixed sleep before starting the drag | Hides the race | Stuck drags on slow links | Never |
| Autocomplete on every keystroke | Feels live | Quota gone | Only with a production key |
| Delete drag file on drag end | Tidy | Failed uploads | Never |
| Reading Wails' `leftMouseEvent` | No second monitor | Internal API, may change on upgrade | Yes, pinned, behind `respondsToSelector:` |
| Tray rebuild without a mutex | Shorter | Races, crashes | Never |

## Integration Gotchas

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| GIPHY suggestions | Assume beta keys can call them | Probe once; fail silently |
| Klipy suggestions | Reuse the search error remap | 404 is not a bad key here; escape the path term |
| Klipy ads | Render `content` HTML | Badge only |
| Finer Gifs | Show suggestions or a budget | Recent searches only, no indicator |
| NSDraggingSource | `Every` mask | Copy outside, None inside |
| Wails events | Synchronous shell calls from AppKit callbacks | Dispatch to a goroutine |

## Performance Traps

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Prefetch originals on hover or arrowing | Bandwidth, disk churn | Fetch on press; add prefetch only on evidence | Large originals |
| Stacked preview elements | Memory climbs | One element, removed on close | A few previews |
| Decoding the full GIF for a drag icon | Main-thread hitch | Downscaled first frame | Multi-MB GIFs |
| Tray rebuild per action including thumbnails | Lag, leaks | Fixed slots, text | Ongoing |

## Security Mistakes

| Mistake | Risk | Prevention |
|---------|------|------------|
| Ad HTML or iframe in the privileged webview | Remote script calls Go methods | Never render it |
| Bound drag method accepting a path or URL from JS | Arbitrary file drag-out | Accept a `Gif`; Go picks path, allowlist applies (existing rule) |
| Logging suggestion URLs | Klipy key and search terms in logs | `httpx` only |
| Persisting the request log with URLs | Same | Timestamps only |

## UX Pitfalls

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| Gated Klipy drag does nothing | Looks broken | Show the existing gated toast |
| No feedback while fetching before a drag | Drags again, gives up | Busy overlay, "drag again" message |
| Hide-filenames preference ignored by drag | Unexpected name in the target | Decide explicitly; document |
| Permanent "97/100" | Noise | Show only when low |

## "Looks Done But Isn't" Checklist

- [ ] **Drag:** release before the download finishes leaves no ghost
- [ ] **Drag:** clipboard content still pastes afterwards
- [ ] **Drag:** cancel (Esc) returns the panel, and click-away still works
- [ ] **Drag:** dropping back on the panel does nothing
- [ ] **Drag:** upload succeeds when sent a minute after the drop
- [ ] **Drag:** from Favorites, Recents, a Clip, and over a full-screen app
- [ ] **Suggestions:** Enter still copies; one request count per settled query is as designed
- [ ] **Indicator:** correct after relaunch and key change
- [ ] **Preview:** nothing keeps playing after the panel hides; Reduce Motion honoured
- [ ] **Tray:** gated Klipy, offline and busy each give visible feedback
- [ ] **Klipy:** every new path tested with the constant both ways
- [ ] **Cleanup:** each of the 30 has a recorded outcome

## Recovery Strategies

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| Drag session unreliable | MEDIUM | Own event monitor; Details-only drag; drop the feature |
| Clipboard file deleted | LOW | Separate drag slot, regression test |
| Tray deadlock or race | LOW | Fixed slots, notify outside locks |
| Vendor complaint | MEDIUM | Turn off suggestion cache or Klipy surface, patch release |
| Cleanup regression | LOW | Revert the single commit |

## Pitfall-to-Phase Mapping

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| 1 Late or wrong drag | P1, P2 | Manual: release early; throttled link |
| 2 Staging collisions | P2 | Go tests (copy then drag; Klipy timer) |
| 3 File lifetime | P1, P2 | Drag matrix with delayed send; mask unit check |
| 4 Panel and deadlock | P1, P2 | Manual cancel/accept; code review of exports |
| 5 Static or rejected | P1 | Drag matrix |
| 6 Gesture confusion | P2 | Threshold unit test; server UAT |
| 7 Enter theft | P3 | UAT: immediate and delayed Enter |
| 8 Suggestion budget and errors | P3 | Request log in UAT; 404 test |
| 9 Indicator accuracy | P3 | Unit tests with fake clock; one live check |
| 10 Preview | P3 | UAT with reduced motion; Activity Monitor |
| 11 Tray | P4 | `go test -race`; manual menu checks |
| 12 Terms and gate | P2 to P4 | Tests with gate on and off |
| 13 Cleanup | P0 | Full suite before and after; 18-backstops looped |

**Phase ordering:** P0, P1, P2, P3, P4. P1 gates P2 only, so P3 can proceed if drag stalls.

**Wails version:** `STACK.md` recommends moving to v3.2.0 for security fixes. If accepted, do it in P0 before the drag spike, and re-run the v1.0 native checks; this document's [SRC] Wails claims are from beta.30 and need rechecking.

**User decision needed:** the GIPHY caching wording (Pitfall 12) affects suggestions, tray Recents and existing behaviour.

## Sources

- This repo: `platform_darwin.m`, `shell.go`, `staging.go`, `search.go`, `actions.go`, `gifs.go`, `klipy.go`, `httpx.go`, `library/store.go`, `App.svelte`, grid and tile components, `04-REVIEW*.md`, `01-PASTE-MATRIX.md`
- Wails `v3.0.0-beta.30`: `application_darwin.go`, `webview_panel_darwin.m`, `webview_window_darwin.m`, `webview_window.go`, `menu.go`, `menu_darwin.go`, `menuitem.go`; `@wailsio/runtime` `cancellable.js`, `window.js`
- Wails: https://github.com/wailsapp/wails/issues/6154 , https://github.com/wailsapp/wails/releases/tag/v3.0.0
- Apple: https://developer.apple.com/documentation/appkit/nsview/begindraggingsession(with:event:source:) , https://developer.apple.com/documentation/appkit/nsdraggingsource
- GIPHY: https://developers.giphy.com/docs/api , https://developers.giphy.com/docs/api/endpoint/autocomplete/
- Klipy: https://docs.klipy.com/integration-requirements.md , `/attribution.md` , `/getting-started.md` , `/advertisements.md` , `/advertisements/receiving-an-ad.md` , `/search-suggestions-and-autocomplete/autocomplete.md` , `/search-suggestions.md`
- Secondary, LOW, on promise-only drags being ignored: assorted third-party GitHub issues found by search; no Slack or Discord primary source

---
*Pitfalls research for: Gifsmith v1.1 Drag & Discover*
*Researched: 2026-12-29*
