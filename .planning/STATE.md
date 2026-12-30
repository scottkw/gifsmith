---
gsd_state_version: "1.0"
milestone: v1.1
milestone_name: Drag & Discover
status: Awaiting next milestone
stopped_at: Milestone v1.1 complete
last_updated: "2026-12-30T20:12:39.979Z"
last_activity: 2026-12-30
last_activity_desc: Milestone v1.1 completed and archived
state_head: c25e81cd2512edda1e774168d331bf2f79997a77
progress:
  total_phases: 5
  completed_phases: 5
  total_plans: 24
  completed_plans: 24
  percent: 100
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-12-30)

**Core value:** Hotkey → type → Enter puts the right GIF on the clipboard (or into the frontmost app) in seconds, without Raycast.
**Current focus:** none; v1.1 is shipped, the next milestone is not planned

## Current Position

Phase: Milestone v1.1 complete
Plan: —
Status: Awaiting next milestone
Last activity: 2026-12-30 — Milestone v1.1 completed and archived

## Performance Metrics

**Velocity:**
- Total plans completed: 33
- Average duration: - min
- Total execution time: 0.0 hours

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| 1 | 4 | - | - |
| 2 | 6 | - | - |
| 3 | 8 | - | - |
| 4 | 8 | - | - |
| 5 | 7 | - | - |

**Recent Trend:**
- Last 5 plans: -
- Trend: -

*Updated after each plan completion*
**Per-Plan Metrics:**

| Plan | Duration | Tasks | Files |
|------|----------|-------|-------|
| Phase 1 P01 | 22min | 3 tasks | 111 files |
| Phase 01 P02 | 4min | 2 tasks | 9 files |
| Phase 01 P03 | 75min | 2 tasks | 17 files |
| Phase 01 P04 | 3min | 2 tasks | 3 files |
| Phase 2 P01 | 13min | 3 tasks | 31 files |
| Phase 2 P02 | 6min | 3 tasks | 12 files |
| Phase 2 P03 | 15min | 2 tasks | 14 files |
| Phase 02 P04 | 11min | 3 tasks | 26 files |
| Phase 02 P05 | 12min | 2 tasks | 22 files |
| Phase 02 P06 | 23min | 3 tasks | 22 files |
| Phase 03 P01 | 14min | 3 tasks | 34 files |
| Phase 3 P02 | 11min | 2 tasks | 10 files |
| Phase 03 P03 | 10min | 2 tasks | 16 files |
| Phase 03 P04 | 15min | 2 tasks | 31 files |
| Phase 03 P05 | 12min | 2 tasks | 20 files |
| Phase 03 P06 | 20 min | 3 tasks | 35 files |
| Phase 03 P07 | 33min | 3 tasks | 25 files |
| Phase 03 P08 | 10min | 2 tasks | 1 files |
| Phase 04 P01 | 22 min | 7 tasks | 42 files |
| Phase 04 P02 | 28 min | 8 tasks | 46 files |
| Phase 04 P03 | 33 min | 6 tasks | 42 files |
| Phase 04 P04 | 32min | 9 tasks | 46 files |
| Phase 04 P07 | 19 min | 4 tasks | 31 files |
| Phase 04 P05 | 12 min | 4 tasks | 27 files |
| Phase 4 P06 | 25min | 3 tasks | 3 files |
| Phase 04 P08 | 91min | 3 tasks | 9 files |
| Phase 05 P01 | 9 min | 2 tasks | 12 files |
| Phase 05 P02 | 11 min | 2 tasks | 7 files |
| Phase 05 P03 | 22 min | 2 tasks | 14 files |

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Recent decisions affecting current work:

