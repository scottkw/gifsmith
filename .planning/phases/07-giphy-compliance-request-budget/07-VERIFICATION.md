---
phase: 07-giphy-compliance-request-budget
verified: 2026-12-30T18:40:00Z
status: human_needed
score: 5/5 must-haves verified
covered_files: [".planning/phases/06-drag-out/SESSION-RESULTS.md", ".planning/phases/07-giphy-compliance-request-budget/07-01-PLAN.md", ".planning/phases/07-giphy-compliance-request-budget/07-01-SUMMARY.md", ".planning/phases/07-giphy-compliance-request-budget/07-02-PLAN.md", ".planning/phases/07-giphy-compliance-request-budget/07-02-SUMMARY.md", ".planning/phases/07-giphy-compliance-request-budget/07-03-PLAN.md", ".planning/phases/07-giphy-compliance-request-budget/07-03-SUMMARY.md", ".planning/phases/07-giphy-compliance-request-budget/07-04-PLAN.md", ".planning/phases/07-giphy-compliance-request-budget/07-04-SUMMARY.md", ".planning/phases/07-giphy-compliance-request-budget/07-05-PLAN.md", ".planning/phases/07-giphy-compliance-request-budget/07-05-SUMMARY.md", ".planning/phases/07-giphy-compliance-request-budget/07-06-PLAN.md", ".planning/phases/07-giphy-compliance-request-budget/07-06-SUMMARY.md", ".planning/phases/07-giphy-compliance-request-budget/07-GIPHY-CHECK.md", "README.md", "frontend/bindings/gifsmith/internal/budget/index.ts", "frontend/bindings/gifsmith/internal/budget/models.ts", "frontend/bindings/gifsmith/internal/library/models.ts", "frontend/bindings/gifsmith/internal/provider/index.ts", "frontend/bindings/gifsmith/internal/provider/models.ts", "frontend/bindings/gifsmith/internal/search/index.ts", "frontend/bindings/gifsmith/internal/search/models.ts", "frontend/bindings/gifsmith/internal/services/gifservice.ts", "frontend/bindings/gifsmith/internal/services/libraryservice.ts", "frontend/bindings/gifsmith/internal/services/models.ts", "frontend/bindings/gifsmith/internal/services/settingsservice.ts", "frontend/src/App.svelte", "frontend/src/components/DetailsPane.svelte", "frontend/src/components/Footer.svelte", "frontend/src/components/LibraryGrid.svelte", "frontend/src/components/Tile.svelte", "frontend/src/lib/actions.test.ts", "frontend/src/lib/actions.ts", "frontend/src/lib/api.ts", "frontend/src/lib/budget.test.ts", "frontend/src/lib/budget.ts", "frontend/src/lib/details.test.ts", "frontend/src/lib/details.ts", "frontend/src/lib/errors.test.ts", "frontend/src/lib/errors.ts", "frontend/src/lib/firstFrame.ts", "frontend/src/lib/library.test.ts", "frontend/src/lib/library.ts", "frontend/src/settings/KeyRow.svelte", "frontend/src/settings/KeysPane.svelte", "internal/budget/budget.go", "internal/budget/budget_test.go", "internal/library/convert.go", "internal/library/convert_darwin_test.go", "internal/library/convert_test.go", "internal/library/store.go", "internal/library/store_test.go", "internal/provider/fakeapi/fakeapi.go", "internal/provider/giphy/giphy.go", "internal/provider/giphy/giphy_test.go", "internal/provider/httpx/httpx.go", "internal/provider/httpx/httpx_test.go", "internal/provider/provider.go", "internal/search/clips.go", "internal/search/clips_test.go", "internal/search/lookup_test.go", "internal/search/search.go", "internal/search/search_test.go", "internal/services/actions.go", "internal/services/gifs.go", "internal/services/gifs_test.go", "internal/services/library.go", "internal/services/library_test.go", "internal/services/menu.go", "internal/services/recentcopy.go", "internal/services/settings.go", "internal/services/settings_test.go", "internal/shell/shell.go", "internal/staging/staging.go", "main.go", "scripts/giphy-check.py", "scripts/smoke-browser-loop.sh", "scripts/uat/06-clips.js", "scripts/uat/12-library.js", "scripts/uat/13-chips.js", "scripts/uat/16-settings-search.js", "scripts/uat/18-grid-size.js", "scripts/uat/22-budget.js", "scripts/uat/22-key-save-focus.js", "scripts/uat/22-late-answer.js", "scripts/uat/22-library-convert.js", "scripts/uat/22-panel-boot.js", "scripts/uat/22-placeholders.js", "scripts/uat/22-refetch.js", "scripts/uat/22-request-waste.js", "wire_server.go"]
covered_digest: "v4:sha256:ea65039689a2599f52770821ab2afe205e813dc642fc68c778b8a36c2c473fec"
behavior_unverified: 0
overrides_applied: 0
re_verification:
  previous_status: human_needed
  previous_score: 3/5
  gaps_closed:
    - "Criterion 3 on the real library: 43 favorites and 50 recents, same order in the copy test, converted on first start with no errors"
    - "Criterion 4 with real GIPHY: 100 IDs asked, 99 of 99 real ones returned; Favorites and Recents passed with the user"
  gaps_remaining: []
  regressions: []
