---
phase: 08-preview-suggestions-menu-bar-recents
plan: 05
subsystem: ui
tags: [go, menu-bar, systray, clipboard, giphy, synctest]

requires:
  - phase: 08-preview-suggestions-menu-bar-recents
    provides: "08-02: MenuRows, Shell.SetRecents, TrayText, OnRecent"
  - phase: 07-giphy-compliance-request-budget
    provides: "07-03: GifService.Details; 07-05: Entry.Query, ID-only entries"
provides:
  - "library.Store.Changed, services.RunMenuRecents"
  - "services.RecentCopier, services.RecentCopyError, event panel:copy-error"
  - "one number per clipboard request, so a menu copy that was overtaken writes nothing"
affects: [08-06, 08-07, phase-06]

tech-stack:
  added: []
  patterns:
    - "Change signal: a channel with room for one, sent without waiting after the write"
    - "Latest request wins: a counter raised under the action lock, compared under it before the write"

key-files:
  created:
    - internal/services/recentcopy.go
    - internal/services/recentcopy_test.go
  modified:
    - internal/library/store.go
    - internal/library/store_test.go
    - internal/services/actions.go
    - internal/services/menu.go
    - internal/services/menu_test.go
    - internal/shell/shell.go
    - internal/shell/recents_test.go
    - main.go

key-decisions:
  - "The body of Copy became copyFile, shared by Copy and copyLatest; no other action changed beyond one line each"
  - "An unexpected lookup error is reported as invalid_item"
  - "A looked-up GIF carries the entry's search text into Touch, so it stays named even if removed during the lookup"

requirements-completed: [MENU-01, MENU-02, KLPY-02]  # MENU-03: Go half only; 08-06 shows the message

actuals:
  tokens: 12500
  tasks: 3
  commits: 6
commits: 6
plan_head_before: 423910f3f993c65b1f7540e31ab4e86af91be110
plan_head_after: 9bf9b7175c77c1b059c6b6a42eca89e94475fe9b

duration: 30min
completed: 2026-12-29
status: complete
---

# Phase 8 Plan 05: Menu Bar Recents, real data and copy Summary

**The menu bar Recents shows the saved list and follows every change; one click copies the GIF, and never over something the user copied or pasted later.**

Started from the merge commits `7e8f1f5` and `423910f` (Phase 7 in Phase 8).

## Task Commits

1. Task 1: `c52e7f5` (test), `57a8015` (feat)
2. Task 2: `def9bbc` (test), `8019a2c` (feat)
3. Task 3: `28318b8` (test), `9bf9b71` (refactor)

## Contract for 08-06

Event `panel:copy-error`, emitted right after `sh.Show()` (which emits `panel:show`):

```json
{"provider":"giphy","id":"abc","kind":"rate_limited","status":429,"retryAfterSec":120}
```

`status` and `retryAfterSec` are left out when 0. Kinds: download_failed, not_media, too_large, not_allowed, copy_failed, folder_unwritable, invalid_item, busy, network, timeout, rate_limited, key_missing, key_rejected, clips_disabled, http, not_returned. No difference from the plans.

## Seen failing, then passing

The new tests failed against stubs before each change. Each guard was then removed, a test seen to fail under `-race`, and the source restored.

| Change | Caught by |
|--------|-----------|
| no signal in `Store.write` | TestChangedSignal, TestRunMenuRecentsFollowsStore |
| no comparison in `copyLatest` | TestRecentCopyOvertakenByPanel, TestRecentCopyEveryOrder |
| previous click not cancelled | TestRecentCopySecondClickDuringLookup, ...DuringDownload |
| counter raised after the write | TestRecentCopyOvertakenWhilePanelDownloads, ...PanelBegunBeforeTheClick |
| no check at the end of a copy | TestRecentCopyOvertakenByPanel and 6 others |
| no early return after waiting | TestRecentCopyClicksWaitForTheRunningOne |
| two menu copies at once | TestRecentCopySecondClick*, ...ClicksWaitForTheRunningOne |
| two tray menu lines swapped | TestTrayMenu |

`TestRecentCopyEveryOrder` runs all six orders of menu click, panel copy and panel paste, each once with every request finished first and once with the menu's lookup still out.

## Checks

| Check | Result |
|-------|--------|
| `go test -race . ./internal/...`, with and without `-tags server` | pass |
| `go test . ./internal/...` without `-count=1`, twice | pass, cached the second time |
| `go test -race -count=20` of the new tests | pass |
| `go vet` (both builds), `golangci-lint` (both builds), `gofmt`, `go mod tidy -diff` | clean |
| Bindings regenerated with wails3 3.2.0 | no drift |
| Desktop build to scratch (deleted, never run) | pass |
| Smoke and all 48 UAT scripts, ports 8489 and 9645 | 49 of 49 pass on the first run, none rerun |

## Deviations from Plan

- **Branch:** commits are on `gsd/p08-b`, the branch the orchestrator assigned.
- **More tests than the plan lists:** all six orders of click, panel copy and panel paste; many clicks at once; the three panel actions the plan did not name (paste link, paste square, copy square).
- **State files:** STATE.md, ROADMAP.md and REQUIREMENTS.md were not edited; the orchestrator does that after the merge.

## Limits

- **A download still running when the lookup ends stops the menu copy** with `busy`. The same goes for Open in Browser, but that returns at once. The plan's "a download to disk during the lookup does not stop the menu copy" holds only for one that has finished by then, because `copyLatest` takes the action lock with TryLock, as planned.
- A menu copy that has started to download cannot be overtaken by the panel: the panel says another copy is running, as during any copy.
- Go reads the time zone once at launch.
- Each click on a GIPHY or Clips row costs one GIPHY request.

## Only the real app can show

- The rows in the open submenu, and whether a label change repaints while it is open.
- That a click reaches `OnRecent`, and `Copying…` then `Copied` beside the icon.
- The file pasting as an animated GIF after a menu copy.
- On a failure: the panel coming up over the frontmost app and taking the keys, and the message (08-06).

## Self-Check: PASSED

The two created files exist, and the six task commits are ancestors of HEAD.
