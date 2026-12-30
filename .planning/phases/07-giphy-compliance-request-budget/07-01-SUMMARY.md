---
phase: 07-giphy-compliance-request-budget
plan: 01
subsystem: ui
tags: [go, svelte, rate-limit, budget, uat]
status: complete

requires:
  - phase: 05-stable-base-klipy-file-actions
    provides: the panel, Settings Keys pane, fixture server and browser UAT harness
provides:
  - per-key request estimate (internal/budget), counted in httpx.GetJSON and kept in budget.json
  - panel note and Settings key card line
  - fixes for 04 IN-F04, 03 IN-01, 03 IN-05 and the panel half of 02 IN-10
affects: [07-03, 07-04, phase-08]

actuals:
  tokens: 18300
  tasks: 3
  commits: 3
commits: 3
plan_head_before: 25a77f715bc054e65b6972879dc6c59acc378691
plan_head_after: 5917281356a36ad0adaf5a7cdb071ddfe14bfbe4

key-files:
  created:
    - internal/budget/budget.go
    - frontend/src/lib/budget.ts
    - scripts/uat/22-budget.js
    - scripts/uat/22-request-waste.js
  modified:
    - internal/provider/httpx/httpx.go
    - internal/services/settings.go
    - main.go
    - frontend/src/App.svelte
    - frontend/src/settings/KeysPane.svelte
    - frontend/src/settings/KeyRow.svelte
    - scripts/smoke-browser-loop.sh

key-decisions:
  - "A request counts when its headers were written (httptrace), so timeouts and cancels count and refused or DNS failures do not"
  - "A 429 also sets ok=false on the calls before it, so old successes cannot bring back the higher-limit state; the file format is unchanged"

requirements-completed: [BUDG-01, BUDG-02, BUDG-03]
duration: 17min
completed: 2026-12-29
---

# Phase 7 Plan 01: Request counter, panel note and wasted requests Summary

**Every provider request is counted per key at httpx.GetJSON, the estimate shows on the panel from 25 down and on each Settings key card, and the panel no longer fetches twice or throws a trending answer away.**

## Task Commits

1. **Task 1: One search changes the number on the panel** - `dd4e78e`
2. **Task 2: An honest estimate per key, shown in Settings** - `fe92874`
3. **Task 3: The panel stops wasting requests, library reads stay in order** - `5917281`

## Contract for later plans

- `budget.Limit`, `budget.Window`, `budget.Left{Giphy, Klipy int}` (json `giphy`, `klipy`; -1 = no estimate)
- `budget.Open(dir, now) *Counter`; `Record(provider.ID, status int)`; `Reset(provider.ID, spent int)`; `Left()`; field `OnChange func(Left)`
- `httpx.OnResult func(p provider.ID, status int)` (status 0 = sent, not answered)
- `SettingsService.Budget` (must be set: SaveKey and RemoveKey use it), `SettingsService.RequestsLeft(ctx) budget.Left`
- Event `budget:changed`, data `budget.Left`; file `budget.json` in the config dir, `ok` = a 2xx with no 429 since
- `api.requestsLeft()`, `type RequestsLeft`; `lib/budget.ts`: `type BudgetKey = 'giphy' | 'klipy'`, `panelNote(left: number | undefined, key: BudgetKey | null)` gives `{text, label, warn}` or null, `cardNote(left: number | undefined)` gives `{text, warn}` or null
- `App.svelte`: `requests`, `readRequests`, `noteKey`, `note`, `starting` + `bootClips`, `supersedeReads`
- Harness: `UAT_SEED_BUDGET=G,K` (also read from a script's "Run via:" line)

## Seen failing, then passing

| Behavior | Failure without the code |
|----------|--------------------------|
| OnResult | `reported [], want [giphy 200]` (also 404, 429, broken body, timeout, cancel) |
| budget, panelNote, cardNote | build / import errors (`undefined: Open`, no export `cardNote`) |
| 429 and higher limit | `Left = {Giphy:96 ...}, want giphy 0`; `{Giphy:0 ...}, want giphy -1` |
| Key change | `another key: 95 left, want 99`; `removed: 96 left, want 100` |
| Panel note (old App.svelte) | `note "", want "about 25 left"` |
| Settings line (old panes) | `card line "", want 26 left` |
| 04 IN-F04 | `2 GIPHY fetches and 1 provider calls after the change, want 1 and 1` |
| Clips start, empty tab | `2 trending fetches and 1 provider calls, want 1 and 1` |
| Clips start, results held | `1 trending fetches and 0 provider calls, want none` |
| 02 IN-10 | `probe ended unknown: 0 trending fetches, want 1` |
| 03 IN-05 | `⌘6 on Recents kept the old selection` |
| 03 IN-01 | `a late library read restored the removed tile` |

Removing `k.Higher = false` on a 429 fails `Test429EndsNoEstimate` (`Left = {Giphy:-1 ...}, want giphy 0`); restored.

The new-key Clips case (22-panel-boot.js part 5) has no failing version: it passes on the old App.svelte and with a plain true/false flag, because `latest` (and before this plan, the seq check) already ends the old start. The seq guard stays, matching `recheckClips`.

## Verification

- `go test -race . ./internal/...`, `go vet` (both builds), `golangci-lint`, `gofmt`: clean
- Frontend: 109 tests pass, svelte-check 0 errors
- Bindings regenerated with wails3 3.2.0 and committed, no drift; go.mod, go.sum, pnpm lockfile unchanged
- Smoke: SMOKE OK
- All 42 UAT scripts, one after another: 42 pass on the first run, no reruns
- bin/uat-config/budget.json after 22-budget.js holds only times, flags and the two provider names

## Deviations from Plan

1. **[Rule 3] The 04 IN-F04 and Clips checks also count the panel's own Search and Trending calls.** Go's page cache still answers the repeated fetch, so `RequestsLeft` alone could not fail before the fix. The fetch wrapper in 22-request-waste.js counts them; `RequestsLeft` is checked too and starts to matter once 07-03 removes the cache.
2. **[Rule 1] A 429 clears `ok` on earlier calls.** Without it, the next success after a 429 would find more than 100 successes still in the hour and hide the estimate again.
3. **The note has `role="note"`** so its `aria-label` is valid on a span.
4. **Test helper:** `countRequests` turns the Clips probe off; the race detector caught the background probe outliving the hook reset.
5. **Branch check:** commits are on `gsd/p07-a` as instructed, which is outside the executor's usual `agent-*` namespace.

## Behavior to know

- A Clips start replaces a GIPHY first-page fetch that is still in flight with no results yet (the search is fetched again when GIPHY is shown), and fetches trending when the GIPHY tab holds an empty search result. Both follow "skips that when the tab already holds results".

## Not checked

- The native app (not launched), and with it the re-read on `panel:show` (the server build never emits it)
- The 60-second re-reads in the panel and the Keys pane (no UAT waits that long)
- Real vendor behavior; dark mode by eye

## Self-Check: PASSED

The created files and the three commits exist.
