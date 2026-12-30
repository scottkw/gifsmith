---
phase: 07-giphy-compliance-request-budget
reviewed: 2026-12-30T05:21:59Z
depth: standard
files_reviewed: 39
files_reviewed_list:
  - frontend/src/App.svelte
  - frontend/src/components/DetailsPane.svelte
  - frontend/src/components/Footer.svelte
  - frontend/src/components/LibraryGrid.svelte
  - frontend/src/components/Tile.svelte
  - frontend/src/lib/actions.ts
  - frontend/src/lib/api.ts
  - frontend/src/lib/budget.ts
  - frontend/src/lib/details.test.ts
  - frontend/src/lib/details.ts
  - frontend/src/lib/errors.ts
  - frontend/src/lib/library.ts
  - frontend/src/settings/KeyRow.svelte
  - frontend/src/settings/KeysPane.svelte
  - internal/budget/budget.go
  - internal/budget/budget_test.go
  - internal/library/convert.go
  - internal/library/convert_darwin_test.go
  - internal/library/convert_test.go
  - internal/library/store.go
  - internal/library/store_test.go
  - internal/provider/giphy/giphy.go
  - internal/provider/httpx/httpx.go
  - internal/provider/provider.go
  - internal/search/clips.go
  - internal/search/lookup_test.go
  - internal/search/search.go
  - internal/services/gifs.go
  - internal/services/gifs_test.go
  - internal/services/library.go
  - internal/services/settings.go
  - internal/services/settings_test.go
  - internal/shell/shell.go
  - main.go
  - scripts/giphy-check.py
  - scripts/smoke-browser-loop.sh
  - scripts/uat/22-library-convert.js
  - scripts/uat/22-request-waste.js
  - wire_server.go
findings:
  critical: 0
  warning: 4
  info: 5
  total: 9
  necessity: 0
status: issues_found
---

# Phase 7: Code Review Report

**Reviewed:** 2026-12-30T05:21:59Z
**Depth:** standard
**Files Reviewed:** 39 (some test files in part; see "Not checked")
**Status:** issues_found

## Summary

Reviewed `git diff 25a77f7..fbe4fa9` without `.planning`.

No path was found that loses, reorders or merges a library entry, or destroys a good backup. Four warnings follow. One wastes a GIPHY request on a common action (WR-01). Three can show a working favorite as unavailable (WR-02 to WR-04); each depends on how the real GIPHY answers, which nobody has observed yet.

The areas named for close attention:

- **Library conversion:** the old bytes are written and synced, then claimed with `os.Link`, which never replaces a file. The list is replaced by an atomic rename. A crash at any point leaves either the version 1 list (converted again, the identical backup reused) or the version 2 list. A read, parse, validation or conversion failure shows the list as unreadable, not empty. The installed 1.0.1 and the new build share the single-instance ID, so they do not run together.
- **Lookup effect in App.svelte:** no loop found. A loading or failed entry counts as asked, lookups wait for the library read, and a late answer only updates the map. The selected entry is kept, and the menu closes if its entry leaves.
- **GIPHY data and keys:** Go keeps no GIPHY or Clips page. Nothing is written to `localStorage`. `budget.json` holds times and flags only. No new log line carries a key or a URL. What stays on disk (the staged file, the 30-day backup) is what the user decided.

## Warnings

### WR-01: Opening Favorites or Recents by its hotkey can fetch a GIPHY page nobody sees

**File:** `frontend/src/App.svelte:436`, `internal/shell/shell.go:167-175`
**Issue:** `ShowTab` on a hidden panel calls `show()`, which emits `panel:show`, and only then emits `panel:open-tab`. While the first event is handled, `libTab` is still the old value. If the panel was last on a GIPHY or Clips tab and that answer is over 10 minutes old, `dropOld(active)` clears it and `show(active)` sends a request. `switchLib` then runs and does not cancel `first:giphy`.
**Trigger:** GIPHY tab, close the panel, wait 11 minutes, press the Open Favorites hotkey. One trending (or search) request is spent beside the lookups. If the GIPHY tab is not looked at within 10 minutes, the page is dropped and the same happens at the next hotkey press.
**Fix:** Say on the show event that a tab follows:
```go
func (s *Shell) show(tab string) { ... s.app.Event.Emit("panel:show", tab) } // "" from Show and Toggle
```
```ts
Events.On('panel:show', (e) => { ...
  if (!libTab && !e.data && (dropOld(active) || states[active].stale)) show(active);
```

