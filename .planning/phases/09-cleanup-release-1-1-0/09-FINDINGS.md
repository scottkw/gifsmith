# Phase 9 finding triage (FIXS-04, FIXS-05)

Checked against `gsd/phase-05-stable-base-klipy-file-actions` at `f198a05` (05-01 to 05-03 committed). Line numbers will move when 05-04 to 05-06 land. Read-only; no test was run, so every status comes from reading the code.

Paths: `App` = `frontend/src/App.svelte`; `svc/` = `internal/services/`; `lib/` = `frontend/src/lib/`; `set/` = `frontend/src/settings/`; `uat/` = `scripts/uat/`.

## Counts

| Status | 04-REVIEW | Phase 2 | Phase 3 | panel:status | In scope | Outside scope |
|---|---|---|---|---|---|---|
| Still there | 24 | 7 | 6 | 1 | **38** | 1 (02 IN-09) |
| Already fixed (v1.0) | 1 | 2 | 1 | 0 | **4** | 1 (02 IN-04) |
| Fixed in Phase 5 | 3 | 0 | 0 | 0 | **3** | 0 |
| No change asked | 2 | 0 | 0 | 0 | **2** | 0 |
| Total | 30 | 9 | 7 | 1 | **47** | 2 |

47 in scope plus 2 outside scope = 49 rows below.

Where the 38 open ones go: 19 now, 13 after Phase 5's remaining plans, 6 with Phase 7.

"When" codes: **G1-G10** = safe now; **H1-H6** = after 05-04/05/06 (they share files with those plans); **P7** = do in Phase 7.

## 04-REVIEW (30)

