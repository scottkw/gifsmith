---
phase: 05-stable-base-klipy-file-actions
verified: 2026-12-30T15:16:21Z
status: human_needed
score: 4/5 must-haves verified
covered_files: [".claude/CLAUDE.md", ".github/workflows/release.yml", ".planning/phases/05-stable-base-klipy-file-actions/05-01-PLAN.md", ".planning/phases/05-stable-base-klipy-file-actions/05-01-SUMMARY.md", ".planning/phases/05-stable-base-klipy-file-actions/05-02-PLAN.md", ".planning/phases/05-stable-base-klipy-file-actions/05-02-SUMMARY.md", ".planning/phases/05-stable-base-klipy-file-actions/05-03-PLAN.md", ".planning/phases/05-stable-base-klipy-file-actions/05-03-SUMMARY.md", ".planning/phases/05-stable-base-klipy-file-actions/05-04-PLAN.md", ".planning/phases/05-stable-base-klipy-file-actions/05-04-SUMMARY.md", ".planning/phases/05-stable-base-klipy-file-actions/05-05-PLAN.md", ".planning/phases/05-stable-base-klipy-file-actions/05-05-SUMMARY.md", ".planning/phases/05-stable-base-klipy-file-actions/05-06-PLAN.md", ".planning/phases/05-stable-base-klipy-file-actions/05-06-SUMMARY.md", ".planning/phases/05-stable-base-klipy-file-actions/05-07-PLAN.md", ".planning/phases/05-stable-base-klipy-file-actions/05-07-SUMMARY.md", "README.md", "build/darwin/Taskfile.yml", "docs/releasing.md", "frontend/bindings/events/index.ts", "frontend/bindings/gifsmith/internal/provider/models.ts", "frontend/bindings/gifsmith/internal/services/actionservice.ts", "frontend/bindings/gifsmith/internal/services/models.ts", "frontend/bindings/gifsmith/internal/services/settingsservice.ts", "frontend/package.json", "frontend/pnpm-lock.yaml", "frontend/src/App.svelte", "frontend/src/components/ActionMenu.svelte", "frontend/src/components/DetailsPane.svelte", "frontend/src/components/SetupCard.svelte", "frontend/src/components/Tile.svelte", "frontend/src/lib/actions.test.ts", "frontend/src/lib/actions.ts", "frontend/src/lib/api.ts", "frontend/src/lib/errors.test.ts", "frontend/src/lib/errors.ts", "frontend/src/lib/format.test.ts", "frontend/src/lib/format.ts", "frontend/src/lib/grid.ts", "frontend/src/lib/hotkeys.test.ts", "frontend/src/lib/hotkeys.ts", "frontend/src/lib/popover.test.ts", "frontend/src/lib/popover.ts", "frontend/src/lib/prefs.test.ts", "frontend/src/lib/prefs.ts", "frontend/src/main.ts", "frontend/src/settings/DownloadsPane.svelte", "frontend/src/settings/GeneralPane.svelte", "frontend/src/settings/HotkeyRecorder.svelte", "frontend/src/settings/HotkeysPane.svelte", "frontend/src/settings/SettingsApp.svelte", "frontend/src/settings/main.ts", "go.mod", "go.sum", "internal/library/store_test.go", "internal/platform/fake.go", "internal/platform/platform.go", "internal/platform/platform_darwin.go", "internal/platform/platform_darwin.h", "internal/platform/platform_darwin.m", "internal/platform/platform_stub.go", "internal/provider/fakeapi/fakeapi.go", "internal/provider/giphy/giphy_test.go", "internal/provider/httpx/httpx.go", "internal/provider/httpx/httpx_test.go", "internal/provider/klipy/klipy.go", "internal/provider/klipy/klipy_test.go", "internal/provider/provider.go", "internal/provider/provider_test.go", "internal/services/actions.go", "internal/services/actions_test.go", "internal/services/errors.go", "internal/services/gifs.go", "internal/services/hotkeys.go", "internal/services/hotkeys_test.go", "internal/services/settings.go", "internal/services/settings_test.go", "internal/services/updates.go", "internal/services/updates_test.go", "internal/settings/settings.go", "internal/settings/settings_test.go", "internal/shell/shell.go", "internal/staging/staging.go", "internal/staging/staging_test.go", "main.go", "scripts/release-version.sh", "scripts/smoke-browser-loop.sh", "scripts/uat/08-action-menu.js", "scripts/uat/10-download.js", "scripts/uat/12-library.js", "scripts/uat/15-settings-general.js", "scripts/uat/17-hotkeys-open-unbound.js", "scripts/uat/18-backstops.js", "scripts/uat/18-default-actions.js", "scripts/uat/18-grid-size.js", "scripts/uat/19-about.js", "scripts/uat/20-update-fail.js", "scripts/uat/20-update.js", "scripts/uat/21-cancelled-search.js", "scripts/uat/21-klipy-ad.js", "scripts/uat/21-login-item.js", "scripts/uat/21-setup-hotkey.js", "scripts/uat/22-key-save-focus.js", "scripts/uat/22-panel-boot.js", "scripts/verify-release.sh"]
covered_digest: "v4:sha256:f772c5596ef5443cf23a87541b2f275d8e0050c2d3c1c7de03e2917a16b9b2da"
behavior_unverified: 1
overrides_applied: 0
re_verification:
  previous_status: human_needed
  previous_score: 2/5
  gaps_closed: []
  gaps_remaining: []
  regressions: []
