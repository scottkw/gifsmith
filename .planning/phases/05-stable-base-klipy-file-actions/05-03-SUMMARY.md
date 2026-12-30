---
phase: 05-stable-base-klipy-file-actions
plan: 03
subsystem: ui
tags: [wails-v3, svelte, smappservice, login-item, cgo, uat, dev-browser]

requires:
  - phase: 05-stable-base-klipy-file-actions
    provides: 05-01's Wails v3.2.0 and the repaired UAT harness
provides:
  - Platform.LoginItemNeedsApproval and SettingsService.LoginItemStatus
  - SettingsError kind login_item_off and its message in Settings
  - A launch-at-login checkbox that follows the OS while General is visible
  - The settings:show re-read no longer overwrites a newer change (04-REVIEW IN-01)
affects: [05-04, 05-07, phase-09-cleanup]

actuals:
  tokens: 7305
  tasks: 2
  commits: 2
commits: 2
plan_head_before: f1951b88aa50c2c278f0bb8a57b8b8ba30581375
plan_head_after: f198a05f04ac95ccd162cabd00501035adbc6b8c

tech-stack:
  added: [ServiceManagement.framework (system framework, status read only)]
  patterns:
    - "A Settings read applies only if no settings:changed, login click or running login change overtook it (readFresh in SettingsApp.svelte)"
    - "A UAT script answers, fails or holds a bound call by its method ID, through a window.fetch wrapper in the page"

key-files:
  created:
    - scripts/uat/21-login-item.js
  modified:
    - internal/platform/platform.go
    - internal/platform/platform_darwin.go
    - internal/platform/platform_darwin.h
    - internal/platform/platform_darwin.m
    - internal/platform/platform_stub.go
    - internal/platform/fake.go
    - internal/services/settings.go
    - internal/services/errors.go
    - internal/services/settings_test.go
    - frontend/bindings/gifsmith/internal/services/settingsservice.ts
    - frontend/src/lib/api.ts
    - frontend/src/settings/SettingsApp.svelte
    - frontend/src/settings/GeneralPane.svelte

key-decisions:
  - "A turn-on that macOS leaves off returns login_item_off, saves nothing and does not call Disable, so the entry stays in System Settings"
  - "The stale-read counter counts Open at login clicks as well as settings:changed, because a refused click sends no event"

patterns-established:
  - "Guard UATs stall all later reads before releasing a held one, so a following poll cannot repair a wrong value and hide the bug"

requirements-completed: []

coverage:
  - id: D1
    description: "Go reports the OS login item state and names switched-off-by-macOS apart from other failures; nothing is saved and Disable is not called"
    requirement: FIXS-02
    verification:
      - kind: unit
        ref: "internal/services/settings_test.go#TestSetLaunchAtLoginSwitchedOff, TestSetLaunchAtLoginOffIgnoresNeedsApproval, TestLoginItemStatus"
        status: pass
    human_judgment: false
  - id: D2
    description: "The checkbox follows an outside change within one interval, a click wins over older and in-flight reads, a failed read keeps the value, and polling stops when hidden or on another pane"
    requirement: FIXS-02
    verification:
      - kind: e2e
        ref: "scripts/uat/21-login-item.js (UAT OK; fails under each of eleven mutations)"
        status: pass
    human_judgment: false
  - id: D3
    description: "On the real app, macOS reports an item switched off in System Settings as requiring approval, and the checkbox follows it"
    requirement: FIXS-02
    verification: []
    human_judgment: true
    rationale: "Needs the signed app and a real login item change in System Settings; agents must not touch either. User check in 05-07"

duration: 22min
completed: 2026-12-30
status: complete
---

# Phase 5 Plan 03: Login item state Summary

**The launch-at-login checkbox now reads macOS every 2 s while General is visible, a click always wins over older reads, and a login item that macOS keeps switched off says so.**

## Performance

