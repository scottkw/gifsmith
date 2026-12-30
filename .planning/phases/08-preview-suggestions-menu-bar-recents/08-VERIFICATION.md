---
phase: 08-preview-suggestions-menu-bar-recents
verified: 2026-12-30T06:49:36Z
status: human_needed
score: 3/5 must-haves verified
covered_files: [".planning/phases/08-preview-suggestions-menu-bar-recents/08-01-PLAN.md", ".planning/phases/08-preview-suggestions-menu-bar-recents/08-01-SUMMARY.md", ".planning/phases/08-preview-suggestions-menu-bar-recents/08-02-PLAN.md", ".planning/phases/08-preview-suggestions-menu-bar-recents/08-02-SUMMARY.md", ".planning/phases/08-preview-suggestions-menu-bar-recents/08-03-PLAN.md", ".planning/phases/08-preview-suggestions-menu-bar-recents/08-03-SUMMARY.md", ".planning/phases/08-preview-suggestions-menu-bar-recents/08-04-PLAN.md", ".planning/phases/08-preview-suggestions-menu-bar-recents/08-04-SUMMARY.md", ".planning/phases/08-preview-suggestions-menu-bar-recents/08-05-PLAN.md", ".planning/phases/08-preview-suggestions-menu-bar-recents/08-05-SUMMARY.md", ".planning/phases/08-preview-suggestions-menu-bar-recents/08-06-PLAN.md", ".planning/phases/08-preview-suggestions-menu-bar-recents/08-06-SUMMARY.md", ".planning/phases/08-preview-suggestions-menu-bar-recents/08-07-PLAN.md", "frontend/src/App.svelte", "frontend/src/components/Footer.svelte", "frontend/src/components/LibraryGrid.svelte", "frontend/src/components/Preview.svelte", "frontend/src/components/RecentSearches.svelte", "frontend/src/components/ResultGrid.svelte", "frontend/src/components/Tile.svelte", "frontend/src/lib/actions.test.ts", "frontend/src/lib/actions.ts", "frontend/src/lib/firstFrame.ts", "frontend/src/lib/grid.test.ts", "frontend/src/lib/grid.ts", "frontend/src/lib/menuError.test.ts", "frontend/src/lib/menuError.ts", "frontend/src/lib/preview.test.ts", "frontend/src/lib/preview.ts", "frontend/src/lib/searches.test.ts", "frontend/src/lib/searches.ts", "internal/library/store.go", "internal/library/store_test.go", "internal/provider/fakeapi/clip.mp4", "internal/provider/fakeapi/fakeapi.go", "internal/services/actions.go", "internal/services/actions_test.go", "internal/services/menu.go", "internal/services/menu_test.go", "internal/services/recentcopy.go", "internal/services/recentcopy_test.go", "internal/services/turn.go", "internal/services/turn_test.go", "internal/shell/recents.go", "internal/shell/recents_test.go", "internal/shell/shell.go", "main.go", "scripts/uat/08-action-menu.js", "scripts/uat/13-chips.js", "scripts/uat/14-backstops.js", "scripts/uat/18-default-actions.js", "scripts/uat/18-grid-size.js", "scripts/uat/23-menu-error.js", "scripts/uat/23-preview-library.js", "scripts/uat/23-preview-media.js", "scripts/uat/23-preview.js", "scripts/uat/23-suggestions.js"]
covered_digest: "v4:sha256:e9a1e49e595e289608e325e8df502fbac076327badaf3233d2ae4502cc205937"
behavior_unverified: 2
overrides_applied: 0
behavior_unverified_items:
  - truth: "The menu bar icon has a Recents submenu, newest first and grouped by provider; a click copies and confirms; a failed copy opens the panel with the error (criterion 4, native menu)"
    test: "08-07 Task 2 steps 1-4, 6 and 8"
    expected: "Real rows, live after use, copy without the panel, Copying… and Copied beside the icon, the panel with the error without Wi-Fi"
    why_human: "The Go logic and the item labels are tested without a running app; the real NSMenu, tray text, panel show and pasteboard are not reached by any test"
  - truth: "Klipy GIFs can be copied from the Recents submenu exactly like GIPHY ones (criterion 5, menu half)"
    test: "08-07 Task 2 step 5"
    expected: "A Klipy row pastes a moving GIF, as a GIPHY row does"
    why_human: "Same code path and Go tests with a fake pasteboard; the real one is the user's"
