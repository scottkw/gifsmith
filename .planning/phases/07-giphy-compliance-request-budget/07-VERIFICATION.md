---
phase: 07-giphy-compliance-request-budget
verified: 2026-12-30T05:57:31Z
status: human_needed
score: 3/5 must-haves verified
covered_files: [".planning/phases/07-giphy-compliance-request-budget/07-01-PLAN.md", ".planning/phases/07-giphy-compliance-request-budget/07-01-SUMMARY.md", ".planning/phases/07-giphy-compliance-request-budget/07-02-PLAN.md", ".planning/phases/07-giphy-compliance-request-budget/07-02-SUMMARY.md", ".planning/phases/07-giphy-compliance-request-budget/07-03-PLAN.md", ".planning/phases/07-giphy-compliance-request-budget/07-03-SUMMARY.md", ".planning/phases/07-giphy-compliance-request-budget/07-04-PLAN.md", ".planning/phases/07-giphy-compliance-request-budget/07-04-SUMMARY.md", ".planning/phases/07-giphy-compliance-request-budget/07-05-PLAN.md", ".planning/phases/07-giphy-compliance-request-budget/07-05-SUMMARY.md", ".planning/phases/07-giphy-compliance-request-budget/07-06-PLAN.md", "README.md", "frontend/bindings/gifsmith/internal/budget/index.ts", "frontend/bindings/gifsmith/internal/budget/models.ts", "frontend/bindings/gifsmith/internal/library/models.ts", "frontend/bindings/gifsmith/internal/provider/index.ts", "frontend/bindings/gifsmith/internal/provider/models.ts", "frontend/bindings/gifsmith/internal/search/index.ts", "frontend/bindings/gifsmith/internal/search/models.ts", "frontend/bindings/gifsmith/internal/services/gifservice.ts", "frontend/bindings/gifsmith/internal/services/libraryservice.ts", "frontend/bindings/gifsmith/internal/services/models.ts", "frontend/bindings/gifsmith/internal/services/settingsservice.ts", "frontend/src/App.svelte", "frontend/src/components/DetailsPane.svelte", "frontend/src/components/Footer.svelte", "frontend/src/components/LibraryGrid.svelte", "frontend/src/components/Tile.svelte", "frontend/src/lib/actions.test.ts", "frontend/src/lib/actions.ts", "frontend/src/lib/api.ts", "frontend/src/lib/budget.test.ts", "frontend/src/lib/budget.ts", "frontend/src/lib/details.test.ts", "frontend/src/lib/details.ts", "frontend/src/lib/errors.test.ts", "frontend/src/lib/errors.ts", "frontend/src/lib/library.test.ts", "frontend/src/lib/library.ts", "frontend/src/settings/KeyRow.svelte", "frontend/src/settings/KeysPane.svelte", "internal/budget/budget.go", "internal/budget/budget_test.go", "internal/library/convert.go", "internal/library/convert_darwin_test.go", "internal/library/convert_test.go", "internal/library/store.go", "internal/library/store_test.go", "internal/provider/fakeapi/fakeapi.go", "internal/provider/giphy/giphy.go", "internal/provider/giphy/giphy_test.go", "internal/provider/httpx/httpx.go", "internal/provider/httpx/httpx_test.go", "internal/provider/provider.go", "internal/search/clips.go", "internal/search/clips_test.go", "internal/search/lookup_test.go", "internal/search/search.go", "internal/search/search_test.go", "internal/services/gifs.go", "internal/services/gifs_test.go", "internal/services/library.go", "internal/services/library_test.go", "internal/services/settings.go", "internal/services/settings_test.go", "internal/shell/shell.go", "main.go", "scripts/giphy-check.py", "scripts/smoke-browser-loop.sh", "scripts/uat/06-clips.js", "scripts/uat/12-library.js", "scripts/uat/13-chips.js", "scripts/uat/16-settings-search.js", "scripts/uat/18-grid-size.js", "scripts/uat/22-budget.js", "scripts/uat/22-late-answer.js", "scripts/uat/22-library-convert.js", "scripts/uat/22-panel-boot.js", "scripts/uat/22-placeholders.js", "scripts/uat/22-refetch.js", "scripts/uat/22-request-waste.js", "wire_server.go"]
covered_digest: "v4:sha256:50c23d636f6dc8629aa77545606cf94c679c21e0f91db7eee01b7993560cccd6"
behavior_unverified: 2
overrides_applied: 0
behavior_unverified_items:
  - truth: "After updating from 1.0.1 every favorite and recent is still there, in order, and GIPHY/Clips are saved as IDs (criterion 3, real library)"
    test: "07-06 Task 2 steps 1-4, then Task 3 steps 3, 4 and 9"
    expected: "Counts and order match the copy; no giphy.com in the files; both backups present"
    why_human: "Only fixtures were converted; agents may not read the real library or launch the app"
  - truth: "Favorites and Recents get GIPHY details, up to 100 per request, and every action works as before (criterion 4, real GIPHY)"
    test: "07-06 Task 2 step 5, then Task 3 steps 3-7"
    expected: "Every real ID comes back with its renditions; tiles load; copy and paste animate"
    why_human: "Nothing was run against api.giphy.com; limit=100 and the answer shape are unobserved"