### WR-02: A 400 or 404 that is not about one ID shows working favorites as removed

**File:** `internal/search/search.go:256`
**Issue:** Any 400 or 404 on `/v1/gifs` is read as "one of these IDs is bad". The batch is split until single IDs are left, and a single ID answered so is dropped from both lists. Nothing requires that any request in the lookup succeeded. For up to 8 saved GIFs, a persistent 400 or 404 (a refused parameter, a moved endpoint) ends with every one of them `gone` and no error.
**Trigger (reproduced with a stub transport):** 5 IDs, every answer 404 (or 400): 9 requests, 0 found, 0 unchecked, `err == nil`. The panel shows "Not available from GIPHY" and "It may be gone" on all five for 10 minutes. The likely reaction is to remove them, and the Undo lasts 5 seconds. Larger lists stop at 16 requests and show "isn't responding", then spend 16 more at the next show. Whether GIPHY answers this way for other reasons is unproven; 07-03-SUMMARY lists the risk.
**Fix:** Keep the first error and whether any request succeeded. If none did and more than one ID was asked, return that error, so the tiles read "GIPHY isn't responding (HTTP 404)".
```go
if !answered && len(ids) > 1 {
	return Found{Items: []provider.Gif{}, Unchecked: []string{}}, firstErr
}
```

### WR-03: An entry GIPHY returns but Gifsmith cannot use is reported as removed

**File:** `internal/provider/giphy/giphy.go:176`, `internal/provider/giphy/giphy.go:218-223`, `scripts/giphy-check.py:112-123`
**Issue:** `ByID` silently skips an item that fails `gif()` (no `fixed_width.url`, no `original.url`, or for Clips no 720p, 480p, 1080p or 360p MP4). `land` then marks it `gone`: "GIPHY didn't return this". GIPHY did return it. If `/v1/content` omits `video.assets` or `fixed_width`, every Clips favorite reads as gone. Search treats the same item as an error.
**Trigger (reproduced):** a 200 with a `response_id` and one item lacking `fixed_width` gives 0 items and no error; so does a Clips item lacking `video.assets`. The user's check would not show the `fixed_width` case: `clip_lookup` tests only for an MP4, and the GIF lookup only compares IDs. What the real endpoints return is unproven.
**Fix:** Have `ByID` return the IDs it could not use and put them in `Found.Unchecked` (shown as "isn't responding", not "gone"). In `giphy-check.py`, also check `images.fixed_width.url` and `images.original.url` for the returned GIFs and the Clip.

### WR-04: One dead Clip ID may block every Clips entry, labelled "Key not approved"

**File:** `internal/search/search.go:256-261`, `internal/services/gifs.go:122-125`
**Issue:** Only GIF batches are split. A 404 on the Clips batch returns at once and `Details` renames it `clips_disabled`. 07-CONTEXT asks to "plan so that either answer works" for an unknown ID in a batch. For GIFs that was done. For Clips it was not: if `/v1/content?ids=` answers 404 (or 400) because one ID is gone, all Clips entries of the block fail at every show and every Try Again, since the same batch is sent. The user cannot tell which entry to remove.
**Trigger:** a saved Clip is deleted by GIPHY, and the endpoint fails the whole batch for it. The code path is reproduced; the vendor behavior is unproven, and `giphy-check.py` cannot show it because it asks `/v1/content` for one real Clip only.
**Fix:** Before release, send the real Clip together with a made-up ID to `/v1/content` in the check script (one more request). If the whole answer fails, split Clips batches too, and keep `clips_disabled` for the case where no request succeeded.

