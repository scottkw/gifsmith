# Phase 6: Drag-Out - Research

**Researched:** 2026-12-29
**Domain:** AppKit drag source from a Wails 3.2.0 non-activating NSPanel whose WKWebView owns the mouse
**Confidence:** MEDIUM for integration (source read this session), MEDIUM-LOW for native drag behaviour (nothing was run on screen)

**Code state read:** gifsmith HEAD `f198a05`, rechecked at `fc6c697` after early Phase 9 review fixes were merged (of the files quoted here only `staging.go` changed; line numbers below are for `fc6c697`). Plans 05-04/05-05 will still change `actions.go`, `services/settings.go`, `main.go` and `App.svelte` (they delete the Klipy gate). Re-read those before planning code tasks.

<user_constraints>
## User Constraints

No CONTEXT.md exists for Phase 6. The items below are already fixed by `.planning/ROADMAP.md` (Phase 6 "Notes") and are copied verbatim.

### Locked Decisions (from ROADMAP Phase 6 notes)
- "**Plan 1 is the go/no-go spike.** A throwaway build drags one local GIF and one local MP4 out of the panel, and the user drops them into the target apps. No other drag code is written until the user records a go."
- "Fallbacks, in order: read the original mouse event (Wails' stored one or our own monitor), make the panel transparent instead of hiding it, drag from the Details pane only, drop the feature. The last two do not meet DRAG-01 as written, so they need the user's decision."
- "`HideOnFocusLost` stays on. A `RegisterHook` on `WindowLostFocus` that cancels only during a drag holds it back. This was checked in the beta.30 source; check it again on 3.2.0. Ignore the places in the research that turn the option off."
- "Drags use their own staging folder, so they never delete the clipboard's file. Klipy drag files are deleted promptly, but must last long enough for the target app to read them and for the quick second drag in criterion 4."
- "The user's GIPHY key is not approved for Clips, so Clips drag can only be checked natively with a local MP4."

### Claude's Discretion
Everything else (event source, hide mechanics, API shape, spike layout, tests).

### Deferred Ideas (OUT OF SCOPE)
- "Drag from the preview or details view" (REQUIREMENTS.md, Future Requirements)
- Moving (rather than copying) a dragged file (Out of Scope: "Finder could take the staged file")

Also settled elsewhere: there is no Klipy gate to build. Phase 5 removes it, so drag treats Klipy like GIPHY. Do not write `gated()` code for drag (older milestone research still says to).
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research support |
|----|-------------|------------------|
| DRAG-01 | Drag from a provider grid, Favorites or Recents into another app; full animated file (MP4 for Clips); no Accessibility | Own `NSDraggingSession` with an `NSURL` file item (Pattern 1); needs no TCC grant; `Tile.svelte` is shared by all three grids |
| DRAG-02 | Panel gets out of the way; stays hidden after accepted drop; returns with same query and selection on cancel/refusal | Pattern 2: `orderOut:` on leaving the panel, restore without `panel:show` |
| DRAG-03 | Click, double-click, right-click, scroll unchanged; drop on panel does nothing | Pattern 5 (threshold); source mask `None` within the app |
| DRAG-04 | Progress while downloading, error on failure; release too early -> told to drag again, next drag instant | Pattern 3 (button and mouse-down checks), Pattern 4 (`Staged`) |
| DRAG-05 | Clipboard untouched; accepted drop in Recents; honours "hide file names" | Separate drag store, `a.recent(g, "drag")`, `staging.FileStem(g, hide)` |
</phase_requirements>

## Summary

Wails 3.2.0 has **no drag-out support**. It does offer two useful things: its own local mouse-down monitor retains the last left mouse-down on the window delegate (`leftMouseEvent`), and a window hook on `WindowLostFocus` does hold back `HideOnFocusLost` (verified this session by running a headless test against the 3.2.0 code). The drag itself is about 80 lines of Objective-C in `internal/platform`.

Starting an AppKit drag after a webview-to-native hop with a **synthesized `LeftMouseDragged` event** is an established technique: Electron and CrabNebula's `drag` crate (used by Tauri) both do it. Hiding the source panel mid-drag with `orderOut:` has one working precedent (a non-activating clipboard panel, user-tested once). What nobody has shown is the exact combination here: accessory app, non-activating NSPanel, WKWebView holding the mouse, seconds-late start. That is what the spike must prove.

Use an `NSURL` file URL for a file that is already on disk, never a file promise. A promise writes no `public.file-url` (verified on 27.3.1), which web and Electron targets are reported to require. A file still downloading means: show the spinner, start the drag only if the same press is still held, otherwise keep the file and say "drag again".

