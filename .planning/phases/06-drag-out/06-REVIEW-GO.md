---
phase: 06-drag-out
reviewed: 2026-12-30T00:00:00Z
depth: deep
files_reviewed: 17
files_reviewed_list:
  - .github/workflows/ci.yml
  - internal/platform/fake.go
  - internal/platform/platform.go
  - internal/platform/platform_darwin.go
  - internal/platform/platform_darwin.h
  - internal/platform/platform_darwin.m
  - internal/platform/platform_darwin_test.go
  - internal/platform/platform_stub.go
  - internal/services/actions.go
  - internal/services/actions_test.go
  - internal/services/drag_test.go
  - internal/services/errors.go
  - internal/shell/drag_test.go
  - internal/shell/shell.go
  - internal/staging/staging.go
  - internal/staging/staging_test.go
  - main.go
findings:
  critical: 0
  warning: 2
  info: 3
  total: 5
  necessity: 0
status: issues_found
---

# Phase 6: Code Review Report (Go and Objective-C)

## Summary

No blockers. No deadlock, stuck `dragging` flag, path taken from the webview, or title/path/key in a log was found. Page code was not reviewed. The native drag was not run.

Checks run: `go test` for staging, services, platform and shell; the server-tag shell test; `go vet ./internal/...`; `go test -race` for `Keep|Drag`, 10 times. All pass. Mutations were made in a scratchpad copy only.

## Narrative Findings (AI reviewer)

## Warnings

### WR-01: Quit can free the panel before the drag retains it (from reading)

**File:** `internal/platform/platform_darwin.m:375` (pointer read at `internal/shell/shell.go:374`)

**Issue:** `Shell.Drag` reads the window pointer on the main thread. `gsDragStart` then decodes the first frame and sends `retain` off the main thread, with none of the `onMain` quit check. A quit in that gap closes the panel (`releasedWhenClosed`), so `retain` hits a freed object. The gap is narrow.

**Fix:** retain inside the main-thread block, after a pointer-only check:

```objc
onMain(^{ @autoreleasepool {
    if ([NSApp.windows indexOfObjectIdenticalTo:(id)nsWindow] == NSNotFound) { code = gsDragHidden; return; }
    src->panel = [(NSWindow *)nsWindow retain];
    ...
```

### WR-02: No test fails if the panel is never brought back (proven)

**File:** `internal/shell/drag_test.go:145-162`, covering `internal/shell/shell.go:385-388`

**Issue:** The fake never orders the panel out, so "panel hidden = false" holds without any `Show`. Deleting `s.panel.Show()` from `Shell.Drag` leaves the test passing. So does deleting both `Focus()` and `time.Sleep(lateFocusLoss)`.

**Fix:** imitate the native order-out in `DuringDrag`, after the existing check: `s.panel.Hide()`. The cancelled and lost rows then need `Show`. `Focus` and the sleep stay uncovered; leave them to the native checks.

## Info

### IN-01: Ordering out in `willBeginAtPoint` is not in the proven sequence (from reading)

**File:** `internal/platform/platform_darwin.m:312-315`

**Issue:** The spike ordered the panel out only from `movedToPoint`. The new call runs when the pointer is already outside as the session begins, after a held slow download. The spike never ran that case (spike step 5, held: "Not run").

**Fix:** add it to the 06-04 native checks. If it fails, drop `[self leaveAt:p]` from `willBeginAtPoint`; the first move then handles it.

### IN-02: A slow accepted drop is reported as a failed start (from reading)

**File:** `internal/platform/platform_darwin.m:391-404`, `internal/platform/platform_darwin.go:236`

**Issue:** If a target takes over 10 s after release, the drag is given up: the panel returns over the target, the user sees "Couldn't start the drag", and nothing goes to Recents, although the drop may succeed.

**Fix:** after `began`, return a separate silent result (treat like cancelled) instead of `gsDragFailed`, or accept and note the limit.

### IN-03: Dead waiters repeat a failed download before the live one (from reading)

**File:** `internal/staging/staging.go:65-79`

**Issue:** `Keep`'s mutex ignores who is still waiting. On a stalled link, each earlier released drag of the same GIF runs its own 45 s attempt before the held one gets its turn.

**Fix:** accept for now; add a `shortcut:` comment.

---

_Reviewer: Claude (gsd-code-reviewer)_
_Depth: deep_

---

**After the review (2026-12-30):** WR-01 and WR-02 fixed. The three info items are accepted: the held download is step 4 of the user session in 06-04, a target that needs over 10 s to take a drop is reported as failed, and a stalled download can be retried by each waiting press.