## Info

### IN-01: Favoriting or copying a search result costs a lookup for data already held

**File:** `frontend/src/App.svelte:1001-1010`, `frontend/src/App.svelte:1065-1080`
**Issue:** `details` is filled only by lookups. Favorite a GIF from GIPHY search results, press ⌘5, and one of the 100 requests fetches what the panel received seconds ago. The same happens for Recents after a copy. The user's [Reload] decision allows showing loaded results again for 10 minutes.
**Fix:** After a successful favorite or copy from a provider grid, store the gif in `details` as `loaded` with the page's arrival time (`states[p].at`).

### IN-02: Two sequences make the request estimate wrong

**File:** `internal/budget/budget.go:124-125`, `internal/services/settings.go:88`
**Issue:** (a) Any success clears `LimitedAt`, including a request sent before the 429 that answers after it (likely with parallel lookups). The estimate jumps from 0 back to about 90 while Go's 429 block still refuses requests. (b) `SaveKey` checks a new key through the same counter, so a 429 or 401 for the pasted key is booked on the key still stored: it shows "about 0 left" although it was never limited.
**Fix:** (a) Clear `LimitedAt` only when the success comes at least `search.MinBlock` after it. (b) Accept, or check candidate keys without `OnResult` and record the result after `Keys.Set`.

### IN-03: A lookup still using the old key can mark the new key rejected

**File:** `internal/services/gifs.go:127`
**Issue:** `ByID` reads the key when it starts. If `SaveKey` stores a new key before a 401 for the old one arrives, `markRejected` marks the new key and calls `Clips.Unprove`. The 429 block already guards against this with `keyGen`; rejection does not. Search and Trending had the same window before this phase. The window is one request long.
**Fix:** Compare the key before and after the call, and mark rejected only if it is unchanged.

### IN-04: The library dry run passes on a folder that holds no library

**File:** `internal/library/convert_test.go:652`
**Issue:** With neither `favorites.json` nor `recents.json` in the folder, `dryRun` returns two "not there" lines and no error, and `TestLibraryCopyDryRun` passes. It is the gate before the real library is converted. The copy command in 07-06 guards against the usual mistake (copying into an existing folder), and `-v` shows the lines, so this needs a reader who only looks for PASS.
**Fix:** Fail when both lists are absent.

### IN-05: A rate limit in the middle of a split lookup reads "GIPHY isn't responding"

**File:** `internal/search/search.go:260-265`, `frontend/src/lib/details.ts:91`
**Issue:** An error after the first request is not returned. The remaining IDs come back `unchecked`, and `land` gives them `kind: 'http'`, so a 429 loses its "Limit reached, until ..." label and offers a Try Again that Go refuses. Try Again then shows the right reason.
**Fix:** Return the error's kind and wait in `Found` beside `unchecked`, or accept.

## Checks run and limits

Run here: `go test -race ./internal/library ./internal/budget` (both pass), `node --test` on details, budget, errors, actions and library (69 pass), and a throwaway Go test with a stub HTTP transport in a scratch copy for WR-02 to WR-04, deleted afterwards. `giphy-check.py --self-test` was also started once, with its output discarded; it opens two short-lived servers on 127.0.0.1, which the review instructions excluded. No result is claimed from it. No source file was changed.

Not checked: browser UAT and the smoke loop (in use), the native app, real vendor behavior, `svelte-check`, `golangci-lint`. `scripts/uat/22-budget.js`, `22-panel-boot.js`, `22-placeholders.js`, `22-refetch.js`, the edits to the older UAT scripts, `fakeapi.go`, `httpx_test.go`, `giphy_test.go`, `search_test.go`, `clips_test.go`, the frontend tests other than `details.test.ts`, README and the generated bindings were not read in full. The lookup, service and settings tests were only skimmed. Tests that cannot fail were therefore looked for mainly in the Go library and budget tests, `details.test.ts` and two UAT scripts; none was found apart from IN-04.

---

_Reviewed: 2026-12-30T05:21:59Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
