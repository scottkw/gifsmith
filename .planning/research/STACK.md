# Stack Research

**Domain:** macOS menu bar GIF launcher, milestone v1.1 "Drag & Discover" (additions only)
**Researched:** 2026-12-29
**Confidence:** MEDIUM. Source and docs claims are solid. No native behaviour was exercised: no app launch, no synthetic input, no live API keys.

v1.0 stack research is in git history.

## Bottom line

- **No new dependencies** (Go or npm). Everything is AppKit through the existing `internal/platform` cgo, Wails APIs already in use, the standard library and Svelte.
- **Drag-out needs our own `NSDraggingSession`.** Wails has nothing for it, in beta.30 or 3.2.0.
- **One version change to decide: upgrade Wails from `v3.0.0-beta.30` to `v3.2.0`**, for security fixes. No v1.1 feature requires it.

## Recommended Stack

### Core Technologies

| Technology | Version | Purpose | Why Recommended |
|------------|---------|---------|-----------------|
| Wails v3 | `v3.2.0` (2026-12-23), from `v3.0.0-beta.30` | App shell | Stable line now exists. See "Wails upgrade" below. |
| `@wailsio/runtime` | `3.2.0` | JS runtime | Keep equal to the Go module; npm `latest` is 3.2.0. |
| AppKit `NSDraggingSession` + `NSDraggingSource` (own cgo, about 60 lines) | system, deployment target 13.0 unchanged | Drag a staged file out | Puts a real file URL on the drag pasteboard, the same payload that already works for copy. |
| Wails `Menu` / `SystemTray` | in use | Recents submenu | Rebuildable at runtime; no new API needed. |
| Go stdlib | 1.27.2 installed | Request counter, suggestion calls | A slice of timestamps is the whole budget tracker. |
| Svelte 5 | current | Preview overlay, suggestions UI, ad badge, drag gesture | Frontend only. |

### Supporting Libraries

None to add.

### Development Tools

| Tool | Purpose | Notes |
|------|---------|-------|
| `wails3` CLI | build, package, sign | Move to `@v3.2.0` together with the module and runtime, including the CI pin. Do not use `@latest` blindly or any `3.3.0-nightly`. |

## Installation

```bash
# Only if the upgrade is accepted
go install github.com/wailsapp/wails/v3/cmd/wails3@v3.2.0
go get github.com/wailsapp/wails/v3@v3.2.0        # needs Go >= 1.26
pnpm --dir frontend add @wailsio/runtime@3.2.0
```

## Wails upgrade (decide before the drag phase)

- Releases since the pin: beta.31 to beta.34, `v3.0.0`, `v3.1.0`, `v3.2.0`. The 3.0.0 release notes say: "If you are on v3.0.0-beta.30 or earlier, please upgrade."
- Advisories published 2026-10-18, one day after the v1.0 research, fixed in beta.31:
  - GHSA-vfcr-9mmf-hc6m (medium): **macOS** child frames can reach the framework control channel. Gifsmith renders no iframes, so exposure is low. Rendering Klipy ad HTML in a frame would open it.
  - GHSA-r7hq-45w4-mfcx (high): server-mode `/wails/runtime` allows CSRF by GET. Affects the `-tags server` UAT build, not the shipped app.
- What this design relies on is still present in 3.2.0: the delegate's `leftMouseEvent`, `RegisterHook`, `NativeWindow()`, `movableByWindowBackground = YES` on panels.
- Churn is real (darwin window, application, tray and menu files changed; a `purego` build path was added). Make it its own first phase and re-run the native checks (hotkey, panel focus, full screen, paste, tray, launch at login), so drag is spiked once on the final base.
- 3.2.0 was six days old on the research date. **Confidence:** HIGH that the fixes exist; MEDIUM that the upgrade is uneventful (not built).

## 1. Drag-out

### API choice

| Option | Verdict | Reason |
|--------|---------|--------|
| `NSDraggingSession` with an `NSURL` file URL item | **Use** | Receivers see an ordinary file, as from Finder. Matches the verified copy payload. |
| `NSFilePromiseProvider` | No (fallback only if pre-staging proves too slow) | Downloads lazily, but the receiver must support promises. Web and Electron composer support is **unverified** (LOW). Needs a delegate, operation queue and export callbacks. |
| HTML5 drag from the `<img>` | No. Keep `draggable="false"` | Would drag the preview rendition, not the download file; bypasses the staging allowlist, content validation and the Klipy gate. `DownloadURL` drag data is a Chromium feature. (MEDIUM) |
| Wails built-in | Does not exist | Searched beta.30 and 3.2.0. `EnableFileDrop` is inbound only; `startDrag` moves the window. |

