---
phase: 05-stable-base-klipy-file-actions
plan: 02
subsystem: ui
tags: [wails-v3, svelte, cancellation, hotkeys, uat, dev-browser]

requires:
  - phase: 05-stable-base-klipy-file-actions
    provides: 05-01's Wails v3.2.0 and the repaired UAT harness
provides:
  - A cancelled search or trending call that raises no error, in Go and in the panel
  - A setup card that names the current Open hotkey and follows a rebind
  - A panel that re-reads the settings on every panel:show
affects: [05-03, 05-05, 05-07, phase-09-cleanup]

actuals:
  tokens: 3580
  tasks: 2
  commits: 2
commits: 2
plan_head_before: b9e1257aa3a178c3ff9787fa4fbeac8cd06f2f2e
plan_head_after: 2da6b9aaa75243a80af0a5297e8170410c03a4fe

tech-stack:
  added: []
  patterns:
    - "A UAT script delays or rewrites a bound call by wrapping window.fetch inside the page (page.route does not see runtime calls)"
    - "A settings snapshot read in the panel applies only if no settings:changed arrived while it ran"

key-files:
  created:
    - scripts/uat/21-cancelled-search.js
    - scripts/uat/21-setup-hotkey.js
  modified:
    - internal/services/gifs.go
    - internal/services/settings_test.go
    - frontend/src/main.ts
    - frontend/src/App.svelte
    - frontend/src/components/SetupCard.svelte

key-decisions:
  - "A cancelled GifService call returns an empty page and nil after a rejected key is recorded; the panel also ignores the runtime's CancelledRejectionError, because the Go half alone clears only one of three cancel orderings"
  - "The panel re-reads settings on panel:show instead of having Go emit after hotkeys.Start"

patterns-established:
  - "Cancellation UATs check Go's HTTP status as well as page errors, so the listener cannot hide a missing Go half"

requirements-completed: [FIXS-01, FIXS-03]

coverage:
  - id: D1
    description: "Typing on or switching tabs during a search raises no error, in all three cancel orderings"
    requirement: FIXS-01
    verification:
      - kind: e2e
        ref: "scripts/uat/21-cancelled-search.js (UAT OK; fails under each of three mutations)"
        status: pass
      - kind: unit
        ref: "internal/services/settings_test.go#TestSearchCancelledIsNotAnError"
        status: pass
      - kind: e2e
        ref: "scripts/uat/18-backstops.js, 20 consecutive runs"
        status: pass
    human_judgment: false
  - id: D2
    description: "Setup card step 3 shows the current Open hotkey or the menu bar line, follows a rebind, and keeps the typed key, focus and error"
    requirement: FIXS-03
    verification:
      - kind: e2e
        ref: "scripts/uat/21-setup-hotkey.js (UAT OK; fails without the counter check and without the re-read)"
        status: pass
    human_judgment: false

duration: 11min
completed: 2026-12-30
status: complete
---

# Phase 5 Plan 02: Cancelled search and setup card hotkey Summary

**Cancelled searches are now silent in all three orderings, and the setup card names the Open hotkey that works right now instead of a fixed ⌃⌥⌘G.**

## Performance

- **Duration:** about 11 min
- **Started:** 2026-12-30T01:27:08Z
- **Completed:** 2026-12-30T01:38Z
- **Tasks:** 2
- **Files modified:** 7

## Task Commits

1. **Task 1: Typing or switching tabs during a search never raises an error** - `07d025c` (fix)
2. **Task 2: The setup card always names the user's real Open hotkey** - `2da6b9a` (fix)

## RED evidence (before each fix)

- `TestSearchCancelledIsNotAnError`: `cancelled Search = {Items:[] Next:}, context canceled; want an empty page and no error`.
- `21-cancelled-search.js`: failed on all three orderings.
- `21-setup-hotkey.js`: `UAT FAIL: unbound: 3. Reopen Gifsmith with ⌃⌥⌘G, paste the key here, and press Save Key.`