behavior_unverified_items:
  - truth: "On Wails v3.2.0 the v1.0 native checks pass on the current code (criterion 1)"
    test: "On a build of cacb871, repeat checklist steps 3-7 and 9"
    expected: "Each behaves as it did in the 2026-12-30 session"
    why_human: "1d02891 and cacb871 changed the native show, focus, hide and click-away calls after the user checked them; no test exercises them"
human_verification:
  - test: "Install the current build (wails3 task darwin:install:dev), click the menu bar icon, open Settings, close it."
    expected: "One \"Open Gifsmith\" with your shortcut, Settings... and Quit; Settings opens and takes clicks; closing returns to your app."
    why_human: "Native windows and tray; the browser build stubs them."
  - test: "In a Notes note press your shortcut, type \"cat\", press Esc twice. Open again and click the note."
    expected: "Typing goes into the panel with Notes still in the menu bar; first Esc clears, second hides; the click hides the panel."
    why_human: "Show, focus, hide and click-away changed after your session."
  - test: "With an app in full screen, press your shortcut."
    expected: "The panel shows over it."
    why_human: "Native window behavior."
  - test: "In Notes press your shortcut, then Cmd+Return on a GIF."
    expected: "The panel closes and the GIF appears without Cmd+V."
    why_human: "Paste now hides the panel through the changed call."
---

# Phase 5: Stable Base & Klipy File Actions Verification Report

**Phase Goal:** Gifsmith runs on Wails v3.2.0 with everything from v1.0 still working, the three known bugs are gone, and Klipy GIFs can be used as files just like GIPHY ones.
**Verified:** 2026-12-30T15:16:21Z (code at `cacb871`)
**Status:** human_needed
**Re-verification:** Yes, after the user's native session (the previous report had no code gaps)

No code gap was found. One criterion needs a short native re-check: the panel code changed after the user checked it.

## Goal Achievement

### Observable Truths

| # | Truth (ROADMAP success criterion) | Status | Evidence |
|---|---|---|---|
| 1 | v1.0 native checks pass on Wails v3.2.0 | PRESENT_BEHAVIOR_UNVERIFIED | The user passed checklist 3-10 and 15 (05-07-SUMMARY). Steps 3-10 ran before `1d02891` (committed 08:52; the 08:58 build in `bin/install-dev.log` is the first recorded launch after it), which routes every Show, Focus, FocusWebView, SetPosition, Hide and IsVisible call through `onMain`. `cacb871` then replaced click-away hide. The record shows no panel, click-away or paste check on a build with these. |
| 2 | No cancelled-search error on tab switch or typing | VERIFIED | `gifs.go` and `main.ts` unchanged since the previous report; `TestSearchCancelledIsNotAnError` run here: pass. The `App.svelte` changes do not touch cancellation. The 20-in-a-row count is from `07d025c` and was not repeated. |
| 3 | Login checkbox follows System Settings; setup card shows the rebound Open hotkey | VERIFIED | User, steps 17-19: with Settings open, switching Gifsmith on ticked the box; after switching off and reopening, the box was unticked. Named login-item and `ApplyStartup` tests run here: pass. Setup card half unchanged (`21-setup-hotkey.js`). Note below on the "off" direction. |
| 4 | Klipy GIFs copy, paste, square-crop, download like GIPHY; no "unavailable" text; same cleanup | VERIFIED | User, steps 11-14, with real Klipy GIFs (copy, paste twice, square on a wide GIF, download and show in Finder). `TestKlipyItemsRunEveryAction` and `TestPastedFileStaysUntilCopyLaunchOrQuit` run here: pass. `actions.go` unchanged since. |
| 5 | Klipy ads show "Ad" and keep their position | VERIFIED | `klipy.go`, `Tile.svelte`, `DetailsPane.svelte`, `format.ts` unchanged since the previous report; Klipy package and 106 frontend tests pass. Fixtures only. |

**Score:** 4/5 truths verified (1 present, behavior-unverified)

**Criterion 3, "off" direction:** macOS quits Gifsmith 3 to 5 seconds after its login item is switched off, so "updates the checkbox while open" can only be seen for that long. The summary does not record the box unticking in that window. It is counted as verified because the same poll was seen live in the "on" direction, `21-login-item.js` covers both, and the reopened app shows it unticked.

