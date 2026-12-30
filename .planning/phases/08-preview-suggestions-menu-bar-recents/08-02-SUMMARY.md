---
phase: 08-preview-suggestions-menu-bar-recents
plan: 02
subsystem: ui
tags: [wails-v3, menu-bar, systray, synctest]

requires: []
provides:
  - "services.MenuEntry, MenuRow, MenuGroup, MenuRows (row labels)"
  - "Shell.SetRecents, Shell.OnRecent, Shell.TrayText (native half of menu bar Recents)"
affects: [08-05, 08-07]

actuals:
  tokens: 3000
  tasks: 2
  commits: 5
plan_head_before: 25a77f715bc054e65b6972879dc6c59acc378691
plan_head_after: cefe8c7974a3c8904ed93f6835bfc9eb691dec74

tech-stack:
  added: []
  patterns:
    - "Tray menu items are created once; later only SetLabel and SetHidden, inside InvokeSync"
    - "Menu tests build application.NewMenu and read it back without a running app"

key-files:
  created:
    - internal/services/menu.go
    - internal/services/menu_test.go
    - internal/shell/recents.go
    - internal/shell/recents_test.go
  modified:
    - internal/shell/shell.go

key-decisions:
  - "The name length limit (40 runes) is unexported: no caller outside MenuRows needs it"
  - "Menu click tests run each item's private callback through reflect, so the wiring of all 20 rows to their keys is checked"

requirements-completed: [MENU-01, MENU-02]  # shell half only: do not mark complete before 08-05

duration: 5min
completed: 2026-12-29
status: complete
---

# Phase 8 Plan 02: Menu Bar Recents, Shell Half Summary

**A fixed-slot Recents submenu in the tray menu that shows given rows and returns the clicked row's key, plus text beside the menu bar icon that an older timer cannot clear.**

## Task Commits

1. Task 1: `211ffe1` (test), `9e6936c` (feat)
2. Task 2: `bc42ad4` (test), `66854d1` (feat)
3. Comment correction: `cefe8c7` (docs)

## Contract for 08-05

`internal/services` (menu.go):

- `type MenuEntry struct { Key, Name string; At time.Time; Ad bool }` (Key is "provider:id")
- `type MenuRow struct { Key, Label string }`
- `type MenuGroup struct { Header string; Rows []MenuRow }`
- `func MenuRows(entries []MenuEntry, now time.Time) []MenuRow`

`internal/shell`:

- `func (s *Shell) SetRecents(groups []services.MenuGroup, note string)`
- `func (s *Shell) TrayText(text string, clearAfter time.Duration)`
- `OnRecent func(key string)` (field)

Rules the caller must follow:

- `SetRecents(nil, "")` leaves the submenu **empty**. Pass `No recent GIFs` (or the load error) as the note.
- Groups are shown in the order given, at most 4. The caller supplies the header texts. A group without rows shows no header.
- Each row needs a non-empty key, or it is hidden.
- `MenuRows` takes one provider's entries, newest first, and does not cap them. Pass at most 5, so numbering counts only shown rows.
- Labels do not change by themselves at a date change; 08-05's loop has to call again.
- `SetRecents` and `TrayText` only after `app.Run` started. `TrayText` never from the main thread: its mutex is held while it waits for that thread.
- `OnRecent` is set before `app.Run` and runs in its own goroutine.

## Checks

| Check | Result |
|-------|--------|
| `gofmt -l main.go internal` | clean |
| `go test -race . ./internal/...`, with and without `-tags server` | pass |
| `go vet . ./internal/...`, with and without `-tags server` | pass |
| `golangci-lint run . ./internal/...` | 0 issues |
| Desktop build to a scratch path (deleted, never launched) | pass |
| `scripts/smoke-browser-loop.sh` (ports 8489, 9645) | SMOKE OK |
| go.mod, go.sum, frontend/bindings | unchanged |
| Acceptance greps (one `AddSubmenu`, no `Clear`/`Destroy`/`RemoveAccelerator`/`Update` calls, `synctest` present) | pass |

Red, then green:

- Task 1, against do-nothing stubs: `TestMenuRows`, `TestMenuRowsName` and `TestRecentsMenu` failed on their assertions.
- Task 2, against a stub that never clears: `TestTrayText` and `TestTrayTextConcurrent` failed.
- Guard mutation, counter check removed: "a newer text stays" and "the older timer changes nothing" failed. Restored.
- Guard mutation, mutex removed: `TestTrayTextConcurrent` failed under `-race`. Restored; 20 repeated runs pass.

## Deviations from Plan

- **[Rule 1] Race in the new test.** The first version of `TestTrayText` reset its log while a timer goroutine could append to it, and `-race` reported it. The test now guards the log with its own mutex. Fixed before the test was committed.
- The prototype patch was used as a start. Added to its tests: seven rows per group, every slot's own key, two goroutines, `show("")` against an older timer, another local day, and whole-label checks for names.
- Commits are on `gsd/p08-b`, the branch the orchestrator assigned; it is not in the `agent-*` namespace.
- One `git commit` failed on a momentary `index.lock`. The lock was gone on inspection; nothing was removed by hand.

## Not wired yet (by plan)

Until 08-05, the submenu shows `No recent GIFs`, `OnRecent` is nil and nothing calls `SetRecents` or `TrayText`.

## Only the real app can show

- The submenu's place and look: Recents between Open Gifsmith and Settings…, greyed headers, long rows.
- That a click on a row reaches `OnRecent` (the tests call the item's callback directly).
- Whether a label change repaints while the submenu is open (wailsapp/wails#6154).
- `Copying…` and `Copied` beside the icon, and the icon returning to icon only.

## Self-Check: PASSED

The five source files exist, and `211ffe1`, `9e6936c`, `bc42ad4`, `66854d1`, `cefe8c7` are ancestors of HEAD.
