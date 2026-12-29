# Project Research Summary: Gifsmith v1.1 "Drag & Discover"

**Project:** Gifsmith (shipped v1.0.0, 2026-10-20)
**Domain:** macOS menu bar / global-hotkey GIF launcher, additions only
**Researched:** 2026-12-29
**Confidence:** MEDIUM. Source, vendor docs and Wails source were read carefully. No native behaviour was run: no app launch, no synthetic input, no live API keys. v1.0 research is in git history.

## Executive Summary

v1.1 adds five things to a shipped app: drag a GIF out of the panel, search suggestions, a Cmd+Y full-size preview, a per-provider request-budget indicator, and Recents in the menu bar. It also clears the v1.0 leftovers and prepares Klipy file actions behind a gate that stays off until Klipy gives written clearance. Nothing needs a new dependency. The work is our own AppKit cgo (about 60 lines for drag), Go code in the existing packages, and Svelte changes.

The headline feature is drag-out, and it is the one real unknown. Wails has no drag source, so we write an `NSDraggingSession` with a file-URL item. That is the same payload that already pastes animated GIFs in Messages, Notes, Mail and TextEdit. The hard part is the panel: it is non-activating and floats over the drop target, and `HideOnFocusLost` would hide it mid-drag. The fix is a `RegisterHook` on `WindowLostFocus` that cancels only while a drag is active. The drag must use its own staging slot, because the clipboard store's `Sweep` would delete the file the clipboard points at. The drag must be copy-only, and it must pass the Klipy gate first. Drag is the only item with a go/no-go spike, and it must be run by the user on the Mac.

The discovery features are lower risk and mostly browser-testable. Recent-search chips that match as you type cost no requests. Provider suggestions are the open question: GIPHY and Klipy document a 100-requests-per-hour cap on test keys, and it is not verified whether suggestion endpoints count against it. A per-provider request counter at the single HTTP choke point (`httpx.GetJSON`) is needed before suggestions, both for headroom and for the indicator. Two rules limit the design: GIPHY's current docs forbid caching responses and media URLs (which v1.0 already does in memory and in saved recents), and Klipy forbids keeping copies. Both need user decisions, listed below.

Three decisions are settled by the orchestrator's source checks and are recorded here so the roadmap does not reopen them: `HideOnFocusLost` can be suppressed with a hook on beta.30; Wails v3.2.0 exists and fixes two advisories; and the `CancelledRejectionError` cannot be caught in the frontend, so the fix goes in Go (or in the frontend's `.cancel()` calls, see Open Items).

## Key Findings

### Recommended Stack (STACK.md)

No new Go or npm dependencies. Changes are additive: `NSDraggingSession` and `NSDraggingSource` in `internal/platform` (deployment target 13.0 unchanged), a stdlib request-counter slice, the existing Wails `Menu` for Recents, and Svelte for the overlay, suggestion chips and drag gesture.

**Core choices:**
- **Drag payload**: `NSDraggingItem` with an `NSURL` file URL, not a file promise (receivers see an ordinary file) and not HTML5 drag (that would send the preview rendition and bypass the gate). Wails has no drag API in beta.30 or 3.2.0.
- **Drag operation mask**: Copy outside the app, None inside it. Never Move or Every.
- **Recents**: rebuild the submenu with `Destroy()` (not `Clear()`, which leaks `NSMenuItem`s on beta.30), serialised by a mutex. Text only, no thumbnails.
- **Budget**: count locally, in one place, as a rolling 60-minute list of timestamps persisted to a small JSON file. Do not add `golang.org/x/time/rate`; the existing 429 block already refuses.
- **Wails upgrade (undecided, see Open Items)**: `v3.2.0` (2026-12-23, not a prerelease) fixes GHSA-vfcr-9mmf-hc6m (macOS child frames, medium) and GHSA-r7hq-45w4-mfcx (server-mode CSRF, high), and its release notes add systray menu refresh. Both advisories affect versions below 3.0.0-beta.31. Exposure in Gifsmith is low (no iframes; the server build is UAT-only), but the upgrade is the only route to those fixes. If accepted, it comes first, before the drag spike, and the native checks are re-run on the final base.

