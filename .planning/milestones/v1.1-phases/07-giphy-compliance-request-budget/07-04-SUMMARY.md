---
phase: 07-giphy-compliance-request-budget
plan: 04
subsystem: ui
tags: [svelte, giphy, placeholders, lookup-by-id, uat]
status: complete

requires:
  - phase: 07-giphy-compliance-request-budget
    provides: "07-01 request count; 07-02 lib/details.ts, placeholderFor, placeholder props; 07-03 GifService.Details, clipsSpent, Gif.Query"
provides:
  - Favorites and Recents load GIPHY details when shown; every failure is a placeholder tile
  - GIPHY and Clips results older than 10 minutes are cleared and fetched again when shown
  - 02 IN-08 closed (no Try Again with the Clips re-check used up)
  - every copy and paste carries the search its tile came from
affects: [07-05, 07-06, 08-05, 08-06]

actuals:
  tokens: 20900
  tasks: 3
  commits: 6
commits: 6
plan_head_before: 457110a34c0c0f7871f82d3b8d591ff4dfb2837b
plan_head_after: da93d23

key-files:
  created:
    - scripts/uat/22-placeholders.js
    - scripts/uat/22-refetch.js
  modified:
    - frontend/src/App.svelte
    - frontend/src/lib/api.ts
    - frontend/src/lib/actions.ts
    - scripts/uat/22-panel-boot.js
    - scripts/uat/12-library.js
    - scripts/uat/18-grid-size.js
    - scripts/uat/22-budget.js
    - scripts/uat/13-chips.js

key-decisions:
  - "Lookups wait while the library is being read, so a list that changed since the last read costs one request, not two"
  - "dropOld runs on a tab switch, a panel show and before a first-page fetch, not in show(): show() also runs on providers:changed while results are on screen"
  - "A copy carries the query of the items on screen (PState.itemsQ), not of a first page still loading"
  - "An open action menu closes when an answer takes its entry out of a filtered list"

requirements-completed: [GPHY-01, GPHY-02, GPHY-04]

duration: 55min
completed: 2026-12-29
---

# Phase 7 Plan 04: Panel wiring for lookup, placeholders and the 10-minute age Summary

**Favorites and Recents now load GIPHY's details when shown, say why when they cannot, and GIPHY results older than 10 minutes are fetched again when shown.**

## Commits

| Task | Commit | What |
|------|--------|------|
| 1 | 01625be | details map, placeholders, keys, footer, menu, Details |
| 2 | 0376960 | filter over a half-loaded list, 10-minute age |
| 3 | e780ca4 | used-up Clips check, search text on copy, Favorites text |
| 1-2 | 0c1eb7e | tests: first key asks again, menu closes with its entry |
| 1 | 8d17b53 | lookups wait for the library read |
| - | da93d23 | 13-chips waits for the fetched trending grid |

## Names for 08-05 and 08-06

In `App.svelte`:

- `unloaded`: the selected item's `Placeholder`, or undefined. This is the one place that decides.
- `placeholders` (`Map<provider:id, Placeholder>`), `positions`, `pending`
- `details` (the map), `visible`, `saved` (stored gifs of the tab), `libGifs` (resolved)
- `lookup(provider, ids)`, `applyDetails(next)`, `reshow()`, `tryAgain()`
- `firstPick()`, `reselect(key)`; `reading` (library read in flight)
- `dropOld(p)`, `PState.at`, `PState.itemsQ`, `clipsSpent`
- `runAction` returns early on a placeholder for anything outside `ON_PLACEHOLDER` (now exported by `lib/actions.ts`)

`api.details(p, ids)`. A copy or paste from `act` sends `query`: the search for a provider result, `''` for trending, Favorites and Recents.

08-06's interface note says ⌘⌫ on a placeholder "removes only while the filter box is empty". That is not the rule built: ⌘⌫ removes with the caret at the start and nothing selected, with or without filter text. Only the footer's Remove hint needs an empty box.

## Seen failing, then passing

| Behavior | Failure without the code |
|----------|--------------------------|
| Placeholders | `0 loading tiles, want 3` |
| Check before the shortcut cases (removed, restored) | `Meta+Shift+C on a placeholder made calls: [1904424890]` |
| Filter asks for all | `the first letter: [100], want [100,100,50]` |
| 10-minute age | `GIPHY trending at 11 minutes: no skeleton` |
| FRESH_MS at 20 minutes (tried, restored) | the same |
| No drop before a new search | `a new search at 11 minutes: no skeleton` |
| 02 IN-08 | the used-up error still offered Try Again |
| No seq check after the rows read | `the old key's error after its rows answered late` |
| GIPHY asked with the check used up | `1, want 0` trending calls |
| Search text | `search copies: ""`, want `office` |
| `states[p].q` in place of `itemsQ` | old tile copied as `cats`, want `office` |
| Favorites empty text | old sentence shown |
| No forget on a first key | `0 tiles with a picture, want 2` |
| Menu left open | `the menu stayed for an entry that left` |
| Asking during a library read | two lookups `[giphy-30]`, `[giphy-31]`, want one |

Entries without details (07-05's result) were shown by cutting the library answers down in the page; entries with details carry a `SAVED …` title that must never appear.

Screenshots of the Small grid with all 11 placeholder kinds, light and dark, were looked at: every label inside its tile, clear of badge and star.

## Verification

- Frontend: 125 of 125, svelte-check 0 errors, build ok
- `go test . ./internal/...`: exit 0 (no Go file changed; linker version warnings from cgo)
- Bindings regenerated with wails3 3.2.0: no drift
- No `localStorage`, `indexedDB` or `caches.open` in App.svelte or details.ts
- UAT: all 44 scripts run once, one after another, on 8189/9345: 43 passed, `13-chips.js` failed; smoke loop SMOKE OK
- `13-chips.js` was not a timing problem of this plan: with 457110a's App.svelte it failed 6 of 14 runs the same two ways. Since 07-03, clearing the box fetches trending for real and the script went on while the old grid was still up. With the wait added it passed 14 of 14

## Deviations from Plan

1. **[Rule 1] Lookups wait for the library read** (8d17b53).
2. **[Rule 1] A copy sends `itemsQ`, not `q`.** While a new search loads, the old tiles are still on screen; `q` already names the new one. The saved chip follows the same value.
3. **[Rule 2] The menu closes when its entry leaves**, or its rows would act on the neighbour.
4. **`dropOld` is not called from `show()`** (see key decisions).
5. **The Clips re-check cases fake `CheckClips` and the provider rows** in the page: the fixture cannot fail Clips without failing GIPHY too. Go's side is 07-03's tests.
6. **[Rule 3] `13-chips.js` fixed**, a script outside this plan's file list but in Task 2's verify list.
7. **Commits are on `gsd/p07-a`**, as instructed, outside the executor's usual `agent-*` namespace.

## Not checked

- The native app (never launched), and real GIPHY: nothing was run against api.giphy.com. 07-03's lookup risks still stand.
- WebKit: UAT runs in headless Chromium, so footer widths and tile wrapping are Chromium's.
- The merged tree with 07-05: run 12-library, 18-grid-size and 22-placeholders again there.
- ⌘⇧F *adding* an entry that has no details: this base's Go refuses it; 07-05 accepts it.
- `unchecked` IDs in the panel (covered by details.test.ts only).

## Self-Check

PASSED: the six commits are ancestors of HEAD and the two new scripts exist.
