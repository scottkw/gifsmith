# Phase 5: Stable Base & Klipy File Actions - Research

**Researched:** 2026-12-29
**Domain:** Wails v3 beta.30 to 3.2.0 upgrade, three bug fixes, removal of the Klipy file-action gate, Ad label
**Confidence:** HIGH for build, test and browser behaviour (run in scratch). MEDIUM to LOW for native macOS behaviour (nothing native was run).

**How to read the tags.** `[RAN]` = verified by running in a scratch copy under `/private/tmp/claude-501/s/175178840109/scratchpad/p5` this session. `[SOURCE]` = read from source or from an official page this session. `[ASSUMED]` = not verified.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

#### Klipy
- Klipy file actions are on without waiting for written clearance, and Klipy works the same as GIPHY (user, 2026-12-29; risk explained and accepted). No clearance check, setting or checkpoint.

#### Decided autonomously
- [Wails] Q: "How is the upgrade landed?" → Selected: "First, in its own commit: Go module, wails3 CLI, @wailsio/runtime, go.mod go directive (1.26 or later), CI and README pins together" — one commit to revert
- [Klipy] Q: "Flip the gate or remove it?" → Selected: "Remove it: the const, both service fields, gated(), the klipy_gated kind, Snapshot.klipyFileActions, the link fallback in effectiveAction, the menu filter, the toast, the Settings notes, the README limitation and their tests" — restorable from git
- [Klipy] Q: "Default actions on Klipy items?" → Selected: "Enter and Cmd+Enter follow the user's Settings choice, as on GIPHY" — one function
- [Klipy] Q: "Staged file cleanup?" → Selected: "Unchanged: 30 s after a paste, on the next copy, or at quit" — no change made
- [Search error] Q: "Where is the cancelled-search error fixed?" → Selected: "In Go: GifService returns without an error when its context was cancelled, before Clips.Trigger(). A frontend .catch cannot work because the Wails runtime raises the rejection itself" — a few local lines
- [Login item] Q: "How does the checkbox stay current?" → Selected: "Re-read the macOS status while Settings is visible and when it regains focus, following the existing Accessibility polling pattern; fix IN-01 with it" — local to one pane
- [Ad label] Q: "How does the label look?" → Selected: "The existing MP4 badge style and corner, plus ', ad' in the tile's accessible name" — one badge

### Claude's Discretion
- Setup card step 3 (user: "You decide"): show the current Open hotkey; when it is unset, say "Reopen Gifsmith from the menu bar, ...". It updates when the hotkey changes.
- Ad label scope (user: "You decide"): keep it in Favorites and Recents too, through one optional field (omitted when false) on the saved entry. Entries saved before this simply have no label. Old library files must keep loading.

### Deferred Ideas (OUT OF SCOPE)
None — discussion stayed within phase scope

### From CONTEXT.md "Specific Ideas" (also binding)
- "I don't wanna wait on Klipy's permission. I want it to operate the same way that Giphy works."
- This is the user's primary Mac: agents never send synthetic input, never launch the desktop app, never kill processes they did not start, and never touch the real `~/Library/Application Support` data or `~/Downloads`. Native behavior is checked by the user in one session.
- If 3.2.0 breaks something that is not quickly fixable, stop and bring the choice to the user.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description (REQUIREMENTS.md) | Research support |
|----|-------------------------------|------------------|
| RELS-08 | App runs on Wails v3.2.0 (Go module, CLI and @wailsio/runtime all pinned to it) and the v1.0 native checks pass again | Trial upgrade, one launch crash found and its fix, pin list, CLI handling, native check list |
| FIXS-01 | Switching tabs or typing during a search never raises a cancelled-search error (18-backstops passes 20 runs in a row) | Reproduced; Go fix alone is not enough; second small fix; IN-F03 fix |
| FIXS-02 | The launch-at-login checkbox shows the real macOS state when it changes while Settings is open | Autostart source, new status method, stale-read guard, the "switched off" error path |
| FIXS-03 | The setup card shows the user's current Open hotkey after a rebind | Startup race confirmed by source; one-line fix |
| KLPY-01 | Copy, paste, square-crop and download Klipy GIFs as files, exactly as with GIPHY | Complete removal list, run with the gate open |
| KLPY-03 | Klipy items marked as ads show an "Ad" label and stay in their original position | Data path, library compatibility probe |
</phase_requirements>

## Summary

