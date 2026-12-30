---
phase: 05-stable-base-klipy-file-actions
reviewed: 2026-12-30T03:03:21Z
depth: standard
files_reviewed: 75
files_reviewed_list:
  - .claude/CLAUDE.md
  - .github/workflows/release.yml
  - README.md
  - build/darwin/Taskfile.yml
  - docs/releasing.md
  - frontend/bindings/events/index.ts
  - frontend/bindings/gifsmith/internal/provider/models.ts
  - frontend/bindings/gifsmith/internal/services/models.ts
  - frontend/bindings/gifsmith/internal/services/settingsservice.ts
  - frontend/package.json
  - frontend/src/App.svelte
  - frontend/src/components/DetailsPane.svelte
  - frontend/src/components/SetupCard.svelte
  - frontend/src/components/Tile.svelte
  - frontend/src/lib/actions.test.ts
  - frontend/src/lib/actions.ts
  - frontend/src/lib/api.ts
  - frontend/src/lib/errors.test.ts
  - frontend/src/lib/errors.ts
  - frontend/src/lib/format.test.ts
  - frontend/src/lib/format.ts
  - frontend/src/lib/hotkeys.test.ts
  - frontend/src/lib/hotkeys.ts
  - frontend/src/lib/prefs.test.ts
  - frontend/src/lib/prefs.ts
  - frontend/src/main.ts
  - frontend/src/settings/DownloadsPane.svelte
  - frontend/src/settings/GeneralPane.svelte
  - frontend/src/settings/HotkeyRecorder.svelte
  - frontend/src/settings/HotkeysPane.svelte
  - frontend/src/settings/SettingsApp.svelte
  - frontend/src/settings/main.ts
  - go.mod
  - internal/library/store_test.go
  - internal/platform/fake.go
  - internal/platform/platform.go
  - internal/platform/platform_darwin.go
  - internal/platform/platform_darwin.h
  - internal/platform/platform_darwin.m
  - internal/platform/platform_stub.go
  - internal/provider/fakeapi/fakeapi.go
  - internal/provider/httpx/httpx.go
  - internal/provider/httpx/httpx_test.go
  - internal/provider/klipy/klipy.go
  - internal/provider/klipy/klipy_test.go
  - internal/provider/provider.go
  - internal/services/actions.go
  - internal/services/actions_test.go
  - internal/services/errors.go
  - internal/services/gifs.go
  - internal/services/settings.go
  - internal/services/settings_test.go
  - internal/services/updates.go
  - internal/services/updates_test.go
  - internal/settings/settings.go
  - internal/settings/settings_test.go
  - internal/shell/shell.go
  - internal/staging/staging.go
  - internal/staging/staging_test.go
  - main.go
  - scripts/release-version.sh
  - scripts/smoke-browser-loop.sh
  - scripts/uat/15-settings-general.js
  - scripts/uat/17-hotkeys-open-unbound.js
  - scripts/uat/18-backstops.js
  - scripts/uat/18-default-actions.js
  - scripts/uat/18-grid-size.js
  - scripts/uat/19-about.js
  - scripts/uat/20-update-fail.js
  - scripts/uat/20-update.js
  - scripts/uat/21-cancelled-search.js
  - scripts/uat/21-klipy-ad.js
  - scripts/uat/21-login-item.js
  - scripts/uat/21-setup-hotkey.js
  - scripts/verify-release.sh
findings:
  critical: 0
  warning: 1
  info: 3
  total: 4
  necessity: 0
status: issues_found
---

# Phase 5: Code Review Report

**Reviewed:** 2026-12-30T03:03:21Z
**Depth:** standard
**Files Reviewed:** 75
**Status:** issues_found

## Summary

Reviewed `git diff 5a7d5c5 e4aee57` without `.planning`, `spikes` and lock files. HEAD has moved past `e4aee57` with planning-only commits.

No crash, security or data-loss defect was found. One user-visible behavior is worth a decision (WR-01), and three smaller items follow.

The areas named for close attention held up:

