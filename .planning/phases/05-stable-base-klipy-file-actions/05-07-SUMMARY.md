---
phase: 05-stable-base-klipy-file-actions
plan: 07
status: waiting-for-user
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

## Task 2: native session

Waiting for the user.
