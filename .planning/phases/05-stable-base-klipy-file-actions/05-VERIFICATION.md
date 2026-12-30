---
phase: 05-stable-base-klipy-file-actions
verified: 2026-12-30T03:27:20Z
status: human_needed
score: 2/5 must-haves verified
covered_files: [".claude/CLAUDE.md", ".github/workflows/release.yml", ".planning/phases/05-stable-base-klipy-file-actions/05-01-PLAN.md", ".planning/phases/05-stable-base-klipy-file-actions/05-01-SUMMARY.md", ".planning/phases/05-stable-base-klipy-file-actions/05-02-PLAN.md", ".planning/phases/05-stable-base-klipy-file-actions/05-02-SUMMARY.md", ".planning/phases/05-stable-base-klipy-file-actions/05-03-PLAN.md", ".planning/phases/05-stable-base-klipy-file-actions/05-03-SUMMARY.md", ".planning/phases/05-stable-base-klipy-file-actions/05-04-PLAN.md", ".planning/phases/05-stable-base-klipy-file-actions/05-04-SUMMARY.md", ".planning/phases/05-stable-base-klipy-file-actions/05-05-PLAN.md", ".planning/phases/05-stable-base-klipy-file-actions/05-05-SUMMARY.md", ".planning/phases/05-stable-base-klipy-file-actions/05-06-PLAN.md", ".planning/phases/05-stable-base-klipy-file-actions/05-06-SUMMARY.md", ".planning/phases/05-stable-base-klipy-file-actions/05-07-PLAN.md", ".planning/phases/05-stable-base-klipy-file-actions/05-07-SUMMARY.md", "README.md", "build/darwin/Taskfile.yml", "docs/releasing.md", "frontend/bindings/events/index.ts", "frontend/bindings/gifsmith/internal/provider/models.ts", "frontend/bindings/gifsmith/internal/services/actionservice.ts", "frontend/bindings/gifsmith/internal/services/models.ts", "frontend/bindings/gifsmith/internal/services/settingsservice.ts", "frontend/package.json", "frontend/pnpm-lock.yaml", "frontend/src/App.svelte", "frontend/src/components/ActionMenu.svelte", "frontend/src/components/DetailsPane.svelte", "frontend/src/components/SetupCard.svelte", "frontend/src/components/Tile.svelte", "frontend/src/lib/actions.test.ts", "frontend/src/lib/actions.ts", "frontend/src/lib/api.ts", "frontend/src/lib/errors.test.ts", "frontend/src/lib/errors.ts", "frontend/src/lib/format.test.ts", "frontend/src/lib/format.ts", "frontend/src/lib/hotkeys.test.ts", "frontend/src/lib/hotkeys.ts", "frontend/src/lib/popover.test.ts", "frontend/src/lib/popover.ts", "frontend/src/lib/prefs.test.ts", "frontend/src/lib/prefs.ts", "frontend/src/main.ts", "frontend/src/settings/DownloadsPane.svelte", "frontend/src/settings/GeneralPane.svelte", "frontend/src/settings/HotkeyRecorder.svelte", "frontend/src/settings/HotkeysPane.svelte", "frontend/src/settings/SettingsApp.svelte", "frontend/src/settings/main.ts", "go.mod", "go.sum", "internal/library/store_test.go", "internal/platform/fake.go", "internal/platform/platform.go", "internal/platform/platform_darwin.go", "internal/platform/platform_darwin.h", "internal/platform/platform_darwin.m", "internal/platform/platform_stub.go", "internal/provider/fakeapi/fakeapi.go", "internal/provider/giphy/giphy_test.go", "internal/provider/httpx/httpx.go", "internal/provider/httpx/httpx_test.go", "internal/provider/klipy/klipy.go", "internal/provider/klipy/klipy_test.go", "internal/provider/provider.go", "internal/provider/provider_test.go", "internal/services/actions.go", "internal/services/actions_test.go", "internal/services/errors.go", "internal/services/gifs.go", "internal/services/hotkeys.go", "internal/services/hotkeys_test.go", "internal/services/settings.go", "internal/services/settings_test.go", "internal/services/updates.go", "internal/services/updates_test.go", "internal/settings/settings.go", "internal/settings/settings_test.go", "internal/shell/shell.go", "internal/staging/staging.go", "internal/staging/staging_test.go", "main.go", "scripts/release-version.sh", "scripts/smoke-browser-loop.sh", "scripts/uat/12-library.js", "scripts/uat/15-settings-general.js", "scripts/uat/17-hotkeys-open-unbound.js", "scripts/uat/18-backstops.js", "scripts/uat/18-default-actions.js", "scripts/uat/18-grid-size.js", "scripts/uat/19-about.js", "scripts/uat/20-update-fail.js", "scripts/uat/20-update.js", "scripts/uat/21-cancelled-search.js", "scripts/uat/21-klipy-ad.js", "scripts/uat/21-login-item.js", "scripts/uat/21-setup-hotkey.js", "scripts/uat/22-panel-boot.js", "scripts/verify-release.sh"]
covered_digest: "v4:sha256:80b9730be7c2ecda30ceed28371b600b67257ed1bdf50269148cbd7d9ade667d"
behavior_unverified: 3
overrides_applied: 0
behavior_unverified_items:
  - truth: "On Wails v3.2.0 the v1.0 native checks pass again (criterion 1)"
    test: "Checklist steps 3-10, 15 and one restart"
    expected: "Each behaves as in v1.0"
    why_human: "Panel focus, tray, pasteboard, keystroke, hotkey and login item are native; no test exercises them"
  - truth: "The launch-at-login checkbox follows System Settings (criterion 3, native half)"
    test: "Checklist steps 15-20"
    expected: "Box matches the macOS state"
    why_human: "Go and browser tests fake the macOS login item status"
  - truth: "Real Klipy GIFs copy, paste, crop and download as files (criterion 4, native half)"
    test: "Checklist steps 11-14"
    expected: "The file pastes or saves and animates"
    why_human: "Tests use fixtures; no live Klipy key or media host was exercised"
