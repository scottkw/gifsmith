---
phase: 06-drag-out
verified: 2026-12-30T18:39:42Z
status: human_needed
score: 4/5 must-haves verified
covered_files:
  - ".github/workflows/ci.yml"
  - ".planning/phases/06-drag-out/06-01-PLAN.md"
  - ".planning/phases/06-drag-out/06-01-SUMMARY.md"
  - ".planning/phases/06-drag-out/06-02-PLAN.md"
  - ".planning/phases/06-drag-out/06-02-SUMMARY.md"
  - ".planning/phases/06-drag-out/06-03-PLAN.md"
  - ".planning/phases/06-drag-out/06-03-SUMMARY.md"
  - ".planning/phases/06-drag-out/06-04-PLAN.md"
  - ".planning/phases/06-drag-out/06-04-SUMMARY.md"
  - ".planning/phases/06-drag-out/06-SPIKE-RESULTS.md"
  - ".planning/phases/06-drag-out/SESSION-RESULTS.md"
  - "README.md"
  - "frontend/bindings/gifsmith/internal/services/actionservice.ts"
  - "frontend/src/App.svelte"
  - "frontend/src/lib/api.ts"
  - "frontend/src/lib/errors.test.ts"
  - "frontend/src/lib/errors.ts"
  - "frontend/src/settings/DownloadsPane.svelte"
  - "internal/platform/fake.go"
  - "internal/platform/platform.go"
  - "internal/platform/platform_darwin.go"
  - "internal/platform/platform_darwin.h"
  - "internal/platform/platform_darwin.m"
  - "internal/platform/platform_darwin_test.go"
  - "internal/platform/platform_stub.go"
  - "internal/services/actions.go"
  - "internal/services/actions_test.go"
  - "internal/services/drag_test.go"
  - "internal/services/errors.go"
  - "internal/shell/drag_test.go"
  - "internal/shell/shell.go"
  - "internal/staging/staging.go"
  - "internal/staging/staging_test.go"
  - "main.go"
  - "scripts/uat/18-downloads.js"
  - "scripts/uat/22-placeholders.js"
  - "scripts/uat/24-drag-progress.js"
  - "scripts/uat/24-drag.js"
covered_digest: "v4:sha256:201242e61eba17799ede407fc161df5538511036380b9f631c103bfb82929477"
behavior_unverified: 1
overrides_applied: 0
behavior_unverified_items:
  - truth: "SC1: a GIF from a Klipy grid, dragged in the real app, lands in another app as the full animated file"
    test: "Drag one Klipy GIF to the Desktop with 'Hide original file names' on"
    expected: "A gifsmith-....gif file that moves"
    why_human: "The drag session is real AppKit; the headless tests use platform.Fake. SESSION-RESULTS.md records this row as Not done."
human_verification:
  - test: "Drag one Klipy GIF to the Desktop with 'Hide original file names' on (09-FINDINGS carried row 1)"
    expected: "A gifsmith-....gif file that moves"
    why_human: "Not done in the user session. Also the first drop on Finder by the finished build (Finder was checked in the spike only). Carried to Phase 9; do not ask now."
  - test: "Hold a drag of a slow, not yet downloaded GIF, take the pointer outside the panel before the drag image appears, and keep holding; then, on another slow GIF, let go before it is ready"
    expected: "'Downloading…' shows; the drag image appears, the panel leaves and the drop lands. After the early release the footer says 'Ready. Drag it again.' and the next drag starts at once"
    why_human: "Never observed natively (every download finished before the release). The panel hiding itself was seen in every outside drag (leaveAt via movedToPoint); only a drag that begins with the pointer already outside (willBeginAtPoint) was not. On the Phase 9 checklist (09-CHECKLIST.md B3)."
  - test: "Look at the drag image of a wide or tall GIF"
    expected: "Not stretched, longest side 96px"
    why_human: "Plan 06-04 backstop truth; the step is missing from the session sheet the user was given and no result is recorded. Not in the 09-FINDINGS carried list."
audit_acknowledged:
  milestone: v1.1
  at: 2026-12-30
  status: human_needed
---

# Phase 6: Drag-Out Verification Report

**Phase Goal:** The user can drag any GIF from the panel straight into another app, and the panel, the clipboard and normal clicking behave as if the drag were built in from the start.
**Verified:** 2026-12-30T18:39:42Z (HEAD 00d168e, gsd/phase-06-drag-out)
**Status:** human_needed
**Re-verification:** No

No code gap was found. What is open is native observation. The user said "Please move on" after the open rows were reported; that is not an acceptance of them as passed, so no override is recorded.

## Goal Achievement

### Observable Truths