deferred:
  - truth: "Klipy GIFs can be dragged out (drag half of criterion 5 / KLPY-02)"
    addressed_in: "Phase 6 (pending on the user's spike result)"
    evidence: "ROADMAP Phase 8 note: \"Phase 6 already proves Klipy drag\""
human_verification:
  - test: "Recents in the menu (08-07 Task 2, steps 1-2): Install the dev build, open the menu bar menu and point at Recents."
    expected: "Your recent GIFs, grouped GIPHY, Clips, Klipy, Finer Gifs, at most 5 each; GIPHY rows show a search and a time, or only a time."
    why_human: "The native tray menu; no test reaches it."
  - test: "A GIF used a moment ago (step 3): Search GIPHY for \"wave\", press Return on a GIF, open Recents."
    expected: "\"wave\" with the time from just now is the first GIPHY row."
    why_human: "Native menu relabeling in Wails 3.2.0."
  - test: "One-click copy (step 4): In Notes, click another GIPHY row, watch the menu bar, press Cmd+V."
    expected: "\"Copying…\" then \"Copied\" beside the icon, the panel stays closed, the GIF pastes and moves."
    why_human: "Real pasteboard, menu bar text and real GIPHY lookup."
  - test: "Klipy from the menu (step 5): Do the same with a Klipy row."
    expected: "Same result as GIPHY."
    why_human: "Real pasteboard and real Klipy media."
  - test: "Open submenu (step 6): Click a GIPHY row and reopen Recents at once."
    expected: "Write down whether the row moves to the top while open or only at the next opening; either is accepted."
    why_human: "Only a real NSMenu can show this."
  - test: "Klipy drag (step 7, only once Phase 6 is merged): Press Cmd+3 and drag a Klipy GIF into the note."
    expected: "The moving GIF arrives."
    why_human: "Pending on Phase 6; drag is not on this branch."
  - test: "Failed menu copy (step 8): Turn Wi-Fi off, click a GIPHY row, turn Wi-Fi on, press Return."
    expected: "The panel opens on Recents with that GIF selected and \"Can't reach GIPHY. Check your connection.\"; Return then copies it."
    why_human: "Whether a panel opened from a menu click appears and stays focused is native."
  - test: "Preview in the app (steps 9-10): Cmd+Y on a GIPHY result, press Right five times, click the note, reopen the panel."
    expected: "Large moving GIFs with a position line; after reopening you see the grid."
    why_human: "WKWebView rendering and a real panel hide (visibilitychange)."
  - test: "Reduce Motion (step 11): Turn Reduce motion on, Cmd+Y, Cmd+P twice."
    expected: "A still with a Play button; Cmd+P plays and stops."
    why_human: "The real macOS setting in WKWebView."
  - test: "A Clip in WebKit (step 12): Serve the test build, open a Clip preview in Safari, switch tabs and back."
    expected: "The clip plays by itself without sound; after the tab switch the preview is closed."
    why_human: "Tests ran in headless Chromium only; WebKit autoplay rules differ."
  - test: "Decision: Return during a download that waits for a menu copy (W1 below): Accept it, or have it fixed."
    expected: "Accepted as the one-file-action-at-a-time rule, or a small fix planned."
    why_human: "A choice about behavior; the code does what is described in W1."
---

# Phase 8: Preview, Suggestions & Menu Bar Recents Verification Report

**Phase Goal:** The user finds and reuses the right GIF faster: a large preview before choosing, past searches while typing, and recent GIFs without opening the panel.
**Verified:** 2026-12-30T06:49:36Z (HEAD `b6661af`; last code commit `e91a3c8`, later commits are documents only)
**Status:** human_needed
**Re-verification:** No, initial verification