The upgrade compiles with no source change: no compile errors, no changed method IDs or models, all Go and frontend tests green, `golangci-lint` clean. It still has **one launch crash**: in 3.2.0 `MenuItem.RemoveAccelerator()` kills the process, and `main.go` reaches it whenever macOS refuses the Open hotkey. No compiler or existing test catches it. The fix is about six lines in `internal/shell/shell.go`, so it is "quickly fixable" and does not need escalating. Put it in the upgrade commit. [RAN]

The locked Go fix for FIXS-01 removes the error only when the cancel reaches Go while the call is still running. Two other orderings still raise it. A three-line `unhandledrejection` listener in the panel closes all three. Also, **`18-backstops.js` passed 20 of 20 runs both with and without the fix**, so the 20-run criterion alone proves nothing. Add a deterministic check. [RAN]

Two things will trip the executor: the `dev-browser` first on PATH is now 1.0.0 (installed 2026-12-29) and runs none of the UAT scripts, and `20-update.js` / `20-update-fail.js` already fail on the current beta.30 build because they expect version 1.0.0. [RAN]

**Primary recommendation:** upgrade first (pins plus the shell crash fix in one commit), then fix the two UAT harness problems, then FIXS-01/02/03, then the Klipy removal and Ad label. Run these plans one after another: they share `App.svelte`, `settings.go` and the generated bindings.

## Project Constraints (from CLAUDE.md)

- pnpm for Node; `go fmt`, `golangci-lint`, `ctx context.Context`; JS/TS `camelCase`, `PascalCase` components, TypeScript types.
- 80%+ coverage in critical components. No silent fallbacks. Chesterton's Fence before removing code. No abstraction before 3 real examples.
- Never kill `node`. Agents stop only processes they started.
- Go + Wails, macOS only. Paste needs Accessibility; copy must work without it. Developer ID signing. API keys never in the binary (Keychain). Keep MIT attribution.
- Pin exact Wails versions, never `@latest`. Upgrade between phases and re-run the native checklist. Keep Wails code in `internal/shell`.
- Browser UAT through `dev-browser`; edits go through a GSD workflow; Ponytail applies to code-writing agents.

`.claude/CLAUDE.md` still pins beta.30 and describes it as the newest line. Update the pins in the upgrade commit (CONTEXT lists the file).

## Architectural Responsibility Map

| Capability | Primary tier | Secondary | Rationale |
|------------|--------------|-----------|-----------|
| Wails upgrade, tray item crash fix | Go app shell (`internal/shell`) | build/CI files | Only the shell touches menus |
| Cancelled-search error | Go service (`GifService`) | Panel webview (listener) | Go decides the reply; the runtime raises the leftover rejections in JS |
| Login item status | Go service + macOS | Settings webview (poll, stale guard) | OS owns the truth |
| Setup card hotkey text | Panel webview | Go (`Snapshot.hotkeys`) | Data already exists; only freshness is missing |
| Klipy file actions | Go (`ActionService`) | Panel and Settings webviews | Gate is enforced in Go, mirrored in UI |
| Ad flag | Go (Klipy mapper, `provider.Gif`) | Library JSON, webview badge | One field flows end to end |

## Standard Stack

### Core

| Package | From | To | Published | Evidence |
|---------|------|----|-----------|----------|
| `github.com/wailsapp/wails/v3` | `v3.0.0-beta.30` | `v3.2.0` | 2026-12-23T20:25Z (module proxy, `@latest`, hash `4dadd118`) | [RAN] |
| `wails3` CLI (same module) | `v3.0.0-beta.30` | `v3.2.0` | same | [RAN] installed into a scratch GOBIN |
| `@wailsio/runtime` | `3.0.0-beta.30` | `3.2.0` | 2026-12-23T20:29Z (npm `latest`) | [RAN] |

GitHub releases show v3.0.0 (2026-10-26), v3.1.0 (2026-11-01), v3.2.0 (2026-12-23, "Latest"). Nightlies `v3.3.0-nightly.*` exist; do not use them. [SOURCE]

No new dependencies. Nothing else needs to move.

**Commands (inside the upgrade plan):**

```bash
go get github.com/wailsapp/wails/v3@v3.2.0 && go mod tidy
pnpm --dir frontend add @wailsio/runtime@3.2.0 --save-exact
```

Result [RAN]: `go` directive `1.25.0` to `1.26.0`; `golang.org/x/sys` 0.46 to 0.48; tidy drops `adrg/xdg`, `mattn/go-colorable`, `mattn/go-isatty` and adds `ebitengine/purego v0.11.3`, `golang.org/x/term v0.46.0` (all indirect). Only the runtime lines change in `pnpm-lock.yaml`. `toolchain go1.27.2` is left as is.