human_verification:
  - test: "Library copy (07-06 Task 2, steps 1-2): Quit Gifsmith, then copy the library folder with the one-line command."
    expected: "The output ends with \"Backup is good\"."
    why_human: "Needs the user's real library, key or native app; tests use fixtures, fakeapi and headless Chromium."
  - test: "Conversion dry run on the copy (Task 2, step 4): Run TestLibraryCopyDryRun with GIFSMITH_LIBRARY_COPY set to the copy."
    expected: "For favorites and recents: same number before and after, per provider, and \"same order\"."
    why_human: "Needs the user's real library, key or native app; tests use fixtures, fakeapi and headless Chromium."
  - test: "Real GIPHY check (Task 2, step 5): Run python3 -I scripts/giphy-check.py with the real key."
    expected: "\"real IDs that came back\" is N of N (about 99 of 99); no returned GIF lacks a rendition; note how the made-up ID comes back. A refused Clip lookup is expected for this key."
    why_human: "Needs the user's real library, key or native app; tests use fixtures, fakeapi and headless Chromium."
  - test: "Favorites after the first native start (Task 3, steps 1-3): Install the dev build, open the panel, press Cmd+5."
    expected: "Counts per provider match the copy test, newest first; GIPHY tiles load with the real key."
    why_human: "Needs the user's real library, key or native app; tests use fixtures, fakeapi and headless Chromium."
  - test: "Recents after the first native start (Task 3, step 4): Press Cmd+6."
    expected: "Counts match the copy test, same order."
    why_human: "Needs the user's real library, key or native app; tests use fixtures, fakeapi and headless Chromium."
  - test: "Title filter on real data (Task 3, step 5): Type a word from a GIPHY recent's title."
    expected: "Only matching GIFs stay."
    why_human: "Needs the user's real library, key or native app; tests use fixtures, fakeapi and headless Chromium."
  - test: "Copy a GIPHY favorite (Task 3, step 6): From Notes, open the panel, Cmd+5, Return on a GIPHY favorite, then Cmd+V."
    expected: "The GIF appears and moves."
    why_human: "Needs the user's real library, key or native app; tests use fixtures, fakeapi and headless Chromium."
  - test: "Placeholders on the real library (Task 3, step 7): Look for tiles that show a reason instead of a GIF."
    expected: "None, or only GIFs GIPHY really removed; the reason text fits the tile."
    why_human: "Needs the user's real library, key or native app; tests use fixtures, fakeapi and headless Chromium."
  - test: "Estimate in Settings (Task 3, step 8): Settings, Keys: read the GIPHY line, press Test."
    expected: "\"About N of 100 requests left this hour.\" and N goes down."
    why_human: "Needs the user's real library, key or native app; tests use fixtures, fakeapi and headless Chromium."
  - test: "The converted files (Task 3, step 9): Run the ls and grep command."
    expected: "Both .v1.bak files are listed; 0 occurrences of giphy.com in favorites.json and recents.json."
    why_human: "Needs the user's real library, key or native app; tests use fixtures, fakeapi and headless Chromium."
  - test: "Drag from Favorites, only if drag is in the build (Task 3, step 10): Drag a GIPHY favorite into a note."
    expected: "The moving GIF arrives. Drag is not on this branch."
    why_human: "Needs the user's real library, key or native app; tests use fixtures, fakeapi and headless Chromium."
