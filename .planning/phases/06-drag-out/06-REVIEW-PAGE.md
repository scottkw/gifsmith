---
phase: 06-drag-out
reviewed: 2026-12-30T00:00:00Z
depth: deep
files_reviewed: 10
files_reviewed_list:
  - frontend/src/App.svelte
  - frontend/src/lib/api.ts
  - frontend/src/lib/errors.ts
  - frontend/src/lib/errors.test.ts
  - frontend/src/settings/DownloadsPane.svelte
  - scripts/uat/18-downloads.js
  - scripts/uat/22-placeholders.js
  - scripts/uat/24-drag.js
  - scripts/uat/24-drag-progress.js
  - README.md
findings:
  critical: 0
  warning: 0
  info: 5
  total: 5
  necessity: 0
status: issues_found
---

# Phase 6: Code Review Report (page)

## Summary

No blockers or warnings. The page's answers match Go: `dropped`, `cancelled`, `released`, `hidden`, and the error kinds `busy`, `drag_failed`, `download_failed`, `not_media`, `too_large`, `not_allowed`. Go never sends `folder_unwritable` for a drag (`Keep` returns `download_failed`). No path was found that leaves the key lock, record or overlay stuck once Go answers.

Checks run on a scratch copy of the worktree: `pnpm test` 140 of 140, `svelte-check` 0 errors, `24-drag.js` and `24-drag-progress.js` UAT OK. Without the `refreshLibrary` change, `22-placeholders.js` part 15 fails as it should. Nothing native was run.

`src` below is `frontend/src/App.svelte`.

## Info

### IN-01: A toast during a held download removes `Downloading…` for good (reproduced)

**File:** `frontend/src/App.svelte:307` (also `593`, `1101`)

**Issue:** Hold a downloading tile and press ⌘⇧F. `Added to Favorites` replaces `Downloading…`, then expires after 2 s. The footer shows the title while the tile still spins. The spec says `Downloading…` stays while the button is held.

**Fix:** derive it: `status || (drag?.busy && drag.held ? 'Downloading…' : ...)`.

### IN-02: An action menu opened during the load survives a cancel (reproduced)

**File:** `frontend/src/App.svelte:448`

**Issue:** Hold, ⌘K, drag out, cancel. The panel returns with the menu open and focus in its filter. The spec wants focus in the search box.

**Fix:** in the `drag:started` handler, `if (menuOpen) closeMenu();`.

### IN-03: A right press while the left button is held releases the lock (reproduced)

**File:** `frontend/src/App.svelte:1232-1233`

**Issue:** `arm` calls `letGo()` for any button. With the left button still held on a loading tile, right-click, Esc, ↵ copies, although Go still counts the press and will start the drag.

**Fix:** first line of `arm`: `if (e.button !== 0 && e.buttons & 1) return;`.

### IN-04: After an early release, keys that change neither text nor selection do not silence the drag (from reading)

**File:** `frontend/src/App.svelte:593`

**Issue:** ⌘K, ⌘Y, ⌘I or ← on the first tile leave `Downloading…`, and `Ready. Drag it again.` follows. Spec decision 5 says "any key". Other transient statuses behave the same way.

**Fix:** accept, and correct the spec wording.

### IN-05: Small gaps in tests and README (mutation run; reading)

**File:** `frontend/src/App.svelte:1169`, `README.md:68`

**Issue:** Deleting `drag = null; // before the crop's own delay` leaves both drag scripts passing. Without it, a crop after an early release keeps the old spinner for 300 ms. The README **Downloads** line also omits that the file-name setting covers dragged files.

**Fix:** in the crop row of `24-drag-progress.js`, hold `CopySquare` and check for no overlay at once. README: "whether downloaded and dragged files keep their original names".

---

_Reviewer: Claude (gsd-code-reviewer)_
_Depth: deep_

---

**After the review (2026-12-30):** 1, 2, 3 and the README phrase fixed, 4 corrected in the UI-SPEC. The crop assertion of item 5 was not added: without that line an old spinner stays 300 ms longer.
