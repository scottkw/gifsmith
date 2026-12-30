# Phase 5: Stable Base & Klipy File Actions - Context

**Gathered:** 2026-12-29
**Status:** Ready for planning

<domain>
## Phase Boundary

Gifsmith runs on Wails v3.2.0 with everything from v1.0 still working, the three known bugs are fixed (cancelled-search error, stale launch-at-login checkbox, setup card hotkey text), and Klipy GIFs can be copied, pasted, square-cropped and downloaded exactly like GIPHY ones, with ad items labelled. Drag, preview, suggestions, the request budget and GIPHY storage changes belong to later phases.

</domain>

<decisions>
## Implementation Decisions

### Klipy
- Klipy file actions are on without waiting for written clearance, and Klipy works the same as GIPHY (user, 2026-12-29; risk explained and accepted). No clearance check, setting or checkpoint.

### Decided autonomously
- [Wails] Q: "How is the upgrade landed?" → Selected: "First, in its own commit: Go module, wails3 CLI, @wailsio/runtime, go.mod go directive (1.26 or later), CI and README pins together" — one commit to revert
- [Klipy] Q: "Flip the gate or remove it?" → Selected: "Remove it: the const, both service fields, gated(), the klipy_gated kind, Snapshot.klipyFileActions, the link fallback in effectiveAction, the menu filter, the toast, the Settings notes, the README limitation and their tests" — restorable from git
- [Klipy] Q: "Default actions on Klipy items?" → Selected: "Enter and Cmd+Enter follow the user's Settings choice, as on GIPHY" — one function
- [Klipy] Q: "Staged file cleanup?" → Changed 2026-12-29 after code review WR-01: exactly as GIPHY (on the next copy, at launch or at quit). The 30 s delete after a paste is removed, because the user asked for Klipy to "operate the same way that Giphy works". The earlier choice, "Unchanged", was made autonomously.
- [Search error] Q: "Where is the cancelled-search error fixed?" → Selected: "In Go: GifService returns without an error when its context was cancelled, before Clips.Trigger(). A frontend .catch cannot work because the Wails runtime raises the rejection itself" — a few local lines. **Amended after research (2026-12-29):** the Go change alone clears one of three reproduced orderings, so the panel also gets an `unhandledrejection` listener in `frontend/src/main.ts` that ignores only `CancelledRejectionError`. 20 green runs of `18-backstops.js` do not prove the fix (it also passes 20 of 20 without it), so a check that delays a search response is required too
- [Login item] Q: "How does the checkbox stay current?" → Selected: "Re-read the macOS status while Settings is visible and when it regains focus, following the existing Accessibility polling pattern; fix IN-01 with it" — local to one pane. **Amended after research (2026-12-29):** one small native status read tells "switched off in System Settings" apart from "never registered", so the message in the UI-SPEC can appear
- [Ad label] Q: "How does the label look?" → Selected: "The existing MP4 badge style and corner, plus ', ad' in the tile's accessible name" — one badge

### Claude's Discretion
- Setup card step 3 (user: "You decide"): show the current Open hotkey; when it is unset, say "Reopen Gifsmith from the menu bar, ...". It updates when the hotkey changes.
- Ad label scope (user: "You decide"): keep it in Favorites and Recents too, through one optional field (omitted when false) on the saved entry. Entries saved before this simply have no label. Old library files must keep loading.

</decisions>

<code_context>
## Existing Code Insights

### Added after research (2026-12-29)
- Wails 3.2.0 crashes on `MenuItem.RemoveAccelerator()`, which `internal/shell/shell.go` calls when macOS refuses the Open hotkey. The workaround (two tray items toggled with `SetHidden`) belongs in the upgrade commit
- The global `wails3` stays on beta.30 until the user updates it; agents install 3.2.0 into a scratch `GOBIN`
- Browser UAT needs `dev-browser` 0.2.9 from the nvm bin directory first on PATH; the Homebrew 1.0.0 fails every script

### Reusable Assets
- `frontend/src/components/Tile.svelte`: `.badge` (used for MP4) and the accessible-name builder
- `frontend/src/settings/GeneralPane.svelte`: `readAX`/`stopAX` polling with `settings:show` and `settings:hide`
- `internal/provider/klipy`: the mapper already decodes `type` and keeps ads that have GIF renditions in place
- `scripts/uat/*.js` and `internal/provider/fakeapi`: browser UAT with fixtures; `platform.Fake` in the `-tags server` build

### Established Patterns
- Settings snapshots flow from Go through `settings:changed`; the webview never owns settings
- Klipy results are never reordered or filtered; items with no GIF rendition are skipped and logged
- 04-REVIEW IN-F03 (ordering race in `18-backstops.js`) must be fixed here or the 20-run check can fail for the wrong reason

### Integration Points
- Klipy gate: `internal/services/actions.go`, `internal/services/settings.go`, `main.go`, `frontend/src/lib/{actions,prefs,errors}.ts`, `frontend/src/App.svelte`, `frontend/src/settings/{General,Downloads}Pane.svelte`, `README.md`, plus tests and generated bindings
- Wails pins: `go.mod`, `go.sum`, `frontend/package.json`, `frontend/pnpm-lock.yaml`, `.github/workflows/release.yml`, `README.md`, `.claude/CLAUDE.md`
- Setup card text: `frontend/src/components/SetupCard.svelte` (hardcoded ⌃⌥⌘G)

</code_context>

<specifics>
## Specific Ideas

- "I don't wanna wait on Klipy's permission. I want it to operate the same way that Giphy works."
- This is the user's primary Mac: agents never send synthetic input, never launch the desktop app, never kill processes they did not start, and never touch the real `~/Library/Application Support` data or `~/Downloads`. Native behavior is checked by the user in one session.
- If 3.2.0 breaks something that is not quickly fixable, stop and bring the choice to the user.

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>