**Primary recommendation:** Build the spike as a standalone throwaway Wails program under `spikes/dragout/` with every variant switchable from its tray menu, so the user needs one session and one build.

## Architectural Responsibility Map

| Capability | Primary tier | Secondary | Rationale |
|------------|-------------|-----------|-----------|
| Detect drag gesture vs click | Webview (Svelte) | - | Only the page knows which tile was pressed |
| Download, naming, file lifetime, Recents | Go services + staging | - | Existing rule: webview passes a `Gif`, never a path or URL |
| Start session, drag image, source mask, hide on leave, outcome | cgo/AppKit (`internal/platform`) | - | Main-thread AppKit only |
| Hold back focus-loss hide, ignore hotkeys mid-drag, restore panel | `internal/shell` | - | Owns the panel and the tray |

## Verified: Wails 3.2.0 darwin source

Paths relative to `$(go list -m -f '{{.Dir}}' github.com/wailsapp/wails/v3)/pkg/application`. All HIGH.

| Question | Finding | Evidence |
|----------|---------|----------|
| Native drag-out? | None. No `beginDraggingSession`, `NSDraggingSource`, `NSFilePromiseProvider` anywhere. `startDrag` moves the window (`performWindowDragWithEvent:`); `WebviewDrag`/`EnableFileDrop` is inbound only and Gifsmith does not enable it | grep of the whole package |
| Current mouse event | A local monitor calls the window delegate on every left mouse-down/up; `handleLeftMouseDown:` does `self.leftMouseEvent = event;` and `handleLeftMouseUp:` sets it to `nil` | `application_darwin.go:66-94`, `webview_window_darwin.m:520-522, 548` |
| Panel mouse handling | `WebviewPanel` overrides `sendEvent:` for `NSEventTypeKeyDown` only. No `mouseDown:`/`mouseDragged:` override. The webview is a plain `WKWebView` (no subclass). `movableByWindowBackground = YES` | `webview_panel_darwin.m:17-47`, `webview_window_darwin.go` (`[[WKWebView alloc] initWithFrame:`) |
| Page-side JS | The runtime's capture listeners only act on elements with `--wails-draggable: drag`; Gifsmith sets none | `internal/runtime/desktop/@wailsio/runtime/src/drag.ts` |
| Panel is a drop target | `setDelegate:` registers `NSFilenamesPboardType` on the panel, and the delegate's `draggingEntered:` answers Copy. An `NSURL` drag item carries that type, so only the source mask keeps our own file out | `webview_panel_darwin.m:101`; probe below |
| Hide / Focus | `Hide()` is `orderOut:`. `Focus()` on a non-activating panel is `orderFrontRegardless` + `makeKeyWindow` | `webview_window_darwin.go:1001, 1139-1145` |
| `InvokeSync` on the main thread | Runs inline, no deadlock | `application.go:1121-1133` |
| `HideOnFocusLost` | Is a listener: `w.OnWindowEvent(events.Common.WindowLostFocus, ... w.Hide())`. `HandleWindowEvent` runs hooks first and returns if cancelled | `webview_window.go:465-472, 1098-1112` |

**Hook test (ran this session, headless, on a scratch copy of 3.2.0):**
```
dragging=true:  hook ran 1, hidden=false
dragging=false: hook ran 2, hidden=true
--- PASS
```
Confidence HIGH for the common event. The native path (`Mac.WindowDidResignKey` mapped to `Common.WindowLostFocus`, `pkg/events/defaults.go:27`) goes through two asynchronous channel hops before the hook runs (read, not run). So a resign event can be processed a few ms late, after the drag flag is cleared.

`leftMouseEvent` is private to Wails. Our own `addLocalMonitorForEventsMatchingMask:NSEventMaskLeftMouseDown` returns the same object with public API in five lines; use that for the "real event" variant.

## Standard Stack

No new Go or npm dependency. AppKit (`NSDraggingSession`, `NSDraggingSource`, `NSDraggingItem`, `NSEvent`), already linked through `-framework Cocoa`. Existing: Wails 3.2.0, Svelte 5, `node --test` for `frontend/src/lib/*.test.ts`.

| Instead of | Could use | Why not |
|------------|-----------|---------|
| `beginDraggingSessionWithItems:event:source:` | `...gesture:source:` | `API_AVAILABLE(macos(27.0))` in the SDK header; deployment target is 13.0 |
| `NSURL` writer | `NSPasteboardItem` with a file-URL string | Same pasteboard types (probe); more code |
| `NSURL` writer | `NSFilePromiseProvider` | See the comparison below |
| Own cgo | HTML5 `draggable` | Drags the preview rendition, not the download file |