| ID | What it says (visible?) | Status and evidence | Smallest fix; files; test | When |
|---|---|---|---|---|
| 04 IN-B01 | Two quick login toggles can leave pref and OS disagreeing (yes, rare) | Fixed in Phase 5: `loginMu`, svc/settings.go:514-515 (18a5436) | none | - |
| 04 IN-B02 | Tray "Update to..." item is never hidden; a non-installable newer release reads "current" (yes) | Still there: svc/updates.go:98-103 calls `OnAvailable` only with a version; 107-122 | On a successful check (not the error path) call `OnAvailable(avail)` even when ""; shell already hides on "" (shell.go:188-192). svc/updates.go, updates_test.go: available then current gives "" call, failed check gives none | G2 |
| 04 IN-B03 | Version gate skips `build/config.yml` and `Info.dev.plist` (no) | Still there: scripts/release-version.sh:14-23 (both files read 1.0.1 today) | Add both checks; test: change one, script fails. Do before the 1.1.0 bump | G1 |
| 04 IN-B04 | Release job restores the shared Go cache (no) | **Still there, half fixed**: `sign` has `cache: false` (release.yml:130), `build` does not (66-68); setup-go default is `true` | `cache: false` in `build`; release.yml; dry-run log shows no cache restore | G1 |
| 04 IN-B05 | Keychain passwords on argv (no) | No change asked (acceptable once the job split landed, which it has): release.yml:173-180 | none | - |
| 04 IN-B06 | Release build runs `go mod tidy` and a non-explicit `pnpm install` (no) | Still there: build/darwin/Taskfile.yml:40; build/Taskfile.yml `pnpm install`. ci.yml:57-59 now checks tidy, so partly mitigated | After the build in `release:app`: `git diff --exit-code HEAD -- go.mod go.sum frontend/pnpm-lock.yaml`. build/darwin/Taskfile.yml; dirtied go.sum fails | G1 |
| 04 IN-B07 | Nothing asserts the DMG itself is notarized (no) | Still there: scripts/verify-release.sh:79-80 checks only exit status of `spd` | `grep -qF 'source=Notarized Developer ID' <<<"$spd" \|\| fail`; verify-release.sh; CI dry run | G1 |
| 04 IN-B08 | Race between Verify and Open of the DMG (no) | No change asked ("None required"): svc/updates.go:173-178 | none | - |
| 04 IN-B09 | `SuspendHotkeys` not under `hkMu` (yes, very rare) | Still there: svc/settings.go:661-664 | Lock `hkMu` in Suspend and Resume; settings.go; `go test -race` | H1 |
| 04 IN-F01 | UAT for ⌘, passes even if ⌘, does nothing (no) | Still there: uat/15-settings-general.js:99-105 | Wait for the request carrying `PanelService.OpenSettings`'s call ID; script only. `waitForRequest` in dev-browser is unverified; else log in the server build | G7 |
| 04 IN-F02 | Two UAT assertions cannot fail (no) | Still there: uat/19-about.js:56,61; uat/18-grid-size.js:73 | Drop `fits`; assert the third Large tile's menu at left 152 with no `!== 8` escape; both scripts pass | G7 |
| 04 IN-F03 | 18-backstops copies strings and has an ordering race (no) | Fixed in Phase 5: uat/18-backstops.js:58-72, 191-197 (2566e34) | none | - |
| 04 IN-F04 | `stale` cleared only in `show()`, so the next show can refetch and cost a request (indirectly) | Still there: App:474-481 vs `runFirst` 534-550 | `s.stale = false` in `runFirst`; App; UAT counts provider calls after setting change, search, tab away and back | P7 (roadmap) |
| 04 IN-F05 | `hasModifier` is used only by tests (no) | Still there: lib/hotkeys.ts:95; only lib/hotkeys.test.ts:67-68 | Delete it and its two asserts (keep the DENYLIST assert). Go validates modifiers; no production caller. `node --test` | G5 |
| 04 IN-F06 | Recorder unmounted mid-recording never resumes hotkeys (yes, rare) | Still there: set/HotkeyRecorder.svelte has no teardown | `onDestroy(stop)`; trivial, no new test | G5 |
| 04 IN-F07 | A Test that fails to arm blames "another app" (yes) | Still there: set/HotkeysPane.svelte:66-70 | Show `saveErrorText(settingsError(e)?.kind)` (exists, errors.ts untouched); HotkeysPane; trivial | G5 |
| 04 IN-F08 | Small grid: third column's ⌘K menu covers its tile (yes; success criterion 2) | Still there: lib/popover.ts:16-19 | See "Needs the user" 1. popover.ts, popover.test.ts, ActionMenu.svelte (width:320px at :114; `{...menuAt}` at App:1164 passes a new prop, App untouched). Unit test: menu rect does not intersect the tile | G10 |
| 04 IN-F09 | A failed `snapshot()` at load leaves a blank window (yes, unlikely) | Still there: frontend/src/main.ts:12; set/main.ts:8 | Retry once before mounting; both main.ts; svelte-check (transport failure is hard to UAT) | G6 |
| 04 IN-F10 | Footer advertises Copy Link on a Clip with no GIF URL, then fails (yes; criterion 2) | Still there: lib/prefs.ts:43-47 vs lib/actions.ts:41 | In `effectiveAction`, text action on a clip without `gifUrl` falls back to `copy` (↵) / `paste` (⌘↵). prefs.ts, prefs.test.ts. 05-05 rewrites this function | H2 |
| 04 IN-F11 | Five tabs' `aria-controls` point at missing panels (screen reader) | Still there: set/SettingsApp.svelte:101 | `aria-controls={i === active ? ... : undefined}`; SettingsApp; UAT assert each `aria-controls` id exists | G9 |
| 04 IN-01 | Settings re-read on show could overwrite a newer `settings:changed` (yes, rare) | Fixed in Phase 5: `readFresh`, set/SettingsApp.svelte:33-44, 64-67 (f198a05) | none | - |
| 04 IN-03 | If hotkey rollback fails, registered and stored differ with no event (yes, very rare) | Still there: svc/settings.go:643-651 only logs | On Revert error record `failed`, call `OnOpenHotkey(Bindings().Open)`, return `s.changed()` plus the error. settings.go, hotkeys.go, hotkeys_test.go: fake registrar refuses the restore | H1 |
| 04 IN-04 | A settings file that recovers mid-session is loaded but not applied until relaunch (yes, rare) | Still there: internal/settings/settings.go:447-453 (and `Reset` :430) | Reviewer's first option: one log line in `load()` when recovering. internal/settings/settings.go; `go test` | G8 |
| 04 IN-05 | "macOS couldn't register..." message is lost after click then Esc (yes) | Still there: set/HotkeysPane.svelte:25-31, :39-40 | Derive the text from `initial.hotkeysFailed` whenever no other message is set; delete the onMount loop. HotkeysPane; in uat/17-hotkeys-open-unbound.js click, Esc, text still shown | G5 |
| 04 IN-06 | Settings pollers trust `document.hidden` at mount and miss ⌘H (battery/CPU only) | Still there, and 05-03 added a second one: set/GeneralPane.svelte:72; set/SettingsApp.svelte:30, 47-57 | Add a `visibilitychange` listener in both. GeneralPane, SettingsApp. WKWebView behaviour on ⌘H is unverified: native check | H3 |
| 04 IN-07 | A fast failing manual update check can lose its error to the late `checking` event (yes, rare) | Still there: set/GeneralPane.svelte:96-101, 167-183 | `inFlight` flag set by `check()`/`download()` blocks the clear. GeneralPane; uat/20-update-fail.js stays green (ordering itself is not reproducible on demand) | H3 |
| 04 IN-09 | Login rollback flips the item when prior state is unknown, and toggles it for real while settings are unreadable (yes, rare) | Still there: svc/settings.go:524-556 | Before `apply()` probe with a no-op `Store.Update` (returns `errUnchanged`); it reloads a repaired file, which a bare `Unreadable()` check would not. Skip undo when `wasErr != nil`. settings.go, settings_test.go: fake autostart not called | H1 |
| 04 IN-10 | `Revert` does not restore `failed`, so the "not registered" state disappears (yes, rare) | Still there: svc/hotkeys.go:159-163 | Pass the old `failed` value (from `State()`) into Revert. hotkeys.go, settings.go, hotkeys_test.go. Same edit as 04 IN-03 | H1 |
| 04 IN-11 | Second half of 17-hotkeys-open-unbound passes even if the retry never runs (no) | Still there: uat/17-hotkeys-open-unbound.js:22-23 | Wait for the `SetHotkey` request. The reviewer's "detach then reappear" stops working once 04 IN-05 is fixed, so do both together | G5 |
| 04 IN-12 | Unhandled rejection on tab switch with unreadable settings (no) | Already fixed: App:488 `.catch` (9408093) | none | - |