human_verification:
  - test: "Menu bar menu (checklist 3): Click the menu bar icon."
    expected: "Exactly one \"Open Gifsmith\" with your shortcut, then Settings... and Quit."
    why_human: "Needs the real app on a real Mac; tests use platform.Fake and fake providers."
  - test: "Typing with the other app still focused (checklist 4): In a Notes note, press your shortcut and type \"cat\"."
    expected: "The text goes into the panel; the menu bar still says Notes."
    why_human: "Needs the real app on a real Mac; tests use platform.Fake and fake providers."
  - test: "Esc and click-away (checklist 5-6): Press Esc twice; reopen and click the note."
    expected: "First Esc clears, second hides; the click hides the panel; you can type in Notes."
    why_human: "Needs the real app on a real Mac; tests use platform.Fake and fake providers."
  - test: "Over a full-screen app (checklist 7): With an app in full screen, press your shortcut."
    expected: "The panel shows over it."
    why_human: "Needs the real app on a real Mac; tests use platform.Fake and fake providers."
  - test: "Copy (checklist 8): Press Return on a GIPHY GIF, then Cmd+V in Notes."
    expected: "The GIF appears."
    why_human: "Needs the real app on a real Mac; tests use platform.Fake and fake providers."
  - test: "Cmd+Return paste (checklist 9): Press Cmd+Return on a GIF with a note focused."
    expected: "The GIF appears without Cmd+V (note any Accessibility prompt)."
    why_human: "Needs the real app on a real Mac; tests use platform.Fake and fake providers."
  - test: "Hotkey rebind (checklist 10): Record a different Open shortcut, press it, then restore the old one."
    expected: "The panel opens and the menu bar menu shows the new shortcut."
    why_human: "Needs the real app on a real Mac; tests use platform.Fake and fake providers."
  - test: "Real Klipy copy (checklist 11): Press Return on a Klipy GIF, then Cmd+V in Notes."
    expected: "The GIF appears and moves."
    why_human: "Needs the real app on a real Mac; tests use platform.Fake and fake providers."
  - test: "Real Klipy paste, twice (checklist 12): Press Cmd+Return on a Klipy GIF; a minute later press Cmd+V."
    expected: "It pastes at once, and again a minute later."
    why_human: "Needs the real app on a real Mac; tests use platform.Fake and fake providers."
  - test: "Real Klipy square (checklist 13): Cmd+K on a Klipy GIF, Copy Square GIF, Cmd+V."
    expected: "A square GIF appears."
    why_human: "Needs the real app on a real Mac; tests use platform.Fake and fake providers."
  - test: "Real Klipy download (checklist 14): Cmd+S on a Klipy GIF, then Cmd+R."
    expected: "\"Downloaded to ...\" and the file is selected in Finder."
    why_human: "Needs the real app on a real Mac; tests use platform.Fake and fake providers."
  - test: "Login item registers (checklist 15): Tick \"Open Gifsmith at login\"."
    expected: "Gifsmith appears on in System Settings, Login Items."
    why_human: "Needs the real app on a real Mac; tests use platform.Fake and fake providers."
  - test: "Checkbox follows macOS off (checklist 16): With Settings on General, turn Gifsmith off (or remove it) in System Settings."
    expected: "The box unticks within about 2 seconds."
    why_human: "Needs the real app on a real Mac; tests use platform.Fake and fake providers."
  - test: "Tick while macOS has it off (checklist 17): Tick the box again."
    expected: "It stays ticked and System Settings shows it on, or it unticks with the \"macOS has this switched off\" message."
    why_human: "Needs the real app on a real Mac; tests use platform.Fake and fake providers."
  - test: "Checkbox follows macOS on (checklist 18): If step 17 unticked, turn Gifsmith on in System Settings."
    expected: "The box ticks by itself and the message goes away."
    why_human: "Needs the real app on a real Mac; tests use platform.Fake and fake providers."
  - test: "Relaunch after turning it off (checklist 19-20): Turn it off in System Settings, quit Gifsmith, open the test build again."
    expected: "Switched off: stays off in both windows. Removed with the minus button: the code registers it again, so expect it on."
    why_human: "Needs the real app on a real Mac; tests use platform.Fake and fake providers."
  - test: "Opens at a real login: At your next restart, with the box ticked, watch the menu bar."
    expected: "Gifsmith opens by itself."
    why_human: "Needs the real app on a real Mac; tests use platform.Fake and fake providers."
