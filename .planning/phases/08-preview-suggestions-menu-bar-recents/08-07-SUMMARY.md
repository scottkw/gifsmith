---
phase: 08-preview-suggestions-menu-bar-recents
plan: 07
subsystem: testing
tags: [regression, native-session, menu-bar]
provides:
  - "Full checks; the open native checks, by name"
affects: [09]
requirements-completed: [PREV-01, PREV-02, PREV-03, SRCH-10, SRCH-11]
completed: 2026-12-30
---

# 08-07: Full regression and the user's session

**All automatic checks pass on `ecf417d`. None of this phase's native checks has been done.**

## Results

- Automatic checks: all pass, see 06-04-SUMMARY.md.
- Menu bar Recents: the user answered "all good", but the log shows no copy after 12:11, so nothing here is counted as passed. The user then asked to move on.
- Preview, suggestions, Reduce Motion and a Clip in Safari: not run. They are covered in headless Chromium.

## Not done, carried to the Phase 9 checklist

1. Menu bar Recents: rows by provider, a GIPHY and a Klipy copy with "Copied" beside the icon, then ⌘V (MENU-01, MENU-02, KLPY-02).
2. The same without Wi-Fi: the panel opens with the reason (MENU-03).
3. ⌘Y preview in the real app, and with Reduce Motion on (PREV-01, PREV-03).

wailsapp/wails#6154, whether an open submenu follows a change, stays unanswered. The menu is built to be right at the next opening.

MENU-01 to MENU-03 and KLPY-02 are left out of `requirements-completed`.