---
# Phase 7: GIPHY Compliance & Request Budget Verification Report

**Phase Goal:** Gifsmith follows GIPHY's no-caching rule without losing a single favorite or recent, and the user can see when requests are running low.
**Verified:** 2026-12-30T05:57:31Z (code at `52b6731`; last code change `36ea491`)
**Status:** human_needed
**Re-verification:** No, initial verification

No code gap was found. What is left is the real library, real GIPHY and the native app: 07-06 (full regression, then the user's session) has not run.

## Goal Achievement

### Observable Truths

| # | Truth (ROADMAP success criterion) | Status | Evidence |
|---|---|---|---|
| 1 | "about N left" only at 25 or fewer, warning at 10 or fewer; Settings shows each key | VERIFIED | `lib/budget.ts` (25/10), `App.svelte` `noteKey`, `KeyRow.svelte` `cardNote`. `budget.test.ts` run here; `22-budget.js` asserts 26, 25, 11, 10, 0, views and card lines. |
| 2 | Estimate survives relaunch, GIPHY and Clips share it, gone for a higher limit, never blocks | VERIFIED | `budget.go` (`budget.json`, `keyOf`, `Higher`); `main.go` `httpx.OnResult = counter.Record`; `Left()` is read only to display. `internal/budget` tests run here: pass. `22-budget.js` sends a search at 0. |
| 3 | After updating from 1.0.1 nothing is lost or reordered; GIPHY/Clips files hold IDs and own data only | PRESENT_BEHAVIOR_UNVERIFIED | Proven on fixtures: `library/convert.go` (synced backup, `os.Link`, atomic replace), `store.go` `onDisk`; every failing step, large library and second run tested, run here: pass. The pre-phase `store.go` is identical to v1.0.1's, so version 1 is what 1.0.1 writes. The real library was not converted. |
| 4 | Details fetched up to 100 per request, every action as before, nothing reused beyond screen, Klipy/Finer need no request | PRESENT_BEHAVIOR_UNVERIFIED | `details.ts` `toAsk`, `services/gifs.go` `Details`, `giphy.go` `ByID`, `search.go` `kept()` (no GIPHY page stored). Go and node tests run here: pass; `22-placeholders.js`, `22-refetch.js` passed. Real GIPHY never called. See note on the 10-minute reuse. |
| 5 | No details: placeholder with reason, retry or remove, nothing deleted automatically | VERIFIED (fixtures) | `errors.ts` `placeholderFor`, `actions.ts` `ON_PLACEHOLDER`; no code path removes an entry after a lookup. `errors.test.ts`, `details.test.ts`, `lookup_test.go` run here; `22-placeholders.js` passed. How real GIPHY reports a removed GIF: see human item 3. |

**Score:** 3/5 truths verified (2 present, behavior-unverified)

**10-minute reuse.** Criterion 4 and GPHY-01 say responses are not reused beyond the results on screen. The code shows loaded results and details again for up to 10 minutes (tab switch, reopening), and drops older ones at the next show, not on a timer. This is the user's own [Reload] decision (07-CONTEXT), so it is not a gap; the wording of the criterion was not updated.

### Plan Must-Haves

"Tests" = code and a passing check prove it (Chromium and fakes). "Code" = read in the code, no check asserts it. "User" = only the user can.

| Plan | Must-have | Proof |
|---|---|---|
| 01 | A search is counted, saved, and shown without reload | Tests: `22-budget.js`, `budget_test` |
| 01 | Note thresholds 26+ / 11-25 / 0-10 | Tests: `budget.test.ts`, `22-budget.js` |
| 01 | Note follows the view's key; none for Finer, setup card, unreadable list, library without GIPHY | Tests: `22-budget.js`; unreadable-list case: Code (`noteKey`) |
| 01 | Settings line on each saved card | Tests: `22-budget.js` |
| 01 | Relaunch, shared count, more than 100 successes, 429 shows 0 | Tests: `budget_test` |
| 01 | Nothing reads the estimate before a request | Tests: `22-budget.js` part 5 |
| 01 | Different key restarts the count; same key does not reset | Tests: `settings_test` |
| 01 | No further call after settings change, search, tab away and back | Tests: `22-request-waste.js` |
| 01 | Unknown Clips start fills the GIPHY tab, asks none if it has results | Tests: `22-request-waste.js` |
| 01 | A replaced key's Clips answer is dropped and blocks nothing | Tests: `22-panel-boot.js` |
| 01 | A late library read does not restore a removal (03 IN-01) | Tests: `12-library.js` |
| 01 | Cmd+5/6 on the open tab selects the first item (03 IN-05) | Tests: `12-library.js` |
| 01 | E1 empty, E1 zero/one, E2 partial, E1 overflow (backstop) | Tests: `22-budget.js`, `budget.test.ts`; overflow measured in Chromium only |
| 02 | Cause table: label, sentence, Try Again | Tests: `errors.test.ts`, `22-placeholders.js` |
| 02 | Rate-limited Try Again only after the time | Tests: `errors.test.ts`, `22-placeholders.js` |
| 02 | Never ask held or in-flight, at most 100, never mix providers; 250 = 3 requests | Tests: `details.test.ts` |
| 02 | Answers expire at 10 minutes, failures at next show, no timer | Tests: `details.test.ts`, `22-refetch.js` |
| 02 | Placeholders from optional props; other views unchanged | Tests: UAT set |
| 02 | Check script answers the GIPHY questions, "at most 3 requests", no key trace | Self-test run here: 17 cases pass. Superseded: it now spends up to 4 (full lookup and Clip made-up ID, `8de168e`). The answers: User |
| 02 | E3 loading pulses, still under Reduce Motion | Pulse: Tests. Reduce Motion: Code (`Tile.svelte` media query); the named check does not assert it |
| 02 | E3 error, E3 zero/one/many, E4 error | Tests: `errors.test.ts`, `details.test.ts` |
| 03 | GIPHY/Clips twice = two requests, Klipy/Finer = one; saving a GIPHY key keeps no page | Tests: `search_test`, `settings_test` |
| 03 | 429 block and old-key rule as before | Tests: `search_test` |
| 03 | 100 IDs per request, matched by ID | Tests: `lookup_test`, `gifs_test`. That real GIPHY returns all 100: User |
| 03 | Broken/5xx is an error; one dead ID does not hide others | Tests: `lookup_test`, `giphy_test`. Real GIPHY's form: User |
| 03 | Refused Clips lookup never marks the GIPHY key; a lookup starts no probe | Tests: `gifs_test` |
| 03 | One ID callable from Go | Code: `GifService.Details` |
| 03 | Used-up Clips re-check visible; rejected key loses proof; `Blocked` removed | Tests: `clips_test`, `gifs_test`; grep |
| 03 | README no longer says GIPHY results are cached | Code: `README.md:38` |
| 04 | Favorites fill in without moving; 250 = 3; an entry in both lists asked once | Tests: `22-placeholders.js`, `details.test.ts` |
| 04 | Offline, limit, slow, no key, rejected, removed: stays, says why, removable | Tests: `22-placeholders.js` |
| 04 | Keys on a placeholder; footer never offers Copy/Paste | Tests: `22-placeholders.js`, `actions.test.ts` |
| 04 | Nothing re-asked by timer or scroll; filter asks all once | Tests: `22-placeholders.js`, `22-refetch.js` |
| 04 | Older than 10 minutes refetched on show, younger reused | Tests: `22-refetch.js` |
| 04 | Copy from a search sends the search text, others none | Tests: `22-placeholders.js` |
| 04 | Used-up Clips text, no button | Tests: `22-panel-boot.js` |
| 04 | Klipy and Finer unchanged | Tests: `22-placeholders.js`, `12-library.js` |
| 04 | E4, E5 partial/empty, E6, E3 long-text and E4 overflow (backstops) | Tests: `22-placeholders.js`, `22-refetch.js`; layout in Chromium only |
| 05 | Files hold provider, ID, time, search text only | Tests: `store_test`, `convert_test`. Real files: User |
| 05 | Every entry, order and time kept; Klipy/Finer field by field | Tests: `convert_test`. Real library: User |
| 05 | Byte-exact backup, deleted after 30 days, reused backup restarts | Tests: `convert_test` |
| 05 | Any failing step leaves the old file; failed backup shows an error, not an empty list | Tests: `convert_test`. A real full disk or power cut was not produced |
| 05 | Damaged or newer file untouched; second run changes nothing | Tests: `convert_test` |
| 05 | Search text stored, kept, replaced; ID-only favorite add/remove; searches.json untouched | Tests: `store_test` (`TestRecentQuery`), `22-library-convert.js`; searches: Code |
| 05 | The user can convert a copy and see counts first | Tests: `TestLibraryCopyOnMadeFolder` (copy is not written to). The run: User |
| 06 | Every test, linter and browser script passes on the merged tree | Not yet on one commit: see Spot-Checks. 07-06 Task 1 (agent) |
| 06 | Checked copy first; dry run keeps everything | User |
| 06 | Native counts and GIPHY load; copy/paste and estimate; files and backups (backstops) | User |

### Required Artifacts

`verify.artifacts` for 07-01 to 07-05: 19/19 pass. All are wired. `07-06-SUMMARY.md` does not exist yet (plan not run).

### Key Link Verification

All WIRED. `verify.key-links` reported two as unfound; both are pattern misses: `httpx.OnResult = counter.Record` is in `main.go`, and `App.svelte` imports `details as lookupDetails` (`api.ts:27` calls `GifService.Details`).

Data flow: the note and card read the Go counter fed by the `httpx` hook; placeholders and tiles read the `details` map filled only by `GifService.Details`; lists come from the files. Nothing is hardcoded.

### Behavioral Spot-Checks

| Check | Result |
|---|---|
| `go test -count=1` on budget, library, search, services, provider/..., settings | PASS |
| `node --test frontend/src/lib/*.test.ts` | PASS, 126/126 |
| `python3 -I scripts/giphy-check.py --self-test` | PASS, 17 cases |

Cited, not repeated (no servers allowed here): 45/45 UAT and smoke on `1a9cd30`; 46/46 on `735203f`; the 17 Clips-touching scripts and `go test ./internal/...` on `36ea491`. The one `App.svelte` line added by `c68c108` was therefore not run against the other 29 scripts. Linters, `svelte-check` and bindings drift were last reported on the fixes branch (07-REVIEW). No probes are declared.

### Requirements Coverage

| Requirement | Status |
|---|---|
| BUDG-01, BUDG-02, BUDG-03 | SATISFIED |
| GPHY-01 | SATISFIED (with the 10-minute decision above) |
| GPHY-02 | NEEDS HUMAN (code and tests done; real GIPHY) |
| GPHY-03 | NEEDS HUMAN (code and tests done; real library) |
| GPHY-04 | SATISFIED on fixtures |

No orphaned requirement. The six assigned findings have named checks: 04 IN-F04 (`22-request-waste.js`), 02 IN-08 (`22-panel-boot.js`), 02 IN-10 (`22-request-waste.js`, Go tests), 02 IN-11 (gone, grep), 03 IN-01 and IN-05 (`12-library.js`).

### Prohibitions (judgment tier, non-authoritative)

- Held on inspection: the estimate blocks nothing; `budget.json` holds times and flags only; lookups send no rating and go through `Guard`; Klipy/Finer caching kept; library entries never take details from search results; no detail written to web storage or a file; no automatic removal; conversion does not drop, reorder, merge or cap; the check script never prints or stores the key; 07-02 commits did not touch `App.svelte` or `api.ts`; `/Users/ken/dev/gifsmith` is on the Phase 5 branch, which does not contain the conversion.
- Historical ordering, not re-checked: cache kept in 07-01; file format unchanged in 07-03.
- Not provable from code, flagged for human review: agents did not read or copy the real library, run the check script against GIPHY, or install or start a native build.
- 07-06's three prohibitions apply to a run that has not happened.

### Anti-Patterns and Notes

No TBD, FIXME, XXX, TODO or HACK in changed files. The 07-REVIEW findings marked fixed have code and tests; IN-01 and IN-02(b) are accepted as is. No blocker.

| Note | Severity |
|---|---|
| `internal/provider/giphy/giphy.go:211-230` reads no `pagination`. If GIPHY silently cut a beta key's answer to 50, the rest of a block would read "Not available from GIPHY". The check script shows this ("real IDs that came back"), but 07-06 "After the session" has no action for it: stop before Task 3 if it is less than N of N. | Warning |
| Phase 8 and `p07-*` branches contain the conversion. Starting a native build of one before the library copy converts the real files. | Warning |
| 07-06 Task 1 needs the Phase 5 branch as an ancestor; `e781411` (planning docs only) is not merged into this branch yet. It also needs 05-07 approved. | Info |
| This key is not approved for Clips, so the real Clips lookup cannot be verified by anyone now. | Info |

### Human Verification Required

Steps are those of 07-06-PLAN.md. They start after 05-07 is approved and 07-06 Task 1 is green.

| # | Test | Expected |
|---|---|---|
| 1 | Library copy (07-06 Task 2, steps 1-2): Quit Gifsmith, then copy the library folder with the one-line command. | The output ends with "Backup is good". |
| 2 | Conversion dry run on the copy (Task 2, step 4): Run TestLibraryCopyDryRun with GIFSMITH_LIBRARY_COPY set to the copy. | For favorites and recents: same number before and after, per provider, and "same order". |
| 3 | Real GIPHY check (Task 2, step 5): Run python3 -I scripts/giphy-check.py with the real key. | "real IDs that came back" is N of N (about 99 of 99); no returned GIF lacks a rendition; note how the made-up ID comes back. A refused Clip lookup is expected for this key. |
| 4 | Favorites after the first native start (Task 3, steps 1-3): Install the dev build, open the panel, press Cmd+5. | Counts per provider match the copy test, newest first; GIPHY tiles load with the real key. |
| 5 | Recents after the first native start (Task 3, step 4): Press Cmd+6. | Counts match the copy test, same order. |
| 6 | Title filter on real data (Task 3, step 5): Type a word from a GIPHY recent's title. | Only matching GIFs stay. |
| 7 | Copy a GIPHY favorite (Task 3, step 6): From Notes, open the panel, Cmd+5, Return on a GIPHY favorite, then Cmd+V. | The GIF appears and moves. |
| 8 | Placeholders on the real library (Task 3, step 7): Look for tiles that show a reason instead of a GIF. | None, or only GIFs GIPHY really removed; the reason text fits the tile. |
| 9 | Estimate in Settings (Task 3, step 8): Settings, Keys: read the GIPHY line, press Test. | "About N of 100 requests left this hour." and N goes down. |
| 10 | The converted files (Task 3, step 9): Run the ls and grep command. | Both .v1.bak files are listed; 0 occurrences of giphy.com in favorites.json and recents.json. |
| 11 | Drag from Favorites, only if drag is in the build (Task 3, step 10): Drag a GIPHY favorite into a note. | The moving GIF arrives. Drag is not on this branch. |

### Gaps Summary

No gaps. The phase is complete when 07-06 passes. A failed check goes to `/gsd-plan-phase 7 --gaps`.

---

_Verified: 2026-12-30T05:57:31Z_
_Verifier: Claude (gsd-verifier)_