## Package Legitimacy Audit

No external packages are installed in this phase. Nothing to audit.

## Payload: file URL vs file promise

Probe on macOS 27.3.1 (private named pasteboards, no UI):

| Writer | Types written |
|--------|---------------|
| `NSURL` | `public.file-url`, `NSFilenamesPboardType`, Apple URL type, legacy flavours |
| `NSPasteboardItem` (file-URL string) | identical to `NSURL` |
| `NSFilePromiseProvider` | promise metadata types only. **No `public.file-url`** |

| Case | `NSURL` file URL | File promise |
|------|------------------|--------------|
| File ready | Same payload as Copy, already proven by paste in TextEdit, Notes, Mail, Messages (01-PASTE-MATRIX) | Targets must implement promise receiving |
| Still downloading | Drag cannot start yet: wait, check the press, else "drag again" | Drag starts at once, file written after drop. Finder supports it; web/Electron targets are reported to ignore it [LOW-MEDIUM, developer reports]; drop-time download also needs cancel and error handling |
| Verdict | **Use** | Reject. It would also not satisfy "they are told to drag again" (DRAG-04) |

Writing an `NSURL` for a path that does not exist still succeeds (probe), so it fails in the target, silently. Always check the file exists first.

## Which event, and what the async hop does to it

`beginDraggingSessionWithItems:event:source:` is documented as taking "the mouse-down event object from which to initiate the drag operation. In particular, its mouse location is used for the offset of the icon being dragged." The call returns at once; the drag begins on the next run-loop turn. [CITED: Apple docs]

The path here is: `mousemove` in WebKit's process -> bound call -> Go goroutine -> (download) -> `CFRunLoopPerformBlock` on the main loop. By then the event AppKit expects is gone.

