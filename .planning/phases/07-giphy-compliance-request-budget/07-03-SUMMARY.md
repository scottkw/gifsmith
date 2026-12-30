---
phase: 07-giphy-compliance-request-budget
plan: 03
subsystem: api
tags: [go, giphy, caching, lookup-by-id, clips, uat]
status: complete

requires:
  - phase: 07-giphy-compliance-request-budget
    provides: "07-01: every provider request counted at httpx.GetJSON"
provides:
  - "search.Service keeps no GIPHY or Clips page (Klipy and Finer Gifs unchanged)"
  - "lookup by ID: giphy.Client.ByID, search.Service.Lookup, bound GifService.Details"
  - "ProviderStatus.clipsSpent; a rejected GIPHY key no longer proves Clips"
  - "fixture routes /giphy/v1/gifs and /giphy/v1/content"
affects: [07-04, 07-05, phase-08]

tech-stack:
  added: []
  patterns: ["mutation check: each behavior broken once, a named test must fail"]

actuals:
  tokens: 24800
  tasks: 3
  commits: 7
commits: 7
plan_head_before: bcdd2f0ba9313bec0898dc6bd0b688af1e4c8ec0
plan_head_after: 4a1d961d53fc5d27060deba680215602d713c4bb

key-files:
  created:
    - internal/search/lookup_test.go
    - internal/services/gifs_test.go
    - frontend/bindings/gifsmith/internal/search/models.ts
  modified:
    - internal/search/search.go
    - internal/search/clips.go
    - internal/provider/giphy/giphy.go
    - internal/provider/provider.go
    - internal/provider/fakeapi/fakeapi.go
    - internal/services/gifs.go
    - internal/services/settings.go
    - scripts/uat/22-request-waste.js
    - scripts/uat/22-budget.js
    - README.md

key-decisions:
  - "An item of a GIPHY answer is decoded on its own, so one odd item is skipped by the lookup and cannot fail the batch"
  - "TestKey also takes back the Clips proof when it marks the GIPHY key rejected"
  - "22-request-waste.js counts Go's requests only; the fetch wrapper's own call count is gone"

requirements-completed: [GPHY-01]
# GPHY-02 and GPHY-04: Go half only; 07-04 wires them into the panel.

duration: 30min
completed: 2026-12-29
---

# Phase 7 Plan 03: GIPHY cache removed, lookup by ID Summary

**Go keeps no GIPHY or Clips answer, and a saved ID becomes a complete GIF again through `GifService.Details`, however GIPHY reports a missing one.**

## Commits

| Task | Commit | What |
|------|--------|------|
| 1 (red) | 83da92f | failing tests, fixture lookup routes |
| 1 | 666c47d | ByID, Lookup, Details, Gif.Query, bindings |
| 2 (red) | 8bdc11f | GIPHY is never cached; cache tests moved to Klipy |
| 2 | 362f831 | no GIPHY cache or seed, Blocked removed, README, UAT |
| 2 | 4c63673 | late-answer tests fail instead of hanging without a cache |
| 3 (red) | 626ebe0 | clipsSpent and lost proof |
| 3 | 4a1d961 | Spent, Unprove, clipsSpent |

## Contract for 07-04, 07-05 and Phase 8

Names, types and JSON names are as the plan spells them. No difference.

- `func (c *giphy.Client) ByID(ctx context.Context, ids []string) ([]provider.Gif, error)`
- `search.Found{Items []provider.Gif "items"; Unchecked []string "unchecked"}`
- `func (s *search.Service) Lookup(ctx, p provider.ID, ids []string) (search.Found, error)`
- `func (s *GifService) Details(ctx, p string, ids []string) (search.Found, error)`; JS `GifService.Details(p, ids)`
- `ProviderStatus.ClipsSpent` (`clipsSpent`), `Clips.Spent()`, `Clips.Unprove()`
- `provider.Gif.Query` (`query`, omitempty)

