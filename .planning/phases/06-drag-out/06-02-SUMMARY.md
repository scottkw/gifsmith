---
phase: 06-drag-out
plan: 02
subsystem: platform
tags: [drag-and-drop, concurrency, wails, server-build-test]

requires:
  - phase: 06-drag-out
    provides: "06-01: Store.Keep, ActionService.Drag, Shell.Drag, platform.Fake's drag controls"
provides:
  - "Store.Keep downloads one GIF at a time"
  - "Drag answers released, before the turn, when its press is over"
  - "No show or hide during a drag; show() ends the press"
  - "internal/shell/drag_test.go, the first test run with -tags server, and its CI line"
affects: [06-03, 06-04]

actuals:
  tokens: 6400
  tasks: 2
  commits: 4
commits: 4
plan_head_before: 5a475af70b2b6efa021c160b2fa9fbb0e1c573f1
plan_head_after: cf71e86c382e48b47fa7f4835b2975a214ae45ea

tech-stack:
  added: []
  patterns:
    - "A -tags server test starts one Wails app per process and reuses it (sync.OnceValues)"
    - "Server-build windows report nothing, so the test reads the panel's options.Hidden by reflection"

key-files:
  created:
    - internal/shell/drag_test.go
  modified:
    - internal/staging/staging.go
    - internal/staging/staging_test.go
    - internal/services/actions.go
    - internal/services/drag_test.go
    - internal/shell/shell.go
    - .github/workflows/ci.yml

key-decisions:
  - "One mutex per GIF in Keep, never removed; the wait does not follow the context"
  - "ShowOn has no dragging check: its caller waits for the turn the drag holds"

requirements-completed: [DRAG-02, DRAG-04, DRAG-05]

coverage:
  - id: D1
    description: "A second drag during the first download waits for it, makes no second request and is the only one that starts"
    requirement: DRAG-04
    verification:
      - kind: unit
        ref: "internal/services/drag_test.go#TestDragAgainWhileDownloading, internal/staging/staging_test.go#TestKeepOneDownloadPerGIF"
        status: pass
    human_judgment: false
  - id: D2
    description: "A press that is over starts nothing, is not told busy, and its file is there for the next drag"
    requirement: DRAG-04
    verification:
      - kind: unit
        ref: "internal/services/drag_test.go#TestDragLetGoCostsNothing, #TestDragReleasedWhileACopyRuns, internal/shell/drag_test.go#TestDragKeepsThePanel"
        status: pass
    human_judgment: false
  - id: D3
    description: "Nothing shows or hides the panel during a drag; a failed menu copy waits; the panel comes back after a cancel or a failure"
    requirement: DRAG-02
    verification:
      - kind: unit
        ref: "internal/shell/drag_test.go#TestDragKeepsThePanel, internal/services/drag_test.go#TestDragHoldsTheTurn"
        status: pass
    human_judgment: true
    rationale: "Server-build windows do nothing: real lost focus, the 150 ms and a real hotkey during a drag need the native app (06-04)"
  - id: D4
    description: "Copies, text copies and crops leave dragged files alone, and drags leave the clipboard's file alone, Klipy included"
    requirement: DRAG-05
    verification:
      - kind: unit
        ref: "internal/services/drag_test.go#TestDragAndClipboardKeepTheirFiles"
        status: pass
    human_judgment: false

duration: 10min
completed: 2026-12-30
status: complete
---

# Phase 6 Plan 02: Overlapping drags and the panel during a drag Summary

**Keep downloads one GIF at a time, a press that is over starts no drag and costs nothing, and no hotkey, menu item, second launch or lost focus shows or hides the panel while a drag is out.**

## Performance

- **Duration:** about 10 min
- **Completed:** 2026-12-30T17:19Z
- **Tasks:** 2 of 2
- **Commits:** 4 (test, feat, test, feat), plus the documentation commit

## Task Commits

1. **Task 1:** `f18c032` (test, RED), `98036e4` (feat)
2. **Task 2:** `44c09f5` (test, RED), `cf71e86` (feat)

## Verification

On the committed tree, all green:

- `go test -race ./internal/staging ./internal/services -run 'Keep|Drag' -count=20`
- `go test -race ./internal/... -count=1`, `go vet . ./internal/...`, `gofmt`
- `golangci-lint run . ./internal/...` and `--build-tags server ./internal/shell`: 0 issues
- `CGO_ENABLED=0 go test -tags server ./internal/shell` (`-run Drag -count=5 -v`, and the CI line with `-count=1`)
- Server and desktop builds (desktop compiled and deleted, never run)
- `bash scripts/smoke-browser-loop.sh --uat scripts/uat/24-drag.js`: `UAT OK`
- `ActionService.Drag`'s signature and doc comment are unchanged

### Guards shown to fail

Each temporary change was undone.

| Change | Failing test |
|--------|--------------|
| Lock taken out of Keep | both concurrency tests, 20 of 20 ("2 requests") |
| Press check taken out of Drag | release-while-copying, button-up, log |
| Busy error ignored | held-while-copying |
| Drag uses the clipboard's staging | dragged-files |
| Hide setting ignored | hidden-name |
| Unwritable folder returned as `ErrFolder` | failure kinds |
| Path added to a log line | log content |
| Drag does not hold the turn | menu copy |
| Each of the five `dragging` checks, `hidePanel`, `EndPress`, each arm of Shell.Drag's switch, `drag:started` | server test |

## Decisions Made

- One mutex per GIF (`sync.Map` in the Store), around the disk check and the download.
- `ShowOn` needs no check; a comment there says why.

## Deviations from Plan

1. **[Rule 3] The server test does not quit its app.** Wails keeps one application per process: with the plan's `-count=5`, the second run got the stopped one and panicked in `New` (log: `/private/tmp/claude-501/s/175178840109/scratchpad/06-02-shell-count5.log`). The app is started once per process and ends with it.
2. **[Rule 2] The server test also reads the panel's hidden state**, by reflection on Wails 3.2.0's `options.Hidden`. The Fake's Calls cannot show `Hide` or a lost-focus hide, so those two checks would have had no failing test. A Wails upgrade that renames the field fails the test loudly.
3. **A released drag is still logged** (`drag giphy: released`), now that Go answers it without the native side.
4. **ci.yml** "Server build" became a two-line `run`.
5. **Branch guard.** As in 06-01, commits went to `gsd/phase-06-drag-out`, as the prompt directed. STATE.md, ROADMAP.md and REQUIREMENTS.md were left to the orchestrator.

## Issues Encountered

None besides deviation 1.

## Not checked

- Native behavior: a real lost focus and whether 150 ms covers it, a real hotkey or tray click during a drag, the darwin `Press`/`EndPress` (06-04).
- The server test runs without the race detector (CGO off).
- "Nothing for an error before the start" assumes AppKit has not ordered the panel out by then. It does so only from session callbacks; if `beginDraggingSession` called one and then failed, the panel would stay hidden until the hotkey opens it.
- The two "second caller is waiting" helpers read goroutine stack text; a Go release that renames the `sync.Mutex.Lock` state would make them time out.

## Self-Check: PASSED

`internal/shell/drag_test.go` exists; `f18c032`, `98036e4`, `44c09f5` and `cf71e86` are ancestors of HEAD.
