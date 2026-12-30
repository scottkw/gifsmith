---
phase: 08-preview-suggestions-menu-bar-recents
verified: 2026-12-30T18:39:54Z
status: human_needed
score: 3/5 must-haves verified
covered_files: [".planning/phases/08-preview-suggestions-menu-bar-recents/08-01-PLAN.md", ".planning/phases/08-preview-suggestions-menu-bar-recents/08-01-SUMMARY.md", ".planning/phases/08-preview-suggestions-menu-bar-recents/08-02-PLAN.md", ".planning/phases/08-preview-suggestions-menu-bar-recents/08-02-SUMMARY.md", ".planning/phases/08-preview-suggestions-menu-bar-recents/08-03-PLAN.md", ".planning/phases/08-preview-suggestions-menu-bar-recents/08-03-SUMMARY.md", ".planning/phases/08-preview-suggestions-menu-bar-recents/08-04-PLAN.md", ".planning/phases/08-preview-suggestions-menu-bar-recents/08-04-SUMMARY.md", ".planning/phases/08-preview-suggestions-menu-bar-recents/08-05-PLAN.md", ".planning/phases/08-preview-suggestions-menu-bar-recents/08-05-SUMMARY.md", ".planning/phases/08-preview-suggestions-menu-bar-recents/08-06-PLAN.md", ".planning/phases/08-preview-suggestions-menu-bar-recents/08-06-SUMMARY.md", ".planning/phases/08-preview-suggestions-menu-bar-recents/08-07-PLAN.md", ".planning/phases/08-preview-suggestions-menu-bar-recents/08-07-SUMMARY.md", "frontend/src/App.svelte", "frontend/src/components/ActionMenu.svelte", "frontend/src/components/Footer.svelte", "frontend/src/components/LibraryGrid.svelte", "frontend/src/components/Preview.svelte", "frontend/src/components/RecentSearches.svelte", "frontend/src/components/ResultGrid.svelte", "frontend/src/components/Tile.svelte", "frontend/src/lib/actions.test.ts", "frontend/src/lib/actions.ts", "frontend/src/lib/api.ts", "frontend/src/lib/errors.ts", "frontend/src/lib/firstFrame.ts", "frontend/src/lib/grid.test.ts", "frontend/src/lib/grid.ts", "frontend/src/lib/menuError.test.ts", "frontend/src/lib/menuError.ts", "frontend/src/lib/preview.test.ts", "frontend/src/lib/preview.ts", "frontend/src/lib/searches.test.ts", "frontend/src/lib/searches.ts", "internal/library/store.go", "internal/library/store_test.go", "internal/platform/platform.go", "internal/platform/platform_darwin.m", "internal/provider/fakeapi/clip.mp4", "internal/provider/fakeapi/fakeapi.go", "internal/services/actions.go", "internal/services/actions_test.go", "internal/services/drag_test.go", "internal/services/menu.go", "internal/services/menu_test.go", "internal/services/recentcopy.go", "internal/services/recentcopy_test.go", "internal/services/turn.go", "internal/services/turn_test.go", "internal/shell/drag_test.go", "internal/shell/recents.go", "internal/shell/recents_test.go", "internal/shell/shell.go", "internal/staging/staging.go", "main.go", "scripts/uat/08-action-menu.js", "scripts/uat/13-chips.js", "scripts/uat/14-backstops.js", "scripts/uat/18-default-actions.js", "scripts/uat/18-grid-size.js", "scripts/uat/23-menu-error.js", "scripts/uat/23-preview-library.js", "scripts/uat/23-preview-media.js", "scripts/uat/23-preview.js", "scripts/uat/23-suggestions.js", "scripts/uat/24-drag-progress.js", "scripts/uat/24-drag.js"]
covered_digest: "v4:sha256:5089d3c827351ede9810abbb006e381e4a15d91355c76766a41e72038613fcdb"
behavior_unverified: 2
overrides_applied: 0
re_verification:
  previous_status: human_needed
  previous_score: 3/5
  gaps_closed: []
  gaps_remaining: []
  regressions: []
behavior_unverified_items:
  - truth: "The menu bar icon has a Recents submenu, newest first and grouped by provider; a click copies and confirms; a failed copy opens the panel with the error (criterion 4)"
    test: "Menu bar > Recents in the real app: rows by provider, a GIF just used on top, a click with Copied beside the icon and Cmd+V, the same without Wi-Fi"
    expected: "Real rows that follow use, a copy without the panel, the panel with the reason when offline"
    why_human: "Go logic and labels are tested without a running app; the NSMenu, tray text, panel show and pasteboard are reached by no test"
  - truth: "Klipy GIFs can be dragged out and copied from the Recents submenu exactly like GIPHY ones (criterion 5, KLPY-02)"
    test: "Drag a Klipy tile into another app; click a Klipy row in Recents and press Cmd+V"
    expected: "The moving GIF arrives both ways"
    why_human: "Same code path as GIPHY, tested with a fake platform and in headless Chromium; no real Klipy drop or menu copy has been made"
