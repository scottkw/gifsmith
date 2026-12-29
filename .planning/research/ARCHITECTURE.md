# Architecture Research

**Domain:** macOS menu bar GIF launcher (Go + Wails v3 beta.30 + Svelte 5 + cgo/Objective-C), milestone v1.1 "Drag & Discover"
**Researched:** 2026-12-29 (replaces the v1.0 research; that version is in git history)
**Confidence:** HIGH for integration points (read from the current source). MEDIUM to LOW for native drag behaviour (nothing was run; see "Unverified").

## Headline decisions

1. **Drag a real file URL, started when the file is ready, while the button is still held.** No file promise. Details in "Drag-out".
2. **The panel must change how it hides.** `HideOnFocusLost` in `internal/shell/shell.go` is unconditional, and the 720x480 floating panel covers likely drop targets.
3. **Drag gets its own `staging.Store` directory.** The clipboard store's `Sweep` keeps exactly one entry, so a drag through it would delete the file the clipboard points at.
4. **Count the request budget in `internal/provider/httpx`,** not in `search.Service`: `SettingsService.SaveKey` calls a client directly and would be missed.
5. **The CancelledRejectionError must be fixed in Go, not in `App.svelte`.** The Wails runtime raises it on a promise the caller never sees.

## Standard Architecture

### System Overview

```
┌──────────────────────────────── WKWebView ─────────────────────────────────┐
│ App.svelte ── Tile (+pointer drag, +Ad badge) ── Preview.svelte (NEW)      │
│     │         RecentSearches (also shows suggestions)   budget label (NEW) │
│     └── lib/api.ts (facade over generated bindings)                        │
├──────────────┬──────────────────┬──────────────────────┬───────────────────┤
│ ActionService│ GifService       │ LibraryService       │ SettingsService   │
│  +Drag (NEW) │  +Suggest,       │                      │                   │
│              │  +Budgets (NEW)  │                      │                   │
├──────┬───────┴────────┬─────────┴──────────┬───────────┴───────────────────┤
│ staging.Store x2      │ search.Service      │ library.Store                │
│ (clipboard, drag NEW) │ +Suggest, +Note     │ +OnChange (NEW)              │
│                       │ provider.Suggester  │        │                     │
│                       │ httpx.OnRequest     │        v                     │
├───────────────────────┴─────────────────────┴──── main.go wiring ──────────┤
│ shell.Shell: +StartDrag, +SetRecents, own focus-loss handler               │
├────────────────────────────────────────────────────────────────────────────┤
│ platform.Platform: +StartDrag  (darwin cgo | stub | Fake)                  │
└────────────────────────────────────────────────────────────────────────────┘
```

### Component Responsibilities (changes only)

