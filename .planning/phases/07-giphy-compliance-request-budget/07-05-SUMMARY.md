---
phase: 07-giphy-compliance-request-budget
plan: 05
subsystem: database
tags: [go, library, migration, backup, giphy, uat]
status: complete

requires:
  - phase: 07-giphy-compliance-request-budget
    provides: "07-01: budget counter; 07-03: GifService.Details, provider.Gif.Query"
provides:
  - "favorites.json and recents.json version 2: provider, ID and time only for GIPHY and Clips"
  - "conversion of version 1 files at launch, with a byte-for-byte backup kept 30 days"
  - "library.Entry.Query, the search text that found a GIPHY or Clips recent"
  - "TestLibraryCopyDryRun, the user's check on a copy of the library"
affects: [07-06, phase-08]

tech-stack:
  added: []
  patterns: ["backup: synced temp file, then os.Link (never replaces), then folder sync, then atomic replace", "real write failures in tests: RLIMIT_FSIZE and chflags uchg"]

key-files:
  created:
    - internal/library/convert.go
    - internal/library/convert_test.go
    - internal/library/convert_darwin_test.go
    - scripts/uat/22-library-convert.js
  modified:
    - internal/library/store.go
    - internal/library/store_test.go
    - internal/services/library.go
    - internal/services/library_test.go
    - main.go
    - wire_server.go
    - scripts/smoke-browser-loop.sh
    - frontend/bindings/gifsmith/internal/library/models.ts
    - frontend/bindings/gifsmith/internal/services/libraryservice.ts

key-decisions:
  - "A backup is deleted only while its list file exists and reads cleanly: without the list it may be the only copy"
  - "Any existing backup of the list with identical bytes is used again, dated ones too, so retries do not pile up copies"

requirements-completed: [GPHY-02, GPHY-03]

actuals:
  tokens: 16400
  tasks: 3
  commits: 7
commits: 7
plan_head_before: 457110a34c0c0f7871f82d3b8d591ff4dfb2837b
plan_head_after: 5e7cf601f930554e80dcdce8edfd393c96843fa1

duration: 20min
completed: 2026-12-29
---

# Phase 7 Plan 05: Library format 2, conversion with backup Summary

**No native build from this branch before the user's copy of the library is made and checked (07-06 Task 2). No merge into another branch and no checkout in /Users/ken/dev/gifsmith before 05-07 is approved.**

**Version 1 libraries are rewritten at launch with GIPHY and Clips as ID and time only, every entry in place, and the old bytes kept as `.v1.bak` for 30 days.**

## Commits

| Task | Commit | What |
|------|--------|------|
| 1 (red) | b27f454 | version 1 fixtures of 1,000 and 50 entries |
| 1 | c807bc2 | version 2, convert.go, `lib.Snapshot()` in main, UAT seed and script |
| 2 (red) | f132737 | every failing step, crash points, damaged files, clean-up |
| 2 | 99d6ffa | 30-day clean-up |
| 3 (red) | aa1c17f | search text, ID-only entries, dry run |
| 3 | 1f43665 | `Touch` keeps the search text |
| - | 5e7cf60 | test rename, one comment |

## Contract for 07-06 and 08-05

```go
type Entry struct {
	Gif   provider.Gif `json:"gif"`
	Query string       `json:"query,omitempty"` // GIPHY and Clips recents only
	At    int64        `json:"at"`              // unix ms
}
```

- `favorites.json`, `recents.json`, newest first: `{"version":2,"items":[...]}`
  - GIPHY or Clips: `{"gif":{"provider":"giphy","id":"..."},"query":"...","at":...}` (`query` left out when empty)
  - Klipy or Finer Gifs: `{"gif":{every Gif field as before},"at":...}`
- `searches.json` stays version 1.
- `Snapshot` entries: for GIPHY and Clips only `provider`, `id` and `isClip` are set (`isClip` from the provider). `Gif.Query` is always empty; read `Entry.Query`.
- `Touch(g)` takes `g.Query` (trimmed, 2 to 100 characters) onto a GIPHY or Clips entry, else keeps the entry's text.
- `Validate`: GIPHY and Clips need a provider and an ID of 1 to 200 bytes, nothing else.
- Backups: `<name>.json.v1.bak`, or `<name>.json.v1.<unix seconds>.bak` when other content holds that name. Mode 0600. Age is the modification time.
- UAT: `UAT_SEED_V1_FAVORITES=mixed`, fixture on `FIXTURE_PORT` (default `SERVER_PORT` + 1000) through `FAKE_ADDR`.