human_verification:
  - test: "Carried to Phase 9 (09-FINDINGS.md, carried-over item 5); do not ask now. Run: cd ~/Library/\"Application Support\"/com.kenscott.gifsmith && ls *.v1.bak; grep -c 'giphy.com' favorites.json recents.json"
    expected: "Two .v1.bak files, both counts 0. The backups are deleted 30 days after conversion, so later only the counts apply"
    why_human: "Agents may not read the real library. Fixture tests prove the format; the real files were not inspected"
  - test: "Carried to Phase 9 (item 3 covers it through a menu bar row); do not ask now. Without Wi-Fi, open the panel on a GIPHY favorite whose details are not loaded, then reconnect and press Return"
    expected: "The tile says why, stays and can be retried or removed; Return then loads it"
    why_human: "Recorded as Not done. Covered by headless scripts only"
  - test: "Not in the Phase 9 list; add it to the release checklist, do not ask now. Cmd+5, Return on a GIPHY favorite, then Cmd+V in TextEdit"
    expected: "The GIF appears and moves"
    why_human: "The combined session had no step for it, so SESSION-RESULTS.md does not record it. Covered by headless scripts only"
audit_acknowledged:
  milestone: v1.1
  at: 2026-12-30
  status: human_needed
---

# Phase 7: GIPHY Compliance & Request Budget Verification Report

**Phase Goal:** Gifsmith follows GIPHY's no-caching rule without losing a single favorite or recent, and the user can see when requests are running low.
**Verified:** 2026-12-30T18:40:00Z (HEAD `00d168e`, branch `gsd/phase-06-drag-out` with Phases 6, 7 and 8)
**Status:** human_needed
**Re-verification:** Yes, after the user's session (07-06)

No code gap was found. All five criteria hold. Three native checks were not done; they are carried to the Phase 9 release checklist (two are listed there, one should be added). None counts as passed.

## Goal Achievement

### Observable Truths

| # | Truth (ROADMAP success criterion) | Status | Evidence |
|---|---|---|---|
| 1 | "about N left" only at 25 or fewer, warning at 10 or fewer; Settings shows each key | VERIFIED | `lib/budget.ts`, `App.svelte`, `KeyRow.svelte`; `budget.ts` and `KeyRow.svelte` unchanged since the last verification. `budget.test.ts` passed now; `22-budget.js` in the suite on `ecf417d`. User: requests-left line and Test "All good". |
| 2 | Estimate survives relaunch, GIPHY and Clips share it, gone for a higher limit, never blocks | VERIFIED | `internal/budget` unchanged, tests passed now. `main.go:79` `httpx.OnResult = counter.Record`, so the new menu bar copy lookup is counted too. |
| 3 | After updating from 1.0.1 nothing is lost or reordered; GIPHY/Clips files hold IDs and own data only | VERIFIED | `convert.go` and its tests unchanged, passed now. Real library: copy test 43 and 50 before and after, same order; first start without errors; user "All good". The real files were not searched for `giphy.com` (human item 1). |
| 4 | Details up to 100 per request, every action as before, no response on disk, reuse at most 10 minutes, Klipy/Finer need no request | VERIFIED | `details.ts`, `services/gifs.go`, `internal/search`, `giphy` unchanged; Go and node tests passed now; `22-placeholders.js`, `22-refetch.js` in the suite. Real GIPHY: 99 of 99 of 100 asked (07-GIPHY-CHECK.md). Copy of a GIPHY favorite not observed natively (human item 3). |
| 5 | No details: placeholder with reason, retry or remove, nothing deleted automatically | VERIFIED (fixtures) | `errors.ts` `placeholderFor`, `actions.ts` `ON_PLACEHOLDER`; no path removes an entry after a lookup. `errors.test.ts`, `lookup_test.go` passed now. Not exercised offline on the Mac (human item 2). |

**Score:** 5/5 truths verified (0 present, behavior-unverified)

### Merges with Phases 6 and 8, and later fixes

