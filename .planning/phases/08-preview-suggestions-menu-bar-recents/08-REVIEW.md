---
phase: 08-preview-suggestions-menu-bar-recents
reviewed: 2026-12-30T05:52:39Z
depth: standard
files_reviewed: 33
files_reviewed_list:
  - frontend/src/App.svelte
  - frontend/src/components/Footer.svelte
  - frontend/src/components/LibraryGrid.svelte
  - frontend/src/components/Preview.svelte
  - frontend/src/components/RecentSearches.svelte
  - frontend/src/components/ResultGrid.svelte
  - frontend/src/components/Tile.svelte
  - frontend/src/lib/actions.test.ts
  - frontend/src/lib/actions.ts
  - frontend/src/lib/firstFrame.ts
  - frontend/src/lib/grid.test.ts
  - frontend/src/lib/grid.ts
  - frontend/src/lib/menuError.test.ts
  - frontend/src/lib/menuError.ts
  - frontend/src/lib/preview.test.ts
  - frontend/src/lib/preview.ts
  - frontend/src/lib/searches.test.ts
  - frontend/src/lib/searches.ts
  - internal/library/store.go
  - internal/library/store_test.go
  - internal/provider/fakeapi/fakeapi.go
  - internal/services/actions.go
  - internal/services/menu.go
  - internal/services/menu_test.go
  - internal/services/recentcopy.go
  - internal/services/recentcopy_test.go
  - internal/shell/recents.go
  - internal/shell/recents_test.go
  - internal/shell/shell.go
  - main.go
  - scripts/uat/23-menu-error.js
  - scripts/uat/23-preview-media.js
  - scripts/uat/23-suggestions.js
findings:
  critical: 1
  warning: 2
  info: 5
  total: 8
  necessity: 0
status: fixed
---

# Phase 8: Code Review Report

**Reviewed:** 2026-12-30T05:52:39Z
**Depth:** standard
**Files Reviewed:** 33 (some UAT scripts in part; see "Not checked")
**Status:** issues_found

## Summary

Reviewed `git diff gsd/phase-07-giphy-compliance-request-budget...HEAD` without `.planning`, at 203c55c. One commit landed during the review (d91ff14, one line in `scripts/uat/14-backstops.js`); it is not covered.

One blocker: while a menu copy is downloading, anything asked from the panel is dropped without a word, and the older menu GIF then lands on the clipboard. Two warnings: a download to disk makes a menu copy fail, and a failed menu copy can spend a GIPHY request on a tab nobody sees.

The areas named for close attention:

- **Clipboard:** the number-then-compare design holds while the menu copy is in its lookup or queued behind another click. It does not hold while the menu copy owns `busy` (CR-01), or while anything else owns it (WR-01). The "left Recents" message is judged in IN-01.
- **Threads:** no deadlock found. The main thread never takes `trayText.mu`, `s.mu` or the copier's two mutexes, and `r.mu` is not held across a hop. `SetRecents` starts only from `ApplicationStarted`. `Store.Changed` never blocks. The one quit-time effect is IN-02.
- **Failed menu copy:** the suspected refetch is confirmed (WR-02). The failed entry stays selected when that answer lands: `setResults` leaves the selection alone on a library tab (`App.svelte:789`).
- **App.svelte:** no path found that leaves `view` set so that a layer reopens by itself, and no chip path that leaves a chip selected over changed matches. Keys over a placeholder match the UI-SPEC. The only needless GIPHY request found is WR-02.
- **Preview.svelte:** no state loop. Elements are emptied when they leave the page. Playback after a real native panel hide depends on WKWebView firing `visibilitychange`, which nobody has checked.
- **Privacy:** no new log line carries a title, search text, ID, URL or key. `panel:copy-error` carries an ID and fixed kinds, to the webview only.

## Critical Issues

### CR-01: While a menu copy downloads, a panel copy or paste is silently dropped and the older GIF wins

**Status:** Fixed in f4b7f17 (with WR-01, IN-03). Not the sketched `claim`: one mutex (`internal/services/turn.go`) holds who has or waits for the turn, the request numbers and the running click's stop, so no gap between reading and cancelling. Download, Show in Finder, the Open actions and the Accessibility button wait for a menu copy; a second panel action is still refused. `TestRecentCopyEveryOrderOfEvents` covers the orders.