---
# Phase 5: Stable Base & Klipy File Actions Verification Report

**Phase Goal:** Gifsmith runs on Wails v3.2.0 with everything from v1.0 still working, the three known bugs are gone, and Klipy GIFs can be used as files just like GIPHY ones.
**Verified:** 2026-12-30T03:27:20Z (code at `a912a95`; no source change since `7ab3b01`)
**Status:** human_needed
**Re-verification:** No, initial verification

No code gap was found. What is left is native behavior: the user's session (05-07 Task 2) has not happened.

## Goal Achievement

### Observable Truths

| # | Truth (ROADMAP success criterion) | Status | Evidence |
|---|---|---|---|
| 1 | v1.0 native checks pass on Wails v3.2.0 | PRESENT_BEHAVIOR_UNVERIFIED | `go.mod:8`, `frontend/package.json:16`, installed runtime 3.2.0, `release.yml:80,136`, `README.md:8,111` all pin 3.2.0, no `replace`. No `RemoveAccelerator` call anywhere; `shell.go` swaps two tray items with `SetHidden`, and Wails 3.2.0 `menu_darwin.go:119` honors `hidden` at build time. Native behavior not exercised. |
| 2 | No cancelled-search error on tab switch or typing | VERIFIED | `gifs.go` returns an empty page when `ctx.Err() != nil`, before `Clips.Trigger()`; `main.ts` ignores only `CancelledRejectionError`, which is the class name in runtime 3.2.0. `TestSearchCancelledIsNotAnError` run here: pass. `21-cancelled-search.js` and `18-backstops.js` passed in the final regression. The 20-in-a-row count is from `07d025c` (05-02-SUMMARY) and was not repeated here (no servers allowed); `gifs.go`, `main.ts` and `18-backstops.js` are unchanged since, `App.svelte` is not. |
| 3 | Login checkbox follows System Settings; setup card shows the rebound Open hotkey | PRESENT_BEHAVIOR_UNVERIFIED | `SettingsApp.svelte` polls `loginItemStatus` every 2 s and on focus while General is visible, and drops reads overtaken by a click or event; `LoginItemStatus`, `SetLaunchAtLogin`, `ApplyStartup` tests run here: pass. Setup card half is complete: `App.svelte` passes `prefs.hotkeys.open` to `SetupCard`, which renders it (`21-setup-hotkey.js` in the regression). The real macOS status is not exercised. |
| 4 | Klipy GIFs copy, paste, square-crop, download like GIPHY; no "unavailable" text; same cleanup | PRESENT_BEHAVIOR_UNVERIFIED | No provider rule in `actions.go` or `actions.ts`; no gate, flag or `klipy_gated` left in code, scripts or README. `TestKlipyItemsRunEveryAction` (5 actions) and `TestPastedFileStaysUntilCopyLaunchOrQuit` (Klipy and GIPHY: next copy, launch, quit) run here: pass. `main.go` clears staging at launch, `ServiceShutdown` at quit. Real Klipy files not exercised. |
| 5 | Klipy ads show "Ad" and keep their position | VERIFIED | `klipy.go:158` sets `Ad` only for type `ad`, inside the in-order loop; `Tile.svelte:78,106`, `DetailsPane.svelte:45`, `format.ts:29`. `TestAdType`, `TestMapping`, `TestAdMarkPersists` and the 106 frontend tests run here: pass. |