human_verification:
  - test: "Recents in the menu (08-07 Task 2, steps 1-3): use a GIPHY GIF, open the menu bar menu, point at Recents."
    expected: "Grouped GIPHY, Clips, Klipy, Finer Gifs, at most 5 each; the GIF just used is the first GIPHY row."
    why_human: "Native tray menu. Carried to the Phase 9 checklist (item 2 covers the click; the just-used row is not named there)."
  - test: "Menu copy (steps 4-5): click a GIPHY row, watch the menu bar, press Cmd+V; the same with a Klipy row."
    expected: "Copying… then Copied beside the icon, the panel stays closed, the GIF pastes and moves."
    why_human: "Real pasteboard and menu bar. Phase 9 checklist item 2."
  - test: "Failed menu copy (step 8): Wi-Fi off, click a GIPHY row; Wi-Fi on, press Return."
    expected: "The panel opens on Recents with that GIF selected and \"Can't reach GIPHY. Check your connection.\"; Return copies it."
    why_human: "Whether a panel opened from a menu click appears and keeps focus is native. Phase 9 checklist item 3."
  - test: "Klipy drag (step 7): with Hide original file names on, drag a Klipy GIF to the Desktop or a note."
    expected: "The moving GIF arrives, named gifsmith-….gif."
    why_human: "Real drop. Phase 9 checklist item 1."
  - test: "Preview in the app (steps 9-10): Cmd+Y on a GIPHY result, press Right, click another app, reopen the panel."
    expected: "Large moving GIFs that step; after reopening the grid is shown."
    why_human: "WKWebView rendering and a real panel hide. Phase 9 checklist item 4 names opening and stepping only."
  - test: "Reduce Motion (step 11): turn it on, Cmd+Y, Cmd+P twice."
    expected: "A still with Play; Cmd+P plays and stops."
    why_human: "The real macOS setting in WKWebView. Phase 9 checklist item 4."
  - test: "A Clip in WebKit (step 12): open a Clip preview in the test build in Safari, or in the app."
    expected: "Plays by itself, muted and looped."
    why_human: "Tests ran in headless Chromium only; WebKit autoplay rules differ. NOT on the Phase 9 checklist in 09-FINDINGS.md."
audit_acknowledged:
  milestone: v1.1
  at: 2026-12-30
  status: human_needed
---

# Phase 8: Preview, Suggestions & Menu Bar Recents Verification Report

**Phase Goal:** The user finds and reuses the right GIF faster: a large preview before choosing, past searches while typing, and recent GIFs without opening the panel.
**Verified:** 2026-12-30T18:39:54Z (HEAD `00d168e` on `gsd/phase-06-drag-out`, Phases 6, 7 and 8 merged)
**Status:** human_needed
**Re-verification:** Yes, after the merge with Phase 6. The previous report had no gaps.

No code gap was found, and the Phase 6 merge did not break what was verified. The Klipy drag half of KLPY-02 now has code. No native check of this phase has been done.

## The user's session

The user answered "all good" to the menu bar and Klipy drag rows, but the log shows no copy after 12:11 and no drag after 12:17 (`06-drag-out/SESSION-RESULTS.md`). Preview, suggestions, Reduce Motion and the Clip in Safari were not run. None of this is counted as passed. The user then said "Please move on"; the checks are carried to Phase 9 (end of `09-FINDINGS.md`).

They are listed under `human_verification`, not `deferred`: deferral removes a gap, and these are not gaps but unproven behavior.

## Observable Truths

| # | Truth (ROADMAP success criterion) | Status | Evidence |
|---|---|---|---|
| 1 | Cmd+Y shows the selected GIF large; Cmd+Y or Esc closes it first; arrows step; copy, paste, favorite, Cmd+K act on the GIF shown | VERIFIED | `App.svelte` one `view` state, `escape` closes the layer first; `Preview.svelte` renders `items[selected]`. `23-preview.js` (full suite, `ecf417d`). |
| 2 | Reduce Motion: a still with Play. Clips muted and looped | VERIFIED (Chromium) | `Preview.svelte`: `<video autoplay muted loop playsinline>`, Play under Reduce Motion. `23-preview-media.js`. WebKit: human item. |
| 3 | Past searches as chips on any provider, no requests; Tab runs the first; Return acts on the GIF; no chip selected by itself | VERIFIED | `searches.ts` is local and pure; `chip` starts at -1. `23-suggestions.js`; `searches.test.ts` run here. |
| 4 | Recents submenu, newest first, grouped, includes a GIF used moments ago; click copies and confirms; failure opens the panel with the error | PRESENT_BEHAVIOR_UNVERIFIED (native) | `main.go:188-199` wires `RecentCopier` and `RunMenuRecents`; `panel:copy-error` goes to `switchLib('recents', key)`. Go tests run here; `23-menu-error.js`. |
| 5 | Klipy GIFs drag out and copy from Recents like GIPHY ones | PRESENT_BEHAVIOR_UNVERIFIED (native) | Drag: `ActionService.Drag` (`actions.go`) has no provider branch and records an accepted drop with `a.recent(g, "drag")` (`actions.go:401`), so the menu follows. `TestDragDropped` covers a Klipy item (file bytes, search recorded, clipboard folder untouched); `24-drag.js` drags a Klipy tile. Copy: `recentcopy.go` uses stored details for Klipy; `TestRecentCopyStored`. |