### What Wails exposes

- `panel.NativeWindow()` returns the `NSWindow`; `findWebView` / `contentView` are already used in `platform_darwin.m`.
- Wails installs a left-mouse-down local monitor and keeps the event in `WebviewWindowDelegate.leftMouseEvent` (retained). Read it from `[window delegate]` behind `respondsToSelector:`. This is internal API, acceptable because the version is pinned. If it disappears, add our own `addLocalMonitorForEventsMatchingMask:` (a few lines).
- The panel sets `movableByWindowBackground = YES`, but `WKWebView.mouseDownCanMoveWindow` is `NO` (probed on 27.3.1), so dragging a tile will not move the panel.

### Shape (compile-checked against the SDK, never run)

```objc
// on the main thread, from the bound call
if (!([NSEvent pressedMouseButtons] & 1)) return;            // released while we were downloading
NSDraggingItem *it = [[NSDraggingItem alloc] initWithPasteboardWriter:[NSURL fileURLWithPath:path]];
[it setDraggingFrame:frameAroundCursor contents:[[NSImage alloc] initWithContentsOfFile:path]];
[w.contentView beginDraggingSessionWithItems:@[it] event:mouseDown source:gsDragSource];
// (manual retain/release: this file is not ARC)
```

The source object implements:

- `draggingSession:sourceOperationMaskForDraggingContext:`: `NSDragOperationCopy` outside the app (**Copy only**, so Finder cannot move the file out of staging); `NSDragOperationNone` inside it (Wails' panel registers for file drops and would otherwise accept our own file).
- `draggingSession:movedToPoint:`: `orderOut:` the panel once the cursor leaves its frame. The panel floats at 720x480 in the middle of the screen and covers the target.
- `draggingSession:endedAtPoint:operation:`: one `//export` callback to Go (record Recents on success, re-show the panel on cancel). `platform_darwin.go`'s preamble holds only includes, so `//export` is allowed there.

### Integration points

| Place | Change |
|-------|--------|
| `internal/platform` | `BeginFileDrag(nsWindow, path)` plus end callback; update `stub` and `fake`. |
| `services.ActionService` | `Drag(ctx, g)`: `gated(g)` **first**, then `Staging.Fetch`, then `BeginFileDrag`. **No `CopyFile`, no `Sweep`**: dragging must not change the clipboard or delete the file the clipboard points at. |
| `internal/shell` | `RegisterHook(events.Common.WindowLostFocus, …)` that cancels while a drag is active. Hooks run before listeners, so this suppresses `HideOnFocusLost` without removing the option. |
| `Tile.svelte` | pointer down, move past about 4 px, call `Drag`. The page gets no pointer-up after AppKit takes over, so reset gesture state from the end event. |

- **Timing:** a drag needs the file before it starts, and the grid preview is a smaller rendition than the download. Start with download-on-threshold and a busy overlay. Prefetch on selection only if the spike shows lag (costs bandwidth, not API quota).
- **Klipy once cleared:** reuse the 30 s delayed delete after a drag, but never delete a directory that is also the clipboard's file.

### Spike items (user-run, unverified)

1. A session starts from a bound-call hop using the saved mouse-down event, including after a slow download.
2. The session survives `orderOut:` of its own window.
3. Drops animate in Messages, Mail, Notes, Finder, Slack, Discord, and a browser composer.
4. Full-screen target apps.

## 2. Search suggestions

| Provider | Endpoint | Returns | Source confidence |
|----------|----------|---------|-------------------|
| GIPHY | `GET /v1/gifs/search/tags?q=&limit=` (autocomplete) | `data[].name` | HIGH (docs) |
| GIPHY | `GET /v1/tags/related/{term}` | `data[].name` | HIGH (docs) |
| GIPHY | `GET /v1/trending/searches` | `data[]` strings | HIGH (docs) |
| Klipy | `GET /api/v1/{key}/autocomplete/{q}?limit=` (1 to 50, default 10) | `data[]` strings | HIGH (docs) |
| Klipy | `GET /api/v1/{key}/search-suggestions/{q}?limit=` (related) | `data[]` strings | HIGH (docs) |
| Klipy | `GET /api/v1/{key}/gifs/categories?locale=` (no trending-terms endpoint; category `query` is the closest) | objects with `query` | HIGH (docs) |
| Finer Gifs | none known | n/a | API still down (HTTP 530, error 1033) on 2026-12-29, so nothing could be probed |

- **Assume every call counts against the 100 per hour.** GIPHY says "100 searches/API calls per hour"; Klipy says test keys are limited to "100 API requests per hour". Neither exempts suggestions (MEDIUM: not measured).
- **As-you-type provider autocomplete roughly doubles spend.** Recommended: while typing, filter the recent searches already stored per provider (zero requests); with an empty box, show GIPHY trending terms (one call, cached in memory for about an hour). If provider autocomplete is required, use a 2-character minimum, a debounce no shorter than search, the in-memory cache, and stop calling when the budget runs low.
- Route calls through `search.Service.Guard` (or the same block check) so a 429 stops them too. GIPHY Clips uses the GIPHY budget.
- Keep suggestions per provider. Whether GIPHY's suggestion endpoints accept an ordinary beta key is documented as unrestricted but **not tested**.

## 3. Full-size preview

Frontend only: an overlay inside the panel, `<img src={downloadUrl}>` with `mediumUrl ?? previewUrl` behind it while it loads, `object-fit: contain`. For Clips, `<video muted autoplay loop playsinline>` (autoplay **unverified**; Wails only lifts the user-gesture rule when `EnableAutoplayWithoutUserAction` is set). No file is written, so Klipy is not affected. Media does not use API quota.

Do not use Quick Look (`QLPreviewPanel`: needs a local file and takes key focus) and do not resize the panel. Plain Space types into the search box; pick a chord such as ⌘Y and check it against existing bindings.

## 4. Request-budget indicator

- **Count locally.** Neither vendor documents remaining-quota headers; the unauthorised probes returned none (GIPHY 401 sent only `Retry-After: 0`). A third-party page claims GIPHY sends `X-RateLimit-*`; treat that as unverified and check one real response during the phase.
- Hook `httpx.GetJSON`: every provider API call goes through it (four call sites, including key verification and the Clips probe). Media downloads use a separate client and are correctly not counted.
- Rolling 60-minute window of timestamps per budget (GIPHY + Clips shared, Klipy separate), saved to a small JSON file so a relaunch does not reset it.
- It is an estimate: the same key may be used elsewhere, the vendor window may be fixed rather than rolling, and production keys have no 100 cap. Label it "N requests in the last hour (limit 100 on test keys)" and drop the limit once N passes 100 with no 429.
- Do not add `golang.org/x/time/rate`; the existing 429 block in `search.Service` already handles refusal.

## 5. Recents in the tray menu

- **Dynamic rebuild works:** `recents := menu.AddSubmenu("Recents")`; on change `recents.Destroy()`, re-`Add` items with `OnClick`, then `trayMenu.Update()`. `Update` rebuilds into the same `NSMenu`, so the tray keeps it, and it hops to the main thread itself (do not wrap it in another `InvokeSync`). Serialise rebuilds with a mutex, including `SetOpenAccelerator`'s `Update`.
- Use `Destroy()`, **not `Clear()`**, on beta.30: `Clear()` drops items without releasing their `NSMenuItem`.
- **Images: text only.** `SetBitmap` sets an `NSImage` at its pixel size with no scaling, and thumbnails would need media downloads and decoding (and stored Klipy bytes).
- Providers are never blended: group entries under a heading per provider (a disabled item on beta.30; `AddSectionHeader` in 3.2.0, macOS 14+).
- Click goes to `ActionService.Copy`, so the Klipy gate and busy lock apply. No panel is visible to show an error, so show the panel when it fails.
- Needs one "library changed" callback from `library.Store` (Touch, remove, clear, undo).

## 6. Klipy ad labelling and gated file actions

- Ad items carry `type: "ad"` with an HTML `content` string. Ads must be enabled per key in the Partner Panel, and Klipy documents delivery as **mobile only**, requiring a browser-like User-Agent. Gifsmith will very likely never receive one (MEDIUM).
- Stack work: an `IsAd` flag on `provider.Gif` set from `d.Type == "ad"`, and a tile badge. Keep the current behaviour for items with no GIF rendition (skipped and logged).
- **Do not** render the ad HTML, send `ad-*` parameters, or spoof a browser User-Agent.
- Gate: `Drag`, tray copy and any drag prefetch must pass `ActionService.gated`, keeping `KlipyFileActionsCleared = false` the single switch. `draggable="false"` stays, or WebKit offers a second, ungated way out.

## Alternatives Considered

| Recommended | Alternative | When to Use Alternative |
|-------------|-------------|-------------------------|
| File URL drag | File promise | The spike shows download latency makes drag unusable and target apps accept promises |
| Wails' stored mouse-down event | Own `NSEvent` monitor | A Wails upgrade removes the property |
| Lost-focus hook | Replace `HideOnFocusLost` with our own listener | The hook does not stop the hide in testing |
| Local recent searches | Provider autocomplete | The user has production keys or accepts the quota cost |
| Text tray items | Thumbnails | Never for Klipy; otherwise only after scaled, cached images are justified |

## What NOT to Use

| Avoid | Why | Use Instead |
|-------|-----|-------------|
| Third-party drag libraries or Wails forks/patches | ~60 lines of AppKit covers it | cgo in `internal/platform` |
| HTML5 drag and drop for drag-out | Wrong rendition, bypasses the gate | `NSDraggingSession` |
| `NSDragOperationMove` / `Every` in the source mask | Finder could move the staged file | Copy only |
| `CGEventTap` or global monitors | Needs Accessibility | Local monitor / Wails' stored event |
| Debounce, rate-limit or autocomplete libraries | Already have the first two; the third is a short list | Existing code |
| `3.3.0-nightly.*` | Nightly snapshot | `v3.2.0` |

## Version Compatibility

| Package A | Compatible With | Notes |
|-----------|-----------------|-------|
| wails v3.2.0 | `@wailsio/runtime` 3.2.0, `wails3` v3.2.0 | Go 1.26+ (`go.mod` directive 1.26.0); release notes advise 1.26.10 or 1.27.3+ for a `crypto/x509` fix, and 1.27.2 is installed |
| drag cgo | macOS 13+ | `beginDraggingSessionWithItems:` is long-standing AppKit |

## Outside v1.1 scope, but seen

GIPHY's API docs now say: "Do not cache API responses or media URLs or cache or store copies of GIPHY's media assets." The app caches responses in memory (5 to 10 minutes) and saves media URLs in favorites and recents. Worth a user decision; tray Recents and any suggestion cache add to the same posture.

## Sources

- Wails `v3.0.0-beta.30` source (downloaded to scratchpad, checksum matches `go.sum`): `application_darwin.go`, `webview_window_darwin.{m,go,h}`, `webview_panel_darwin.m`, `webview_window.go`, `menu.go`, `menu_darwin.go`, `menuitem.go`, `menuitem_darwin.go`, `systemtray_darwin.{go,m}`, `mainthread.go` (HIGH)
- Wails `v3.2.0` source diffed against it; Go module proxy and npm registry version lists (HIGH)
- https://github.com/wailsapp/wails/releases/tag/v3.0.0 and the repository's security advisories via the GitHub API (HIGH)
- https://developers.giphy.com/docs/api , https://developers.giphy.com/docs/api/endpoint , https://developers.giphy.com/docs/api/schema/ (HIGH)
- https://docs.klipy.com/llms-full.txt ; `search-suggestions-and-autocomplete/*.md`, `gifs-api/gifs-categories-api.md`, `integration-requirements.md`, `attribution.md`, `advertisements` (HIGH)
- Apple developer docs: `NSView.beginDraggingSession(with:event:source:)`, `NSDraggingSource`, `NSFilePromiseProvider` (HIGH)
- Local probes on macOS 27.3.1: compile of the drag source; `WKWebView.mouseDownCanMoveWindow`; unauthenticated header requests to GIPHY, Klipy and Finer Gifs (no user keys)
- https://rollout.com/integration-guides/giphy/api-essentials , GIPHY rate-limit header claim only (LOW)

---
*Stack research for: Gifsmith v1.1 Drag & Discover*
*Researched: 2026-12-29*