**Score:** 2/5 truths verified (3 present, behavior-unverified)

Plan must-haves are covered by these five. One is superseded: 05-04 says a pasted Klipy file is deleted after 30 s and that cleanup must not change. ROADMAP criterion 4 replaced that on 2026-12-29 (`b1a1050`), and the code matches the ROADMAP.

### Required Artifacts

| Artifact | Status | Details |
|---|---|---|
| `internal/shell/shell.go` (two tray items) | VERIFIED | `openPlain` present and toggled from `main.go` |
| `internal/services/gifs.go`, `frontend/src/main.ts` | VERIFIED | Both halves of the cancel fix |
| `platform_darwin.m` `gsLoginItemNeedsApproval`, `LoginItemStatus`, generated binding | VERIFIED | Wired through `api.ts` to `SettingsApp.svelte` |
| `internal/services/actions.go`, `frontend/src/lib/actions.ts` | VERIFIED | No provider exception |
| `provider.Gif.Ad` | VERIFIED | Mapper to tile, Details and library |
| `scripts/uat/21-*.js` (four) | VERIFIED | Present, recorded PASS in the final regression |
| `05-07-SUMMARY.md` | PARTIAL | Regression recorded; native results pending |

### Key Link Verification

| From | To | Status |
|---|---|---|
| `main.go` | `shell.SetOpenAccelerator` (startup and `OnOpenHotkey`) | WIRED |
| `SettingsApp.svelte` | `SettingsService.LoginItemStatus` | WIRED |
| `App.svelte` | `SetupCard` `openHotkey`; `snapshot()` on `panel:show` | WIRED |
| `klipy.go` | `Gif.Ad` to `Tile` and `DetailsPane` | WIRED |

Data flow: the checkbox reads the OS status through Go, the setup card reads the live hotkey snapshot, the badge reads the provider response. None is hardcoded.

### Behavioral Spot-Checks

| Check | Result |
|---|---|
| `go test` on services, staging, provider/..., library, settings | PASS |
| Named tests: cancel, Klipy actions, paste cleanup, login item, ad | PASS |
| `pnpm --dir frontend run test` | PASS, 106/106 |

Full regression and browser UAT were not repeated (05-07-SUMMARY.md records them on `7ab3b01`). No probes are declared.

### Requirements Coverage

| Requirement | Status |
|---|---|
| RELS-08 | NEEDS HUMAN (pins done, native checks pending) |
| FIXS-01 | SATISFIED |
| FIXS-02 | NEEDS HUMAN (code and tests done) |
| FIXS-03 | SATISFIED |
| KLPY-01 | NEEDS HUMAN (code and tests done) |
| KLPY-03 | SATISFIED (on fixtures) |

No orphaned requirement. KLPY-02 belongs to Phase 8.

### Prohibitions (judgment tier, non-authoritative)

