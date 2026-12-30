---
phase: 06-drag-out
plan: 03
subsystem: ui
tags: [drag-and-drop, svelte, uat]

requires:
  - phase: 06-drag-out
    provides: "06-01: ActionService.Drag, event drag:started, error kind drag_failed, the thin gesture"
provides:
  - "The finished drag gesture and the state of the running drag in App.svelte"
  - "drag_failed text; File names helper names dragged files; README row"
  - "scripts/uat/24-drag.js (finished) and 24-drag-progress.js"
affects: [06-04]

actuals:
  tokens: 13208
  tasks: 2
  commits: 4
commits: 4
plan_head_before: 73ef149d614d1a086a7b6369c53cf08b4019d1d0
plan_head_after: bc768bcf67fa1fd76d1b501a5f2f27ee9b4a0567

tech-stack:
  added: []
  patterns:
    - "One record for the newest drag; setStatus takes over from a record that was let go"
    - "While the drag image is out, one capture-phase keydown handler on window stops every key"

key-files:
  created:
    - scripts/uat/24-drag-progress.js
  modified:
    - frontend/src/App.svelte
    - frontend/src/lib/errors.ts
    - frontend/src/lib/errors.test.ts
    - frontend/src/settings/DownloadsPane.svelte
    - scripts/uat/24-drag.js
    - scripts/uat/18-downloads.js
    - README.md

key-decisions:
  - "Hiding or showing the panel clears the status only when it is Downloading…, so a toast that replaced it survives"
  - "Keys are stopped on window in the capture phase, which also covers an action menu that was open when the image appeared"

requirements-completed: [DRAG-01, DRAG-02, DRAG-03, DRAG-04, DRAG-05]

coverage:
  - id: D1
    description: "Only a left press on a real tile moved more than 4px starts one drag; everything else does what it did"
    requirement: DRAG-03
    verification:
      - kind: automated_ui
        ref: "scripts/uat/24-drag.js"
        status: pass
    human_judgment: false
  - id: D2
    description: "Progress after 300 ms, Ready. Drag it again., takeover, silence, failure texts"
    requirement: DRAG-04
    verification:
      - kind: automated_ui
        ref: "scripts/uat/24-drag-progress.js"
        status: pass
      - kind: unit
        ref: "frontend/src/lib/errors.test.ts"
        status: pass
    human_judgment: false
  - id: D3
    description: "No key changes the panel while the image is out; after a cancel the view is as before"
    requirement: DRAG-02
    verification:
      - kind: automated_ui
        ref: "scripts/uat/24-drag-progress.js"
        status: pass
    human_judgment: true
    rationale: "The browser stands in for WebKit and drag:started is sent by the script; the native drag is 06-04"

duration: 25min
completed: 2026-12-30
status: complete
---

# Phase 6 Plan 03: The drag in the page Summary

**A tile drag now shows progress after 300 ms, says `Ready. Drag it again.` after an early release, lets any other action take over, and leaves clicks, scrolling and keys as they were.**

## Accomplishments

- Gesture: threshold, one drag per press, disarm on release, context menu, scroll, blur, hide and show.
- One drag record carries the lock, the overlay and who may still write the footer.
- `Couldn't start the drag. Try again.`, the changed File names helper, the README row.

## Task Commits

1. **Task 1 (RED):** `c19af86` (test)
2. **Task 1 (GREEN):** `7bbaabf` (feat)
3. **Task 2 (RED):** `243a99b` (test)
4. **Task 2 (GREEN):** `bc768bc` (feat)

Tracer gate: `<verify>` is automated only and passed, so work went on to Task 2.

## Verification

Run with this worktree's ports (copies in the ignored `bin/`).

- `pnpm test` 140 pass, `pnpm check` 0 errors, `pnpm build`
- `24-drag.js` 5 of 5 (about 20 s); `24-drag-progress.js` 5 of 5 in Task 1 (about 30 s) and once more on the final tree
- `02-grid`, `02-keyboard`, `08-action-menu`, `13-chips`, `13-details`, `18-downloads`, `23-menu-error`, `23-preview`: OK on the final tree; `10-download`, `11-square`, `12-library`: OK after Task 1
- `22-placeholders.js`: see Issues
- One temporary change per rule makes `24-drag.js` fail: threshold 3 ("a press moved 4px"), no `ctrlKey` test ("Control held, no context menu"), no scroll handler ("a wheel scroll"), no placeholder test ("loading")
- The prototype's mistake (no status clear on hide) makes `24-drag-progress.js` fail; run alone, the check "hidden before drag:started" fails with `Downloading…` back on screen

## Where the contract's rows are checked

`24-drag.js`: threshold, one call for the pressed GIF, chip selection ends, click and double-click, right and Control-click, middle button, every disarm, footer, gap, chip, skeleton, menu, preview, Details, loading, failed and gone entries, broken preview, Reduce Motion, running copy, crop and download, release outside the page, slip then double-click, drag from GIPHY, Clips, Klipy, Finer Gifs, Favorites and Recents, no past search from trending.

`24-drag-progress.js`: the 300 ms delay, spinner and its name, texts, ignored and allowed keys while held, `drag:started`, keys while out, cancel, early release, takeover, same and another GIF, hidden and shown, event order, pending copy auto-hide, every failure for a GIF and a Clip, busy, no cut-off text at 720px.

Go tests (`drag_test.go`, 06-01): clipboard untouched, Recents on a drop and not on cancelled, released or hidden. 06-02's Go tests: which press counts, hidden file name, `folder_unwritable` as `download_failed`, panel stays hidden.

Not reachable and not checked: setup card and state messages (no tile element there); the incomplete-item text (Go answers `not_allowed` for a drag).

## Deviations from Plan

1. Keys are stopped by one capture handler on `window`, not inside both key handlers: the open action menu has its own handler and would still have moved.
2. "If that record was busy, also clear the status" became "clear the status only if it is `Downloading…`", for hide, show, `drag:started` and the answer.
3. Executor rule vs. branch: committed on `gsd/p06-page` as the prompt says, though it is not an `agent-*` branch.
4. STATE.md, ROADMAP.md, REQUIREMENTS.md, deferred-items.md and WINDOWS.md were not touched (06-02 runs beside this plan).

## Issues Encountered

`22-placeholders.js` failed 2 of 6 runs.

- Once in part 11 (`#tile-2[aria-selected=true]`): an older race. `switchLib` reloads the library with `want = ''`, and a read that lands after the user moved selects the first entry again. Forced by holding that read, it resets the selection from tile 2 to tile 0 with the old App.svelte (`73ef149`) and with the new one alike. Not fixed: not drag code. Belongs in `deferred-items.md`.
- Once at the script's first page load (`section.content[aria-busy=false]`, over 10 s), before any action. Load averages were 16 to 24 at the time. Cause not established; the next 3 runs passed.

Logs are in the worktree's ignored `bin/fail-22-placeholders-*.log`.

## Known limit

With an Undo toast on screen, an arrow key in the first 300 ms after an early release does not silence the drag, because that toast is not cleared by keys.

## Not checked

Nothing native: WebKit, the real drag, real window blur, a release outside a real window, VoiceOver. Go's `released` and `hidden` answers were given by the script, not by 06-02's code, which is not in this branch.

## Self-Check: PASSED

`scripts/uat/24-drag-progress.js` and `scripts/uat/24-drag.js` exist; `c19af86`, `7bbaabf`, `243a99b` and `bc768bc` are ancestors of HEAD.