**File:** `internal/services/actions.go:192-201` (`copyLatest`), `internal/services/actions.go:107-112` (the panel methods), `frontend/src/App.svelte:1170-1174`
**Issue:** `copyLatest` holds `busy` for the whole download (up to 45 s). The six panel clipboard methods use `TryLock`, return `ErrBusy`, and never raise `latest`. The page ignores `busy` without a message. The menu copy therefore stays "latest", writes its GIF and says `Copied`. The user's last request is not on the clipboard, and nothing says so. ⌘S and ⌘O pressed in that window also do nothing.

This breaks the plan's rule ("The last thing the user asked for is on the clipboard", 08-05-PLAN) and the UI-SPEC's "Overtaken" row. 08-05-SUMMARY says "the panel says another copy is running"; it does not (`if (kind === 'busy') setStatus('')`). Before Phase 8 the page's `copying` flag made `busy` all but unreachable, so the silent branch did no harm.

**Trigger:** click a large Clip in the menu bar Recents. While it shows `Copying…`, open the panel with the hotkey, select GIF A and press ↵. The footer flashes `Copying…` and goes blank. The menu bar then shows `Copied`, and ⌘V pastes the Clip, not A. With ⌘↵, nothing is pasted. `TestRecentCopyPanelRefusedWhileMenuDownloads` asserts exactly this on the Go side.
**Fix:** A panel clipboard request ends a running menu copy and waits for it, instead of being refused. Count the request before cancelling, so the copier reads it as overtaken and not as a failure:
```go
// in ActionService
menu atomic.Pointer[context.CancelFunc] // set by copyLatest while it holds busy

// claim takes busy for a panel clipboard request: a menu copy is no reason to refuse one.
func (a *ActionService) claim() bool {
	if a.busy.TryLock() {
		a.latest.Add(1)
		return true
	}
	stop := a.menu.Load()
	if stop == nil {
		return false
	}
	a.latest.Add(1)
	(*stop)()
	a.busy.Lock()
	return true
}
```
Use `claim` in the six methods in place of `TryLock` and `latest.Add(1)`. `copyLatest` stores its context's cancel function after it has `busy` and clears it before unlocking. Download, ShowDownload and the two Open methods should wait for a menu copy without cancelling it. Change the test to expect the panel's GIF on the clipboard.

## Warnings

### WR-01: A download to disk (or any action still running) makes a menu copy fail as "Another copy is still running"

**Status:** Fixed in f4b7f17. A click waits for a running panel action or download. After a paste with a click waiting, one more 80 ms passes before the turn is given back, so neither the menu's write nor its error panel follows ⌘V at once.

**File:** `internal/services/actions.go:193-195`
**Issue:** `copyLatest` uses `TryLock`. A ⌘S download writes neither the clipboard nor staging, yet it fails the menu copy. The panel then opens over the user's app, replaces `Downloading…` with "Another copy is still running", and the clicked GIF is never copied. The same path fails a click made while an earlier panel copy or paste is still downloading, although the click is the newer request. In the paste case `sh.Show()` also replaces the remembered paste target (`Shell.show` sets `prev`) while that paste is in flight, and the paste then hides the panel with the message on it.
**Trigger:** press ⌘S on a large Clip, then click a menu bar Recent before the toast appears. 08-05-SUMMARY lists this as a limit.
**Fix:** Wait instead of refusing. The comparison after the lock already decides who wins:
```go
a.busy.Lock() // a running action finishes first; a later request still overtakes this one
defer a.busy.Unlock()
if a.latest.Load() != n {
	return errOvertaken
}
```
A newer click cancels the context and raises `latest`, so a waiter that wakes late writes nothing. `ErrBusy` then no longer reaches the menu; update `TestRecentCopyPanelBegunBeforeTheClick`. Do this together with CR-01.

### WR-02: A failed menu copy can fetch a provider page nobody sees

**Status:** Fixed in 5c7c21d, both halves. `ShowOn("recents")`, and the page's `reshow()` condition: without it `23-menu-error.js` sees the Favorites lookup made.

**File:** `main.go:165-168`, `frontend/src/App.svelte:457`
**Issue:** `Fail` calls `sh.Show()`, which emits `panel:show` with `""`. The handler runs `show(active)` when the current provider tab is stale or its GIPHY or Clips answer is over 10 minutes old. `panel:copy-error` then switches to Recents and does not cancel the request. This is the hotkey problem that 07 WR-01 fixed by naming the tab in `panel:show`.
**Trigger:** leave the panel on a GIPHY tab, hide it for 11 minutes, click a Recent whose lookup fails (offline, or a removed GIF). One of the 100 hourly requests goes to trending. A stale Klipy tab (settings changed) spends a Klipy request the same way.
**Fix:**
```go
// internal/shell
// ShowOn shows the panel when the caller's next event switches to a library tab.
func (s *Shell) ShowOn(tab string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.show(tab)
}
// main.go, in Fail
sh.ShowOn("recents")
```
Unproven, same handler: with the panel last on Favorites, `reshow()` can start lookups for Favorites entries if the library read returns before `panel:copy-error` arrives. `if (libTab && (!e.data || e.data === libTab)) reshow();` closes it.