**Version and tooling notes:** `@wailsio/runtime` and `wails3` must move with the Go module. Do not use `3.3.0-nightly.*` or `@latest`. Go 1.26+ is needed for 3.2.0.

### Expected Features (FEATURES.md)

**Five findings that change scope** (from FEATURES.md, verified against source and vendor docs):
1. GIPHY forbids caching responses and media URLs. Current v1.0 behaviour (in-memory caches, saved media URLs in favorites and recents) predates this, but menu-bar Recents and suggestions add to it.
2. Drag must not call `stage()`. Staging sweeps older entries because it has just rewritten the pasteboard; a drag does not.
3. The 720x480 floating panel covers the likely drop target. Drag needs explicit hide and restore rules.
4. Klipy file actions are already gated by one constant, `KlipyFileActionsCleared`. New surfaces (drag, menu copy) go through the same gate.
5. One suggestion call per settled search can halve a free key's budget.

**Table stakes (v1.1 must-have):**
- Drag from every grid (provider, Favorites, Recents), copy-only, busy overlay while the full file downloads, error toast on failure, panel hidden on drop and restored on cancel. Gated Klipy drag acts like Enter (drags the link as text) with a toast saying why.
- Cmd+Y preview: in-panel overlay, mutually exclusive with Details, shows the medium rendition and swaps to the download rendition when loaded. Esc closes preview before the query and before hiding. Space stays a typed character.
- Recent-search chips that match as you type (zero requests); Tab accepts the first suggestion; Enter is unchanged and never auto-selects a suggestion.
- Budget indicator: quiet by default, shows "about N left" when low, warning colour at 10 or fewer, existing countdown when blocked, persists across relaunch, worded as an estimate, hidden once more than 100 calls succeed in an hour without a 429 (production key).
- Menu bar "Recent GIFs": newest first, grouped under one header per provider, about 5 each, titles truncated, click runs the existing Copy (gate, busy lock and staging apply), visible confirmation, and on failure the panel opens with the error.
- Klipy "Ad" badge keyed on `type == "ad"`, with the file paths gated. Ad items stay in place. No ad HTML is rendered.

**Differentiators (optional):** related terms from GIPHY and Klipy after results land and typing pauses (only if the probe passes and the budget decision is made); "Show All Recents" menu item; drag from the preview pane.

**Anti-features (do not build):** autocomplete on every keystroke; ghost text; trending terms or category chips on the empty box; provider suggestions for Finer Gifs; Quick Look (needs a file on disk, takes focus); thumbnails in the menu; Option-click paste; separate preview window; HTML5 `draggable=true`; move-drag; auto-preview on hover.

**Keyboard map:** Cmd+Y free; Tab free (currently captured, does nothing); Cmd+Backspace on a suggestion chip must be a no-op; Esc order becomes menu, preview, details, query, hide, with drag-cancel handled during a drag.

### Architecture Approach (ARCHITECTURE.md)

Changes stay inside the existing layers. No new package.

- **`internal/platform`**: `StartDrag(nsWindow, path) (dropped, err)`, with stub and fake versions. The drag source is in cgo with no `//export` (a semaphore wakes the calling goroutine when the end callback fires). Bounded wait, about 5 minutes, so `busy` cannot stay held.
- **`ActionService.Drag(ctx, g)`**: `gated(g)` first, then busy lock, then a drag-slot fetch (`staging.Store` in a sibling directory, `StagingDir + "-drag"`, latest drag only, cleared at launch and quit), then `StartDrag`. It must not call `CopyFile`, `Sweep` or `Clear` on the clipboard store.
- **Drag flow**: pointer down on a tile, threshold of about 4 px while `e.buttons & 1`, then `Drag`. The page gets no pointer-up after AppKit takes over, so gesture state resets from the next `pointerdown` or the end event. The main thread checks `[NSEvent pressedMouseButtons] & 1` before beginning; if the button was released during download, the file stays and the next drag is instant.
- **Panel**: `HideOnFocusLost` off, with a `WindowLostFocus` hook that cancels while an atomic `dragging` flag is set (the same pattern `shell.go` uses for `WindowClosing`). Hide when the pointer leaves the panel frame (`alphaValue = 0`, `ignoresMouseEvents`). On cancel, restore and call `Focus()`. On drop, stay hidden. Never hold `shell.mu` across a drag.
- **Operation None inside the app**: Wails registers the panel for file drops, so dropping back on it must do nothing.
- **Budget**: `httpx.OnRequest` hook, counted once per answered or cancelled-after-send request. Covers key verification, the Clips probe and suggestions. Media downloads are not counted. Timestamps only, no URLs.
- **Suggestions**: `Suggest` in `search.Service` (cache, 429 block, budget headroom, then provider). Errors return an empty list, never a key-rejection. `url.PathEscape` the term.
- **Tray Recents**: ten hidden items created at startup, updated with `SetLabel`/`SetHidden`. `library.Store.OnChange` sends non-blocking to a 1-slot channel; a goroutine reads the snapshot and calls `SetRecents`. This avoids calling AppKit under `Store.mu`.
- **Cancel fix**: `GifService.call` returns no error when `ctx.Err() != nil`, placed before `Clips.Trigger()` so a cancelled call cannot start a probe.