| Source of the event | Precedent | Notes |
|---------------------|-----------|-------|
| **A. Synthesized `LeftMouseDragged` at the current pointer** (default) | Electron `drag_util_mac.mm` ("Synthesize a drag event, since we don't have access to the actual event"); CrabNebula `drag` 2.1.1 macOS (same) | Creates an object only, posts no input. Age of the hop does not matter; the button must still be down |
| B. Real retained mouse-down (own monitor, or Wails' `leftMouseEvent`) | A native clipboard panel (vPaste PR 457) builds its start event from the retained mouse-down plus the current pointer | Old location offsets the drag image by the distance moved; fix by framing around the event's location |
| C. `[NSApp currentEvent]` if it is a mouse down/drag | zgui, CopyPaste (Rust) | Whatever was dispatched last; not reliable after a download |

All three are run against native or other webviews. None is evidence for WKWebView inside a non-activating panel. [MEDIUM for A working]

## What happens to the session when the source window goes away

| Mechanism | Evidence | Confidence |
|-----------|----------|------------|
| `orderOut:` once the pointer leaves the panel frame | vPaste PR 457: hides its non-activating panel from `movedToPoint:`; "AppKit session keeps the source and payload alive until drop or cancellation"; automated exit/re-entry/cancel cases plus one manual drop by a user. It warns that *closing* the window would release the source view | MEDIUM |
| `alphaValue = 0` + `ignoresMouseEvents = YES` | `ignoresMouseEvents` is documented as "transparent to mouse events"; that drag targeting honours it too is assumed | LOW-MEDIUM |

Wails' `Hide()` only orders out (the view is not released), so the first is safe to try. It is the primary; alpha is the fallback.

**Outcome:** `draggingSession:endedAtPoint:operation:` fires once for every session; `operation == NSDragOperationNone` means cancelled or refused, anything else accepted [CITED: Apple Dragging Sources guide; CrabNebula code uses the same test]. "Accepted" does not mean the target has read the file.

**Esc:** AppKit normally cancels a drag on Esc, but one project (rune, issue 5224, promised-file drags) reports Esc ignored over another app's window. This app is never the active app, so treat "Esc cancels" as unverified. A global key monitor to fix it would need a permission grant, which DRAG-01 rules out for dragging. The requirement ("cancelled or refused") is met without Esc if release-on-nothing works. [UNKNOWN, spike step]

## Architecture Patterns

### Data flow

```
Tile mousedown(left, no ctrl) ── arm {gif, x, y}
mousemove, button held, moved > 4px ──> ActionService.Drag(gif)          spinner on tile
  busy.TryLock (held until the drag ends)
  token := Platform.DragToken()                 counts left mouse-downs
  path  := drag.Staged(gif) else drag.Fetch     never stage(), never Sweep the clipboard store
  a.Drag(path, token) ──> Shell: dragging = true
        Platform.StartDrag (main thread)
          button up or token changed ─────────> "released"   (file kept; "drag again")
          panel not visible ──────────────────> "cancelled"
          beginDraggingSession; wait
             movedTo outside panel ─> orderOut
             endedAt op != None ──────────────> "dropped"    Recents; panel stays hidden
             endedAt op == None ──────────────> "cancelled"  Show + Focus + FocusWebView
        dragging = false
```

### Files

```
internal/platform/   platform.go (+DragToken, StartDrag), fake.go, platform_stub.go,
                     platform_darwin.go, drag_darwin.m/.h (new)
internal/staging/    Staged(g, name) lookup, name override for "hide file names"
internal/services/   actions.go: Drag(ctx, g), DragStaging, ServiceShutdown clears both
internal/shell/      StartDrag, dragging flag, WindowLostFocus hook, Toggle/Show/ShowTab guard
main.go              drag store at StagingDir+"-drag" (sibling), cleared at launch and quit
frontend/            lib/drag.ts (+test), Tile.svelte, ResultGrid/LibraryGrid prop, App.svelte, api.ts, bindings
```

### Pattern 1: Start the session
Compile-checked this session (`clang -fno-objc-arc -mmacosx-version-min=13.0 -Wall`), never run.

```objc
// drag source: copy outside, nothing inside (our panel and WKWebView both accept file drags)
- (NSDragOperation)draggingSession:(NSDraggingSession *)s sourceOperationMaskForDraggingContext:(NSDraggingContext)c {
    return c == NSDraggingContextOutsideApplication ? NSDragOperationCopy : NSDragOperationNone;
}
- (BOOL)ignoreModifierKeysForDraggingSession:(NSDraggingSession *)s { return YES; }  // Cmd held must not turn Copy into refusal
- (void)draggingSession:(NSDraggingSession *)s willBeginAtPoint:(NSPoint)p { began = YES; }
- (void)draggingSession:(NSDraggingSession *)s movedToPoint:(NSPoint)p {
    if (!left && !NSPointInRect(p, window.frame)) { left = YES; [window orderOut:nil]; }
}
- (void)draggingSession:(NSDraggingSession *)s endedAtPoint:(NSPoint)p operation:(NSDragOperation)op {
    result = op; dispatch_semaphore_signal(done);
}

// main thread only
if (!(NSEvent.pressedMouseButtons & 1) || seq != gsMouseDownSeq()) return GSDragReleased;
if (!w.isVisible) return GSDragFailed;
NSView *view = w.contentView;
NSPoint at = w.mouseLocationOutsideOfEventStream;
NSEvent *e = [NSEvent mouseEventWithType:NSEventTypeLeftMouseDragged location:at modifierFlags:0
                 timestamp:NSProcessInfo.processInfo.systemUptime windowNumber:w.windowNumber
                   context:nil eventNumber:0 clickCount:1 pressure:1.0];
NSDraggingItem *item = [[[NSDraggingItem alloc] initWithPasteboardWriter:[NSURL fileURLWithPath:p]] autorelease];
[item setDraggingFrame:frameAroundPointerKeepingAspect contents:image];   // view coordinates
[view beginDraggingSessionWithItems:@[item] event:e source:src];
```

Rules:
- The caller (a goroutine, not the main thread) waits on the semaphore. No `//export` needed.
- **Watchdog:** if `willBeginAtPoint:` has not fired within about 1 s, return "failed". If it began, wait with a long bound (5 min). Otherwise a session that never starts leaves `busy` held until quit.
- Drag image: first frame of the GIF, longest side about 96 pt; MP4 falls back to `iconForFile:`. The image is never put on the pasteboard.
- Keep a strong reference to the source object until the end callback.

### Pattern 2: Panel during and after the drag
- Hide from the drag callback (direct `orderOut:`), not through `Shell.Hide`: callbacks run on the main thread and `s.mu` holders call window methods that need it (deadlock).
- Restore with `s.panel.Show(); s.panel.Focus(); plat.FocusWebView(...)`. **Never `s.show()`**: it repositions the panel and emits `panel:show`, which clears the status, re-reads settings and selects the query text.
- After "dropped", call `s.panel.Hide()` so Wails' own state matches.
- `Toggle`, `Show`, `ShowTab` return early while dragging. After `orderOut:`, `IsVisible` is false, so a hotkey would otherwise re-show the panel mid-drag.
- Focus hook, next to the existing `WindowClosing` hook (it must not take `s.mu`):

```go
s.panel.RegisterHook(events.Common.WindowLostFocus, func(e *application.WindowEvent) {
	if s.dragging.Load() {
		e.Cancel()
	}
})
```
- `Focus()` after a cancel is required: if the panel lost key during the drag, no further resign event will come and click-away would stop working.

### Pattern 3: "Still held" means the same press
`pressedMouseButtons & 1` alone is not enough: the user can release during a slow download and press another tile, which would start a drag of GIF A under the press on B. Count left mouse-downs in the monitor, read the count when `Drag` is called, compare on the main thread. In JS, capture the `Gif` object at mousedown, not the index (rows are virtualized).

### Pattern 4: Drag staging
- Second `staging.Store`, directory `StagingDir + "-drag"` (a sibling: inside `StagingDir`, `Sweep` would remove it).
- `Staged(g)` returns the existing file so the second drag is instant. `Fetch` already downloads through `.part` + rename, so a found file is complete.
- **Name:** `staging.Fetch` names files `slug(g.Title)+ext` (`internal/staging/staging.go:67`); "hide file names" is applied only by `Save` via `func FileStem(g provider.Gif, hide bool) string` (line 176). Drag needs the name passed in; `FileStem(g, hide)+ext` gives the same name as Download. The Settings helper text ("Name downloads gifsmith-{id}.gif ...", `DownloadsPane.svelte:62`) should then mention drags.
- **Klipy:** after the attempt ends (dropped, cancelled or released), delete that directory after a grace of 30 s (`KlipyPasteGrace = 30 * time.Second`, `actions.go:33`), with its **own** generation counter that each new drag bumps. `gen` tracks clipboard writes and must not be reused.
- **Other providers:** never delete on drag end. Retention is a user decision (below), best made after spike step 9.
- Clear at launch and in `ServiceShutdown`.

### Pattern 5: Gesture
- `onmousedown` on the tile: `button === 0 && !ctrlKey` arms. `mousemove` with `buttons & 1` and more than 4 px fires once. Disarm on `mouseup`, `contextmenu`, `blur`, scroll and `panel:show`. Keep `draggable="false"` on images and the existing `preventDefault()` on `<main>`'s mousedown (`App.svelte:971-974`).
- Keep the distance test as a pure function in `lib/drag.ts` with a `node --test`.
- After a native session takes over, the page gets no `mouseup` or `click`. Reset gesture state on the next `mousedown` and when `Drag` resolves.
- `Drag` reuses the `copying` flag and tile overlay (`overlay && selected`), so drag start selects the tile. Save the search on a drop, as copy does.
- Result text: released -> "Ready. Drag it again."; failed -> a fixed error; cancelled -> clear; dropped -> nothing to show. Never show Go error text (existing rule).

### Anti-patterns
- Reusing `ActionService.stage` or the clipboard store (its `Sweep` deletes the clipboard's file).
- `NSDragOperationEvery` or Move (Finder could move the staged file out).
- Taking a path or URL from the webview.
- A fixed sleep before starting the drag, or prefetch on hover/selection.
- A dependency or a Wails fork.

## Don't Hand-Roll

| Problem | Don't build | Use instead |
|---------|-------------|-------------|
| Following the pointer with a floating window | Own overlay | `NSDraggingSession` draws and animates the drag image |
| Download, allowlist, type check, size cap | New fetch code | `staging.Store.Fetch` |
| Recents | New path | `a.recent(g, "drag")` |
| Detecting drop success | Polling the target or file access times | `endedAtPoint:operation:` |

## Plan 1: the go/no-go spike

### Build
`spikes/dragout/`, all Go and `.m` files under `//go:build dragspike`, so normal build, test, CI and the server build never see it. Delete the folder after the go is recorded.

- One `main.go`: the panel options copied exactly from `internal/shell/shell.go` (`Frameless`, `HideOnFocusLost: true`, `MacWindowClassPanel`, `NonActivating`, both collection behaviours, floating level), accessory policy, a tray menu, hotkey **Ctrl+Option+Cmd+J** (not the installed app's), and the focus hook.
- One `index.html` (no Vite, no bindings): a scrollable grid with a GIF tile, an MP4 tile, a "slow" GIF tile (Go waits 3 s before starting) and filler tiles. It copies the real page's `preventDefault()` on mousedown and `draggable=false`, includes `/wails/runtime.js`, and sends `window.webkit.messageHandlers.external.postMessage("drag:slow")` to `Options.RawMessageHandler`. It also logs click, dblclick, contextmenu, scroll and `e.buttons`.
- `run.sh`: generate fixtures with ffmpeg (`testsrc`, which has a moving counter so animation is obvious: a small GIF, an MP4, one GIF of about 10 MB), build, wrap in `DragSpike.app` with `LSUIElement` and bundle id `com.kenscott.gifsmith.dragspike`, ad-hoc sign, `open --stderr bin/dragspike/spike.log`. A new bundle id has no Accessibility grant, which proves DRAG-01's "without" clause; log `AXIsProcessTrusted()` at start.
- Each drag uses a fresh copy of the fixture (`spike-7.gif`) under `os.UserCacheDir()/com.kenscott.gifsmith.dragspike/`.
- Agents build and `go vet` it. **Only the user runs it.**

### Variants (tray menu, no rebuild)
| Menu | Options (default first) |
|------|-------------------------|
| Event | synthesized / real mouse-down / current event |
| Panel on leaving | order out / transparent / stay visible (diagnostic: separates "drag fails" from "hiding breaks it") |
| Delete file 30 s after drop | off / on |

"Drag from Details only" and "drop the feature" are product fallbacks, not builds. A promise variant is not worth the code (no file URL).

### What the user does (one session, about 20 minutes)
Run `bash spikes/dragout/run.sh`. Open each target first. All steps with default variants; switch a variant only when a step fails, then repeat that step.

1. Copy any word. Drag the GIF to a Finder window. Press ⌘V somewhere: the word is still there.
2. GIF, then MP4, into: Finder, Desktop, Messages (send to yourself), Mail new message, Notes, TextEdit (rich text). Note animated / still / text path / nothing.
3. Optional, recorded as tested or untested: a Chrome or Firefox upload box or web composer, Signal, anything else.
4. Put an app in full screen, open the spike panel, drag into it.
5. Start a drag and release: (a) over Calculator, (b) over the menu bar, (c) back over the panel before leaving it. Each time the panel should be there, typing should work, and clicking away should still hide it.
6. Start a drag, leave the panel, press Esc while holding. Did it cancel? Did the panel return with its text intact?
7. "Slow" tile: hold 5 s (drag appears?). Again, release after 1 s (nothing stuck to the pointer?), then drag again.
8. Click, double-click, right-click, ⌃-click and scroll on tiles; after a drag, check that the next single click works.
9. Turn on "Delete file 30 s after drop". Drop into Messages, Mail and a web composer, **wait 45 s, then send**. Also drop two different GIFs into one composer before sending.
10. Press Ctrl+Option+Cmd+J while dragging (should do nothing).

### Go criteria
**Go** = one single variant combination passes all of:
- GIF and MP4 arrive as the whole file (animated or playable) in Finder, Messages, Mail, Notes and TextEdit.
- Panel leaves when the pointer leaves it, including over full screen, stays gone after a drop, returns focused after a refused drop.
- Held slow drag starts; early release leaves nothing stuck.
- Click, double-click, right-click and scroll unaffected; drop on the panel does nothing; clipboard unchanged.

**Not blocking** (record only): optional apps; Esc not cancelling; image offset or slide-back cosmetics. Step 9 does not decide go; it decides file retention.
**No-go** = no combination can start a drag, or the drop is rejected by Finder and Messages.

### What the log must contain (one line each, with a millisecond clock)
Variant settings; macOS version; AX trusted; page message received; main-thread block start (hop latency); `pressedMouseButtons`; mouse-down count at request and at start; event type, location, windowNumber used; `[NSApp currentEvent]` type; `NSApp.isActive`; panel `isKeyWindow`/`isVisible`; frontmost app; session nil or not; `willBeginAtPoint`; first `movedToPoint`; panel exit and action taken; every `WindowLostFocus` hook hit and whether cancelled; `endedAtPoint` point, operation and duration; panel visible/key 500 ms after the end; drag image load time; file delete; page events (click, dblclick, contextmenu, `buttons` on the first move after a drag).

Reading it: no `willBegin` = the event is wrong (try the next event variant). `willBegin` but operation 0 everywhere with "order out", fine with "stay visible" = hiding breaks it. Operation non-zero but the target shows nothing = file/lifetime problem.

## Common Pitfalls

1. **Late drag, or for the wrong tile.** See Pattern 3. Sign: a ghost image stuck to the pointer until the next click.
2. **Clipboard file deleted.** Any sweep of the clipboard store during drag. Test: copy A, drag B, A's file exists.
3. **Klipy `expire` removes the drag file** or vice versa: directories are keyed by `provider:id` in both stores; keep the stores and generation counters separate. Test with the injected `After`.
4. **Panel stuck or never auto-hides.** Clear `dragging` on every path including failures (`defer`). `Focus()` after cancel.
5. **Panel reappears or resets on cancel.** Using `s.show()` instead of show+focus breaks "same query and selection".
6. **Late resign-key event.** A focus loss queued during the drag can run after `dragging` is cleared and hide a just-restored panel. Window is milliseconds; if the spike log shows it, clear the flag after a short delay.
7. **`busy` held forever.** Watchdog on `willBeginAtPoint:`.
8. **Main-thread hitch** from decoding a large GIF for the drag image. Log it in the spike; if slow, make a thumbnail off the main thread with ImageIO.
9. **Stretched or offset drag image.** `draggingFrame` is in view coordinates; keep the aspect ratio.
10. **Stale mouse state in the page** after AppKit takes the mouse [assumed possible]. Spike step 8.
11. **Planning against pre-05-04 code.** `gated`, `klipy_gated` and `KlipyFileActionsCleared` will be gone.

## Testing

### Headless (Go tests and browser UAT with `platform.Fake`)
- Go: `Drag` never calls `CopyFile` and never touches the clipboard store; second drag does not download; outcomes dropped (Recents) / cancelled / released (no Recents); busy lock released on every path; download errors map to the existing kinds; hidden name; Klipy grace with injected `After`; shutdown clears both stores.
- Fake: record `StartDrag:<path>`, return a configurable outcome. For UAT add `FAKE_DRAG=dropped|cancelled|released` to `wire_server.go` beside the other `FAKE_*` switches.
- UAT: move under 4 px does nothing; over 4 px shows overlay then result text; double-click still copies; right-click and ⌃-click open the menu and do not drag; drag from Favorites/Recents; error on `broken...` media; progress needs a small delayed-media scenario in `fakeapi` (none exists for media today).
- Shell hook and guard: thin; verified by the headless test above and natively.
- Playwright's mouse events in the UAT are synthetic inside a headless browser and never reach the desktop.

### Only the user can check
Session start from the panel, drag image, every drop target, hide/restore and focus, full screen, Esc, early release on real hardware, file read after delay, no-Accessibility, clipboard after a real drag. Clips natively only with a local MP4 (spike).

## Decisions for the user

| # | Decision | Recommendation |
|---|----------|----------------|
| 1 | When does the panel vanish: as the pointer leaves it, or the instant a drag starts? | **As it leaves.** A 4 px slip released on the spot then does nothing; "drop on the panel does nothing" stays meaningful. Once gone it stays gone until the drag ends |
| 2 | How long are dragged GIPHY / Finer Gifs files kept? (a) only the latest, (b) all until Gifsmith quits | **Decide from spike step 9.** If targets copy on drop: (a). If any reads at send time: (b), so a second drag cannot break the first |
| 3 | Dragged file name | **Same as Download** (`title-id.gif`, or `gifsmith-id.gif` when hidden). Copy/Paste keep their current names, which ignore the setting today |
| 4 | "Progress" while downloading | **The existing tile spinner and footer text**, no percentage |
| 5 | Go bar | **The five named apps must pass; other apps are only recorded; Esc is not required** |
| 6 | If the spike fails | Comes back to you (roadmap). Details-pane-only drag does not fix a failing session, only gesture conflicts; if no session works, recommend dropping the feature and continuing with Phase 7 |

## State of the Art

| Old | Current | Impact |
|-----|---------|--------|
| `dragImage:at:...` | `beginDraggingSessionWithItems:event:source:` (10.7+) | Use the latter |
| - | `...gesture:source:` (macOS 27) | Not usable at target 13.0 |
| beta.30 research claims about Wails | Rechecked here on 3.2.0 | Hook, no drag API: unchanged |

## Assumptions Log

| # | Claim | Risk if wrong |
|---|-------|---------------|
| A1 | A synthesized event starts a session when the mouse-down went to a WKWebView in a non-activating panel of an inactive app | Core; spike |
| A2 | `orderOut:` of that panel does not end the session | Fallback: transparent |
| A3 | `ignoresMouseEvents` + alpha 0 lets drops reach windows below | Alpha fallback fails |
| A4 | Source mask `None` within the app stops the panel and WKWebView accepting (no navigation to the GIF) | DRAG-03 |
| A5 | Targets can read a file under `~/Library/Caches/<id>/` | Drop appears empty; spike step 2 |
| A6 | Targets copy the file at or soon after drop (30 s is enough for Klipy) | Broken upload; spike step 9 |
| A7 | `pressedMouseButtons` reflects the held button while the app is inactive | Early-release check fails; spike step 7 |
| A8 | Dev-browser supports `page.mouse.down/move/up` | UAT needs dispatched events instead |

## Open Questions

1. Does Esc cancel when the app is not active? Unknown; spike step 6; not blocking.
2. Is the end callback delivered before or after the slide-back animation? Affects only when the panel reappears on cancel. Log it.
3. `animatesToStartingPositionsOnCancelOrFail`: default YES slides back to a hidden panel. Keep unless it looks wrong in the spike.
4. Is a native gesture recognizer on the webview needed if all three event variants fail? Not researched; it is the next idea before "drop the feature".

## Environment Availability

| Dependency | Required by | Available | Version / note |
|------------|-------------|-----------|----------------|
| Go | build | yes | 1.27.5 |
| clang / Cocoa SDK | cgo | yes | SDK has both drag APIs |
| ffmpeg | spike fixtures | yes | `/opt/homebrew/bin/ffmpeg` |
| Messages, Mail, Notes, TextEdit | native matrix | yes | system apps |
| Chrome, Firefox, Signal | optional targets | yes | `/Applications`; no Slack or Discord app there |
| `wails3` 3.2.0 CLI | bindings | not checked | `~/go/bin/wails3` exists; 05-CONTEXT says it stays beta.30 until the user updates it; use a scratch `GOBIN` |

## Project Constraints (from CLAUDE.md)

- Go: `go fmt`, `golangci-lint`, context-aware functions. TS/Svelte: types, existing style; `pnpm`.
- Native code only in `internal/platform` behind `darwin && !server` plus stub; no Wails import in domain packages.
- Copy (and drag) must work without Accessibility. macOS only.
- No silent fallbacks; let failures show. 80%+ coverage on critical parts.
- Never kill `node`. GSD workflow for edits. Browser UAT with dev-browser.
- The primary Mac stays in use: agents never launch the GUI app, send synthetic input or drags, or `pkill` broadly (user memory).

## Security Domain

| ASVS | Applies | Control |
|------|---------|---------|
| V2, V3, V4, V6 | no | no auth, sessions or crypto |
| V5 Input validation | yes | `Drag` takes a `Gif`; URL must pass the staging allowlist, content magic and size cap; path built by Go |
| V12 Files | yes | Own directory, `..` check in `put`, `.part` + rename, removed at launch and quit |

| Threat | STRIDE | Mitigation |
|--------|--------|------------|
| Webview asks to drag an arbitrary local file | Information disclosure | No path or URL parameter; allowlisted download only |
| Target moves or deletes the staged file | Tampering | Copy-only mask |
| Own panel navigates to the dropped file | Elevation | Mask `None` within app |
| Drag started for content the user did not press | Spoofing | Mouse-down count check |

The spike's raw-message handler must accept only its fixed strings; it never ships.

## Sources

**Primary (HIGH)**
- Wails v3.2.0 module source (files and lines above); headless hook test run on a scratch copy
- macOS SDK headers `NSDragging.h`, `NSView.h`; pasteboard and compile probes in `scratchpad/p6`
- Apple: [beginDraggingSession(with:event:source:)](https://developer.apple.com/documentation/appkit/nsview/begindraggingsession(with:event:source:)), [NSDraggingSession](https://developer.apple.com/documentation/appkit/nsdraggingsession), [NSFilePromiseProvider](https://developer.apple.com/documentation/appkit/nsfilepromiseprovider)
- Gifsmith source at `fc6c697`

**Secondary (MEDIUM): working open-source code**
- [Electron drag_util_mac.mm](https://github.com/electron/electron/blob/main/shell/browser/ui/drag_util_mac.mm)
- [CrabNebula drag 2.1.1](https://docs.rs/crate/drag/2.1.1/source/) (`src/platform_impl/macos/mod.rs`)
- [vPaste PR 457](https://github.com/Loxonl/vPaste-desktop/pull/457) (hide panel on drag-out)
- [zgui PR 174](https://github.com/zeronsh/zgui/pull/174), [CopyPaste PR 110](https://github.com/rgdevment/CopyPaste/pull/110) (current or synthesized event)
- [Apple Dragging Sources guide](https://developer.apple.com/library/content/documentation/Cocoa/Conceptual/DragandDrop/Concepts/dragsource.html)

**Tertiary (LOW)**
- [rune issue 5224](https://github.com/anomalyco/rune/issues/5224) (Esc ignored)
- [regi PR 31](https://github.com/mcuelenaere/regi/pull/31), [cmdr PR 1041](https://github.com/vdavid/cmdr/pull/1041) and similar reports that web apps ignore file promises

## Metadata

**Confidence breakdown:** Wails 3.2.0 behaviour HIGH (read; hook run). Integration design MEDIUM-HIGH. Native drag from this panel MEDIUM-LOW until the spike. Drop-target behaviour LOW until the user's matrix.
**Valid until:** 30 days, or the next Wails or macOS upgrade.