## The user's dry run (07-06 Task 2)

After the copy is made as 07-06 step 2 says, on the Phase 7 branch:

```bash
cd /Users/ken/dev/gifsmith && GIFSMITH_LIBRARY_COPY=~/gifsmith-library-backup go test ./internal/library -run TestLibraryCopyDryRun -count=1 -v
```

It only reads the folder, converts inside a temporary one, prints counts per provider and `same order`, and refuses a relative path or one inside Application Support. It was run here on a made-up folder only.

## Seen failing, then passing

Each change was made, a named test failed, and the source was restored.

| Mutation | Caught by |
|----------|-----------|
| version 2 written before the backup | TestBackupStepFails, TestConvertRenameFails |
| backup write error (disk full) ignored | TestBackupStepFails/write, TestBackupFullDisk |
| sync error ignored | TestBackupStepFails/sync |
| close error ignored | TestBackupStepFails/close |
| link error ignored | TestBackupStepFails/link |
| existing backup replaced | TestBackupHalfWrittenIsNotTrusted, TestConvertTwiceKeepsBackups |
| reused backup keeps its old time | TestBackupUsedAgainCountsAsNew |
| version 3 accepted | TestConvertRefusesDamaged, TestUnknownVersionNeverOverwritten |
| last entry dropped | TestConvertLargeLibrary |
| sorted by time | TestConvertLargeLibrary |
| GIPHY title kept | TestConvertLargeLibrary |
| clean-up while the list is unreadable | TestPruneOnlyBesideAReadableList |
| version 2 write error ignored | TestConvertMainWriteFails, TestConvertRenameFails |
| converted list capped | TestConvertLargeLibrary |
| clean-up without a list file | TestPruneOnlyBesideAReadableList |
| recopy forgets the search text | TestRecentQuery |
| Klipy gets a search text, or a saved gif keeps it | TestQueryOnlyOnGiphyRecents |
| dry run works in the given folder, or accepts Application Support | TestLibraryCopyOnMadeFolder |

## Deviations from Plan

1. **[Rule 2] Clean-up needs the list file.** A list that is simply missing reads as empty and clean; deleting its backup then could delete the only copy.
2. **[Rule 2] An identical dated backup is also used again**, not only `.v1.bak`, so a list write that keeps failing does not add a copy at every show.
3. **[Rule 3] `wire_server.go` reads `FAKE_ADDR`** (server build only). The fixture's port was random, so a seeded file could not name the fixture host.
4. **Two extra test files and names:** `convert_darwin_test.go` holds the full-disk, main-write and rename failures, forced for real; the plan's four hooks are the only ones. The made-folder dry-run test is `TestLibraryCopyOnMadeFolder`, so that `-run TestLibraryCopyDryRun` runs the user's check alone.
5. **Tests changed for the new rule:** cases that expected a bad GIPHY address to be refused now use Klipy.
6. **Branch:** commits are on `gsd/p07-b` as instructed.

## Verification

- `go test -race . ./internal/...`, `go vet` (both builds), `golangci-lint`, `gofmt`, `go mod tidy -diff`: clean; `go test -race -count=3 ./internal/library`: passes
- Frontend: 125 of 125, svelte-check 0 errors, build succeeds
- Bindings regenerated with wails3 3.2.0, no drift; go.mod, go.sum and the pnpm lockfile unchanged
- Smoke: SMOKE OK
- UAT, all 43 scripts once, one after another, ports 8289 and 9445: 40 pass on the first run. The three others, each rerun alone:

| Script | Alone | Cause |
|--------|-------|-------|
| 14-backstops | passes | timing: the Actions menu did not appear within 30 s in the full run |
| 12-library | fails | this branch's panel has no details: a GIPHY tile is labelled "GIF 1, GIPHY, favorite" |
| 18-grid-size | fails | the same: without `pageUrl` the Recents menu has 13 rows, want 15 |

The last two are unchanged and should pass once 07-04 is merged. That was not run here.

## Risks and not checked

- The native app was never launched, so the launch conversion in the desktop build and the real library are untested. The dry run is the check for the second.
- A real full disk and a power cut were not produced. A file size limit stands in for the first, and the second rests on the order: synced backup, folder sync, synced temp file, rename.
- After 30 days the only way back to 1.0.1 with old data is the user's copy from 07-06.
- The panel's handling of ID-only entries is 07-04's.

## Self-Check: PASSED

The created files and the seven commits exist.