- **Login status poll, click guard, `settings:changed`:** a read that a click or an event overtakes is dropped. `loginMu` makes a status read started during a change wait for it. No lock cycle: `loginMu` then `emitMu` then `Hotkeys.mu`, and nothing takes them in reverse.
- **Cancelled search:** the Wails 3.2.0 runtime discards the result of a cancelled call, so the empty page cannot reach the UI. `search.Service` caches only on a provider success, so it is never cached as "no results".
- **Klipy cleanup:** every staging path ends in the next sweep, the 30 s paste delete, or `Clear` at launch and quit. A newer copy of the same GIF bumps `gen` and survives the timer.
- **Tray items, `removeStaleParts`, updater tray, release gate and workflow, Objective-C status read:** no defect found. `removeStaleParts` only matches regular files named `.gifsmith-*.part` older than 1 h.
- **Merged branches:** bindings regenerated with wails3 3.2.0 into a scratch directory match the committed ones.

Checks run here: `go test` on services, staging, settings, library, provider and search (`-race` on the first three), `go vet`, `gofmt`, `go mod tidy -diff`, the 102 frontend unit tests, `svelte-check` (0 errors) and `release-version.sh`. All passed.

Not checked: browser UAT and the smoke loop (ports in use), `golangci-lint`, a release or packaged build, and anything native (tray, `SMAppService`, pasteboard, hotkeys).

## Warnings

### WR-01: A pasted Klipy GIF stops being on the clipboard after 30 s

**File:** `internal/services/actions.go:126-128`, `internal/services/actions.go:135-156`, `internal/services/actions.go:633-635`
**Issue:** `Paste` and `PasteSquare` delete the staged Klipy file 30 s after the keystroke, while the clipboard still holds its file URL. Paste a Klipy GIF into one chat, then press ⌘V in another a minute later: nothing usable is pasted. The same steps work with GIPHY, whose file stays until the next copy or quit. The delete predates this phase but was unreachable while Klipy file actions were off. `05-CONTEXT.md` records "Staged file cleanup: unchanged" as decided autonomously, while the user's own words there are that Klipy should operate the same way GIPHY does. The README does not mention the difference.
**Fix:** Ask the user which they want. For parity, remove the two `a.expire(path)` calls (Klipy files then live until the next copy, launch or quit, as after `Copy`). To keep the deletion for Klipy's no-retention terms, say so under "Known limits" in the README.

## Info

### IN-01: Launch still re-registers a login item the user switched off

**File:** `internal/services/settings.go:566-586`
**Issue:** With the pref on and the item switched off in System Settings, `ApplyStartup` calls `Enable()` on every launch. The new `Platform.LoginItemNeedsApproval()` can now tell that case apart but is not used here, and the comment at lines 567-568 still calls it unverified. The checkbox reads unchecked in this state, so the app offers no way to turn the pref off.
**Fix:**
```go
case s.Platform.LoginItemNeedsApproval():
	log.Printf("autostart: switched off in System Settings, left alone")
```

### IN-02: Following the "macOS has this switched off" message leaves the pref off

**File:** `internal/services/settings.go:529-540`
**Issue:** The `login_item_off` path returns before `LaunchAtLogin` is stored. If the pref was false (for example after Reset Settings) and the user then turns the item on in System Settings as the message says, the checkbox ticks from the OS status but the pref stays false. `ApplyStartup` will not restore the item if the registration is later lost.
**Fix:** Store `LaunchAtLogin = true` before returning `errLoginItemOff` (the user asked for it). Do IN-01 at the same time, so launch does not call `Enable()` on an item that is still off.

### IN-03: Four UAT scripts hardcode version 1.0.1 and will fail at the 1.1.0 bump

**File:** `scripts/uat/19-about.js:23`, `scripts/uat/20-update.js:26`, `scripts/uat/20-update-fail.js:18`, `scripts/uat/20-update-fail.js:24`, `scripts/uat/20-update-current.js:24`
**Issue:** The expected strings name `1.0.1`. Phase 9 bumps to 1.1.0, and neither `release-version.sh` nor the bump list in `docs/releasing.md` covers these scripts, so they go stale the same way they did from 1.0.0.
**Fix:** Read the version in each script from the app, for example the `version` field of the settings snapshot or the About pane, or add the scripts to the bump list.

---

_Reviewed: 2026-12-30T03:03:21Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