No code gap was found. What is left is the native app: 08-07 (full regression, then the user's session) has not run, and it waits for 07-06. One warning (W1) needs the user's decision.

## Goal Achievement

### Observable Truths

| # | Truth (ROADMAP success criterion) | Status | Evidence |
|---|---|---|---|
| 1 | Cmd+Y shows the selected GIF large; Cmd+Y or Esc closes it first; arrows step; copy, paste, favorite, Cmd+K act on the GIF shown | VERIFIED | `App.svelte` one `view` state, `case 'escape'` closes the layer before query and panel; `Preview.svelte` renders `items[selected]`. `23-preview.js` asserts the 704x432 box, Esc order, stepping and paging, the item sent by copy, paste, links, download, open and favorite, and the menu in the preview. |
| 2 | Reduce Motion: a still with Play. Clips muted and looped | VERIFIED (Chromium) | `Preview.svelte`: `live = !reduced \|\| playing`, `<video autoplay muted loop playsinline>` without controls. `23-preview-media.js` cases 7 and 11-21; `23-preview.js` 18. WebKit: human item. |
| 3 | Matching past searches as chips on any provider, no requests; Tab runs the first; Return acts on the GIF; no chip selected by itself | VERIFIED | `searches.ts` `suggestions` is local and pure; `case 'tab'` in `App.svelte`; `chip` starts at -1 and is only set by Up or Down. `23-suggestions.js` compares requests left with and without saved searches, and covers Tab, held Tab, Return and the no-op cases. |
| 4 | Recents submenu, newest first, grouped, includes a GIF used moments ago; click copies and confirms; failure opens the panel with the error | PRESENT_BEHAVIOR_UNVERIFIED (native) | Wired: `main.go` (`OnRecent = copier.Copy`, `RunMenuRecents(..., sh.SetRecents)`), `lib.Changed` signalled in `store.write`, `shell.trayMenu`, `recents.go`, `recentcopy.go`, `panel:copy-error` to `switchLib('recents', key)`. Go tests (run here) and `23-menu-error.js` pass. In Wails 3.2.0 hidden items do get a native impl and click callbacks run in their own goroutine (source read). The real menu is the user's. |
| 5 | Klipy GIFs drag out and copy from Recents like GIPHY ones | PRESENT_BEHAVIOR_UNVERIFIED (menu half); drag half pending on Phase 6 | No Klipy branch: `recentcopy.go` looks up only GIPHY and Clips, the rest use stored details through `copyFile`. `TestRecentCopyStored`. No drag code on this branch. |

**Score:** 3/5 truths verified (2 present, behavior-unverified)

### Turn and Recent Copy (`turn.go`, `recentcopy.go`, changed after the review)

Checked by reading the code and `go test -race` run here.

| Question | Result |
|---|---|
| Deadlock | None found. `turn.mu` is held across main-thread hops (`click` start, `write` stop, `ifLatest` status), which is safe because the main thread never takes it: bound methods and tray callbacks run off it, and `ServiceShutdown` takes no turn. `trayText.mu` and `recentsMenu.mu` follow the same rule. |
| Lost wakeup | None found. `wait` takes `freed` under the lock and `release` closes it under the lock. A change of `latest` closes no channel, but each overtaken click has had its context cancelled by `stop`, which wakes it. |
| Dropped or stuck requests (Go) | None found. A second panel action is refused (`busy`) by design. A cancelled wait in `write` gives the turn back. `use` holds nothing while it waits, so a later copy goes first. A newer click cannot take the turn while `write` waits for the old menu copy. |
| Dropped requests (page) | One case, W1. |

**W1 (warning).** `frontend/src/App.svelte:1137` and `:1184-1185`. Cmd+S sets `copying` before it calls Go, and Go's `use` waits for a running menu copy (`internal/services/turn.go:81-97`). Until both finish, Return does nothing: `act` returns at `if (copying || !g)`. The older menu GIF then lands on the clipboard. The comment at `turn.go:78-79` ("a copy or paste asked for meanwhile is not refused and goes first") is true in Go and not reachable from the page. It takes a slow menu copy, then Cmd+S, then Return. The footer keeps `Downloading…` and the panel stays open, so no false confirmation is shown. Ignoring Return during a download is the v1.0 rule; what is new is that the wait lasts as long as the menu copy. Not counted as a gap: the 08-05 must-have names a panel copy that happens, and none does here. The turn tests cannot see it (they call Go directly), and no browser script covers it.

### Plan Must-Haves

"Tests" = code and a passing check prove it (Go and node tests run here or cited; browser scripts cited; Chromium and fakes). "Code" = read in the code, no check seen that asserts it. "User" = only the user can.

| Plan | Must-have | Proof |
|---|---|---|
| 01 | Matching chips from the first character, prefix matches first | Tests: `searches.test.ts`, `23-suggestions.js` |
| 01 | Tab runs the first chip, one search, focus stays; nothing on empty, no match, Shift, Details | Tests: `23-suggestions.js` |
| 01 | Return acts on the GIF; no chip selected unless moved onto | Tests: `23-suggestions.js` |
| 01 | Chips send no request | Tests: `23-suggestions.js` (Search calls and requests left) |
| 01 | Chip selection ends on edit, new result set, moved or gone search | Tests: `23-suggestions.js` |
| 01 | E2 empty, zero/one/many, overflow, long-text, populated (backstop) | Tests: `searches.test.ts`, `23-suggestions.js`; layout in Chromium only |
| 02 | Menu order, Recents always there | Tests: `TestTrayMenu` |
| 02 | Disabled header and up to 5 rows per provider; row is name, time, Ad; numbering; 40 runes, valid UTF-8 | Tests: `menu_test.go`, `recents_test.go` |
| 02 | A click hands over exactly its row's entry; hidden rows nothing | Tests: `TestRecentsMenu` |
| 02 | Items created once; later only label and visibility | Tests: `TestTrayMenu`; Code (`recentsMenu.apply`) |
| 02 | Tray text set and cleared, old timer removes no newer text | Tests: `TestTrayText`, `TestTrayTextConcurrent` |
| 02 | E3 empty, error, zero/one/many, partial, long-text (backstop) | Tests: `menu_test.go`, `recents_test.go` |
| 03 | 704x432 box with footer and attribution; Cmd+Y closes; Esc one step per press | Tests: `23-preview.js` |
| 03 | Arrows step, stop at ends, load next page, position line | Tests: `23-preview.js`, `preview.test.ts` |
| 03 | Actions, Cmd+K, menu row act on the GIF shown | Tests: `23-preview.js`, `actions.test.ts` |
| 03 | Edits, new result, tab switch, Cmd+, and hidden panel close it; Cmd+I/Cmd+Y swap layers | Tests: `23-preview.js` (hidden panel is simulated). Real hide: User |
| 03 | Focus stays in the box; footer announces each step | Tests for focus; Code for the announcement (`Footer.svelte:61` `aria-live`) |
| 03 | E1 empty, zero/one/many, long-text, populated, overflow (backstop) | Tests: `23-preview.js` |
| 04 | Clip plays muted and looped without controls | Tests: `23-preview-media.js`. WebKit: User |
| 04 | Reduce Motion still, Play, Cmd+P; back to still on step, close, hide; toggling applies live; no Cmd+P otherwise | Tests: `23-preview-media.js`, `grid.test.ts`. Real setting: User |
| 04 | E1 loading and error; actions still work on a failed preview; nothing animates before Play (backstop) | Tests: `23-preview-media.js` |
| 05 | Real recents from launch, tab order, 5 each | Tests: `TestMenuRecents`, `TestRunMenuRecents`; wiring: Code (`main.go`). Real menu: User |
| 05 | Follows copy, paste, remove, clear, Undo | Tests: `TestChangedSignal`, `TestRunMenuRecentsFollowsStore`. Accepted drag: pending on Phase 6, which has to record it through the Store |
| 05 | GIPHY/Clips rows named by the search or time only, no request | Tests: `menu_test.go`; Code |
| 05 | Click copies, no panel, no paste, Copying… then Copied 1.5 s | Tests: `TestRecentCopyStored`, `TestRecentCopyLooksUp`. Real icon text: User |
| 05 | Klipy copies from stored details without a lookup | Tests: `TestRecentCopyStored`. Real: User |
| 05 | Failure removes the text, shows the panel, names entry and reason | Tests: `TestRecentCopyFailures` |
| 05 | The last thing asked for is on the clipboard | Tests: `turn_test.go` order matrix, `recentcopy_test.go`. Page-side exception: W1 |
| 05 | GIPHY entry keeps its search text and moves to the top; E4 loading; E3 unreadable | Tests: `recentcopy_test.go`, `menu_test.go` |
| 06 | Failed menu copy: Recents, empty box, entry selected, reason in full; message goes at next key | Tests: `23-menu-error.js`, `menuError.test.ts` (events are injected; Go to page over real events: User) |
| 06 | Return tries again | Tests: `23-menu-error.js` |
| 06 | Preview over entries without details: Cmd+Y, arrows, button names, Cmd+Backspace caret rule, fills in | Tests: `23-preview-library.js` |
| 06 | Requests left unchanged by typing with chips; E1 partial, E4 error | Tests: `23-suggestions.js`, `23-preview-library.js`, `23-menu-error.js` |
| 07 | Every test, linter and browser script on one named commit | Cited green on `e91a3c8`. 08-07 Task 1 on the merged tree has not run |
| 07 | Native: real recents; open submenu; click copy; no Wi-Fi; Klipy copy and drag; Reduce Motion and Clip (backstops) | User (drag also waits for Phase 6) |

### Required Artifacts

`verify.artifacts` for 08-01 to 08-06: 18/19 pass. The miss is a moved pattern, not a defect: `internal/services/actions.go` no longer contains `latest`, which the review fix moved to `internal/services/turn.go`. `08-07-SUMMARY.md` does not exist (plan not run).

### Key Link Verification

`verify.key-links`: 16/16 WIRED.

Data flow: chips read the saved searches from the library snapshot; the preview reads the grid's `items[selected]`; the menu rows come from `Store.Snapshot().Recents`; the menu copy looks up or reads the stored entry and stages the real file. Nothing is hardcoded.

### Behavioral Spot-Checks

| Check | Result |
|---|---|
| `go test -race -count=1` on services, shell, library, provider/... | PASS |
| `node --test frontend/src/lib/*.test.ts` | PASS, 139/139 |

Cited, not repeated (no servers allowed here), on `e91a3c8`: smoke test and all 51 UAT scripts on the first run; `go test` with and without `-race`, `vet` (both builds), `golangci-lint`, `gofmt`, `tidy`, 139 frontend tests, `svelte-check`, bindings drift. No probes are declared.

### Requirements Coverage

| Requirement | Status |
|---|---|
| PREV-01, PREV-02 | SATISFIED (browser) |
| PREV-03 | SATISFIED in Chromium; WebKit check in 08-07 |
| SRCH-10, SRCH-11 | SATISFIED |
| MENU-01, MENU-02, MENU-03 | NEEDS HUMAN (code and tests done; native menu) |
| KLPY-02 | Menu copy: NEEDS HUMAN. Drag: pending on Phase 6 |

No orphaned requirement.

### Prohibitions (judgment tier, non-authoritative)

- Held on inspection: no suggestion endpoint and no new bound method; the Tab target chip has no ring or fill; no `Update`, `Clear`, `Destroy` or `RemoveAccelerator` on the tray menu; `SetRecents` starts from `ApplicationStarted` and `TrayText` only from a click; the main thread takes none of the new mutexes; the grid stays mounted (`visibility: hidden`); the preview takes no focus and opens only by key or menu; media URLs are unaltered; Clips are muted with no unmute; `Store.write` never blocks on `Changed`; `RecentCopier` is not bound; no Klipy branch; lookup sentences come from `placeholderFor`; a failed menu copy neither hides the panel, retries nor removes; `/Users/ken/dev/gifsmith` is on the Phase 5 branch, which does not contain `e91a3c8`.
- Not provable from code, flagged for human review: no native build containing 07-05 was installed or started by an agent; the Phase 8 branch was not merged into a branch the user builds from at any earlier time (only the present state was checked); the fixture routes rule during 07-03 (historical).
- 08-07's two prohibitions apply to a run that has not happened.

### Anti-Patterns and Notes

No TBD, FIXME, XXX, TODO, HACK or PLACEHOLDER in the changed files. The 08-REVIEW findings (1 critical, 2 warning, 5 info) are marked fixed; the Go fixes were re-read here. No blocker.

| Note | Severity |
|---|---|
| W1: Return is ignored while a Cmd+S download waits for a menu copy (above). A fix would keep a waiting download from holding the page's copy lock. | Warning |
| Open in Browser, the source link and the Accessibility button also wait for a running menu copy, with no feedback; the browser opens when the download ends (`actions.go` `OpenPage`, `turn.go` `use`). | Info |
| A native build of this branch converts the library at launch, without the panel being opened (`main.go:195`, `RunMenuRecents` reads the Store). 07-06's checked library copy must come first. | Warning |

### Human Verification Required

Steps are those of 08-07-PLAN.md Task 2. They start after 07-06 is approved and 08-07 Task 1 is green.

| # | Test | Expected |
|---|---|---|
| 1 | Recents in the menu (08-07 Task 2, steps 1-2): Install the dev build, open the menu bar menu and point at Recents. | Your recent GIFs, grouped GIPHY, Clips, Klipy, Finer Gifs, at most 5 each; GIPHY rows show a search and a time, or only a time. |
| 2 | A GIF used a moment ago (step 3): Search GIPHY for "wave", press Return on a GIF, open Recents. | "wave" with the time from just now is the first GIPHY row. |
| 3 | One-click copy (step 4): In Notes, click another GIPHY row, watch the menu bar, press Cmd+V. | "Copying…" then "Copied" beside the icon, the panel stays closed, the GIF pastes and moves. |
| 4 | Klipy from the menu (step 5): Do the same with a Klipy row. | Same result as GIPHY. |
| 5 | Open submenu (step 6): Click a GIPHY row and reopen Recents at once. | Write down whether the row moves to the top while open or only at the next opening; either is accepted. |
| 6 | Klipy drag (step 7, only once Phase 6 is merged): Press Cmd+3 and drag a Klipy GIF into the note. | The moving GIF arrives. |
| 7 | Failed menu copy (step 8): Turn Wi-Fi off, click a GIPHY row, turn Wi-Fi on, press Return. | The panel opens on Recents with that GIF selected and "Can't reach GIPHY. Check your connection."; Return then copies it. |
| 8 | Preview in the app (steps 9-10): Cmd+Y on a GIPHY result, press Right five times, click the note, reopen the panel. | Large moving GIFs with a position line; after reopening you see the grid. |
| 9 | Reduce Motion (step 11): Turn Reduce motion on, Cmd+Y, Cmd+P twice. | A still with a Play button; Cmd+P plays and stops. |
| 10 | A Clip in WebKit (step 12): Serve the test build, open a Clip preview in Safari, switch tabs and back. | The clip plays by itself without sound; after the tab switch the preview is closed. |
| 11 | Decision: Return during a download that waits for a menu copy (W1 below): Accept it, or have it fixed. | Accepted as the one-file-action-at-a-time rule, or a small fix planned. |

### Pending on Phase 6

Dragging a Klipy GIF out (the drag half of criterion 5 and KLPY-02). Phase 6 waits for the user's spike result. It is not a Phase 8 code gap. An accepted drag must also reach Recents through the Store so that the menu follows.

### Gaps Summary

No gaps. The phase is complete when 08-07 passes and KLPY-02's drag half is delivered by Phase 6. A failed check goes to `/gsd-plan-phase 8 --gaps`.

---

_Verified: 2026-12-30T06:49:36Z_
_Verifier: Claude (gsd-verifier)_

## Orchestrator note on W1 (2026-12-30)

Not fixed in Phase 8, and the user has been told. Return is ignored during every download since 1.0, with `Downloading…` on screen; the wrong GIF wins only when a slow menu copy, Cmd+S and Return overlap. A fix means separating downloads from copies in Go and in the page. Listed in 09-FINDINGS.md.