## Mutation output (21-cancelled-search.js, none committed)

(a) Go early return removed:

```
Error: QuickJS promise rejected: UAT FAIL: cancel while Go is searching: Go answered 422, want 200
```

(b) Listener removed:

```
Error: QuickJS promise rejected: UAT FAIL: Go already failed: CancelledRejectionError: Unhandled rejection in cancelled promise. Reason: RuntimeError: finergifs: http (HTTP 500); cancel overtakes the call: CancelledRejectionError: Unhandled rejection in cancelled promise. Reason: RuntimeError: finergifs: http (HTTP 500)
```

(c) Both removed:

```
Error: QuickJS promise rejected: UAT FAIL: cancel while Go is searching: Go answered 422, want 200; cancel while Go is searching: CancelledRejectionError: Unhandled rejection in cancelled promise. Reason: RuntimeError: context canceled; Go already failed: CancelledRejectionError: Unhandled rejection in cancelled promise. Reason: RuntimeError: finergifs: http (HTTP 500); cancel overtakes the call: CancelledRejectionError: Unhandled rejection in cancelled promise. Reason: RuntimeError: finergifs: http (HTTP 500)
```

Both files were restored after each run and the script was green again before the commit.

Mutations of `21-setup-hotkey.js`:

- Counter check dropped: `UAT FAIL: a late read overwrote the rebind: 3. Reopen Gifsmith from the menu bar, ...`
- Re-read dropped: `UAT FAIL: panel:show did not re-read: 3. Reopen Gifsmith with ⌃⌥⇧⌘Space, ...`

## Results on the committed tree

- `go vet`, `go test`, `golangci-lint` (0 issues): pass. `go test -race ./internal/services/`: pass (run on the Task 1 tree; no Go file changed after it).
- Frontend: 103 of 103 tests; `svelte-check` 0 errors, 0 warnings.
- `18-backstops.js`: 20 of 20 in 125 s (on `07d025c`).
- All UAT scripts on `2da6b9a`: 37 of 37 in 252 s. Smoke loop: SMOKE OK.
- Task 2 greps: no `⌃⌥⌘G` left in `SetupCard.svelte`; `openHotkey` passed; width 576px.
- `git log -p fd7fad3..HEAD` shows each half of the fix added once and never removed.
- Screenshot of the 576px card with the longest combo: three steps on one line each, card above the footer.

## Decisions Made

None beyond the plan.

## Deviations from Plan

None in what was built. Two small notes:

- Each task is one commit (test and fix together), as the plan's "before anything is committed" mutation step requires, so there is no separate `test(...)` RED commit. The RED output is recorded above.
- `21-setup-hotkey.js` also saves a screenshot, which the plan did not ask for.

## Issues Encountered

- The first RED run of the Go test also reported one Clips probe. `SaveKey` starts that probe itself, so the test now writes the fixture key straight into the memory store. The probe-count assertion passes with or without the fix on an error path; it guards against a later change that falls through to `Clips.Trigger`.
- `gofmt -l .` lists three Wails template files under `build/ios/`, which this plan did not touch.

## Not checked

- The desktop app was not launched. In WKWebView it is unverified that `preventDefault` silences the rejection (plan assumption A3; if not, only a console message remains), and that the card shows the real registered hotkey on first show. Both were checked only in headless Chromium against the server build's fake registrar.

## Threat Flags

None.

## User Setup Required

None.

## Next Phase Readiness

- 05-03: the panel's counter is `settingsEvents` in `App.svelte`. It does not cover `SettingsApp.svelte`, where 05-03 adds its own for IN-01.
- 05-05: the `App.svelte` line numbers in its removal table have moved down by 1 or 2 lines.

---
*Phase: 05-stable-base-klipy-file-actions*
*Completed: 2026-12-30*

## Self-Check: PASSED

Key files exist; commits 07d025c and 2da6b9a are on the branch.