- **Duration:** about 22 min (start time not recorded; counted from 05-02's close at 01:39Z)
- **Completed:** 2026-12-30T02:01Z
- **Tasks:** 2
- **Files modified:** 14

## Task Commits

1. **Task 1: Go knows the real login item state and names "switched off by macOS"** - `18a5436` (fix)
2. **Task 2: The checkbox follows System Settings, and a click always wins** - `f198a05` (fix)

**IN-01 (04-REVIEW) is fixed** in `f198a05`, so FIXS-04 can count it in Phase 9.

FIXS-02 is **not** marked complete: 05-07 also declares it and holds the native check.

## RED evidence (before each implementation)

Go, with the method and the test switches in place but no logic:

```
--- FAIL: TestSetLaunchAtLoginSwitchedOff/register_succeeds,_item_stays_off
    settings_test.go:762: err = <nil>, want *SettingsError login_item_off
--- FAIL: TestSetLaunchAtLoginSwitchedOff/register_succeeds,_needs_approval
    settings_test.go:762: err = <nil>, want *SettingsError login_item_off
--- FAIL: TestSetLaunchAtLoginSwitchedOff/register_fails,_needs_approval
    settings_test.go:762: err = &services.SettingsError{Kind:"autostart_failed", Slot:"", Folder:""}, want *SettingsError login_item_off
--- FAIL: TestLoginItemStatus
    settings_test.go:794: LoginItemStatus = false, <nil>; want true
    settings_test.go:799: err = <nil>, want the read error
```

UAT, before the page changes: `UAT FAIL: the box did not follow an outside turn-on`.

## Mutation output (21-login-item.js)

Each was run for real, one at a time, and the source restored; none is committed.

| Mutation | Output |
|----------|--------|
| Counter check removed | `UAT FAIL: a late read undid the click` |
| `loginToggles.open` check removed | `UAT FAIL: a read during the toggle won over the refusal` |
| `white-space: nowrap` on the row error | `UAT FAIL: message box {"height":16,"width":272,"over":262,"out":0,"pane":238,"page":0}` |
| Counter ignores clicks | `UAT FAIL: a late read ticked the box after a refused click` |
| Counter ignores `settings:changed` | `UAT FAIL: a late settings:show re-read overwrote the theme` |
| `settings:hide` ignored | `UAT FAIL: polling after settings:hide: 1 status calls` |
| Polls on every pane | `UAT FAIL: polling on the Keys pane: 1 status calls` |
| `settings:show` does not restart | `UAT FAIL: no read on settings:show` |
| Tab click restores the first value | `UAT FAIL: returning to General showed an older value` |
| Poll writes the input, not the snapshot | `UAT FAIL: the old message stayed on a changed box` |
| Old error never cleared | `UAT FAIL: the old message stayed on a changed box` |

The three behaviors that the prototype never ran (stop on `settings:hide` and another pane, restart on `settings:show`, last value on return) are measured by call counts and a stalled read, and each has a failing mutation above.

## Results on the committed tree (`f198a05`)

- `gofmt` clean on the named paths, `go vet`, `golangci-lint` (0 issues): pass.
- `go test . ./internal/...`: 14 packages ok. `go test -race ./internal/platform/ ./internal/services/`: ok.
- Server build (CGO off) builds. Desktop binary compiles and links ServiceManagement; it was deleted without being run.
- Frontend: 103 of 103 tests; `svelte-check` 0 errors, 0 warnings.
- All UAT scripts: 38 of 38 in 340 s. Smoke loop: SMOKE OK.
- Task 2 greps pass; the only binding file changed is `settingsservice.ts`; `mmacosx-version-min=13.0` unchanged.
- Screenshot: the switched-off message takes three lines inside the control column.

## Decisions Made

None beyond the two in the frontmatter.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing critical] A read from before a refused click could still flip the box**
- **Found during:** Task 2
- **Issue:** The plan's guard was a `settings:changed` counter plus `loginToggles.open`. A refused turn-on sends no event and `open` is back to 0 once it settles, so a read started before the click and answering after it would apply. UI-SPEC section 4 says a read started before a toggle never overwrites it.
- **Fix:** `loginToggles.started` counts clicks; `readFresh` compares `changes + started`.
- **Files modified:** `GeneralPane.svelte`, `SettingsApp.svelte`
- **Verification:** the "refused click" UAT case, which fails when the click count is removed
- **Committed in:** `f198a05`

---

**Total deviations:** 1 auto-fixed (Rule 2).
**Impact:** three lines; no scope change.

Smaller notes:

- The UAT covers more than the listed behaviors: the window focus read, the IN-01 re-read and the refused-click late read.
- Each task is one commit (test and code together), so there is no separate `test(...)` RED commit. The RED output is above.

## Issues Encountered

- The new UAT's first green-side run failed on my own selector: the tab name "Keys" also matches "Hotkeys". Fixed with `exact: true` before the commit.

## Not checked

- The desktop app was not launched and no login item was registered, removed or changed. Whether macOS reports a switched-off item as requiring approval (A1), and whether the DOM `focus` event fires in WKWebView (A2), are unverified.
- The `settings:show` and `settings:changed` snapshots still carry Go's `Snapshot` value, which reads a failed status check as unchecked. The next poll, within 2 s, corrects it.

## Threat Flags

None.

## User Setup Required

None.

## Next Phase Readiness

- 05-04: `internal/services/settings_test.go` grew by 63 lines in the login item section, so the plan's line range 1488-1505 has moved down by that much. `errors.go` has two new lines. Binding method IDs did not change; `LoginItemStatus` is 1301912701.
- 05-07: the saved choice is not changed on the switched-off path. If it was already on (ticked earlier, then switched off in System Settings), `ApplyStartup` still calls `Enable` at each launch; what macOS does then is for the native check to observe.

---
*Phase: 05-stable-base-klipy-file-actions*
*Completed: 2026-12-30*

## Self-Check: PASSED

`scripts/uat/21-login-item.js` and the modified files exist; commits 18a5436 and f198a05 are on the branch.