Behavior a caller must know:
- Generated TS types `Found.items` and `Found.unchecked` as `... | null`; Go never sends null.
- `Details` rejects when the call is cancelled (Search and Trending resolve with an empty page instead).
- Bad input (0 or more than 100 IDs, an empty or over-long ID, another provider) is a plain error, not a `provider.Error`.
- Errors: network, timeout, rate_limited, key_missing, key_rejected (GIPHY), clips_disabled with `status` 401/403/404 (Clips), http.
- There is no new event. `clipsSpent` changes arrive with the existing `providers:changed`.
- An error after the first request is not returned: those IDs come back in `unchecked`, and asking again gives the error.

## Seen failing, then passing

- Task 1: every new test failed against stubs (except the fixture's own rating refusal). 15 mutations each fail a named test, among them: rating sent, matched by place, empty response_id accepted, empty Found on cancel, one incomplete item failing the batch, no split, no cap, Clips split, Clips refusal marking GIPHY, lookup outside Guard.
- Task 2: red on seeded and cached GIPHY pages. 5 mutations fail named tests: GIPHY kept, Klipy not cached, GIPHY seeded, GIPHY written to cache, an old key's 429 blocking the new one.
- Task 3: red against stubs. `TestIdenticalTrendingCallsProbeOnce` could not be red here (its change is Task 2); it fails when GIPHY is cached again.
- `22-request-waste.js` against App.svelte before 07-01: all four checks fail on Go's count alone (2, 2, 1 and 0 requests, want 1, 1, 0 and 1). Without the double-start guard only: 2, want 1.

## Verification

- `go test -race . ./internal/...`, `go vet` (both builds), `golangci-lint`: clean
- `gofmt -l`: only three files under build/ios, which this plan does not touch
- Frontend: 125 of 125, svelte-check 0 errors
- Bindings regenerated with wails3 3.2.0, no drift; go.mod, go.sum, the pnpm lockfile, internal/library, services/library.go, main.go and frontend/src unchanged
- UAT build: `Details("giphy", ["giphy-1"])` returned byte for byte what search returns
- UAT: all 42 scripts in scripts/uat pass on ports 8189 and 9345, one after another, first run, none rerun; smoke loop: SMOKE OK

## Deviations from Plan

1. **[Rule 2] TestKey unproves too.** The plan names `call` and `Details`, but Settings' Test also marks the GIPHY key rejected; without this a later re-check read the 401 as "not approved for Clips".
2. **[Rule 1] A GIPHY key check now costs one more request.** `22-budget.js` expected 38 left after saving a key; it is 37, because the panel asks for trending again. `22-request-waste.js` no longer changes the rating to force a real call.
3. **ByID skips an item it cannot decode** (for example `images: []`), as well as incomplete ones. Search still fails the page.
4. **The fixture also knows `flaky-N` and `slow-N`** (they load once their trouble is over) and `revoked` in an ID, and leaves any other unknown ID out. `ByID` items with no file URL are tested with a stub server, not a fixture word.
5. **One extra test commit (4c63673):** an unbuffered channel made two tests hang for 10 minutes, rather than fail, when the cache they depend on was broken.

## Risks and not checked

Nothing was run against api.giphy.com. Each of these would show a working favorite as gone ("GIPHY didn't return this"); none deletes anything:

- **limit above 50.** A lookup sends `limit` = number of IDs, up to 100. If a beta key has it silently cut to 50, half of a block reads as gone. `scripts/giphy-check.py` asks for 31, so it cannot show this. Asking for 60 or more there would.
- **Clips content shape.** An item without `fixed_width` or a 720p/480p/1080p/360p MP4 is left out. If `/v1/content` returns no `video.assets`, every Clip reads as gone.
- **A 400 or 404 that is not about one ID** (a refused parameter, say) splits down to single IDs for blocks of up to 8, which then read as gone.

Also not checked: the native app (never launched); the panel's use of `Details` and `clipsSpent` (07-04).

## Self-Check

PASSED: the seven commits are ancestors of HEAD and the created files exist.