| Component | New or modified | Change |
|---|---|---|
| `internal/platform/platform.go`, `fake.go`, `platform_stub.go`, `platform_darwin.go/.h/.m` | Modified (interface gains a method) | `StartDrag(nsWindow unsafe.Pointer, path string) (dropped bool, err error)`; Fake records `StartDrag:<path>` |
| `internal/services/actions.go` | Modified | `DragStaging *staging.Store`, `Drag func(path string) (bool, error)` (set like `Hide`/`Previous`), bound `Drag(ctx, g)`; `ServiceShutdown` clears both stores |
| `internal/staging/staging.go` | Modified (small) | `Staged(g) (path string, ok bool)` so a re-drag does not download again |
| `internal/shell/shell.go` | Modified | `HideOnFocusLost: false` plus own `WindowLostFocus` handler; `StartDrag`; Recents submenu; `SetRecents`, `OnRecent`; Settings `WindowFocus` handler |
| `main.go`, `wire_desktop.go`, `wire_server.go` | Modified | Drag store (dir `StagingDir + "-drag"`, cleared at launch and quit), hooks, emits |
| `internal/search/search.go` | Modified | `Suggest`, `Note(p)`, `Usage()`, `OnUsage` hook |
| `internal/provider/provider.go` | Modified | `Suggester` optional interface; `Gif.Ad bool` |
| `internal/provider/giphy`, `klipy` | Modified | `Suggest(ctx, q) ([]string, error)`; Klipy sets `Ad` when `type == "ad"` |
| `internal/provider/httpx/httpx.go` | Modified | `var OnRequest func(provider.ID)`, called once per answered or cancelled-after-send request |
| `internal/provider/fakeapi/fakeapi.go` | Modified | Suggestion routes, one `type:"ad"` Klipy item, scenario words apply to suggestions |
| `internal/library/store.go` | Modified | `OnChange func()` fired after a successful recents write |
| `internal/services/gifs.go` | Modified | `Suggest`, `Budgets`; cancelled calls return no error |
| `internal/services/` tray-recents helper | New (not bound) | Holds the entries behind the menu items; click runs `ActionService.Copy` or `CopyText(..., "link")` |
| `frontend/src/components/Preview.svelte` | New | Full-size overlay |
| `frontend/src/App.svelte`, `components/Tile.svelte`, `ResultGrid.svelte`, `LibraryGrid.svelte`, `DetailsPane.svelte`, `RecentSearches.svelte`, `lib/api.ts`, `lib/grid.ts`, `lib/actions.ts` | Modified | Drag gesture, preview key, suggestions, budget, ad badge, cleanup |
| `frontend/bindings/` | Regenerated | `wails3 generate bindings -f '' -clean=true -ts -i` |

No new package and no new dependency is needed.

## Drag-out

### Starting a drag when the GIF is not downloaded yet

| Option | Drag image appears | Target compatibility | Verdict |
|---|---|---|---|
| Wait for the file, then start a normal file-URL drag while the button is still down | After download | Same `public.file-url` payload as Copy, already proven by paste in TextEdit, Notes, Mail, Messages | **Use this** |
| `NSFilePromiseProvider` | At once | The target must support promises. Support in browser and Electron apps is unverified (LOW); those are the unproven targets already | Keep as a later fallback only if hands-on finds the wait annoying |
| File URL to the final path before the file exists | At once | Targets may check the file when the drag enters; `staging.put` renames a `.part` only at the end | Reject: fragile |
| Lazy `NSPasteboardItemDataProvider` that blocks | At once | The request can arrive on drag-enter and block the main thread | Reject |
| Prefetch on selection or hover | Usually at once | Same as the first | Reject for v1.1: downloads many originals nobody drags, and needs the Klipy gate on a background path |

### Flow

```
pointerdown on Tile  (remember index and position)
pointermove, e.buttons & 1, moved > 4px  ->  ActionService.Drag(g)
  a.gated(g)                      Klipy refused before any download or disk write
  a.busy.TryLock()                held for the whole drag, so nothing sweeps the file
  DragStaging.Staged(g) or Fetch(ctx, g)      tile shows the existing busy overlay
  a.Drag(path)  -> shell.StartDrag -> plat.StartDrag
      onMain: if [NSEvent pressedMouseButtons] & 1 == 0: return "released" (file stays, next drag is instant)
              synthesize NSEventTypeLeftMouseDragged at mouseLocationOutsideOfEventStream
              [contentView beginDraggingSessionWithItems:event:source:]
      calling goroutine waits on a semaphore that endedAtPoint:operation: signals
  dropped: a.recent(g, "drag"); DragStaging.Sweep(path); Go hides the panel
  cancelled: restore the panel and focus it again
```

Points that matter:

