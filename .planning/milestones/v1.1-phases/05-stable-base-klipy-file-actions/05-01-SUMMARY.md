---
phase: 05-stable-base-klipy-file-actions
plan: 01
subsystem: infra
tags: [wails-v3, upgrade, tray, uat, dev-browser]

requires:
  - phase: 04-settings-shell-polish-release
    provides: v1.0.1 app, the 35 browser UAT scripts and the server-build smoke loop
provides:
  - Wails v3.2.0 across the Go module, CLI install lines, @wailsio/runtime, CI, README and CLAUDE.md
  - A tray that can lose its Open hotkey without calling the crashing RemoveAccelerator
  - A UAT suite that is green on 3.2.0, with 18-backstops.js free of its ordering race and copied strings
affects: [05-02, 05-03, 05-05, 05-06, 05-07, phase-06-drag-out, phase-09-cleanup]

actuals:
  tokens: 5540
  tasks: 2
  commits: 2
commits: 2
plan_head_before: 5a7d5c57e727951fcf1c68ce33755b9480803839
plan_head_after: 2566e3468c7786ff9a8a0adb8c51e61b6c4dae69

tech-stack:
  added: []
  patterns:
    - "UAT scripts take expected UI copy from frontend/src/lib/errors.ts through an in-page Vite import"
    - "A tray key equivalent is withdrawn by hiding its item and showing a plain twin, never by removing the accelerator"

key-files:
  created:
    - frontend/bindings/events/index.ts
  modified:
    - go.mod
    - go.sum
    - frontend/package.json
    - frontend/pnpm-lock.yaml
    - internal/shell/shell.go
    - .github/workflows/release.yml
    - README.md
    - .claude/CLAUDE.md
    - scripts/uat/18-backstops.js
    - scripts/uat/20-update.js
    - scripts/uat/20-update-fail.js

key-decisions:
  - "Wails v3.2.0 pinned (go 1.26.0, toolchain go1.27.5); the upgrade is one commit, dfed2b6, so one revert restores beta.30"
  - "The tray keeps two Open Gifsmith items toggled with SetHidden, because RemoveAccelerator crashes Wails 3.2.0 (wailsapp/wails#6893)"

patterns-established:
  - "Checks of the wails3 version must read stderr (wails3 version 2>&1): 3.2.0 writes it there"

requirements-completed: []  # RELS-08 is also declared by 05-07 (native checks); it completes there

coverage:
  - id: D1
    description: "Gifsmith builds and runs on Wails v3.2.0: module, runtime, bindings, pins, tests, lint, desktop and server builds"
    requirement: RELS-08
    verification:
      - kind: other
        ref: "05-01-PLAN.md Task 1 verify commands (version check read with 2>&1), on commit dfed2b6"
        status: pass
      - kind: e2e
        ref: "bash scripts/smoke-browser-loop.sh (SMOKE OK)"
        status: pass
      - kind: e2e
        ref: "all 35 scripts/uat/*.js through smoke-browser-loop.sh --uat: 35 of 35"
        status: pass
    human_judgment: false
  - id: D2
    description: "The tray shows exactly one Open Gifsmith item, with or without a hotkey, in the unchanged order, and losing the hotkey does not crash"
    requirement: RELS-08
    verification:
      - kind: other
        ref: "grep: no .RemoveAccelerator( call in internal/ or main.go; desktop build compiles"
        status: pass
    human_judgment: true
    rationale: "No agent may launch the desktop app or see the menu bar; hidden items staying hidden in the live 3.2.0 menu is checked by the user in 05-07"
  - id: D3
    description: "18-backstops.js measures the real errors.ts messages and loads the panel before changing actions; the update scripts expect 1.0.1 (04-REVIEW IN-F03 fixed)"
    verification:
      - kind: e2e
        ref: "scripts/uat/18-backstops.js, 20-update.js, 20-update-fail.js (UAT OK)"
        status: pass
    human_judgment: false

duration: 9min
completed: 2026-12-30
status: complete
---

# Phase 5 Plan 01: Wails v3.2.0 and an honest UAT harness Summary

**Gifsmith moved to Wails v3.2.0 in one revertible commit, with a two-item tray that avoids the 3.2.0 accelerator crash, and all 35 browser UAT scripts pass on it.**

## Performance

- **Duration:** about 9 min
- **Started:** 2026-12-30T01:18:14Z
- **Completed:** 2026-12-30T01:27Z
- **Tasks:** 2
- **Files modified:** 12

## Accomplishments

- Go module, `wails3` install lines, `@wailsio/runtime`, `go` directive, CI, README and CLAUDE.md pins moved together.
- `SetOpenAccelerator` no longer calls `RemoveAccelerator`; `Shell.trayMenu` is gone, `Shell.openPlain` is new.
- **IN-F03 (04-REVIEW) is fixed**, so FIXS-04 can count it in Phase 9.

## Task Commits

1. **Task 1: Gifsmith runs end to end on Wails v3.2.0** - `dfed2b6` (chore)
2. **Task 2: UAT harness tells the truth** - `2566e34` (test)

## Results on the committed tree

- `wails3 version`, `go list -m` and the installed runtime all report 3.2.0; the runtime's repository is `github.com/wailsapp/wails`.
- `go mod tidy -diff`, `gofmt`, `go vet`, `go test` (also with `-race`), `golangci-lint` (0 issues) and the desktop build: pass. The desktop build prints `ld` deployment-target warnings.
- Frontend: 103 of 103 tests; `svelte-check` 0 errors, 0 warnings.
- Smoke loop: SMOKE OK. UAT: 35 of 35 in 220 s (run on the tree that became `2566e34`).

## Decisions Made

None beyond the plan.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] The plan's version check cannot pass on 3.2.0**
- **Found during:** Task 1 verification
- **Issue:** `wails3` 3.2.0 writes `version` to stderr, so `wails3 version | grep -q 'v3\.2\.0'` fails although the version is right.
- **Fix:** Ran the check as `wails3 version 2>&1 | grep`. No repository file changed for this.
- **Still open:** 05-07-PLAN.md line 99 has the same stdout-only command.

**Total deviations:** 1 (a verify command). No change to what was built.

## Issues Encountered

None.

## Not checked

- The desktop app was not launched: tray, panel, hotkeys, paste and autostart on 3.2.0 are unverified natively (05-07).
- `wails3 task darwin:package` and the release tasks were not run here; CI has not run (nothing pushed).
- No screenshot comparison against v1.0.1; "looks the same" rests on the UAT assertions.

## User Setup Required

The global `~/go/bin/wails3` is still `v3.0.0-beta.30`. Before building or releasing from your own shell:

```bash
go install github.com/wailsapp/wails/v3/cmd/wails3@v3.2.0
```

## Next Phase Readiness

- 05-02 can start. Its 20-run check now runs a repaired `18-backstops.js`. Research found 20 of 20 green even without the FIXS-01 fix, so that count alone does not prove it.
- `frontend/bindings/events/index.ts` is now tracked; regenerate bindings only with the 3.2.0 CLI (scratch GOBIN on PATH).

---
*Phase: 05-stable-base-klipy-file-actions*
*Completed: 2026-12-30*

## Self-Check: PASSED

Key files exist; commits dfed2b6 and 2566e34 are on the branch.