| Change | Effect on Phase 7 | Result |
|---|---|---|
| Untouched: `internal/budget`, `internal/search`, `internal/provider` (but the fake server), `details.ts`, `budget.ts`, `KeyRow.svelte`, `convert.go` | None | No regression |
| `library/store.go`: `Changed` signal | Non-blocking send after a write; file format unchanged | OK |
| Menu bar copy (`recentcopy.go`, `menu.go`) | Looks a GIPHY/Clips entry up by ID on each click through `GifService.Details`; holds nothing; label is search text or time, never a stored title | Consistent with GPHY-01/02 |
| Drag (`actions.go` `Drag`, `staging.go` `Keep`) | Keeps the media file until quit and reuses it without a request; cleared at launch and quit | Media, not an API response (DRAG-05). Info |
| Preview; `firstFrame` moved from `Tile.svelte` to `lib/firstFrame.ts` | Failure still sets `brokenSrc`; placeholders pass through; a placeholder cannot be dragged | OK |
| `App.svelte`: `applyLibrary` selects nothing when a wanted entry is gone; `d7d0f80` keeps an arrow-key selection made before the list lands | `d7d0f80` has its own check (`22-placeholders.js` part 15) and is in `ecf417d` | OK |
| `698e0b3` (after the suite) | Permission wording only | No effect |

`22-*.js` changes since the last verification only add checks (`22-placeholders.js` part 15, new `22-key-save-focus.js`).

### Artifacts and Key Links

`verify.artifacts`: all pass for 07-01 to 07-06 (20/20). `07-06-SUMMARY.md` now exists. `verify.key-links` reports two unfound; both are pattern misses (`main.go:79` wires the counter; `App.svelte:344` calls `lookupDetails`, which `api.ts:27` maps to `GifService.Details`).

### 07-06 Plan Must-Haves

| Must-have | Result |
|---|---|
| Every test, linter and browser script passes on the merged tree | Met on `ecf417d` (55/55 scripts, race tests, lint, 140 frontend tests; 06-04). Not rerun here |
| Checked copy first; dry run keeps everything | Met: "Backup is good", same order |
| Native counts and GIPHY load | Met: user "All good" |
| Copy/paste and estimate | Estimate met. Copy of a GIPHY favorite not recorded (human item 3) |
| Files and backups | Not done (human item 1) |

The session ran from the Phase 6 branch for Phases 6 to 8 together, which replaces the plan's TESTED_COMMIT and Phase 7 branch steps.

### Behavioral Checks Run Now

| Check | Result |
|---|---|
| `go test -count=1` on budget, library, search, services, provider/..., settings | PASS |
| `node --test frontend/src/lib/*.test.ts` | PASS, 140/140 |
| `python3 -I scripts/giphy-check.py --self-test` | PASS, 17 cases |

No probes are declared.

### Requirements Coverage

| Requirement | Status |
|---|---|
| BUDG-01, BUDG-02, BUDG-03 | SATISFIED |
| GPHY-01 | SATISFIED (10-minute reuse is the user's decision, now in ROADMAP criterion 4) |
| GPHY-02 | SATISFIED |
| GPHY-03 | SATISFIED |
| GPHY-04 | SATISFIED on fixtures (human item 2) |

No orphaned requirement.

### Prohibitions (judgment tier, non-authoritative)

The code prohibitions reported as held before still hold: the estimate blocks nothing, no detail goes to web storage or a file, no automatic removal, conversion drops and reorders nothing. That agents did not read the real library or start the app rests on the session record and cannot be proven from code.

### Anti-Patterns and Notes

No TBD, FIXME, XXX, TODO or HACK in files changed since `36ea491`. The earlier warning about a silently cut 100-ID answer is closed by the real check.

| Note | Severity |
|---|---|
| Whether this key may look up Clips, and how a deleted GIF or Clip comes back, is still unknown (07-GIPHY-CHECK.md). | Info |
| REQUIREMENTS.md still says "Pending" for BUDG/GPHY and ROADMAP leaves 07-06 unchecked. Bookkeeping for phase close. | Info |

### Human Verification Required

Do not ask now; the user said to move on. All three belong on the Phase 9 release checklist.

| # | Test | Expected | Listed in 09-FINDINGS |
|---|---|---|---|
| 1 | `ls *.v1.bak; grep -c 'giphy.com' favorites.json recents.json` in the library folder | Two backups (within 30 days), both counts 0 | Yes, item 5 |
| 2 | Without Wi-Fi, a GIPHY entry with no loaded details; reconnect, Return | Reason shown, entry kept, loads on retry | Partly, item 3 (menu row) |
| 3 | Cmd+5, Return on a GIPHY favorite, Cmd+V in TextEdit | The GIF appears and moves | No, add it |

### Gaps Summary

No gaps.

---

_Verified: 2026-12-30T18:40:00Z_
_Verifier: Claude (gsd-verifier)_
