---
phase: 06-drag-out
plan: 04
subsystem: testing
tags: [regression, native-session]
provides:
  - "Full checks on ecf417d and the user's drag session"
affects: [09]
requirements-completed: [DRAG-01, DRAG-02, DRAG-03, DRAG-05]
completed: 2026-12-30
---

# 06-04: Full checks and the user's session

**Dragging works in the real app on macOS 27.3.1 for GIPHY GIFs. A Klipy drag, a hidden file name and the "Ready. Drag it again." message were not seen there.**

## Task 1: automatic checks on `ecf417d`

55 of 55 browser scripts, Go tests with the race detector, the server shell test, golangci-lint, tidy, gofmt and 140 frontend tests pass. Bindings are unchanged and the desktop build has no fixture server.

## Task 2: the user's session

Source and details: [SESSION-RESULTS.md](SESSION-RESULTS.md).

- Pass (user and log): TextEdit, TextEdit full screen, Messages, release inside the panel, refusal by Calculator with the search and selection back, clicks and scrolling. The GIF copied before a drag still pasted, and dragged GIFs came first in Recents.
- Changed: "Accessibility off" could not be set, because macOS 27.3 moved the page. The spike's log shows drags with the permission off, through the same AppKit call.
- Not seen: DRAG-04's message. Every download finished before the release.
- Not done: a Klipy drag, a dragged file with "Hide original file names", Finder as a target in this build (the spike did Finder).
- Never possible here: a real Clip, because the key is not approved.

DRAG-04 is left out of `requirements-completed` for the verifier to judge from the browser script `24-drag-progress.js` and the spike's native early release.

## Carried to the Phase 9 checklist

One Klipy drag, with "Hide original file names" on.
