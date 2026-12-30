---
phase: 08-preview-suggestions-menu-bar-recents
plan: 01
subsystem: ui
tags: [svelte, search-suggestions, keyboard, uat]

requires:
  - phase: 05-stable-base-klipy-file-actions
    provides: recent-search chips and the saved searches per provider
provides:
  - past searches filtered while typing, on all four provider tabs
  - Tab runs the first (or chosen) suggestion
  - one rule that ends a chip selection
affects: [08-03, 08-06, 07 (App.svelte merge)]

actuals:
  tokens: 8344
  tasks: 2
  commits: 2
plan_head_before: 25a77f715bc054e65b6972879dc6c59acc378691
plan_head_after: 410185362037d9427b9ea1c92b60b09965e73a22

key-files:
  created:
    - scripts/uat/23-suggestions.js
  modified:
    - frontend/src/lib/searches.ts
    - frontend/src/lib/searches.test.ts
    - frontend/src/components/RecentSearches.svelte
    - frontend/src/App.svelte
    - scripts/uat/13-chips.js

key-decisions:
  - "Tab ignores key repeat, so a held Tab cannot walk the suggestions and spend a request each time"
  - "A click or right-click ends a chip selection in the grid handlers (pick), not in select(), which the up-arrow path also calls"
  - "ChipCtx lost its query field: chipsVisible no longer reads it"

requirements-completed: [SRCH-10, SRCH-11]

coverage:
  - id: D1
    description: "Matching past searches show as chips while typing, without any request"
    requirement: SRCH-10
    verification:
      - kind: unit
        ref: "frontend/src/lib/searches.test.ts#suggestions, matchOf"
        status: pass
      - kind: automated_ui
        ref: "scripts/uat/23-suggestions.js (parts 1, 6, 7, 8, 9, 12, 13)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Tab runs the first suggestion; Enter still acts on the GIF"
    requirement: SRCH-11
    verification:
      - kind: automated_ui
        ref: "scripts/uat/23-suggestions.js (parts 2 to 5, 10, 11)"
        status: pass
    human_judgment: false

duration: 15min
completed: 2026-12-29
status: complete
---

# Phase 8 Plan 01: Past-search suggestions and Tab Summary

**Typing on a provider tab filters that provider's past searches into chips with the matched text in bold, and Tab runs the first one without a second request.**

## Performance

- **Started:** 2026-12-30T03:36:47Z
- **Completed:** 2026-12-30T03:52Z
- **Tasks:** 2
- **Files modified:** 6

## Task Commits

1. **Task 1: Type two letters, press Tab, get the past search** - `bf7747c` (feat)
2. **Task 2: The row shows what matched, and a chip never stays selected by accident** - `4101853` (feat)

## Red and green

| Behavior | Without the code | With it |
|----------|------------------|---------|
| `suggestions`, `matchOf` unit tests | module has no such export | 111 pass, 0 fail |
| Chips while typing | `typed cat: []` | UAT OK |
| Tab runs a chip (call removed) | `after Tab the box holds ca` | UAT OK |
| Key repeat ignored (guard removed) | `a held Tab walked on to cats dancing` | UAT OK |
| Tab hint and bold match | `Tab hint with text: [[null,false],[null,false]]` | UAT OK |
| Guard: end of selection in `applyLibrary` (removed) | `a moved search: selection: "chip-1", want "tile-0"` | UAT OK |
| Guard: scroll reset (removed) | `scrollLeft after a change: 920, want 0` | UAT OK |
| `removeChip` clamp (old clamp restored) | `selection after ⌘⌫ on the last shown chip: "chip-1"` | UAT OK |
| Grid `onselect` ends the selection (removed) | `a click: selection: "chip-0", want "tile-2"` | UAT OK |
| `onmenu` ends the selection (removed) | `a right-click: selection: "chip-0", want "tile-1"` | UAT OK |

## Final checks

- `pnpm --dir frontend run test`: 111 pass. `run check`: 0 errors, 0 warnings. `run build`: ok.
- All 41 scripts in `scripts/uat/` printed UAT OK in one sequential run, with no reruns.
- No change to go.mod, go.sum, the pnpm lockfile, bindings or anything under internal/.

## Deviations from Plan

1. **Added by the plan check:** Tab ignores `e.repeat`; a tile click or right-click ends a chip selection (`pick`). Both are in 23-suggestions.js.
2. **Moved-search check:** the `panel:show` handler itself ends a chip selection, so the plan's recipe (dispatch `panel:show` after selecting) could not test the `applyLibrary` guard. The script holds `LibraryService.Load`, dispatches `panel:show`, selects the second chip, then releases the reply.
3. **ChipCtx:** the unused `query` field is removed, not only the condition.
4. **TDD commits:** each red run was made before the code, but test and code share one `feat` commit per task.
5. **[Rule 1] Script race fixed before the Task 2 commit:** the seeding helper now clears the box before changing the saved searches, so a pending idle save cannot add one in between.

## Not checked

- The native app and its WKWebView: all runs were headless Chromium on the server build.
- A real input method: the composition update is a synthetic InputEvent.
- Key repeat as WebKit reports it (Playwright's repeat was used).
- VoiceOver and the dark theme.
- README's key table has no Tab row, and no Phase 8 plan adds one.

## Names 08-03 relies on

- `App.svelte`: `endChip()` (ends a chip selection), `pick(i)` (grid `onselect` and `contextMenu`), `case 'tab'` in `onKeydown` (uses `!detail`, to become `shown`), the `held` comparison in `applyLibrary`, `chips`, `chip`.
- `lib/searches.ts`: `suggestions`, `matchOf`. `RecentSearches` prop `query`.
- `23-suggestions.js` finds Details by `.details-layer`.

## Self-Check: PASSED

The six files exist and commits `bf7747c` and `4101853` are on gsd/p08-a.