### Changes Since the Previous Report

| Change | Check | Result |
|---|---|---|
| `shell.go` `onMain` / `visible` (`1d02891`) | Read with Wails 3.2.0 source. `InvokeSync` runs inline when already on the main thread, so the nested window calls do not deadlock. `cleanup()` cancels the app context before it destroys windows on the main thread, so the check inside the closure cannot be overtaken. No `onMain` call happens before `app.Run`. | Sound by reading; no test |
| `shell.go` click-away (`cacb871`) | Wails' `HideOnFocusLost` is only `OnWindowEvent(WindowLostFocus, Hide)` (`webview_window.go:465`); no darwin code reads the option. The replacement is the same listener with `onMain`. | Equivalent by reading; not run natively |
| `App.svelte` focus after the setup card goes; Clips reset moved before the provider read (`5d65b67`) | Read; `22-key-save-focus.js` asserts both | OK |
| `App.svelte` Cmd+R without a toast (`3abb05e`) | Calls `showDownload`; Go returns `nothing_to_show` when there is none, and it is ignored. User saw it pass (step 14). | OK |
| `ActionMenu.svelte` pointer highlight (`1d36dd6`, `792fbe6`) | Read; `08-action-menu.js` sends the same-place mouse moves (simulated, Chromium does not produce them). The separator case is newer than the user's session. | OK |
| `grid.ts` comment, UAT scripts 08, 10, 22 | Read | OK |

The crash that `1d02891` fixes is recorded as reproduced 10 of 10 before and 0 of 10 after. No script or test for it is in the repo, so that count could not be checked.

### Required Artifacts and Key Links

All still VERIFIED and WIRED: two tray items (`shell.go`), cancel fix (`gifs.go`, `main.ts`), login item status (`platform_darwin.m` to `SettingsApp.svelte`), no provider exception in actions, `Gif.Ad` to tile and Details, `SetOpenAccelerator` from `main.go`, `App.svelte` to `SetupCard`.

### Behavioral Spot-Checks

| Check | Result |
|---|---|
| `go test` on shell, services, platform, provider/..., staging, library, settings | PASS |
| Named tests: cancel, Klipy actions, paste cleanup, login item, ApplyStartup | PASS |
| `pnpm --dir frontend run test` | PASS, 106/106 |

Browser UAT and the race suite were not run here. 05-07-SUMMARY records them passing on `e3c9dc2`; the run on `cacb871` was still in progress and is not counted as evidence. No probes are declared.

### Requirements Coverage

| Requirement | Status |
|---|---|
| RELS-08 | NEEDS HUMAN (the re-check below) |
| FIXS-01, FIXS-02, FIXS-03 | SATISFIED |
| KLPY-01 | SATISFIED |
| KLPY-03 | SATISFIED (on fixtures) |

No orphaned requirement. KLPY-02 belongs to Phase 8.

### Anti-Patterns and Notes

No TBD, FIXME or XXX in the changed files.

| Note | Severity |
|---|---|
| Not tried: the minus button in Login Items. Not part of criterion 3 ("turning on or off"). If the saved preference is on, `ApplyStartup` registers a removed item again at the next launch, assuming macOS reports it as not registered (unverified). | Info |
| Not tried: a real login after a restart. The v1.0 check was "appears in Login Items; uncheck removes" (`04-HANDSON-CHECKLIST.md` item 4), so this does not keep criterion 1 open. | Info |
| Unticking the box removing the item from Login Items is not recorded for this session. That code is unchanged by the phase. | Info |

The previous report's human items for copy, paste, Klipy and login are closed by the session.

### Human Verification Required

About two minutes on a build of `cacb871`.

| # | Test | Expected |
|---|---|---|
| 1 | Install (`wails3 task darwin:install:dev`), click the menu bar icon, open Settings, close it. | One "Open Gifsmith" with your shortcut, Settings... and Quit; Settings works; closing returns to your app. |
| 2 | In a Notes note press your shortcut, type "cat", press Esc twice. Open again and click the note. | Typing goes into the panel with Notes still in the menu bar; first Esc clears, second hides; the click hides the panel. |
| 3 | With an app in full screen, press your shortcut. | The panel shows over it. |
| 4 | In Notes press your shortcut, then Cmd+Return on a GIF. | The GIF appears without Cmd+V. |

To accept criterion 1 without the re-check, the user can add this to the frontmatter:

```yaml
overrides:
  - must_have: "On Wails v3.2.0 the v1.0 native checks pass on the current code (criterion 1)"
    reason: "Passed before the main-thread change; the change is accepted on code reading"
    accepted_by: "{name}"
    accepted_at: "{ISO timestamp}"
```

### Gaps Summary

No gaps. The phase is complete when the four checks pass. A failed one goes to `/gsd-plan-phase 5 --gaps`.

---

_Verified: 2026-12-30T15:16:21Z_
_Verifier: Claude (gsd-verifier)_