- [Roadmap]: Coarse granularity — research's 7 phases merged to 4 (spike gate; providers + search UI + first run; actions + library; settings + release)
- [Roadmap]: Phase 1 is a hard go/no-go gate and owns ACTN-01/ACTN-02 (native copy/paste proof); Phase 2 wires them to real search results
- [Roadmap]: Wails v3 `v3.0.0-beta.30` pinned exactly; pnpm from the first command; Developer ID signed dev builds from day one
- [Roadmap]: No persistent media cache in v1 (favorites store metadata snapshots only); providers never blended in one grid
- [Phase 1]: No pre-authorized fallback needed: NonActivating panel + Focus + makeFirstResponder(WKWebView) takes typing; Floating level + FullScreenAuxiliary overlays full-screen; HideOnFocusLost handles click-away
- [Phase 1]: Pasteboard calls run on the calling thread in an autorelease pool; only FocusWebView hops to the main run loop
- [Phase 01]: 01-02: tray built in shell.New (independent of hotkey); App.svelte unchanged because Wails serializes frontend events
- [Phase 01]: 01-02: CursorScreenWorkArea returns Wails Y-down coords using screens[0] height (same reference as windowSetPosition)
- [Phase 01]: 01-03: PasteDelay stays 80 ms; no Cmd+Enter KeyBindings fallback needed
- [Phase 01]: 01-03: TIS/HIToolbox calls must run on main (onMain); Wails bound methods run on goroutines
- [Phase 01]: 01-03: macOS 27 has no Accessibility row in Privacy & Security; onboarding opens the Privacy_Accessibility URL (button), never describes a Settings path
- [Phase 01]: 01-03: Task 1 (gifsmith-notary profile) deferred by user; required before 01-04
- [Phase 01]: 01-04: Phase 1 GO WITH FALLBACKS (user) - build Phase 2 on the Developer ID-signed dev build; limits in 01-PASTE-MATRIX.md section 4
- [Phase 01]: 01-04: Notarization deferred to Phase 4 (Apple agreement 403); notarized dry run + N15 carry over
- [Phase 01]: 01-04: Pasteboard payload stays a single file URL; Phase 3 decides on image data only if untested apps fail
- [Phase 2]: 02-01: malformed provider responses keep their HTTP status in provider.Error (consistent with httpx invalid-JSON)
- [Phase 2]: 02-01: staging downloads use their own http.Client bounded by Fetch's 45 s context (API client's 15 s timeout would cut multi-MB originals)
- [Phase 2]: 02-01: VendorAllow = https + vendor host + default port only; server build adds only the fixture listener host
- [Phase 2]: 02-02: Keys inside an open IME composition route to none for every key, not only Enter
- [Phase 2]: 02-02: Paging drops stale pages via resultSeq (bumped on every result-set replacement); a failed page waits for Try Again
- [Phase 2]: 02-02: One main mousedown handler pins focus to the search input for clicks outside text fields
- [Phase 2]: 02-02: node tests excluded from svelte-check instead of adding @types/node
- [Phase 2]: search.Service: 429 blocks a provider locally for max(Retry-After, 60 s); blocked calls return rate_limited with remaining seconds (0 = unknown) and no HTTP
- [Phase 2]: Error copy is computed from (error, now, receivedAt) in lib/errors.ts; caught error text is never rendered
- [Phase 2]: UI state is held per provider id in App.svelte; latest() slots first:<p> and page:<p> cancel superseded calls
- [Phase 02]: GIPHY rendition width/height/size not decoded until Phase 3; flexInt decodes total_count
- [Phase 02]: LastProvider reads settings.json per call; invalid or unknown id reads as first run
- [Phase 02]: SetLastProvider does not share the SaveKey mutex (temp+rename keeps writes whole)
- [Phase 02]: fakeapi scenario words read from q plus the key, so SaveKey/trending can be driven into 429/500/slow in UAT
- [Phase 02]: Setup card width 560 (not 456): at 456 it overran the 364px content area by 21px and K2-K6 overflowed the one-line message slot
- [Phase 02]: After a key save the query is cleared so the box matches the trending grid (S1c); Try Finer Gifs clears it too (S8)
- [Phase 02]: A key_rejected provider keeps its setup card across tab switches until a new key is saved (S13)
- [Phase 02]: Keychain-failure inline copy: Couldn't save the key to the macOS Keychain. Try again.
- [Phase 02]: 02-06: Clips is offered only after one Clips probe per launch passes, made after a GIPHY GIFs success with the same key; 401/403/404 -> disabled, transient -> unknown with one user-initiated recheck; Go refuses Clips calls unless enabled
- [Phase 02]: 02-06: C2 primary action is an <a> 'Email clips@giphy.com ↗' opening mailto:clips@giphy.com with a subject (the only mailto in the openExternal allow-list)
- [Phase 02]: 02-06: Native UAT approved; the user's real GIPHY key is not approved for Clips (probe checking -> disabled, C2 shown); dev logs hold no key material
- [Phase 2 close]: Klipy items with GIF renditions (ads included) stay in place (WR-04); persisted Clips tab restored when a GIPHY key exists (WR-02) — both accepted verification overrides
- [Phase 2 close]: GIPHY and Clips share one 429 budget; Clips probed at most once per key after a GIPHY GIFs success; a rate-limited re-check does not spend the re-probe; staging downloads check the allowlist on every redirect
- [Phase 2 close]: MVP mode dropped for Phases 2–4; 11 Info-level review items left open in 02-REVIEW-DISPOSITION.md
- [Phase 03]: ActionError has no Unwrap: staging/transport errors are logged, then mapped to a fixed-text kind; JS reads err.cause.kind
- [Phase 03]: staging.PageAllow is the single page-URL rule (GIPHY/Clips, https giphy.com), used by the GIPHY mapper and ActionService
- [Phase 03]: Display-only vendor numbers decode through httpx.LooseInt (never fail a page)
- [Phase 03]: The -tags server UAT build wires platform.Fake (Trusted false); desktop wires platform.New()
- [Phase 3]: 03-02: every action (menu row or shortcut) runs through App runAction; later plans add ROWS entries only
- [Phase 3]: 03-02: any mousedown outside the action menu closes it; rows highlight on mousemove so a menu opening under the pointer keeps row 1
- [Phase 03]: 03-03: Klipy grace delete holds busy around the gen check (no re-stage race); ServiceShutdown takes no lock
- [Phase 03]: 03-03: text copies and pastes clear staging in putText; Clips assets reuse rendition (LooseInt)
- [Phase 03]: Download claims names with os.Link from a hidden temp file; never overwrites, never creates the folder
- [Phase 03]: ActionService.DownloadsDir is an injected func (Phase 4 picker replaces it); results carry only file and folder names
- [Phase 03]: Toast model: setStatus(text, tone, action, ms); a toast with an action survives panel:show inside its expiry
- [Phase 03]: Square crop: a 1x1 placeholder for a frame outside the window gets disposal None (Background cleared the visible pixel (0,0)); golden test proves 0 mismatches
- [Phase 03]: Derived clipboard files (square) are staged under sha1(provider:id:variant) so Sweep(derived) removes the downloaded original
- [Phase 03]: Square actions: claimed Size > 15 MB refused before any request; DecodeConfig refuses canvases over 4096 before DecodeAll
- [Phase 03]: internal/library does not import staging (httpx); page URLs validated as GIPHY/Clips through the injected media Allow
- [Phase 03]: Library Load never fails: unreadable files are listed in Snapshot.Unreadable; library_read comes only from mutations
- [Phase 03]: All library mutation errors show F5 for the list that changed
- [Phase 03]: Details overlays the content area; the grid stays mounted so left/right move its selection
- [Phase 03]: While a chip is selected no tile is selected; Enter and Cmd+Backspace act on the chip
- [Phase 03]: IN-04: stale Clips error cleared only when Clips become enabled (clearing on unknown would loop re-probes offline)
- [Phase 03]: P8 width limit applies to the string itself (K6 = 492.5px); slot overflow asserted separately
- [Phase 03]: 03-08: native UAT accepted on user attestation; library persistence and Cmd+Q staging cleanup not natively evidenced on this install, flagged for phase verifier
- [Phase 03]: 03-08: Clips MP4 paste skipped natively (GIPHY key not Clips-approved); fixture-proven only
- [Phase 3 close]: Native UAT passed on a fresh signed install (favorites/recents/searches persisted mode 600; staging empty after quit); CR-01 square-crop budget fixed; 7 Info items (IN-01..IN-07) left open in 03-REVIEW-DISPOSITION.md
- [Phase 3 close]: Clips link/Markdown use the GIF rendition (D-18), copy/paste as 720p MP4; Klipy staged files deleted 30 s after paste/next copy/quit; single-instance added
- [Phase 04]: settings.Store is the single owner of settings.json; SetPref validates via Prefs.Normalize inside Update and emits settings:changed with the full Snapshot
- [Phase 04]: Snapshot.launchAtLogin reports the OS state (Autostart.IsEnabled), not the pref
- [Phase 04]: Vite 8 build.rolldownOptions.input serves the second settings.html entry
- [Phase 04]: 04-02: search.Service keeps a key generation (429 recording) separate from the cache generation (Flush and Invalidate), so a parameter change never voids a real 429
- [Phase 04]: 04-02: provider parameters are read per request through Params func on each client; Match System is stored as empty and resolved from platform.SystemLocale with en/us fallbacks
- [Phase 04]: 04-02: the Keys card message line wraps instead of UI-SPEC's one-line ellipsis (K2/K3/K-T2 exceed 400px at 12px)
- [Phase 04]: Hotkey parser lives in settings (CanonicalHotkey) so Normalize validates stored hotkeys without an import cycle; hotkeys stored in Wails canonical form, Open default stored as empty
- [Phase 04]: Webview hotkey calls (set/suspend/resume) run strictly in order and Go resumes hotkeys on Settings hide, Cmd+W and lost focus
- [Phase 04]: Reduce Motion uses a one-time canvas first frame for every provider; only the selected tile keeps an animated img
- [Phase 04]: Klipy file actions are gated by the compile-time const services.KlipyFileActionsCleared (false), enforced in ActionService before staging/HTTP; never a pref
- [Phase 04]: Download folder comes only from the picker seam (NSOpenPanel / FAKE_PICK_FOLDER) and is validated by ValidateDownloadDir (Statfs type + MNT_LOCAL + os.Link probe) before the Store saves it
- [Phase 04]: Grid math takes the column count; a grid-size change remounts the grid via its key, keeping the selection
- [Phase 04]: Keys-card message backstop follows 04-02's wrap decision; footer-centre >= 200px is measured with the GIPHY mark (Finer leaves ~179px, ellipsized)
- [Phase 04]: 04-07: update check is one GET to GitHub releases/latest (Accept, User-Agent Gifsmith, If-None-Match only); 404 = up to date; a release without a valid DMG asset counts as up to date
- [Phase 04]: 04-07: UpdateService opens the DMG only after update.Verify (SHA-256 = API digest, codesign --strict, TeamIdentifier=S2K7P43927, spctl Notarized Developer ID, quarantine); RunAutoUpdates is a package func so Wails never binds it
- [Phase 04]: Release DMG background: committed @1x/@2x PNGs combined into a two-representation TIFF at build time
- [Phase 04]: darwin:release signs once with --hardened-runtime --notarize instead of sign then re-sign
- [Phase 04]: Unreferenced Wails template public assets deleted (wails.png, svelte.svg, Inter-Medium.ttf, style.css, bg-*.jpg)
- [Phase 4]: RELS-02 clean-machine install was run in a fresh Tart VM (macOS 15.7.7) from the quarantined notarized DMG: PASSED
- [Phase 4]: Draft release v1.0.0 targets main; Phase 4 must be merged to main before the user publishes (tag is created at publish time)
- [Phase 04]: 04-08: go.mod pins toolchain go1.27.2 (go 1.25.0 kept) so CI builds with the Go that built 1.0.0; pnpm pinned to the local 12.6.0
- [Phase 04]: 04-08: notarization runs through scripts/notarize.sh (require Accepted) and every stapler call through scripts/stapler-retry.sh (5x20 s) after GitHub macOS runners dropped 3 of 7 ticket lookups (NSURLError -1005)
- [v1.1 Roadmap]: Phases 5–9: stable base and Klipy; drag-out; GIPHY compliance and request budget; preview, suggestions and menu bar Recents; cleanup and release. Where these v1.1 lines differ from older ones above or from the research, these win
- [v1.1 Roadmap]: Upgrade to Wails v3.2.0 first, before the drag spike; go back to beta.30 only if it breaks something not quickly fixable (replaces the beta.30 pin)
- [v1.1 Roadmap]: Klipy file actions are on without waiting for written clearance, and Klipy works the same as GIPHY everywhere (replaces the KlipyFileActionsCleared gate). No clearance checkpoint. Prompt deletion of staged Klipy files stays; Klipy results are never reordered or filtered
- [v1.1 Roadmap]: GIPHY and Clips responses are not cached; favorites and recents keep only their IDs and Gifsmith's own data (replaces metadata snapshots for those two providers). Klipy and Finer Gifs are unchanged
- [v1.1 Roadmap]: Info findings still open from the Phase 2 and 3 reviews (up to 16) are added to Phase 9 as FIXS-05 (user, 2026-12-29)
- [v1.1 Roadmap]: Suggestions come only from local past searches; no provider suggestion endpoints
- [v1.1 Roadmap]: Drag starts with a user-run go/no-go spike as the first plan of Phase 6. HideOnFocusLost stays on; a WindowLostFocus RegisterHook cancels it only during a drag (checked in beta.30 source, re-check on 3.2.0)
- [Phase 05]: 05-01: Wails v3.2.0 pinned (go 1.26.0, toolchain go1.27.5) in one commit, dfed2b6; this replaces the beta.30 pin
- [Phase 05]: 05-01: tray keeps two Open Gifsmith items toggled with SetHidden, because RemoveAccelerator crashes Wails 3.2.0 (wailsapp/wails#6893); wails3 3.2.0 writes its version to stderr
- [Phase 05]: 05-02: a cancelled GifService call returns an empty page and nil; the panel also ignores the runtime's CancelledRejectionError, because the Go half alone clears only one of three cancel orderings
- [Phase 05]: 05-02: the panel re-reads settings on panel:show, guarded by a settings:changed counter, so the setup card names the Open hotkey registered at launch
- [Phase 05]: 05-03: a turn-on that macOS leaves off returns login_item_off, saves nothing and never calls Disable
- [Phase 05]: 05-03: the login status read is dropped if settings:changed or an Open at login click overtook it; this also fixes 04-REVIEW IN-01

### Pending Todos

None yet.

### Blockers/Concerns

Open:

- [Phase 6]: Starting a drag from a panel that never takes focus is unproven; the go/no-go spike settles it
- [Phase 7]: It is unverified whether an ordinary GIPHY key can look up Clips by ID; needs phase research
- [Phase 7]: The library conversion rewrites the user's favorites and recents; back them up before the first real run
- [Phases 6–8]: The user's GIPHY key is not approved for Clips, so Clips can only be checked with fixtures or a local MP4; approval via clips@giphy.com is a user action
- [v1.1]: Known risk, accepted by the user: Klipy could object to file copies or restrict keys (the 2026-10-20 email is unanswered). Not a gate
- [v1.1]: The Finer Gifs Club API was down on 2026-10-17 and again on 2026-12-29; never make it a required path
- [v1.0]: The favorites cap of 1,000 drops the oldest silently; whether to warn is undecided
- [v1.0]: Paste in Slack, Discord, Telegram and the Safari and Chrome composers, plus N10 and N13, is untested; the paste matrix is deferred to Future Requirements

Resolved since v1.0:

- Apple Developer agreement 403: cleared; 1.0.0 and 1.0.1 are notarized
- Klipy written clearance as a release gate: dropped by the user, 2026-12-29. Ad labelling is now KLPY-03
- Download folder picker and "hide file names" (SETT-04), and still tiles under Reduce Motion: shipped in Phase 4

### Quick Tasks Completed

| # | Description | Date | Commit | Directory |
|---|-------------|------|--------|-----------|
| 261017-npc | Wire designed app and menu bar icons into the build | 2026-10-17 | dbe648e | [261017-npc-wire-designed-app-and-menu-bar-icons-int](./quick/261017-npc-wire-designed-app-and-menu-bar-icons-int/) |

## Deferred Items

Items acknowledged and deferred at milestone close, most recent first:

| Category | Item | Status | Deferred At | Milestone |
|----------|------|--------|-------------|-----------|
| verification_gaps | 06/06-VERIFICATION.md: human_needed, native checks not done (v1.1-phases/09-cleanup-release-1-1-0/09-CHECKLIST.md) | acknowledged | 2026-12-30 | v1.1 |
| verification_gaps | 07/07-VERIFICATION.md: human_needed, native checks not done (v1.1-phases/09-cleanup-release-1-1-0/09-CHECKLIST.md) | acknowledged | 2026-12-30 | v1.1 |
| verification_gaps | 08/08-VERIFICATION.md: human_needed, native checks not done (v1.1-phases/09-cleanup-release-1-1-0/09-CHECKLIST.md) | acknowledged | 2026-12-30 | v1.1 |
| deferred_items | 06/deferred-items.md: test race in turn_test.go, resolved in c6c1071 | acknowledged | 2026-12-30 | v1.1 |
| deferred_items | 04/deferred-items.md: scripts/uat/18-backstops.js intermittent CancelledRejectionError page error (UAT flaky ~1 in 4; fix in App.svelte search cancel path) | acknowledged | 2026-10-20 | v1.0 |

## Session Continuity

Last session: 2026-12-30T02:01:23.644Z
Stopped at: Milestone v1.1 complete
Resume file: None

## Operator Next Steps


- Start the next milestone with /gsd-new-milestone