## Info

### IN-01: An entry that left Recents is reported as "GIF details incomplete" and another GIF is selected

**Status:** Fixed in 94968c7. Kind `not_in_recents`, "No longer in Recents. Pick another.". Nothing is selected, so ↵ does nothing until an arrow or a click picks an entry. 08-UI-SPEC section 3 has no row for this text yet.

**File:** `internal/services/recentcopy.go:83-85`, `frontend/src/App.svelte:730`
**Issue:** The message names the wrong cause. The page cannot find the key, selects the first recent, and ↵ (which the UI-SPEC calls the retry) copies that unrelated GIF. It takes a removal between the menu's relabel and the click, or during the wait behind another click, so it is rare.
**Fix:** Return a kind of its own (for example `not_in_recents`) with "No longer in Recents. Pick another.".

### IN-02: Quitting while a menu copy runs reports a failure and shows the panel

**Status:** Fixed in 1981077. At quit nothing is reported and no text is set (not even "": the setter waits for the main thread).

**File:** `internal/services/recentcopy.go:65-79`
**Issue:** `cleanup` cancels `app.Context()` first. The lookup or download then fails, no later request has been counted, so `Fail` runs and calls `sh.Show()` during shutdown. A cancelled lookup is reported as `invalid_item`. Whether anything shows on screen before the process ends is unproven.
**Fix:** After the overtaken case, add `case ctx.Err() != nil: c.Status("", 0)`. A newer click is already handled by the first case, so this one only means quit.

### IN-03: After a panel copy overtakes a click, `Copying…` stays until the old lookup returns

**Status:** Fixed in f4b7f17. A panel copy or paste cancels the click and takes `Copying…` down when it is asked.

**File:** `internal/services/recentcopy.go:61-66`
**Issue:** The UI-SPEC says the text is removed at once. Panel actions raise `latest` but do not cancel the click's context, so on a slow network the text stays beside the icon for as long as the lookup takes.
**Fix:** The cancel function from CR-01, set at the click rather than in `copyLatest` and called by `claim`, covers this too.

### IN-04: Menu names keep bidirectional control characters

**Status:** Fixed in a0e2705.

**File:** `internal/services/menu.go:58-72`
**Issue:** `unicode.IsControl` covers category Cc only. A Klipy or Finer Gifs title, or a saved search, with U+202E reorders the rest of the row, including the time and `· Ad`.
**Fix:** Also map `unicode.Is(unicode.Bidi_Control, r)` to a space.

### IN-05: The late-answer case after a failed menu copy is waited around, not tested

**Status:** Fixed in 6d4303d (the held answer) and 5c7c21d (`data: "recents"`, aged pages, request counts).

**File:** `scripts/uat/23-menu-error.js:163-167`
**Issue:** The script waits for the provider's answer before it sends the failure, with a comment that an answer landing on a library tab resets its selection. cf4833a fixed that, so the comment is wrong. No step holds a provider answer across `panel:copy-error`, and none counts requests for it, so WR-02 passes. The script also sends `panel:show` with `data: null`, whatever Go sends.
**Fix:** With the WR-02 fix, send `data: "recents"`, age the GIPHY page with `uat.skew`, send both events, and assert no Search or Trending call. Drop the comment.

## Checks run and limits

Run here: `go test -race -count=1` on `internal/services`, `internal/shell` and `internal/library` (all pass), and `node --test src/lib/*.test.ts` (139 pass). Event order was read in Wails 3.2.0 (`Emit` reaches `ExecJS` through `InvokeSync`). No source file was changed, nothing was committed, and no server, browser or app was started.

Not checked: browser UAT and the smoke loop (in use), the native app, the real menu and pasteboard, WKWebView video playback and release, a real panel hide, whether rows repaint while the submenu is open, real vendors, `svelte-check`, `golangci-lint`. `23-preview.js`, `23-preview-library.js` and the edits to the older UAT scripts were not read in full; `23-preview-media.js` and `23-suggestions.js` were read in part. Tests that cannot fail were looked for mainly in the Go tests, the frontend unit tests and those UAT parts; none was found. The generated bindings were not read.

---

_Reviewed: 2026-12-30T05:52:39Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
