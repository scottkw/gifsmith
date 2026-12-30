---
phase: 05-stable-base-klipy-file-actions
plan: 06
subsystem: ui
tags: [klipy, ads, svelte, wails-v3, uat, dev-browser, tdd]

requires:
  - phase: 05-stable-base-klipy-file-actions
    provides: 05-01's Wails v3.2.0 and the repaired UAT harness
provides:
  - "provider.Gif.Ad, set from Klipy's type field and saved with Favorites and Recents"
  - "An Ad label on tiles and Details, in the tile's accessible name and on the Details provider line"
  - "scripts/uat/21-klipy-ad.js; fixture items 2 and 3 are ads"
affects: [05-04, 05-07]

actuals:
  tokens: 4877
  tasks: 2
  commits: 4
commits: 4
plan_head_before: 18a5436fd6832d461d07be8102c797a2a48eb109
plan_head_after: 58a47e23842002f7f527edc1aff4fa072cebbde7

tech-stack:
  added: []
  patterns:
    - "A UAT script holds provider images with page.route to check what shows before they load"

key-files:
  created:
    - scripts/uat/21-klipy-ad.js
  modified:
    - internal/provider/provider.go
    - internal/provider/klipy/klipy.go
    - internal/provider/klipy/klipy_test.go
    - internal/provider/fakeapi/fakeapi.go
    - internal/library/store_test.go
    - frontend/bindings/gifsmith/internal/provider/models.ts
    - frontend/src/components/Tile.svelte
    - frontend/src/components/DetailsPane.svelte
    - frontend/src/lib/format.ts
    - frontend/src/lib/format.test.ts

key-decisions:
  - "Only the exact type value ad marks an ad; the mark is one optional field, so the library file version stays 1"

requirements-completed: [KLPY-03]

coverage:
  - id: D1
    description: "Go marks Klipy's ads without moving them and keeps the mark in the library; old files load unmarked"
    requirement: KLPY-03
    verification:
      - kind: unit
        ref: "internal/provider/klipy/klipy_test.go#TestAdType, #TestMapping, #TestFixturePaging"
        status: pass
      - kind: unit
        ref: "internal/library/store_test.go#TestAdMarkPersists"
        status: pass
    human_judgment: false
  - id: D2
    description: "Ads show the Ad label in trending, search, Details and Favorites, in three grid sizes, under Reduce Motion, before images load and on a broken image"
    requirement: KLPY-03
    verification:
      - kind: unit
        ref: "frontend/src/lib/format.test.ts#providerLine names a Klipy ad before In Favorites"
        status: pass
      - kind: e2e
        ref: "scripts/uat/21-klipy-ad.js steps 1-7"
        status: pass
    human_judgment: false
  - id: D3
    description: "A copied ad is still labelled in Favorites and Recents"
    requirement: KLPY-03
    verification:
      - kind: e2e
        ref: "scripts/uat/21-klipy-ad.js step 8 (waiting for 05-04: Klipy copy is off in this checkout)"
        status: unknown
    human_judgment: false

duration: 15min
completed: 2026-12-30
status: complete
---

# Phase 5 Plan 06: Klipy Ad label Summary

**Klipy items of type `ad` now carry an `Ad` badge and accessible name in every view, and stay where Klipy put them.**

## Performance

- **Duration:** about 15 min
- **Completed:** 2026-12-30T02:03Z
- **Tasks:** 2
- **Files modified:** 11

## Task Commits

1. **Task 1: Go knows which Klipy items are ads** - `c0501e3` (test), `aa07880` (feat)
2. **Task 2: The Ad label shows in every view, size and image state** - `c2b11f1` (test), `58a47e2` (feat)

## RED evidence

Both records returned `RED_EVIDENCE_OK`. In both, the target test ran and failed on the planned assertion.

- `TestAdType`: `items = [t-gif=false t-ad=false t-=false t-AD=false], want t-gif=false t-ad=true t-=false t-AD=false`. `TestMapping` and `TestFixturePaging` failed for the same reason. `Gif.Ad` was declared in the test commit so the tests compile. `TestAdMarkPersists` passed already, since saving a declared field needs no store code.
- `providerLine names a Klipy ad before In Favorites`: got `Klipy`, want `Klipy · Ad`.
- `21-klipy-ad.js` failed at `before the images load` with no badge and no `, ad`.

## Results

- `gofmt`, `go vet`, `go test -race ./internal/...`, `golangci-lint` (0 issues), `svelte-check` (0 errors, 0 warnings): pass.
- Frontend tests: 104 of 104.
- Smoke loop: SMOKE OK. All UAT scripts except `21-klipy-ad.js`: 37 of 37.
- `21-klipy-ad.js` on the committed tree: **fails at step 8** with `copy of item 3: footer says "Copied link"`, as expected without 05-04. Steps 1-7 pass.
- The same committed script with `KlipyFileActionsCleared` temporarily set to `true` (not committed, restored after): UAT OK. This is not a substitute for the run after the merge.
- Guard mutation (badge for Clips only, not committed): fails at `before the images load`.
- `frontend/src/app.css` unchanged; fakeapi still serves 60 Klipy items.

## Decisions Made

None beyond the plan.

## Deviations from Plan

**1. [Rule 1 - Bug] The script clears the query before Favorites**
- **Found during:** Task 2
- **Issue:** The searched query carried over as the Favorites title filter, so the tab showed "No matches".
- **Fix:** `input.fill("")` after switching to Favorites.
- **Files modified:** scripts/uat/21-klipy-ad.js
- **Commit:** `58a47e2`

Each task has a separate `test` and `feat` commit, following tdd.md.

## Issues Encountered

At the base commit `18a5436`, the generated `settingsservice.ts` lacks `LoginItemStatus`, which 05-03's Go code already has. Regenerating bindings adds it. I restored that file, since this plan may change only `provider/models.ts`. 05-03 needs to commit it.

## Next Phase Readiness

After merging with 05-04, run `scripts/uat/21-klipy-ad.js` again; all steps should pass.

## Self-Check: PASSED

The created script and all four task commits exist. Step 8 of the script is still waiting for 05-04.