**Anti-patterns named by the research:** sharing the clipboard staging store with drag; a separate prepare-drag method (one `Drag` call covers it); a global `unhandledrejection` handler to hide the flake; taking a file path from the webview.

### Critical Pitfalls (PITFALLS.md)

1. **Drag starts late, or for the wrong GIF.** Several hops separate the press from `beginDraggingSession`, and a download can take up to 45 s. Mitigation: check the button is still down on the main thread, capture the `Gif` (not the tile index) at mouse-down, show the busy overlay, and keep the file for a fast second drag. Prefetch only if the spike shows lag.
2. **Staging collisions delete the clipboard's file.** Mitigation: a separate drag slot; tests for "copy A, drag B, A still exists" and "Klipy paste A, drag A, timer fires, file exists."
3. **Target reads the file after the drop.** `endedAtPoint` means accepted, not read. Mitigation: never delete on drag end; non-Klipy drag files live until the next drag or quit; Klipy gets the 30 s grace after an accepted drop. Test by sending a drop a minute later.
4. **Panel covers the target, sticks, or deadlocks.** Callbacks run on the main thread, and `Shell.Show/Hide` hold `s.mu` while calling window methods. Mitigation: hide from the drag callback without `s.mu`; `Focus()` after cancel; always clear the `dragging` flag, including on a failed start; ignore the Open hotkey while a drag is active.
5. **Wrong representation (still image, text path, rejected).** Mitigation: one file URL per item; the image is only the dragging-frame contents, downscaled; `draggable="false"` stays on every `<img>`.
6. **Click, double-click, right-click and scroll confused with drag.** Mitigation: left button only, no Ctrl, threshold of 4-5 px, disarm on mouseup, contextmenu, blur, scroll and `panel:show`.
7. **Suggestions steal Enter.** Mitigation: never auto-select; reset `chip = -1` when the query or provider changes; dedupe recents with suggestions; keep the chip row height stable; use `chipKey` for duplicate-key safety.
8. **Suggestions burn the budget or trigger a false "key rejected".** Klipy remaps 404 to `key_rejected`; a bad term in a path must not do that. Mitigation: route through the 429 block and `httpx`, never through `MarkRejected`, and treat suggestion failures as silent.
9. **Indicator disagrees with the vendor.** Mitigation: count at the choke point before `Do`, one count per key (Clips shares GIPHY's), persist, word it as an estimate, never refuse a request because of the estimate. A 429 is the authority.
10. **Preview leaks memory or keeps playing.** A full-size GIF decodes to roughly width x height x 4 x frames (about 50 MB at 480x270 over 100 frames). Mitigation: one media element, removed (not hidden) on close; Reduce Motion shows a still with an explicit play control; Clips are muted and looped; close the preview on `panel:show`.
11. **Tray Recents pastes into the wrong app, fails silently, or races.** `Previous()` is stale, and a failed click is invisible with no panel. Mitigation: click copies only, through `ActionService.Copy`; show the panel on failure; notify outside the library lock; one mutex for all tray writes; `Destroy()` on rebuild; or create fixed slots once and only set labels.
12. **A new surface slips past the Klipy gate, or breaks vendor terms.** Mitigation: `gated(g)` as the first line of every new file path (drag, tray copy, any prefetch); tests with the constant both ways; ad badge only; no `{@html}` or `<iframe>` anywhere in the diff; "Powered By GIPHY" visible under the preview and suggestions.
13. **Cleanup breaks shipped behaviour or the "fix" does not fix.** The cancel error cannot be caught in the frontend. Some findings are already fixed; IDs repeat across reviews. Mitigation: triage all 30 against HEAD; one commit per finding; `go test -race`, frontend tests and all UAT scripts before and after; loop `18-backstops` about 20 times.

## Implications for Roadmap

The ordering below follows the dependencies in ARCHITECTURE and the risk gates in PITFALLS. It is coarse on purpose. Phase numbers continue from v1.0's sequence in the roadmapper's scheme.

### Phase A: Known bugs and the Wails decision
**Rationale:** The cancel fix is three lines and stops the UAT flake that would otherwise hide regressions. Doing the small known fixes first keeps `App.svelte` (about 1,270 lines) from being edited by two efforts at once. The Wails upgrade must land before the drag spike, so the spike runs on the final base.
**Delivers:** `CancelledRejectionError` fix in Go; login checkbox refresh on Settings focus (with IN-01 handled in the same edit); SetupCard hotkey text from `prefs.hotkeys.open`; removal of the dead `panel:status` listener; disposition of all 30 Info findings against HEAD recorded (fix, already fixed, or won't fix with reason); Wails upgrade if accepted, with the native checklist re-run by the user.
**Addresses:** the three known bugs, `panel:status`, the 30-finding triage.
**Avoids:** Pitfall 13 (one commit per finding; full suite before and after).

### Phase B: Drag spike (user-run go/no-go gate)
**Rationale:** Drag is the headline feature and its failure changes the design. Nothing else in the drag path should be written until this passes.
**Delivers:** a throwaway build with a hard-coded local GIF; `beginDraggingSession` from the non-activating panel using a synthesized `LeftMouseDragged` event; checks that the session survives the panel going invisible; release-before-ready; drop refused on the panel; drops into Finder, Messages, Mail, Notes, TextEdit, Slack, Discord and a browser composer; a full-screen target app.
**Fallbacks, in order (PITFALLS):** Wails' stored `leftMouseEvent` read behind `respondsToSelector:` (or our own local monitor); `alphaValue = 0` instead of `orderOut:`; drag from Details only; drop the feature. A file promise is not the fallback for web targets.
**Avoids:** Pitfalls 1, 3, 4, 5.

### Phase C: Drag-out, gated Klipy, ad label
**Rationale:** Build only after the spike passes. The gate and the ad label are cheap and belong with drag, since tray copy in Phase E reuses the same gate.
**Delivers:** `Platform.StartDrag`; the drag staging slot; `ActionService.Drag` (`gated` first, busy lock, no sweep); `HideOnFocusLost` off with the `WindowLostFocus` hook; `Tile.svelte` gesture with threshold and gate toast; `Gif.Ad` and badge; Klipy delayed delete after an accepted drop, with its own generation counter; Go tests for gate both ways, drag slot isolation and the Klipy timer.
**Uses:** cgo `NSDraggingSession`; Wails `RegisterHook`.
**Avoids:** Pitfalls 2, 6, 12.

### Phase D: Discovery (browser-verifiable)
**Rationale:** Independent of drag. Preview needs no vendor calls. The budget counter must exist before suggestions, because it supplies the headroom cut-off. Recent-search matching needs no provider calls at all.
**Delivers:** Cmd+Y preview overlay with the Esc chain and arrow follow; `httpx.OnRequest` counter, persisted, with the indicator; recent-search chips while typing with Tab to accept; provider suggestions only if the open budget decision and the endpoint probe allow it.
**Avoids:** Pitfalls 7, 8, 9, 10.

### Phase E: Menu bar Recents
**Rationale:** After Phase C, because it reuses the drag-era gate and shares `shell.go` and `main.go`; one hands-on session can cover drag and tray.
**Delivers:** `SetRecents`/`OnRecent` in `shell`; `library.Store.OnChange`; grouped text items with truncated titles; click runs `ActionService.Copy`; failure opens the panel. If Wails 3.2.0 is in use, check its section-header and menu-update APIs first.
**Avoids:** Pitfall 11, and the Klipy gate issue in Pitfall 12.

### Phase F: Release 1.1.0
**Rationale:** Closes the remaining open Info findings and version bumps (`scripts/release-version.sh`, `build/config.yml`, release notes), so new code does not reopen them.
**Delivers:** the remaining findings grouped as in the triage (Go services, release and CI, Settings webview, panel and shared frontend, UAT scripts); version bump; release notes; hands-on checklist run by the user; Klipy clearance outcome recorded.

### Phase Ordering Rationale
- A before B: the bugs are small and cheap, and the drag spike must run on the final Wails base.
- B gates C; D and E do not depend on the spike, so they can proceed if drag stalls.
- C before E: the tray copy reuses the drag gate.
- D's counter before its suggestions: headroom and the indicator share it.
- F last: cleanup that lands before feature code would have to be re-checked against it.

### Research Flags
Needs deeper research or a spike during planning:
- **Phase B (drag spike):** highest care. A non-activating panel starting an AppKit drag session from a bound-call hop, a synthesized event, and whether the session survives the panel hiding are all unproven. Manual and user-run only.
- **Phase D (suggestions):** probe each endpoint once with a real GIPHY and Klipy key before writing UI (whether beta keys reach the suggestion endpoints, and whether they count). Check the GIPHY rate-limit header claim (LOW) on one live response.
- **Phase E (Recents):** confirm the Wails menu update behaviour on the version chosen in Phase A.

Standard patterns (skip research-phase):
- **Phase D (preview, recent-search chips, indicator):** Svelte overlay and key routing that already exist in the app.
- **Phase F (cleanup and release):** the items are listed in the review; the release script exists.

## Open Items and Decisions

**Needs a user decision before planning:**
1. **Wails upgrade to v3.2.0.** Recommended: yes, in Phase A, because two advisories affect beta.30 and the drag spike should run on the final base. The user has not decided.
2. **GIPHY's no-caching rule.** v1.0 caches responses in memory and stores media URLs in favorites and recents. Options: accept as is, or narrow the caches (and cap what recents stores). This also affects suggestions and tray Recents. Not changed silently.
3. **Provider suggestions.** Options: automatic at idle (spends calls, stops when low), on demand via Tab only, or recent searches only. Recommended: recent searches only for v1.1, and provider suggestions on Tab only if the probe shows they do not count, or a budget threshold is accepted.
4. **Menu bar click on a gated Klipy item.** Recommended: copy the link (as Enter does for gated items). Alternative: omit Klipy items from the menu.
5. **Drag and "hide file names".** Recommended: honour the setting (the drag file name is the hidden name), and document it.
6. **Klipy follow-up.** Send developers@klipy.com a question covering drag-out, menu copy, and what a user may do with an ad item. No reply to the 2026-10-20 email as of 2026-12-29.

**Cancel fix approach (open, decide at planning):** ARCHITECTURE proposes a Go-side early return in `GifService.call` when the context is cancelled. PITFALLS proposes removing the frontend `.cancel()` calls and relying on the existing slot-identity check (letting the request finish, which also lets its result be cached and saves budget). Both avoid the frontend `.catch`, which cannot work. Recommendation: the Go-side fix, as the smaller and more local change, and it keeps `.cancel()` available; confirm with the 18-backstops loop.

**Cleanup order (open trade-off, recommendation given):** ARCHITECTURE puts cleanup last; PITFALLS puts it first. Recommendation in the phase plan above: a small Phase A (the three bugs, `panel:status`, the 30-finding triage and the Wails decision) first, and the bulk of the 28 open findings last (Phase F). That gets the flake out of the way and avoids two efforts in `App.svelte`, while not making the features re-check the whole review list.

**Finer Gifs:** the API returned HTTP 530 (Cloudflare 1033) on 2026-10-17 and again on 2026-12-29. Nothing could be probed for suggestions. It stays out of suggestions and budget, and is never a required path.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | MEDIUM | Wails source for beta.30 and 3.2.0 read and diffed (HIGH); drag source compile-checked against the SDK, never run; the 3.2.0 upgrade is not built (MEDIUM). |
| Features | MEDIUM | Current app behaviour read from source (HIGH); vendor rules read as raw vendor text (HIGH); competitor behaviour web-sourced (LOW); panel and drag behaviour unverified natively. |
| Architecture | MEDIUM-HIGH for integration points, MEDIUM-LOW for native drag | Integration points read from source at 803002e (HIGH). Drag from a non-activating panel is the main unknown (LOW to MEDIUM until the spike). |
| Pitfalls | MEDIUM | Source and vendor rules HIGH; per-app drop behaviour (Slack, Discord, browser composers) LOW to UNVERIFIED; full-screen and focus edge cases unverified. |

**Overall confidence:** MEDIUM. The design is well supported on paper. The uncertainty is native behaviour that only the user can check by hand (Phase B), plus two vendor questions (suggestion quota and cache rules) that only a live key or a written decision can settle.

### Gaps to Address
- **Drag from the non-activating panel:** unproven. Phase B is a go/no-go gate; fallbacks are listed above.
- **Synthesized drag event and survival over `orderOut:`:** the Electron technique is cited; not tested here.
- **Whether suggestion endpoints count against the hourly limit, and whether beta keys can reach them:** probe with a real key in Phase D; until then assume they count.
- **GIPHY rate-limit headers:** a third-party page claims `X-RateLimit-*`; treat as unverified and check one real response.
- **Real Klipy ads carrying GIF renditions:** LOW. The badge may never appear in practice; the code path still needs a fixture test.
- **Drop targets for drag:** Messages, Mail, Notes, Finder, Slack, Discord and browser composers are untested. The user runs the matrix and marks untested cells as untested.
- **Menu Recents on the chosen Wails version:** confirm the rebuild behaviour once the version is fixed.
- **Klipy written clearance:** still pending. Klipy file actions stay off, and this is a pre-release gate for enabling them.

## Sources

### Primary (HIGH confidence)
- Gifsmith source at 803002e: `internal/platform`, `shell`, `staging`, `search`, `services/actions.go`, `services/gifs.go`, `provider/klipy`, `provider/httpx`, `library/store.go`, frontend `App.svelte`, `Tile.svelte`, `RecentSearches.svelte`, `lib/actions.ts`, `04-REVIEW.md`
- Wails v3.0.0-beta.30 source: `application_darwin.go`, `webview_window.go`, `webview_panel_darwin.m`, `menu.go`, `menu_darwin.go`, `systemtray_darwin.go`, `messageprocessor_call.go`, `@wailsio/runtime` `cancellable.js`, `calls.js`
- Wails v3.2.0 source diffed against beta.30; GitHub releases and security advisories GHSA-vfcr-9mmf-hc6m and GHSA-r7hq-45w4-mfcx
- GIPHY developer docs: API, endpoints, best practices (raw text), including the no-caching and attribution rules
- Klipy docs: `llms-full.txt`, integration requirements, attribution, advertisements, search suggestions and autocomplete (raw markdown)
- Apple docs: `NSView.beginDraggingSession(with:event:source:)`, `NSDraggingSource`
- Local probes on macOS 27.3.1: drag source compile check; `WKWebView.mouseDownCanMoveWindow`; unauthenticated header requests to GIPHY, Klipy and Finer Gifs

### Secondary (MEDIUM confidence)
- Electron `drag_util_mac.mm` (synthesized drag event technique)
- Maccy README (Option-click paste pattern in clipboard managers)

### Tertiary (LOW confidence)
- Summarised web fetches of GIPHY endpoint pages and Raycast manual
- rollout.com GIPHY guide (rate-limit header claim only)
- Third-party GitHub issues on promise-only drags being ignored by some targets
- Competitor store pages (Quickgif, GIF Bar, Hard G) for drag and preview behaviour

---
*Research completed: 2026-12-29*
*Ready for roadmap: yes, once the Wails upgrade and the budget and suggestion decisions above are recorded.*