## Phase 2 (11: 9 in scope, 2 outside)

| ID | What it says (visible?) | Status and evidence | Smallest fix; files; test | When |
|---|---|---|---|---|
| 02 IN-01 | Debug log level would log the API key (no) | Still there: main.go:114-141 sets no `LogLevel`, no warning; Wails v3.2.0 still logs `args` at Debug (messageprocessor_call.go:136) | A comment forbidding Debug level; main.go; none needed | H5 |
| 02 IN-02 | Retry-After is not capped (yes: absurd countdown, long block) | Still there: internal/provider/httpx/httpx.go:73-82 | `min(n, 3600)` on both branches; httpx.go, httpx_test.go: huge seconds and far date give 3600 | G3 |
| 02 IN-03 | Staged files survive across launches | Already fixed: main.go:192 `stage.Clear()`; svc/actions.go:408-410 `ServiceShutdown` | none | - |
| 02 IN-04 (outside: roadmap says fixed) | Stale Clips error after Clips becomes enabled (yes) | Already fixed for the main path: App:247-249. **The second path remains**, see "Disagreements" | - | - |
| 02 IN-05 | SetupCard's error path dereferences an unmounted field (console only) | Still there: components/SetupCard.svelte:67-68 | `field?.focus(); field?.select();`; trivial | G6 |
| 02 IN-06 | A failed initial `Providers()` leaves the panel blank (yes, unlikely) | Still there: App:318 no catch; `refreshProviders` 244-246 | Retry once, catch in `refreshProviders`; App; svelte-check | H6 |
| 02 IN-07 | Hide-after-copy timer is never cancelled | Already fixed: App:279, 910-914 | none | - |
| 02 IN-08 | Clips "Try Again" does nothing after the one re-probe (yes) | Still there: internal/search/clips.go:80-90; App:570-573 | See "Needs the user" 2. clips.go, errors.ts, App; clips_test.go | P7 |
| 02 IN-09 (outside: now KLPY-03) | Klipy ads are unlabelled and some cannot be copied (yes) | Still there today; planned in 05-06. 05-06 keeps the generic error for off-host ads on purpose | 05-06 | Phase 5 |
| 02 IN-10 | "Not approved for Clips" / "key rejected" can be shown for the wrong reason (yes, unlikely) | Still there, both halves: svc/gifs.go:83-85 `Trigger` on cached successes; App:252 calls `recheckClips` without `bootClips` | GPHY-01 removes the GIPHY cache, which closes half 1; then App:252 to `bootClips()` (guard against a double trending call) and un-prove on `KeyRejected`. App, gifs.go, clips.go; clips_test.go | P7 |
| 02 IN-11 | `search.Service.Blocked` is used only by tests (no) | Still there: internal/search/search.go:202-205 | Delete; tests use `BlockedErr(p) != nil`. search.go, search_test.go, clips_test.go, svc/settings_test.go:1034 | P7 (rewrites search.go's cache; settings_test.go is busy in Phase 5) |

## Phase 3 (7)

| ID | What it says (visible?) | Status and evidence | Smallest fix; files; test | When |
|---|---|---|---|---|
| 03 IN-01 | A slow library load can overwrite a newer mutation (yes, narrow) | Still there: App:455, 854-857 never bump `libSeq` | `libSeq++` after the mutation returns, before applying (and reset `libSlow`). App; uat/12-library.js | P7 (rewrites library loading) |
| 03 IN-02 | ⌘⌫ / ⌘Z override text editing in filters (yes, destructive) | Still there: App:610-611, 719 | ⌘⌫ only when the focused field's caret is at 0; ⌘Z from the menu filter only when it is empty. App; uat/12-library.js | H6 |
| 03 IN-03 | Wrong error copy for some failures (yes) | Still there, partly: text copies and `invalid_item` are fixed (lib/errors.ts:107-108); download `too_large`/`not_allowed` still say "Check your connection" (:113) | Two rows; errors.ts, errors.test.ts. After 05-04, off-host Klipy ads reach this | H2 |
| 03 IN-04 | Interrupted download leaves a hidden `.part` in ~/Downloads (yes) | Still there: internal/staging/staging.go:120-125 | At the start of `Save` remove `.gifsmith-*.part` older than 1 h in that folder. staging.go, staging_test.go: old removed, new and other files kept | G4 |
| 03 IN-05 | ⌘5/⌘6 on the open tab keeps the selection, not the first item (yes, minor) | Still there: App:346-351, 509 (`''` is not nullish) | `want === ''` selects 0; App; uat/12-library.js | P7 (rewrites library loading) |
| 03 IN-06 | No-op removal leaves a dead Undo toast | Already fixed: App:826-832 | none | - |
| 03 IN-07 | `ClampID` can merge two IDs sharing 200 bytes (practically never) | Still there: internal/provider/provider.go:46-56 | See "Needs the user" 3. Prefix plus sha256 suffix; provider.go, provider_test.go | H4 (05-06 edits provider.go) |

## Dead listener

| ID | What | Status and evidence | Fix; test | When |
|---|---|---|---|---|
| `panel:status` (v1.0 audit) | A listener nothing emits (no). It served the Phase 1 "Settings ships in Phase 4" placeholder, removed in 04-01 | Still there: App:298; repo grep finds no emitter | Delete the line; App; grep and svelte-check | H6 |

## Safe to fix now (19 findings, 10 groups, no shared files)

None of these files is in the `files_modified` list of 05-04 to 05-07. One commit per finding. Merging before 05-07 puts them under its regression and native session.

| Group | Findings | Files |
|---|---|---|
| G1 release pipeline (4) | 04 IN-B03, IN-B04, IN-B06, IN-B07 | .github/workflows/release.yml, scripts/release-version.sh, scripts/verify-release.sh, build/darwin/Taskfile.yml |
| G2 updater (1) | 04 IN-B02 | svc/updates.go, svc/updates_test.go |
| G3 Retry-After (1) | 02 IN-02 | internal/provider/httpx/httpx.go, httpx_test.go |
| G4 downloads (1) | 03 IN-04 | internal/staging/staging.go, staging_test.go |
| G5 hotkeys UI (5) | 04 IN-F05, IN-F06, IN-F07, IN-05, IN-11 | set/HotkeyRecorder.svelte, set/HotkeysPane.svelte, lib/hotkeys.ts, lib/hotkeys.test.ts, uat/17-hotkeys-open-unbound.js |
| G6 boot and setup card (2) | 04 IN-F09, 02 IN-05 | frontend/src/main.ts, set/main.ts, components/SetupCard.svelte |
| G7 UAT assertions (2) | 04 IN-F01, IN-F02 | uat/15-settings-general.js, uat/19-about.js, uat/18-grid-size.js |
| G8 settings store (1) | 04 IN-04 | internal/settings/settings.go (not svc/) |
| G9 settings tabs (1) | 04 IN-F11 | set/SettingsApp.svelte |
| G10 menu overlap (1), after the user's answer | 04 IN-F08 | lib/popover.ts, lib/popover.test.ts, components/ActionMenu.svelte |

Parallel checkouts: the UAT scripts hardcode `http://127.0.0.1:9245/`, so `VITE_PORT` alone does not move them. Agents running UAT must take turns or run a port-rewritten copy of the script.

## Wait

### For Phase 5's remaining plans (13), then before Phase 6

| Group | Findings | Files | Blocked by |
|---|---|---|---|
| H1 hotkeys and login (4) | 04 IN-B09, IN-03, IN-09, IN-10 | svc/settings.go, svc/hotkeys.go, svc/hotkeys_test.go, svc/settings_test.go | 05-04, 05-05 |
| H2 actions copy (2) | 04 IN-F10, 03 IN-03 | lib/prefs.ts, lib/errors.ts and tests | 05-05 |
| H3 settings pollers (2) | 04 IN-06, IN-07 | set/GeneralPane.svelte, set/SettingsApp.svelte (after G9) | 05-05 |
| H4 IDs (1) | 03 IN-07 | internal/provider/provider.go, provider_test.go | 05-06 |
| H5 log comment (1) | 02 IN-01 | main.go | 05-04, 05-05 |
| H6 panel (3) | `panel:status`, 02 IN-06, 03 IN-02 | App, uat/12-library.js | 05-05 |

H1 to H6 share no files with each other.

### For Phase 7 (6)

04 IN-F04 (App), 02 IN-08 (clips.go, errors.ts, App), 02 IN-10 (gifs.go, clips.go, App), 02 IN-11 (search.go and tests), 03 IN-01 (App), 03 IN-05 (App).

Nothing needs to wait for Phase 6 or 8. Phase 8 adds keys to `onKeydown`, so do 03 IN-02 (H6) before it.

## Disagreements

1. **04 IN-B04 is not already fixed** (the roadmap says it is). `build` still restores the Go cache, and its unsigned bundle is exactly what `sign` signs. One line.
2. **04 IN-B01 is a third closed one**: fixed by 05-03. The roadmap notes list only IN-B04 and IN-12 as closed.
3. **02 IN-04 is only partly fixed.** `recheckClips` (App:258-273) still has no generation check, so a probe for an old key can set `key_rejected` on Clips after `keySaved` cleared it (App:517), and `show()` then refuses to reload (App:477). Fix: `const mine = s.seq` before the await, drop the error if it changed. It is outside FIXS-05 as written; suggest adding it to H6.
4. **04 IN-F08**: the review's "pick the side with more room" cannot work. In Small both sides of the middle tile have 278.4 px.
5. **03 IN-02**: iteration 2's fix says not to forward ⌘⌫ from the menu filter, but the menu advertises ⌘⌫ (lib/actions.ts:64). The caret-at-0 rule above keeps it.
6. **04 IN-09**: the literal `Unreadable()` early return would refuse a settings file repaired mid-session. Use the no-op `Store.Update` probe.
7. **For Phase 7 research**: `bootClips` relies on GIPHY trending being cached (App:355-363). Under GPHY-01 every Clips retry costs a real request.

## Needs the user

1. **04 IN-F08 (menu overlap).** Success criterion 2 wants no overlap in Small; the UI-SPEC fixes the menu at 320 px. Recommend: when neither side fits and the side space is at least 272 px, narrow the menu to that space (278 px). The Large middle column (232 px) keeps the overlap the UI-SPEC already accepts.
2. **02 IN-08 (Clips Try Again).** The finding asks for a copy change or a hidden button "if the button stays", so it cannot be closed as "accepted" under FIXS-05's terms. Recommend: once the re-probe is spent, say "Reopen Gifsmith to check Clips again" and drop the button.
3. **03 IN-07** says "if it matters". Real IDs are far under 200 bytes. Accept it, or take the small fix (the default here, to match FIXS-05's terms).
4. **Defaults taken unless the user objects**: 04 IN-B02 hides the stale tray item but keeps "current" for a non-installable release; 04 IN-04 closes with a log line, not live re-apply.
5. **Native check to add to the Phase 9 checklist**: after ⌘H with Settings open, the pollers stop (04 IN-06).

## Added after triage

- **05 IN-03** (05-REVIEW.md): four UAT scripts hardcode 1.0.1 and fail at the 1.1.0 version bump. Fix together with the bump.
- **08 W1** (08-VERIFICATION.md): Return is ignored while ⌘S waits for a slow menu bar copy, so the menu GIF stays on the clipboard. Known limit; fix only if the user wants it.

## Signing: two Developer ID certificates with one name (found 2026-12-30)

- The login keychain holds two "Developer ID Application: Ken Scott (S2K7P43927)" certificates: `CDFE7587…` (expires 2027-02-01, signed 1.0.1) and `9D5AB1AD…` (issued 2026-12-28, expires 2028-01-27). Signing by name stops with "ambiguous".
- Works without a file change: `wails3 task <task> SIGN_IDENTITY=CDFE7587937A4EC107396D63FF4E7B63DF6F15F1`. Tested for `darwin:install:dev` (dry run, and a real signature on a scratch copy). Not tested for `darwin:release:build`; `codesign` for the DMG takes the same variable.
- Both have the same team, and the app's designated requirement names only the team, so Accessibility permission should survive a change of certificate. Not tried.
- Before 2027-02-01: replace the certificate in the GitHub secrets with the new one (the user's step), or later releases cannot be signed. Which certificate the secrets hold today was not checked.

## Carried over from the session of Phases 6 to 8 (2026-12-30)

Do these once, on the release build, as part of criterion 3:

1. Drag one Klipy GIF to the Desktop with "Hide original file names" on: it moves and is named `gifsmith-….gif`.
2. Menu bar > Recents: click a GIPHY row, ⌘V in TextEdit; the same with a Klipy row. "Copied" shows beside the icon.
3. Without Wi-Fi, click a GIPHY row: the panel opens on Recents with "Can't reach GIPHY. Check your connection."
4. ⌘Y opens the preview and → steps; with Reduce Motion on it stands still until ⌘P.
5. The library command in SESSION-06-07-08.md: two `.v1.bak` files, both counts 0.
6. Settings > General > Automatic paste > Grant Access… on macOS 27.3: which page opens? It should be "System & App Protection Override". The labels inside macOS suggest it is; nobody has clicked it. The texts were made neutral in 698e0b3.

## Outcomes (audit of 3b350d3, 2026-12-30; read from the code, no test run in the audit)

This table replaces every "Still there" above.

| Findings | Outcome | Where |
|---|---|---|
| 04 IN-B02, B03, B04, B06, B07, B09 | Fixed | services/updates.go:101; release-version.sh:19; release.yml:70; darwin/Taskfile.yml:272; verify-release.sh:80; services/settings.go:695 |
| 04 IN-F01, F02, F04 to F11 | Fixed | uat/15:119-133; uat/18-grid-size.js:74 and uat/19; App.svelte:793; `hasModifier` gone; HotkeyRecorder.svelte:47; HotkeysPane; popover.ts:19; main.ts retry; prefs.ts:46; SettingsApp.svelte:98 |
| 04 IN-03 to IN-07, IN-09 to IN-11 | Fixed | services/settings.go:682, 539; settings/settings.go:407; HotkeysPane `shown()`; GeneralPane.svelte:13 and `ownStart`; hotkeys.go:160; uat/17 |
| 04 IN-B01, IN-F03, IN-01, IN-12 | Fixed earlier (table above) | |
| 04 IN-B05, IN-B08 | Accepted: the finding asks for no change | |
| 02 IN-01, 02, 05, 06, 08, 10, 11 | Fixed | main.go:121; httpx.go:97; SetupCard.svelte:67; App.svelte:392; clips.go:109 and errors.ts:84; gifs.go:106-115; method gone |
| 02 IN-03, IN-07 | Fixed earlier (table above) | |
| 03 IN-01 to 05, IN-07 | Fixed | App.svelte:549, 875, 562; errors.ts:170; staging.go:149; provider.go:54 |
| 03 IN-06 | Fixed earlier (table above) | |
| `panel:status`; Disagreement 3 | Gone; fixed | App.svelte:427-430 |
| 05 IN-03 | Fixed with the 1.1.0 bump | four UAT scripts |
| 08 W1 | Accepted as a known limit: rare, and the fix is not small | |

04 IN-06 still needs one look on a Mac: after ⌘H with Settings open, do the pollers stop?