- **Pointer events, not HTML5 `dragstart`.** `App.svelte` calls `preventDefault()` on every `mousedown` outside inputs (the `<main onmousedown>` handler), which suppresses native `dragstart`. Keep `draggable="false"` on the images.
- **No pointerup arrives** once AppKit owns the mouse. Reset gesture state on the next `pointerdown` and check `e.buttons` on every move.
- **Synthesizing the event is the established technique.** Electron's `drag_util_mac.mm` builds a `LeftMouseDragged` `NSEvent` for the same reason (the web view consumed the original). This creates an event object only; it posts no input. Wails also keeps `leftMouseEvent` on the window delegate, but that is private to Wails.
- **No cgo callback into Go.** A semaphore keeps `platform` free of `//export`. Bound the wait (about 5 minutes) so a lost callback cannot leave `busy` held. Do not block the main thread: only the calling goroutine waits.
- **Return operation `None` for `NSDraggingContextWithinApplication`.** Wails registers the panel for file drags and the WKWebView accepts files itself; dropping on the panel could navigate the only panel page to the GIF.
- **Payload** is the full `DownloadURL` file, the same as Copy (a Clip drags its MP4; use `[[NSWorkspace sharedWorkspace] iconForFile:]` as its drag image, the file's first frame otherwise). No square-crop drag.
- **Both grids** get it through `Tile.svelte` (`ResultGrid` and `LibraryGrid`).

### Panel behaviour during a drag

- `HideOnFocusLost: true` hides the panel through a Wails listener that cannot be suppressed on macOS (`webview_window.go`, `setupHideOnFocusLost`). Turn the option off and register the handler in `shell.New`: hide unless an atomic `dragging` flag is set. It must not take `s.mu` (the existing rule for window callbacks).
- When the pointer leaves the panel's frame (`draggingSession:movedToPoint:`), set `alphaValue = 0` and `ignoresMouseEvents = YES` so targets underneath are reachable. In `endedAtPoint:`, order out on a drop; restore on cancel.
- On cancel call `panel.Focus()`: if the panel lost key during the drag, click-away would otherwise never hide it again.
- Do not hold `s.mu` across the drag, or the hotkey blocks.

### Klipy

`Drag` calls `a.gated(g)` first, exactly like `Copy`/`Paste`/`Download`. The frontend shows `klipyGatedText` when `!prefs.klipyFileActions`, mirroring `downloadItem()`. When later cleared: remove the dragged directory `KlipyPasteGrace` after a drop (at once after a cancel), with its own generation counter, not `gen` (which tracks clipboard writes).

## Other features

### Search suggestions

```
typing (same DEBOUNCE_MS timer as search) -> GifService.Suggest(p, q)
  search.Service.Suggest: cache -> 429 block -> budget headroom -> provider.Suggester
  [] on any error; the UI never shows a suggestion error
-> chip row (RecentSearches, label "Suggestions" when q is not empty) -> runChip(term)
```

- Endpoints: GIPHY `GET /v1/gifs/search/tags?q=&limit=` (also `/v1/tags/related/{term}`, `/v1/trending/searches`). Klipy `GET api/v1/{key}/autocomplete/{q}` and `.../search-suggestions/{q}`. Finer Gifs has none; Clips uses GIPHY's. Neither vendor documents whether these count toward the 100 per hour. **Assume they do** (MEDIUM). Fetching one per settled query halves the effective search budget, so stop asking above a threshold (for example 60 used in the hour) and cache for an hour.
- Reuse `search.Service`'s `cache`, adding a `terms []string` field to `entry` with key `"<p>|suggest|<q>"`; `flush` then invalidates it for free.
- Reuse the chip keyboard model (`chip`, `chipKey`, `runChip`). `⌘⌫` (`removeChip`) must apply to recent searches only.
- A suggestion 429 blocks the shared budget (correct). A suggestion 401/403 must not call `Keys.MarkRejected`, and success must not trigger the Clips probe.
- Klipy terms pass through unfiltered and unreordered.

### Quick full-size preview

- Webview overlay, not `QLPreviewPanel`: Quick Look needs a file on disk (a Klipy gate problem) and an activating window.
- `routeKey` gains `'preview'` on `⌘Y` (Quick Look's shortcut; Space types in the search field). Add a menu row in `lib/actions.ts`. Esc order: menu, preview, Details, query, hide. Arrows move the selection and the preview follows, as Details already does.
- Loads `gif.downloadUrl` straight from the vendor (no staging, not gated), with the grid preview underneath while it loads. Clips use `<video muted autoplay loop playsinline>`; whether WKWebView autoplays it here is unverified.
- "Full-size" is bounded by the 720x480 panel (`object-fit: contain`). Resizing the window is not worth it.

### Request-budget indicator

```
httpx.OnRequest(p) -> search.Service.Note(p)   (sliding 1 h list per budget(p))
  -> OnUsage -> app.Event.Emit("budget:changed")
  -> GifService.Budgets() -> [{provider, used, limit, retryAfterSec}]
```

- `budget()` already folds Clips into GIPHY. Cache hits never reach `httpx`, so they are not counted. The staging and update downloads use other HTTP clients, so they are not counted.
- Show **used**, not "remaining": other apps may share the key, the count resets on relaunch (in memory, mark with a `shortcut:` comment), and Klipy production keys are unlimited with no known way to detect that. No rate-limit headers are known for either vendor (unverified).
- Place it at the right of the search header. Finer Gifs shows nothing. Refresh on `panel:show`, since the window slides.

### Recents in the tray menu

- In `shell.New`, after "Open Gifsmith": a `Recents` submenu with 10 items created hidden, updated with `SetLabel`/`SetHidden` (the `updateItem` technique). No menu rebuild and no leaked items. `shell` stays ignorant of `provider` and `library`: `SetRecents(labels []string)`, `OnRecent func(i int)`.
- `library.Store.OnChange` sends non-blocking to a 1-slot channel; a goroutine in `main.go` takes `Snapshot().Recents` and calls `SetRecents`. This avoids calling AppKit while holding `Store.mu`. Fill once at launch.
- Click copies (`ActionService.Copy`); a gated Klipy item copies its link, as `effectiveAction` does for Enter. On failure, show the panel and log. No thumbnails (that would download media). Truncate titles to about 40 runes.

### Klipy ad labelling and file actions

- `klipy.go` `response` already decodes `type`; set `Gif.Ad = d.Type == "ad"`. Badge in `Tile.svelte`, a line in `DetailsPane.svelte`, "Ad" in the tile's `aria-label`. `library.Validate` needs no change.
- Klipy's docs say ads carry `type: "ad"` and are enabled per key in the Partner Dashboard. They do not say ads have GIF renditions or need a label. An ad without GIF renditions is still skipped by the current mapper, so the badge may never appear in practice (LOW).
- `KlipyFileActionsCleared` stays `false`. Every new file path must go through the gate: drag, tray copy. Preview and links are not file actions.
- Optional: let `wire_server.go` override the gate from an env var (a `deps` field), so the browser UAT can exercise the cleared path. The desktop wiring keeps the constant.

### Cleanup: the four known items

| Item | Cause (from source) | Fix |
|---|---|---|
| CancelledRejectionError | `latest()`/`cancel()` cancel the binding; Go then returns `context canceled`, and the runtime's `rejectorFor` in `cancellable.js` re-raises any late non-cancel rejection as unhandled. No `.catch` can reach it | In `GifService.call`: after `get(id)`, `if ctx.Err() != nil { return provider.Page{}, nil }`. Put it **before** the `Clips.Trigger()` line, or a cancelled call would start a probe with an unproven key. Same applies to `Suggest` |
| Login checkbox stale while Settings is open | `SettingsApp.svelte` re-reads only on `settings:show` | In `shell.New`, on the Settings window's `events.Common.WindowFocus`, emit `settings:show`. Fix IN-01 in the same edit (ignore a re-read if `settings:changed` arrived meanwhile) |
| `SetupCard.svelte:95` hardcodes `⌃⌥⌘G` | Hotkey is rebindable | Pass `prefs.hotkeys.open`, render with `glyphs()`; if unbound, say to open from the menu bar |
| Dead `panel:status` listener (`App.svelte:293`) | Nothing emits it | Delete |

## Open Info findings in 04-REVIEW.md

The report counts 30. Checked against the current source: **2 are already resolved, 28 are still open** (two of those need only a written disposition).

**Already resolved**
- IN-B04: the signing job's `setup-go` has `cache: false` (`release.yml`).
- IN-12: `setLastProvider(p).catch(() => {})` (commit 9408093).

**Go services (8)**
- IN-B01 `SetLaunchAtLogin` is not serialized.
- IN-B02 tray update item never cleared; a non-installable newer release reads as "current".
- IN-B08 verify-then-open race on the update DMG. The finding says no fix is required: close with a note.
- IN-B09 `SuspendHotkeys`/`ResumeHotkeys` not under `hkMu`.
- IN-03 failed hotkey rollback is only logged.
- IN-04 a settings store that recovers does not re-apply theme, hotkeys, login item.
- IN-09 login rollback when the prior state is unknown, and real login-item toggling while `settings.json` is unreadable (flagged by the milestone audit).
- IN-10 `Revert` does not restore `failed`.

**Release and CI (4 open)**
- IN-B03 `release-version.sh` does not check `build/config.yml` (values agree today).
- IN-B05 Keychain and .p12 passwords on argv. The finding accepts this once build and sign are split, which they are: close as accepted.
- IN-B06 partly open: `go.sum` is tidy and CI checks it, but the build still runs tidy and a plain `pnpm install`.
- IN-B07 `verify-release.sh` never asserts the DMG's notarization source.

**Settings webview (7)**
- IN-F06 unmounting the recorder does not resume hotkeys.
- IN-F07 a Test that fails to arm shows the "another app" message.
- IN-F11 sidebar `aria-controls` points at absent panels.
- IN-01 show re-read can overwrite a newer `settings:changed`.
- IN-05 H4b message computed once, lost when recording starts.
- IN-06 Accessibility poll trusts `document.hidden` at mount and misses ⌘H.
- IN-07 a fast manual update-check failure can lose its error.

**Panel and shared frontend (5 open)**
- IN-F04 `stale` not cleared by `runFirst` (wastes budget: fix with the budget work).
- IN-F05 `hasModifier` used only by tests.
- IN-F08 Small grid, third column: action menu overlaps its tile.
- IN-F09 both entry points block mount on `snapshot()` with no error path.
- IN-F10 footer advertises a text action a Clip without `gifUrl` cannot run.

**UAT scripts (4)**
- IN-F01 the ⌘, assertion passes even if nothing happens.
- IN-F02 two assertions cannot fail (`19-about.js`, `18-grid-size.js`).
- IN-F03 `18-backstops.js` hardcodes copy and has an ordering race (a second flake source).
- IN-11 the second half of `17-hotkeys-open-unbound.js` passes without a retry.

## Testing: browser UAT versus hands-on

The `-tags server` build wires `platform.Fake`, `fakeapi` and in-memory seams. It has no tray, no NSWindow and no AppKit.

| Feature | Go tests / browser UAT can cover | Only a native, hands-on test can |
|---|---|---|
| Drag | Gesture threshold (Playwright's mouse inside the headless browser), gate for Klipy, busy lock, download errors, Recents after a drop, Fake's `StartDrag:<path>`, result toast | Session starts from the non-activating panel; panel does not move instead (`movableByWindowBackground` is on in Wails' panel); panel hide/restore; drop on own panel refused; targets (Messages, Mail, Notes, Finder, Slack, Discord, Safari, Chrome); release-before-ready; over a full-screen app |
| Suggestions | All of it: fixture routes, cache, headroom cut-off, 429, keyboard chips | Real vendor responses and whether they count against the quota |
| Preview | ⌘Y, Esc order, arrow follow, image source | Clip MP4 playback (the fixture MP4 is only an `ftyp` box), real large GIF load |
| Budget | Counting, Clips sharing, cache hits not counted, blocked state | Agreement with the vendor's real limit |
| Tray Recents | Labels, truncation, click-to-copy logic and gate as Go unit tests with Fake | The menu itself, live update, click behaviour |
| Klipy ad label | Fixture item with `type:"ad"` | Whether real ads ever arrive |
| Cleanup | Cancel fix (`18-backstops.js` repeatedly, plus a Go test), SetupCard text after a rebind | Login checkbox after changing it in System Settings |

Agents must not drive the user's desktop. Every item in the right-hand column is a checklist for the user.

## Anti-Patterns

- **Reusing the clipboard `staging.Store` for drags.** `Sweep` or `Clear` would delete the file the clipboard or a drop target is using.
- **A separate "prepare drag" bound method or background prefetch.** One `Drag` call with a cached-file check covers it and keeps one place to gate.
- **Holding `shell.mu`, `library.Store.mu` or `search.Service.mu` across AppKit or a provider call.** Existing rule; the drag, tray and budget hooks must keep it.
- **Swallowing errors with a global `unhandledrejection` handler** to hide the cancel flake.
- **Taking a path from the webview** for drag. Pass the `Gif`; Go stages and validates, as every action does today.

## Suggested build order

Coarse, three phases. Numbering follows the roadmapper's scheme.

1. **Drag out and menu bar (native).**
   - First: the cancel fix in `gifs.go` (three lines; stops the UAT flake before anything else is verified).
   - Then a **drag spike as a gate**: hardcoded local GIF, `beginDraggingSession` from the panel, user drops it into the target apps. It proves the synthesized event, window movement and focus-loss behaviour.
   - Then `Platform.StartDrag`, drag store, `ActionService.Drag`, shell focus handling, `Tile` gesture, Klipy gate, ad label.
   - Then tray Recents (same files: `shell.go`, `main.go`; one hands-on session covers both).
2. **Discover (browser-verifiable).** Preview (independent). Budget (with IN-F04), then suggestions, which need the budget count for their headroom cut-off and the cancel fix for their cancellable call.
3. **Cleanup and release 1.1.0.** The three remaining known items and the 28 Info findings, grouped as above. Last so that new code does not reopen them; the UAT items (IN-F01 to F03, IN-11) may move to the front if flakes bite. Bump every version source and add release notes (`scripts/release-version.sh`).

Dependencies: cancel fix before suggestions; budget before suggestions; drag spike before any drag code; drag's gate before tray copy reuses it.

**Needs deeper phase research:** phase 1 only (AppKit dragging from a non-activating panel). Phase 2 needs a short check of real suggestion responses with the user's keys.

## Unverified

| Claim | Confidence | How to settle |
|---|---|---|
| A drag session starts reliably from the non-activating panel, seconds after mouse-down, with a synthesized event | MEDIUM-LOW | Spike |
| The session and its callbacks survive the panel going transparent or being ordered out | LOW | Spike |
| File promises are unreliable in browser and Electron targets | LOW | Only matters if the fallback is wanted |
| Suggestion calls count against the hourly limit | MEDIUM | Watch vendor dashboards |
| Real Klipy ads carry GIF renditions | LOW | Klipy support, with the clearance thread |
| The cancel fix removes the flake | HIGH from source, not run | Loop `18-backstops.js` |

## Sources

- Gifsmith source at 803002e: files named above (HIGH).
- Wails v3.0.0-beta.30 source: `webview_window.go`, `webview_panel_darwin.m`, `webview_window_darwin.m`, `menu.go`, `menu_darwin.go`, `messageprocessor_call.go`, and `@wailsio/runtime` `calls.js`, `cancellable.js` (HIGH).
- https://raw.githubusercontent.com/electron/electron/main/shell/browser/ui/drag_util_mac.mm
- https://developers.giphy.com/docs/api/endpoint/
- https://docs.klipy.com/search-suggestions-and-autocomplete/autocomplete.md and `.../search-suggestions.md`; https://docs.klipy.com/advertisements.md
- The web pages were read through a summarizing fetch tool, which the GSD confidence seam rates LOW. Re-read the endpoint pages before coding against them.

---
*Architecture research for: Gifsmith v1.1 Drag & Discover*
*Researched: 2026-12-29*