Recommended extra line: bump `toolchain` to `go1.27.5` (the installed Go). The v3.0.0 release notes recommend 1.26.10 or 1.27.3+ for a `crypto/x509` fix [SOURCE]. CI reads `go.mod`, so it follows. All local builds here already used 1.27.5 [RAN].

## Package Legitimacy Audit

| Package | Registry | Age of this version | Downloads | Source repo | Verdict | Disposition |
|---------|----------|---------------------|-----------|-------------|---------|-------------|
| `@wailsio/runtime@3.2.0` | npm | 6 days | 92,838/wk | github.com/wailsapp/wails | SUS (`too-new`), no postinstall | Flagged: planner adds `checkpoint:human-verify` |

**Removed [SLOP]:** none. **Flagged [SUS]:** `@wailsio/runtime`, only for age. It is an existing dependency from the official repo, and CONTEXT names 3.2.0, so the checkpoint is a one-line confirmation.

Side finding [RAN]: `frontend/.npmrc` sets `minimum-release-age=10080`, but pnpm 12.6.0 does not read it (`pnpm config get minimum-release-age` prints `undefined`; the 6-day-old version installed). The 7-day mark passes about 2026-12-30T20:29Z. Out of scope to fix here.

## RELS-08: trial upgrade results

### What was run on 3.2.0 (scratch copy) [RAN]

| Check | Result |
|-------|--------|
| `go vet`, `go test`, `go test -race` on `. ./internal/...` | pass |
| `golangci-lint`, `gofmt`, `go mod tidy -diff` | 0 issues, clean |
| Desktop production and dev builds (CGO, minos 13.0) | built; linker warnings identical to beta.30 |
| `-tags server` build | built |
| `wails3 task darwin:package` (3.2.0 CLI) | ad-hoc signed `.app` produced, `Info.plist` keys unchanged; `.app` then deleted |
| Frontend build, `node --test`, `svelte-check` | built; 103/103; 0 errors |
| `scripts/smoke-browser-loop.sh` | SMOKE OK |
| All 35 `scripts/uat/*.js` | 33 pass; the 2 failures also fail on beta.30 (version string), and pass with `1.0.1` |

Compile errors: none. Changed APIs that hit our code: none. Failing Go or frontend tests: none.

### Changed generated bindings [RAN]