**Score:** 3/5 truths verified (2 present, behavior-unverified)

## Merge with Phase 6

| Area | Result | Evidence |
|---|---|---|
| Preview keys | Intact | `onKeydown` cases for preview, arrows, Esc, Tab and Play are unchanged; `act` and `downloadItem` also refuse while a drag is held. Keys are swallowed only while the drag image is out. The preview covers the tiles, so no drag starts under it (`24-drag.js`). |
| Menu copy and drag | Intact | A drag takes the turn with `use` and stops no menu copy. A menu click during a drag waits for it, then writes; a failed one shows the panel afterwards (`TestDragHoldsTheTurn`). |
| Panel on menu failure | Intact | `ShowOn` runs only after the menu copy has the turn, so no drag holds it. `show` now ends a pending press. |
| Menu selection on failure | Intact | `refreshLibrary` now keeps a selection moved during the read (`App.svelte:531-538`); `from` is taken after `switchLib` selects the entry. `23-menu-error.js` passed on `ecf417d`. |
| Menu rows and tray text | Unchanged | No change to `internal/shell/recents.go`, `menu.go` or `recentcopy.go` since `e91a3c8`. |

## Artifacts and Links

`verify.artifacts`, 08-01 to 08-07: 19/20 pass. The miss is a moved pattern: `actions.go` no longer contains `latest`, which lives in `turn.go`. `verify.key-links`: 17/17 wired. Data flow: chips read the saved searches, the preview reads `items[selected]`, menu rows come from `Store.Snapshot().Recents`. Nothing is hardcoded.

## Behavioral Checks

| Check | Result |
|---|---|
| Run here: `go test -race -run 'Drag\|Recent\|Menu\|Tray\|Turn\|Order'` on services, shell, library | PASS |
| Run here: `node --test frontend/src/lib/*.test.ts` | PASS, 140/140 |
| Cited, `ecf417d`: 55/55 browser scripts, race tests, lint, 140 frontend tests | PASS |

Since `ecf417d` the only code change is wording (`698e0b3`). No probes are declared.

## Requirements Coverage

| Requirement | Status |
|---|---|
| PREV-01, PREV-02 | SATISFIED (browser); real app check carried |
| PREV-03 | SATISFIED in Chromium; WebKit and real Reduce Motion unchecked |
| SRCH-10, SRCH-11 | SATISFIED |
| MENU-01, MENU-02, MENU-03 | NEEDS HUMAN |
| KLPY-02 | Code and tests done for drag and menu copy; NEEDS HUMAN |

No orphaned requirement. `08-07-SUMMARY.md` marks PREV-01..03 complete on browser evidence only.

## Prohibitions (judgment tier, non-authoritative)

The plan 01-06 prohibitions held on inspection in the previous report (no suggestion request, no tray `Update`/`Destroy`, main thread takes no new mutex, preview takes no focus, Clips have no unmute, no Klipy branch, `RecentCopier` not bound). 08-07: the session record shows the native steps left to the user; the order against 07-06's approval is not provable from code. Flagged for human review: that no agent ran a Task 2 step.

## Anti-Patterns and Notes

No TBD, FIXME, XXX, TODO or HACK in `internal/services`, `shell`, `platform`, `staging`, `frontend/src` or `main.go`. Advisory (new scope, unevidenced): none.

| Note | Severity |
|---|---|
| W1: Return is ignored while a Cmd+S download waits for a slow menu copy, so the menu GIF lands on the clipboard (`App.svelte:1170`, `:1216-1219`; `turn.go:74-83`). Still present. Recorded in `09-FINDINGS.md` as a known limit. | Warning |
| The Phase 9 checklist does not name the Clip-in-WebKit check, the just-used row, or the preview closing after click-away. Add them there, or they will not be done. | Warning |
| wailsapp/wails#6154 (whether an open submenu follows a change) is unanswered; either behavior is accepted. | Info |

## Orchestrator note on W1 (2026-12-30)

Not fixed in Phase 8, and the user has been told. Return is ignored during every download since 1.0, with `Downloading…` on screen; the wrong GIF wins only when a slow menu copy, Cmd+S and Return overlap. A fix means separating downloads from copies in Go and in the page.

## Gaps Summary

No gaps. What is left is the native app, listed under `human_verification`. A failed check goes to `/gsd-plan-phase 8 --gaps`.

---

_Verified: 2026-12-30T18:39:54Z_
_Verifier: Claude (gsd-verifier)_