- Held on inspection: no downgrade or patched Wails; no `Assets.car` or `icon.ico` in the branch diff; only `CancelledRejectionError` swallowed; no `Disable` on the switched-off path; the poll does not call `Snapshot`; minimum macOS still 13.0; no Klipy clearance check or replacement setting; ads not reordered; library file version not changed by this phase's ad field.
- Superseded: "Klipy staged-file cleanup must not change" (05-04).
- Not provable from code, flagged for human review: agents did not replace the global `wails3`, run the install task or app, send input, or treat silence as approval; bindings were generated, not hand-edited (05-REVIEW reports regenerated bindings match).

### Anti-Patterns and Notes

No unreferenced TBD, FIXME or XXX in changed files. 05-REVIEW's WR-01, IN-01 and IN-02 are fixed in code (`b1a1050`, `c695a5f`, `046acfe`). No blocker.

| Note | Severity |
|---|---|
| `05-CHECKLIST.md` step 20 expects "off in both windows". That holds only for a switched-off item. If step 16/19 used the minus button, `ApplyStartup` (`internal/services/settings.go`, `default:` case) registers it again at launch, so it should be on (assuming macOS reports a removed item as not registered, which is unverified). Correct the step before the user runs it. | Warning |
| The app sends Klipy no ad parameters, and research says real ads will likely never arrive; an ad without GIF renditions is still skipped. Criterion 5 is proven on fixtures only. | Info |
| `.claude/CLAUDE.md` pin lines say 3.2.0, but some research rows still say beta.30. | Info |

### Human Verification Required

Steps are those of `05-CHECKLIST.md`. Install first (its steps 1-2).

| # | Step | Test | Expected |
|---|---|---|---|
| 1 | 3 | Click the menu bar icon. | Exactly one "Open Gifsmith" with your shortcut, then Settings... and Quit. |
| 2 | 4 | In a Notes note, press your shortcut and type "cat". | The text goes into the panel; the menu bar still says Notes. |
| 3 | 5-6 | Press Esc twice; reopen and click the note. | First Esc clears, second hides; the click hides the panel; you can type in Notes. |
| 4 | 7 | With an app in full screen, press your shortcut. | The panel shows over it. |
| 5 | 8 | Press Return on a GIPHY GIF, then Cmd+V in Notes. | The GIF appears. |
| 6 | 9 | Press Cmd+Return on a GIF with a note focused. | The GIF appears without Cmd+V (note any Accessibility prompt). |
| 7 | 10 | Record a different Open shortcut, press it, then restore the old one. | The panel opens and the menu bar menu shows the new shortcut. |
| 8 | 11 | Press Return on a Klipy GIF, then Cmd+V in TextEdit (Notes on macOS 27.3.1 shows GIFs still). | The GIF appears and moves. |
| 9 | 12 | Press Cmd+Return on a Klipy GIF; a minute later press Cmd+V. | It pastes at once, and again a minute later. |
| 10 | 13 | Cmd+K on a Klipy GIF, Copy Square GIF, Cmd+V. | A square GIF appears. |
| 11 | 14 | Cmd+S on a Klipy GIF, then Cmd+R. | "Downloaded to ..." and the file is selected in Finder. |
| 12 | 15 | Tick "Open Gifsmith at login". | Gifsmith appears on in System Settings, Login Items. |
| 13 | 16 | With Settings on General, turn Gifsmith off (or remove it) in System Settings. | The box unticks within about 2 seconds. |
| 14 | 17 | Tick the box again. | It stays ticked and System Settings shows it on, or it unticks with the "macOS has this switched off" message. |
| 15 | 18 | If step 17 unticked, turn Gifsmith on in System Settings. | The box ticks by itself and the message goes away. |
| 16 | 19-20 | Turn it off in System Settings, quit Gifsmith, open the test build again. | Switched off: stays off in both windows. Removed with the minus button: the code registers it again, so expect it on. |
| 17 | - | At your next restart, with the box ticked, watch the menu bar. | Gifsmith opens by itself. |

### Gaps Summary

No gaps. The phase is complete when the checks above pass. A failed one goes to `/gsd-plan-phase 5 --gaps`.

---

_Verified: 2026-12-30T03:27:20Z_
_Verifier: Claude (gsd-verifier)_