One new file, `frontend/bindings/events/index.ts` (imports the module's `eventcreate.js`). Commit it. All method IDs and models are unchanged. Regenerating with beta.30 gives no diff, so the committed bindings are current.

### The one real break: `RemoveAccelerator` crashes [RAN]

A probe test calling `RemoveAccelerator()` passes on beta.30 and aborts on 3.2.0: `NSInvalidArgumentException: +[NSString stringWithUTF8String:]: NULL cString` (`menuitem_darwin.go:407`, `menuitem.go:303`). Upstream fixed it in wailsapp/wails#6893, merged 2026-12-28, which is after v3.2.0 and in no stable release. [SOURCE]

Our call site, `internal/shell/shell.go:175-183`:

```go
func (s *Shell) SetOpenAccelerator(accel string) {
	if accel == "" { // SetAccelerator("") is an error; a rebuilt menu omits the removed key equivalent
		s.openItem.RemoveAccelerator()
```

Reached from `main.go` at `ApplicationStarted` when macOS refused the Open hotkey (the app would crash at every launch), and from `OnOpenHotkey("")` after a failed rebind.

**Fix (not yet compiled).** Keep two tray items and toggle visibility; never call `RemoveAccelerator`:

```go
// openItem shows the Open hotkey; openPlain replaces it while there is none.
// Never call RemoveAccelerator: Wails 3.2.0 crashes on it (wailsapp/wails#6893).
func (s *Shell) SetOpenAccelerator(accel string) {
	s.openItem.SetHidden(accel == "")
	s.openPlain.SetHidden(accel != "")
	if accel != "" {
		application.InvokeSync(func() { s.openItem.SetAccelerator(accel) }) // AppKit: main thread only
	}
}
// New(): add openPlain next to openItem, same label and OnClick, .SetHidden(true)
```

`SetHidden` is already used this way for `updateItem`. Verify with `grep -rn RemoveAccelerator internal main.go` returning nothing.

### 3.2.0 behaviour changes against what we rely on [SOURCE]

Compared `pkg/application` in the two module versions.

| Area | Finding | Action |
|------|---------|--------|
| Panel window class, non-activating | `webview_panel_darwin.m` unchanged except a `!purego` build tag | Native check |
| `HideOnFocusLost`, hook order | Same: hooks run first and `Cancel()` stops listeners (`webview_window.go`, `setupHideOnFocusLost`, `HandleWindowEvent`) | None (useful for Phase 6) |
| Window centering, position | `SetPosition` path byte-identical; our panel does not use `Center`. `SetRelativePosition` changed, unused | None |
| Webview painting | `webview_window_darwin.m` changes `suppressesIncrementalRendering` on macOS 26+ and page zoom | Native check: first show paints correctly |
| Tray | Left-click-opens-menu change is Linux only; macOS `systrayPreClick` is identical. `StatusItemController` renamed, menu open/close callbacks added | Native check |
| Autostart | `autostart*.go` identical | None |
| Global shortcuts | Same logic, helpers moved to a shared file | Native check |
| Single instance | Lock now released at the start of shutdown, so a relaunch during quit starts a new instance that may overlap `staging.Clear` | Accept |
| Quit | Windows destroyed without running `WindowClosing` hooks | None |
| Server mode | Runtime calls need POST and a same-host or allowed Origin; loopback Host check | Works with our Vite proxy and smoke curls [RAN] |

Release notes since beta.30 also add a fix for `wails:` messages from iframes (security) and stop `WindowDidUpdate` event spam. [SOURCE]

### The globally installed beta.30 CLI

`~/go/bin/wails3` is beta.30 and was not touched [RAN]. Taskfiles call `wails3` by name, and a beta.30 CLI would not emit `bindings/events/index.ts`.

- Agent steps: `GOBIN=<scratch dir> go install github.com/wailsapp/wails/v3/cmd/wails3@v3.2.0`, prefix that directory to `PATH`, and check `wails3 version` prints `v3.2.0` before any `wails3` step.
- The user's signed build (`wails3 task install:dev`) needs the CLI too. Make it an explicit user step: `go install github.com/wailsapp/wails/v3/cmd/wails3@v3.2.0`. It replaces the global binary for every project on this Mac.

### Pins to change (upgrade commit)

`go.mod`, `go.sum`; `frontend/package.json`, `frontend/pnpm-lock.yaml`; `frontend/bindings/events/index.ts` (new); `.github/workflows/release.yml` lines 78 and 134; `README.md` lines 8, 109 ("Go 1.25 or later" to 1.26), 112; `.claude/CLAUDE.md` pins; `internal/shell/shell.go`. `ci.yml` needs no edit (`go-version-file: go.mod`). `docs/releasing.md` carries no version string.

`wails3 task darwin:package` rewrites `build/darwin/Assets.car` and `build/windows/icon.ico`. Do not commit those. [RAN]

### Native checks (user, signed dev build)

ROADMAP criterion 1: hotkey and typing with the previous app still focused; over a full-screen app; click-away and Esc; copy; Cmd+Enter paste; tray menu (Open item shows the shortcut, only one Open item visible); hotkey rebind; launch at login. In the same session: the FIXS-02 login item checks and one real Klipy copy and paste.

## Architecture Patterns

### Data flow for this phase

```
Klipy JSON --mapper(ad = type=="ad")--> provider.Gif --bindings--> panel tile/details
                                             |                        |
                                             v                        v
                             favorites.json / recents.json     ActionService (no gate) -> staging -> pasteboard

keystroke/tab switch -> cancel() -> CancelCall POST -> Go ctx cancelled -> GifService returns nil
                                         \-> reply already sent / not yet registered -> runtime rejects -> panel listener swallows

macOS login item --(2 s poll / focus)--> LoginItemStatus --(stale gate)--> SettingsApp.snap.launchAtLogin
Hotkeys.Start -> Snapshot.hotkeys.open <-- re-read on panel:show <-- panel
```

No new files are required. `lib/stale.ts` (below) is the only suggested addition.

### FIXS-01: how the runtime rejects, and the fix

3.2.0 runtime (`cancellable.js`): `cancel()` rejects at once with `CancelError`, then sends `CancelCall` as a separate POST. If the original request later **rejects**, the runtime does `void Promise.reject(new CancelledRejectionError(...))`. No `.catch` on our chain can see it. A later success is discarded. Go side (`messageprocessor_call.go`): `CancelCall` cancels the context only if the call is already registered, and there is no `ctx.Err()` check after the method, so a nil error returns success. [SOURCE]

Reproduced on 3.2.0 server build with a headless browser [RAN] (`pageerror` count for `CancelledRejectionError`):

| Ordering | No fix | Go fix only | Go fix + listener |
|----------|--------|-------------|-------------------|
| Cancel arrives while Go is running | 1 | 0 | 0 |
| Go already failed, reply still in flight | 1 | **1** | 0 |
| `CancelCall` arrives before the call, call then fails | 1 | **1** | 0 |

(The listener alone, without the Go fix, also gave 0 in all three.)

**So the locked Go fix alone does not work.** The smallest complete fix is the locked Go change plus a listener. The listener is not a `.catch`, so it does not contradict the CONTEXT reasoning, but it goes beyond the locked decision. Say so in the plan.

Go (`internal/services/gifs.go`), tested as written; pass `ctx` from `Search` and `Trending` into `call`:

```go
if err != nil && ctx.Err() != nil {
	return provider.Page{}, nil // the webview cancelled: an error now would surface as an unhandled rejection
}
if err == nil && id == provider.GIPHY {
```

Place it after the `MarkRejected` block, so a real key rejection is still recorded.

Panel (`frontend/src/main.ts`), listener logic tested by injection into the page:

```ts
// The runtime raises this itself for a call we cancelled; the result is unwanted either way.
window.addEventListener('unhandledrejection', (e) => {
  if (e.reason?.name === 'CancelledRejectionError') e.preventDefault();
});
```

Only `latest()` and `cancel()` in `lib/api.ts` cancel binding calls, and only in the panel.

**Verification.** `page.route` did not intercept the runtime calls in this `dev-browser`; wrapping `window.fetch` inside the page did. Add a UAT that delays the first Search response (method ID `3209641698`) on a `q` containing `boom`, types a second query, and asserts no `pageerror`. Working script (scratch, ports 8189/9345): `/private/tmp/claude-501/s/175178840109/scratchpad/p5/scripts/repro2.js`. Add a Go unit test for a cancelled context returning `(Page{}, nil)` and not calling `Clips.Trigger`.

### IN-F03 (`scripts/uat/18-backstops.js`)

`18-backstops` results on 3.2.0 [RAN]: 20/20 with the Go fix (127 s); 20/20 **without** any fix (125 s). The earlier "1 in 4" flake did not reproduce. Keep the 20-run criterion, but do not treat it as proof of FIXS-01.

```bash
for i in $(seq 20); do bash scripts/smoke-browser-loop.sh --uat scripts/uat/18-backstops.js || break; done
```

About 6 s per run; each run builds the server binary and starts Vite itself, on ports 8089 and 9245 (it refuses if taken).

Two edits:
1. **Section (d) ordering race:** open page A and wait for `section.content[aria-busy=false]` **before** choosing the two actions in B, then poll the hints with `waitForFunction` (the pattern in `18-default-actions.js`).
2. **Section (b) hand-copied strings:** build the list from the real functions. This works through Vite [RAN]: `await B.evaluate("import('/src/lib/errors.ts').then(m => [...])")` using `keySavedText`, `keyRemovedText`, `keyRemoveFailedText`, `keyMessage`, `testKeyMessage`, `revokedMessage` as each card shows them.

### FIXS-02: login item

3.2.0 facts [SOURCE] (`autostart_darwin.go`, `autostart_darwin_smappservice.go`):
- `IsEnabled()` turns "requires approval" into `false, nil`, then also checks for a LaunchAgent plist. It cannot tell "switched off" from "never registered".
- `Enable()` returns `SMAppService register: <localizedDescription>`. The NSError code is dropped.
- Apple's `SMAppService.h` says `register` returns `kSMErrorLaunchDeniedByUser` when the service is not approved by the user.

The UI-SPEC rule assumes "enable succeeds, then reads off". Apple's header points to an **error** instead. Handle both. Whether a user-disabled login item behaves this way is [ASSUMED] until the native check.

Plan shape:

1. **Go status method**, like `AccessibilityStatus` but with an error so a failed read keeps the last value: `func (s *SettingsService) LoginItemStatus(ctx) (bool, error) { return s.Autostart.IsEnabled() }`. Do not poll `Snapshot()`: it reports a failed read as unchecked (`settings.go`: `LaunchAtLogin: on && err == nil`), and replacing the whole snapshot every 2 s resets optimistic controls in other rows.
2. **Switched-off error in `SetLaunchAtLogin`** (only when `on`): after `apply()`, if the item reads off and either `apply` returned nil or macOS reports requires-approval, return a new `SettingsError` kind before `Store.Update`. Do **not** call `Disable()` there: it would remove the entry the message tells the user to switch on. Requires-approval needs a small native call, `LoginItemNeedsApproval() bool` on `platform.Platform` (`[SMAppService mainAppService].status == SMAppServiceStatusRequiresApproval`; darwin, stub, fake). Without it, the error path shows only the generic "Couldn't change Open at login."
3. **Poll in `SettingsApp.svelte`**, which owns `snap`. One `$effect` while `active === 0 && visible`: read now, `setInterval(read, 2000)`, `window` `focus` listener, clean up on exit. `visible` follows `settings:show` / `settings:hide`. Write only `snap.launchAtLogin`; an equal value changes nothing.
4. **Stale guard shared by the poll and the show re-read (fixes IN-01).** Not compiled:

```ts
// lib/stale.ts: drop reads overtaken by a newer settings:changed or by a toggle in flight.
let gen = 0;
let holds = 0;
export const bump = () => void gen++;           // on every settings:changed
export function hold(): () => void {            // around a set call; call the result when it settles
  holds++; gen++;
  return () => { holds--; gen++; };
}
export async function fresh<T>(read: () => Promise<T>): Promise<T | undefined> {
  const at = gen;
  if (holds) return undefined;
  const v = await read();
  return at === gen && !holds ? v : undefined;
}
```

5. **Clear the old row error on a value change** in `GeneralPane`: watch a `$derived` of `initial.launchAtLogin`, not `initial` itself, because every `settings:changed` replaces the object.

Testing: Go unit tests with `fakeAutostart` (`settings_test.go`, add a "stays off" switch) for the new kind; `node --test` for `stale.ts`; UAT simulates an outside change and a late read by rewriting the `LoginItemStatus` response with the same in-page `fetch` wrap. `window._wails.dispatchWailsEvent({name:'settings:show'})` fires the show path in a browser page [RAN: function exists]. No change to `wire_server.go` is needed.

`ApplyStartup` calls `Enable()` at every launch while the saved pref is on and the item reads off. With the pref on and the item switched off in System Settings, what macOS does then is a native check (UI-SPEC lists it).

### FIXS-03: startup race confirmed [SOURCE]

`main.go` calls `hk.Start(...)` inside the `ApplicationStarted` listener. Wails runs application event listeners in goroutines, with no ordering against webview calls. `panel` `main.ts` reads `snapshot()` once at load, `Start` emits nothing, and `panel:show` does not re-read. So a snapshot with `hotkeys.open == ""` can stick until some settings write. Not observed in a running app; the server build calls `Start` before `Run`, so a browser cannot show it naturally.

**Smallest fix:** in the `panel:show` handler in `App.svelte`:

```ts
snapshot().then(onSettings).catch(() => {}); // Start emits no settings:changed; never stale on a show
```

Prefer this over emitting after `Start`: an event sent after the first snapshot but before the page subscribes is lost. `settings:show` already re-reads the same way. Rebinds arrive live through `settings:changed`.

Then in `SetupCard.svelte` line 95, replace the hard-coded `⌃⌥⌘G` with `glyphs(openHotkey)` passed as a prop (not-bound variant and width 576px per UI-SPEC). UAT: `FAKE_HOTKEY_FAIL=Cmd+Ctrl+Option+G` for the unbound line; rebind in the Settings page and watch the card.

The unbound state is exactly the one that crashes 3.2.0 without the shell fix.

### KLPY-01: complete removal list

| File | What goes |
|------|-----------|
| `internal/services/actions.go` | `KlipyFileActionsCleared` const (42-45), field (58-59), `gated()` (101-108), 5 calls (Copy, Paste, Download, CopySquare, PasteSquare) |
| `internal/services/errors.go` | `"klipy_gated"` (31) |
| `internal/services/settings.go` | field (46), `Snapshot.KlipyFileActions` (267), assignment in `snapshotOf` |
| `main.go` | the two assignments and comment |
| `internal/services/actions_test.go` | `TestGatedKlipyFileActions`, `TestGatedKlipyTextStillWorks`; the `s.KlipyFileActions = true` line in `klipyService` |
| `internal/services/settings_test.go` | gate assertion near line 1502 |
| `frontend/bindings/.../services/models.ts` | regenerate |
| `frontend/src/lib/actions.ts`, `actions.test.ts` | `gated` in `ActionCtx`, `files` filter on 5 rows, its test |
| `frontend/src/lib/prefs.ts`, `prefs.test.ts` | `klipyFileActions`, link fallback, `FILE_ACTIONS` |
| `frontend/src/lib/errors.ts`, `errors.test.ts` | `klipyGatedText`, T11 test |
| `frontend/src/App.svelte` | import, `KLIPY_GATED_TOAST_MS`, comment (118), `gated:` in ctx, `klipy_gated` branch, check in `downloadItem` |
| `frontend/src/settings/GeneralPane.svelte` | `gated` derived and helper |
| `frontend/src/settings/DownloadsPane.svelte` | note and `.section-helper` style |
| `README.md` line 95 | the limitation |
| `scripts/smoke-browser-loop.sh` ~279-292 | replace the refusal assertion with: `Copy(klipy item)` returns 200 and stages a file |
| `scripts/uat/18-default-actions.js` | header line 5, the helper assertion (35), the gated block (~56-83): expect the chosen actions, all file rows, and a successful ⌘S |

Keep the Klipy 30 s grace delete (`expire`, `KlipyPasteGrace`): CONTEXT says cleanup is unchanged. Leave the historical `docs/release-notes-1.0.*.md` alone. The next release notes should say Klipy file actions are on.

See "Gate-open trial" below for what actually fails.

### KLPY-03: the `ad` flag

Path: Klipy JSON `type` (already decoded) to `provider.Gif` to generated TS model to library JSON to Tile and Details.

```go
Ad bool `json:"ad,omitempty"` // provider.Gif: Klipy marks the item as an ad
// klipy.go item literal: Ad: d.Type == "ad"
```

Touch list: `internal/provider/provider.go`; `internal/provider/klipy/klipy.go` and `klipy_test.go` (the expected `sponsored-1` needs `Ad: true`); bindings `provider/models.ts`; `Tile.svelte` (badge and name `{title or "GIF n"}[, {provider}], ad[, favorite]`); `DetailsPane.svelte` (badge); `lib/format.ts` `providerLine` plus `format.test.ts` (`Klipy · Ad`); `fakeapi.go` `klipyGifs` (change one existing item's `Type` to `"ad"`, do not add items) and a UAT assertion.

**Library compatibility** [RAN], using the store code that is identical to v1.0.1:
- Old file, new app: the field is absent, so `Ad` is false. `Version` stays 1.
- New file, old app: loads (`unreadable=[]`, 1 favorite; `json.Unmarshal` ignores unknown fields). The old app **drops** `ad` when it next rewrites the file. Acceptable.

`ad` is a bool from vendor JSON; no injection surface. Real Klipy ads may mostly be HTML items, which the mapper already skips, so the label may rarely appear [ASSUMED]. An ad whose media is not on `klipy.com` is refused by the staging and library allowlist (`staging.go` `under("klipy.com")`) [SOURCE]; with the gate gone, such an item would fail to copy with the normal error.

### Gate-open trial

Set `KlipyFileActionsCleared = true` in scratch (the frontend reads the same flag, so this behaves like removal) and ran everything [RAN]:

- UAT: 34 of 35 pass. Only `18-default-actions.js` fails. (The `20-update*` version strings were fixed in that copy.)
- Smoke: fails only at the gated assertion, with `HTTP 200, staged 0 -> 1` and `"copied":true`, which is the assertion to write instead. The script stops there, so the checks after it were not run with the gate open.
- `13-details.js` and the other Klipy scripts pass with the longer action menu.

## Don't Hand-Roll

| Problem | Don't build | Use instead |
|---------|-------------|-------------|
| Clearing a tray accelerator | Own NSMenuItem cgo, or a fork or nightly of Wails | Two items with `SetHidden` |
| Stopping the leftover rejection | Replacing the runtime's `CancellablePromise` | The `unhandledrejection` listener |
| Login item registration | Own SMAppService register/unregister | `app.Autostart`; add only the one status read |
| Old/new library files | A version bump or migration | An `omitempty` field |
| Hotkey glyphs | A second formatter | `glyphs()` in `lib/hotkeys.ts` |

## Runtime State Inventory

| Category | Finding |
|----------|---------|
| Stored data | Library JSON gains an optional field; no migration [RAN] |
| Live service config | None |
| OS-registered state | Login item and Accessibility grant are bound to bundle id and signing identity, both unchanged [ASSUMED]; native check covers them |
| Secrets | None change |
| Build artifacts | Global `wails3` is beta.30 (see CLI handling); stale `bin/` binaries are rebuilt by the scripts |

## Common Pitfalls

1. **Trusting green builds for the upgrade.** The crash compiles and passes every test. Only the native menu call shows it.
2. **Wrong `dev-browser`.** `/opt/homebrew/bin/dev-browser` is 1.0.0 (Puppeteer; no `setViewportSize`), installed 2026-12-29, and fails all 35 scripts. The scripts need 0.2.9 (Playwright): run with `PATH=/Users/ken/.nvm/versions/node/v24.22.1/bin:$PATH`. Do not change global installs. The installed `dev-browser` skill documents 1.0, so UAT agents must be told. [RAN]
3. **Stale UAT version string.** `20-update.js:26` and `20-update-fail.js:18,24` say "You have 1.0.0."; `updates.go` says `1.0.1`. Fix in the harness plan. [RAN]
4. **Reading 20 green runs as proof of FIXS-01.** See IN-F03.
5. **Committing packaging side effects** (`Assets.car`, `icon.ico`).
6. **`zsh` does not split `$(go list ...)`.** Use `PKGS=($(go list . ./internal/...))`. Never `go build ./...`.

## State of the Art

| Old | Current | Impact |
|-----|---------|--------|
| Wails beta nightlies | Stable 3.x since 2026-10-26 | Pin a release tag |
| `RemoveAccelerator` safe on beta.30 | Crashes in 3.2.0; fixed after it on master | Revisit the two-item workaround at the next upgrade |

## Assumptions Log

| # | Claim | Risk if wrong |
|---|-------|---------------|
| A1 | A login item switched off in System Settings makes `register` fail or leaves status "requires approval" | The switched-off message never shows, or shows wrongly. Native check |
| A2 | DOM `window` `focus` fires when the Settings window regains focus in WKWebView | None visible: the 2 s poll covers it |
| A3 | `unhandledrejection` + `preventDefault` behaves in WKWebView as in the headless browser | Only a console message remains |
| A4 | Real Klipy ads carry `type: "ad"` (taken from the project's test fixture) | Label never appears |
| A5 | Hidden tray items do not fire key equivalents; `SetHidden` updates the live 3.2.0 status menu | Two Open items or none; native check |
| A6 | TCC and login item grants survive the upgrade | User re-grants once |

## Open Questions (RESOLVED)

1. **Listener beyond the locked Go fix.** It is required for two of three orderings. Recommendation: include both and note it in the plan. **RESOLVED:** both, per the CONTEXT [Search error] amendment; 05-02 Task 1.
2. **The native requires-approval call.** It adds one method to `platform.Platform` beyond UI-SPEC's rule. Recommendation: include it; without it the documented macOS error path shows the generic message. **RESOLVED:** included, per the CONTEXT [Login item] amendment; 05-03 Task 1.
3. **`ApplyStartup` against a user who switched the item off.** Observe at the native check; change nothing now. **RESOLVED:** observed in 05-07 Task 2, steps 16 to 20.

## Environment Availability

| Dependency | Available | Version | Note |
|------------|-----------|---------|------|
| Go | yes | 1.27.5 | |
| Node | yes | 24.22.1 | |
| pnpm | yes | 12.6.0 | |
| `golangci-lint` | yes | 2.14.0 (`~/go/bin`) | |
| `wails3` CLI | yes, **wrong version** | beta.30 | see CLI handling |
| `dev-browser` 0.2.9 | yes, **not first on PATH** | nvm bin | required by all UAT scripts |

No blocking gaps. Universal build, DMG, signing and notarization were not run.

## Security Domain

ASVS level 1.

| Category | Applies | Control |
|----------|---------|---------|
| V2 Authentication, V3 Session | no | local app |
| V4 Access control | no | |
| V5 Input validation | yes | existing `library.Validate` and media host allowlist; `ad` is a bool |
| V6 Cryptography | no change | keys stay in Keychain |

| Threat | STRIDE | Mitigation |
|--------|--------|-----------|
| Klipy file actions now download vendor media | Tampering | unchanged staging allowlist, size and type checks |
| Ad item pointing at a third-party host | Spoofing | refused by the `klipy.com` allowlist |
| Listener hiding real errors | Repudiation | filters on the one error name only |
| Server mode request forgery | Tampering | not shipped; 3.2.0 adds origin and Host checks |

The Klipy "no retained copies" term is a policy risk the user accepted (CONTEXT). Do not reopen it in plans.

## Sources

- `proxy.golang.org` and `registry.npmjs.org` version data; GitHub releases v3.0.0 to v3.2.0 and PR #6893
- Module source: `~/go/pkg/mod/github.com/wailsapp/wails/v3@v3.2.0` and `@v3.0.0-beta.30` (`pkg/application`)
- `@wailsio/runtime@3.2.0` `dist/calls.js`, `cancellable.js`, `events.js`
- Apple `SMAppService.h` (Xcode SDK) and developer.apple.com `SMAppService.register()`
- Repo source and planning files cited by path above

## Metadata

**Confidence:** upgrade build and browser behaviour HIGH; fixes: FIXS-01 HIGH, FIXS-02 MEDIUM (native behaviour unverified), FIXS-03 MEDIUM (race read from source, not observed); Klipy HIGH.
**Valid until:** 2027-01-12. Re-check for a Wails 3.2.x or 3.3.0 that includes #6893 before the upgrade commit.
