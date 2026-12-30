---
phase: 05-stable-base-klipy-file-actions
plan: 07
status: complete
requirements-completed: [RELS-08, FIXS-02, KLPY-01]
---

# Plan 05-07: Regression and native session

## Task 1: full regression on `7ab3b01` (2026-12-29)

- Go: vet clean, all 14 test packages pass with -race, golangci-lint 0 issues, gofmt and go mod tidy clean
- Frontend: 106 of 106 unit tests, svelte-check 0 errors
- Bindings regenerated with wails3 3.2.0: no difference
- Smoke loop: SMOKE OK
- Browser UAT, split over 4 checkouts running at once, all on the first run:

- PASS 01-tracer
- PASS 02-grid
- PASS 02-keyboard
- PASS 03-states
- PASS 05-setup
- PASS 05-tabs
- PASS 06-backstops
- PASS 06-clips
- PASS 06-clips-denied
- PASS 07-text-actions
- PASS 08-action-menu
- PASS 10-download
- PASS 11-square
- PASS 12-library
- PASS 12-library-unreadable
- PASS 13-chips
- PASS 13-details
- PASS 14-backstops
- PASS 15-settings-general
- PASS 15-settings-startup-fail
- PASS 15-settings-unreadable
- PASS 16-settings-keys
- PASS 16-settings-search
- PASS 17-hotkeys
- PASS 17-hotkeys-fail
- PASS 17-hotkeys-open-unbound
- PASS 17-polish
- PASS 18-backstops
- PASS 18-default-actions
- PASS 18-downloads
- PASS 18-grid-size
- PASS 19-about
- PASS 20-update
- PASS 20-update-current
- PASS 20-update-fail
- PASS 21-cancelled-search
- PASS 21-klipy-ad
- PASS 21-login-item
- PASS 21-setup-hotkey
- PASS 22-panel-boot
- PASS smoke

## Task 2: native session (user, 2026-12-30, macOS 27.3.1, signed dev build)

| Checklist | Result |
|---|---|
| 1-2 install | Pass. Signing needed the certificate's fingerprint: the keychain holds two with the same name (see 09-FINDINGS) |
| 3-10 v1.0 checks | Pass. Accessibility was not asked for: the earlier grant still counts; paste worked |
| 11-12 Klipy copy, paste | Pass. Notes shows every GIF still, also GIPHY ones; TextEdit animates them, so movement was checked there |
| 13 Klipy square | Pass on a wide GIF |
| 14 download, show in Finder | Pass after a fix: Cmd+R did nothing once the message was gone |
| 15-20 open at login | Pass after a fix, see below |

**Open at login, as seen:**
- Gifsmith registers and shows as on in System Settings.
- Switched off there, macOS also quits Gifsmith, 3 to 5 seconds later, even if it is switched on again meanwhile.
- The next launch leaves it off (log: "autostart: switched off in System Settings, left alone"). This answers A1 and the ApplyStartup question.
- Ticking the box then unticks it with the "macOS has this switched off" message; switching it on in System Settings ticks the box.

**Not checked:** the - button in Login Items, and a real login after a restart.

## Bugs found in the session and fixed at once

The plan sends failures to gap closure; these were small and were fixed on the branch instead.

| Commit | Bug |
|---|---|
| 1d36dd6 | Arrow keys in the action menu jumped back to the top when the list scrolled |
| 3abb05e | Cmd+R showed the download only while its message was up |
| 5d65b67 | After saving a GIPHY key the search box lost focus and Clips could empty (found by the regression) |
| 1d02891 | Crash when macOS quit Gifsmith while a window was opening. Reproduced 10 of 10 before, 0 of 10 after |

## Final regression on `e3c9dc2` (2026-12-30)

- 41 browser UAT scripts and the smoke loop pass
- Go tests with -race, vet with the server tag, golangci-lint, go mod tidy, frontend tests and svelte-check pass
- After `cacb871` (two small review fixes): the same set again; 02-keyboard failed once because the test compared the page too early, fixed in b79f41c and passed on four checkouts
- Native re-check by the user on the build of `8706335`, because the crash fix changed the panel calls: Settings opens and closes, typing, Esc twice, click-away, Cmd+Return paste, over a full-screen app: all good
- Log check: no API key in `bin/install-dev.log`; no build artifact left modified