| # | Truth (ROADMAP criterion) | Status | Evidence |
|---|---|---|---|
| 1 | Accessibility off, a drag from provider grid (Klipy included), Favorites or Recents lands as the full file (MP4 for Clips) | PRESENT_BEHAVIOR_UNVERIFIED (Klipy native drop) | Wired: `App.svelte` dragItem, `actions.go:376`, `staging.go` Keep, `shell.go` Drag, `platform_darwin.m` startSession; no Accessibility call on the path. `TestDragDropped` passes for GIPHY, Klipy and Clips bytes. Native: TextEdit and Messages pass in the finished build (GIPHY); Finder, MP4 into Messages/TextEdit and Accessibility-off are from the spike build only. Klipy drag: Not done. A real Clip cannot be tried (key not approved). Mail and Notes untested by the user's decision. |
| 2 | Panel gets out of the way, full screen too; stays hidden after a drop, returns with query and selection after cancel or refusal | VERIFIED | `TestDragKeepsThePanel` (server build) passes; `24-drag-progress.js` cancel case. Native pass: full-screen TextEdit, release inside the panel, refusal by Calculator. |
| 3 | Click, double-click, right-click, scroll unchanged; a drop on the panel does nothing | VERIFIED | `24-drag.js` (buttons, Control-click, scroll, blur, threshold); source mask is None inside the app, tiles' images are `draggable="false"`. Native pass: clicks, scrolling, release inside the panel. |
| 4 | Progress and error shown; let go early, told to drag again, next drag starts at once | VERIFIED | `24-drag-progress.js` (300 ms rule, "Ready. Drag it again.", takeover, failures); `TestDragAgainWhileDownloading`, `TestDragLetGoCostsNothing` pass. Spike showed a native early release followed by an immediate new drag. The message itself was never seen natively (see Human Verification). |
| 5 | Earlier copy still pastes; accepted drop in Recents; file name follows "hide file names" | VERIFIED | Separate `-drag` staging store (`main.go:68`); `TestDragDropped`, `TestDragAndClipboardKeepTheirFiles`, `TestKeep`, `TestDragHideFileNamesSwitchedOn` pass. Native pass: paste after drag, Recents. A hidden name on a dragged file was not seen natively (item 1). |

**Score:** 4/5 truths verified (1 present, behavior-unverified)

The plans' own truths restate these; the unmet native `backstop` ones are the Klipy drop (06-04), the message after an early release, and the shape of the drag image (items under Human Verification). None is counted as passed.

### Required Artifacts and Key Links

`verify.artifacts` 12/12 and `verify.key-links` 8/8 across the four plans; the main chain was also read: page -> `ActionService.Drag` -> `Store.Keep` -> `Shell.Drag` -> `Platform.StartDrag` -> `gsDragStart`, `actions.StartDrag = sh.Drag` (`main.go:180`), `drag:started` back to the page. Spike folder deleted. Data flow: the dragged path comes from a real download through the allowlist, never from the webview.

Review fixes confirmed in code: window-pointer check before `retain` (`platform_darwin.m`, gsDragStart), panel hidden in `DuringDrag` so the server test needs `Show`, and the page's three fixes (derived "Downloading…", menu closed on `drag:started`, second button ignored).

### Behavioral Spot-Checks

| Behavior | Command | Status |
|---|---|---|
| Drag order rules, shutdown | `go test ./internal/services -run 'Drag\|ServiceShutdown'` | PASS |
| Drag staging | `go test ./internal/staging -run Keep` | PASS |
| Missing file refused before AppKit | `go test ./internal/platform -run StartDragNeedsAFile` | PASS |
| Panel during a drag | `CGO_ENABLED=0 go test -tags server ./internal/shell -run TestDragKeepsThePanel` | PASS |
| Frontend units | `pnpm --dir frontend run test` | PASS (140/140) |

Full suite and browser scripts were not rerun: 55/55 on ecf417d; the only later code change is wording (698e0b3). The native drag was not run. Probes: none declared.

### Requirements Coverage

| Requirement | Status | Evidence |
|---|---|---|
| DRAG-01 | NEEDS HUMAN | Truth 1 |
| DRAG-02 | SATISFIED | Truth 2 |
| DRAG-03 | SATISFIED | Truth 3 |
| DRAG-04 | SATISFIED (headless; native message unseen) | Truth 4 |
| DRAG-05 | SATISFIED | Truth 5 |

No orphaned requirements. REQUIREMENTS.md still says "Pending" for all five.

### Decision Coverage

No trackable decisions in CONTEXT.md.

### Anti-Patterns Found

No TBD, FIXME, XXX, TODO or HACK in the changed files; no skipped tests in the drag tests.

| File | Pattern | Severity | Impact |
|---|---|---|---|
| `internal/platform/platform_darwin.m` (gsDragWait) | A target taking over 10 s to accept is reported as a failed drag and not put in Recents | Info | Accepted in 06-REVIEW-GO (IN-02) |
| `internal/staging/staging.go` (Keep) | Waiting presses each retry a stalled download in turn | Info | Accepted in 06-REVIEW-GO (IN-03) |

### Human Verification Required

All are carried to the Phase 9 release checklist; do not ask the user again now.

1. **Klipy drag with hidden file name.** Expect a moving `gifsmith-....gif` on the Desktop. On the 09-FINDINGS carried list.
2. **Held slow download, then early release.** Expect "Downloading…", a drag that works after the wait, then "Ready. Drag it again." Not on the carried list.
3. **Drag image of a wide or tall GIF.** Expect no stretching. Not on the carried list.

Items 2 and 3 should be added to the end of 09-FINDINGS.md, or they will be lost.

### Gaps Summary

No code gaps. One criterion lacks native evidence for Klipy.

---

_Verified: 2026-12-30T18:39:42Z_
_Verifier: Claude (gsd-verifier)_
