# Phase 5: Stable Base & Klipy File Actions - Pattern Map

**Mapped:** 2026-12-29
**Note:** mostly deletions and small edits. Excerpts only where new code is written. Line numbers are pre-upgrade HEAD (fd7fad3).

## File Classification

### New code

| New/Modified File | Role | Data Flow | Closest Analog | Match |
|---|---|---|---|---|
| `internal/shell/shell.go` (second Open item) | shell | event-driven | `updateItem`, same file | exact |
| `internal/platform/{platform.go, platform_darwin.go, .h, .m, platform_stub.go, fake.go}` (`LoginItemNeedsApproval`) | native adapter | request-response | `AccessibilityTrusted`, same files | exact |
| `internal/services/{settings.go, errors.go, settings_test.go}` (`LoginItemStatus`, new kind) | service | request-response | `AccessibilityStatus`, `errNotInApplications` | exact |
| `frontend/src/lib/stale.ts` + `stale.test.ts` (new) | utility | event-driven | `lib/searches.ts` + `searches.test.ts` | role-match |
| `frontend/src/settings/SettingsApp.svelte` (poll), `GeneralPane.svelte`, `lib/api.ts` | component | polling | `readAX`/`stopAX` in `GeneralPane.svelte` | exact |
| `frontend/src/main.ts` (`unhandledrejection`) | bootstrap | event-driven | none | none |
| `internal/services/gifs.go`, `settings_test.go`/gifs test | service | request-response | `call`, same file | exact |
| new UAT `scripts/uat/*.js` (delayed search, login item) | test | request-response | `scripts/uat/18-default-actions.js` | role-match |
| `internal/provider/provider.go`, `provider/klipy/klipy.go` (+test), `fakeapi/fakeapi.go` (`ad`) | model/mapper | transform | `IsClip` / optional `omitempty` fields | exact |
| `components/{Tile,DetailsPane}.svelte`, `lib/format.ts` (+test) | component | transform | `isClip` badge | exact |
| `components/SetupCard.svelte`, `App.svelte` | component | request-response | `settings:show` re-read in `SettingsApp.svelte` | exact |
| `frontend/bindings/**` | generated | - | regenerate with wails3 3.2.0, never hand-edit | - |

### Deletions and small edits (one line each)

| File | Change |
|---|---|
| `internal/services/actions.go` | drop const, field, `gated()` and its 5 calls |
| `internal/services/errors.go` | drop `klipy_gated` |
| `internal/services/settings.go` | drop field, `Snapshot.KlipyFileActions`, its assignment |
| `main.go` | drop the two gate assignments and comment |
| `internal/services/{actions,settings}_test.go` | drop gate tests and assertions |
| `frontend/src/lib/{actions,prefs,errors}.ts` + tests | drop `gated`, link fallback, `FILE_ACTIONS`, `klipyGatedText` |
| `frontend/src/App.svelte` | drop toast constant, `klipy_gated` branch, `gated:` ctx, `downloadItem` check |
| `settings/GeneralPane.svelte`, `settings/DownloadsPane.svelte` | drop `gated` derived, helper, note and style |
| `README.md` | drop limitation; update Wails and Go versions |
| `scripts/smoke-browser-loop.sh` (~279-292) | refusal assertion becomes: Copy returns 200 and stages a file |
| `scripts/uat/18-default-actions.js` (lines 5, 35, 56-83) | expect chosen actions, all file rows, successful Cmd+S |
| `scripts/uat/18-backstops.js` | IN-F03 ordering fix, build strings from `lib/errors.ts` |
| `scripts/uat/20-update{,-fail}.js` | version string 1.0.0 to 1.0.1 |
| `go.mod`, `go.sum`, `frontend/package.json`, `pnpm-lock.yaml`, `.github/workflows/release.yml`, `.claude/CLAUDE.md` | version pins |

## Pattern Assignments

### Tray: second Open item (`internal/shell/shell.go`)

Analog, lines 110-113 and 186-193. Items are added in menu order, so add `openPlain` directly after line 110 (not at the end):

```go
s.openItem = menu.Add("Open Gifsmith").OnClick(func(*application.Context) { s.Show() })
...
s.updateItem = menu.Add("Update to Gifsmith…").SetHidden(true).OnClick(func(*application.Context) { s.RevealUpdates() })

// SetHidden dispatches to the main thread itself, so no lock and no InvokeSync.
s.updateItem.SetHidden(true)
```

Lines 176-183 (`SetOpenAccelerator`) lose `RemoveAccelerator` and `trayMenu.Update()`; keep `application.InvokeSync` around `SetAccelerator`. Replacement body is in RESEARCH "RELS-08". `trayMenu` may then be unused; delete it if so.

### Platform method `LoginItemNeedsApproval() bool`

Five places, following `AccessibilityTrusted`:

```go
// platform.go:37-38 (interface, with doc comment)
// AccessibilityTrusted reports the AX grant; prompt=true raises the system prompt.
AccessibilityTrusted(prompt bool) bool

// platform_darwin.go:79-85
func (darwin) AccessibilityTrusted(prompt bool) bool {
	...
	return C.gsAXTrusted(p) != 0
}

// platform_darwin.h:10
int gsAXTrusted(int prompt);

// platform_stub.go:18
func (stub) AccessibilityTrusted(bool) bool   { return false }

// fake.go: settable field (like Trusted) + Note
func (f *Fake) AccessibilityTrusted(prompt bool) bool {
	f.Note("AccessibilityTrusted:" + strconv.FormatBool(prompt))
	return f.Trusted
}
```

```objc
// platform_darwin.m:125-132
int gsAXTrusted(int prompt) {
    int trusted = 0;
    @autoreleasepool {
        ...
    }
    return trusted;
}
```

New requirement with no precedent here: `platform_darwin.go` LDFLAGS are `-framework Cocoa -framework Carbon -framework ApplicationServices`. `SMAppService` needs `-framework ServiceManagement` added, plus `#import <ServiceManagement/ServiceManagement.h>` in the `.m`. Deployment target is already 13.0.

### SettingsService: status method and error kind

Status method analog, `settings.go:565-568` (add the `error` return so a failed read keeps the last value):

```go
// AccessibilityStatus reports the Automatic paste grant without prompting.
func (s *SettingsService) AccessibilityStatus(ctx context.Context) bool {
	return s.Platform.AccessibilityTrusted(false)
}
```

Error kind, `errors.go:105-113` (add the `var` here, and the message in the `settingsText` map above `Error()`):

```go
errAutostartFailed   = &SettingsError{Kind: "autostart_failed"}
errNotInApplications = &SettingsError{Kind: "not_in_applications"}
```

Insertion point, `settings.go:524-529`, after `apply()` and before `Store.Update`:

```go
was, wasErr := s.Autostart.IsEnabled()
if err := apply(); err != nil {
	log.Printf("autostart: %s failed", op)
	return s.Snapshot(ctx), errAutostartFailed
}
```

The requires-approval case must also be reached when `apply()` returns an error, so it cannot sit only after this block. Do not call `Disable()` there.

Frontend message mapping, `GeneralPane.svelte` `toggleLogin` (add one arm):

```ts
} catch (e) {
  launchAtLogin = initial.launchAtLogin;
  const kind = settingsError(e)?.kind;
  loginError =
    kind === 'not_in_applications'
      ? 'Move Gifsmith to the Applications folder, then try again.'
      : ...
```

Tests: `settings_test.go:635-669` `fakeAutostart` (add a "stays off" field), `671-693` `TestSetLaunchAtLogin`, and `798-815`:

```go
f := newSettings(t, "")
fake := &platform.Fake{}
f.svc.Platform = fake
```

The server build's `memAutostart` is in `wire_server.go:133-155`; no change needed.

`lib/api.ts` wrapper, same shape as line 43:

```ts
// The Automatic paste grant, read without prompting.
export const accessibilityStatus = () => SettingsService.AccessibilityStatus();
```

### Polling (`SettingsApp.svelte`)

Analog, `GeneralPane.svelte:62-107`:

```ts
let visible = !document.hidden;
let alive = true;
async function readAX() {
  let on: boolean;
  try {
    on = await accessibilityStatus();
  } catch {
    return; // keep the last status; a running poll tries again
  }
  if (!alive) return;
  ...
  else axTimer ??= setInterval(readAX, 2000);
}
function stopAX() { clearInterval(axTimer); axTimer = undefined; }
// onMount
const offShow = Events.On('settings:show', () => { visible = true; readAX(); });
const offHide = Events.On('settings:hide', () => { visible = false; stopAX(); });
return () => { alive = false; offShow(); offHide(); stopAX(); };
```

Unlike `readAX`, the login poll keeps running while on or off. `visible` must be `$state` if a `$effect` depends on it.

Code the stale guard must wrap, `SettingsApp.svelte:32-40`:

```ts
const offChanged = Events.On('settings:changed', (e) => (snap = e.data as SettingsSnapshot));
const offShow = Events.On('settings:show', async () => {
  try {
    snap = await snapshot();
  } catch {
    // keep the last snapshot; settings:changed still updates it
  }
});
```

`GeneralPane` overrides are writable `$derived` (`let launchAtLogin = $derived(initial.launchAtLogin);`); follow that.

### `lib/stale.ts` + `stale.test.ts`

Analog `lib/searches.ts`: header comment stating purpose and "No Svelte or DOM imports so node --test can load it", named exports only. Test header, `searches.test.ts:1-3`:

```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chipsVisible, shouldSave, CHIP_MAX } from './searches.ts';   // .ts extension required
```

`pnpm test` picks up `src/lib/*.test.ts` automatically. Code sketch is in RESEARCH "FIXS-02" step 4.

### Cancelled search (`gifs.go`, `main.ts`)

`gifs.go` `Search`/`Trending` pass a closure to `call(op, p, get)`; `call` has no `ctx` today, so add it as the first parameter. The new check goes after the `KeyRejected` / `MarkRejected` block and before:

```go
if err == nil && id == provider.GIPHY {
	s.Clips.Trigger()
}
return page, err
```

`main.ts` currently has no listeners. Add the RESEARCH snippet above `await snapshot()`. Panel only (`settings/main.ts` does not cancel calls).

### New UAT script

Analog `scripts/uat/18-default-actions.js:1-21`. Header line 2 is parsed by the runner for `FAKE_*` variables, so keep the run command on line 2:

```js
// dev-browser UAT (QuickJS sandbox, Playwright Page API). Run via:
//   bash scripts/smoke-browser-loop.sh --uat scripts/uat/18-default-actions.js
const fail = (msg) => {
  throw new Error("UAT FAIL: " + msg);
};
const errors = [];
const A = await browser.newPage();
A.on("pageerror", (e) => errors.push("A: " + String(e)));
await A.setViewportSize({ width: 720, height: 480 });
await A.goto("http://127.0.0.1:9245/");
await A.locator("section.content[aria-busy=false]").waitFor({ timeout: 10000 });
...
if (errors.length) fail("page error: " + errors[0]);
console.log("UAT OK");
```

No tracked script wraps `fetch`. Shape proven in research (`page.route` does not intercept here):

```js
await A.evaluate(`(() => {
  const real = window.fetch.bind(window);
  let n = 0;
  window.fetch = async (u, o) => {
    if (!String(o?.body ?? "").includes("3209641698") || ++n > 1) return real(u, o); // Search method ID
    const r = await real(u, o);
    await new Promise((d) => setTimeout(d, 2000)); // reply held: "Go already failed" ordering
    return r;
  };
})()`);
// Meta+4 (Finer Gifs), fill "boom", wait 800 ms (past the debounce), fill "dwight", wait, assert no pageerror
```

Do not add the swallow listener in the script; it must test the one in `main.ts`. Run with `PATH=/Users/ken/.nvm/versions/node/v24.22.1/bin:$PATH` (dev-browser 0.2.9).

### `ad` field

`provider.go` `Gif`, following the optional metadata fields:

```go
IsClip      bool   `json:"isClip"`
// Optional metadata, filled only from fields the vendor response carries (absent = unknown).
Width  int      `json:"width,omitempty"`
```

Add `Ad bool json:"ad,omitempty"`. `klipy.go:156` item literal gets `Ad: d.Type == "ad"` (`Type` is already decoded at line 72).

Library needs no code: `internal/library/store.go:39-42` embeds `provider.Gif` in `Entry`, so Favorites and Recents carry `ad` and old files load as false.

`fakeapi.go` `klipyGifs` (line 249 on): set `Type: "ad"` on one existing item; do not add items, and leave the `klipy-dup` pair count intact.

### Badge (`Tile.svelte`, `DetailsPane.svelte`, `format.ts`)

```svelte
<!-- Tile.svelte:75-78 -->
aria-label={(gif.title || `GIF ${index + 1}`) +
  (provider ? `, ${provider}` : '') +
  (gif.isClip ? ', MP4' : '') +          <!-- add: (gif.ad ? ', ad' : '') -->
  (favorite ? ', favorite' : '')}

<!-- Tile.svelte:102-104; DetailsPane.svelte:42-44 is identical -->
{#if gif.isClip}
  <span class="badge" aria-hidden="true">MP4</span>
{/if}
```

Reuse the existing `.badge` class; no new CSS. Clips and ads never coincide (ads are Klipy only).

```ts
// format.ts:28-30
export function providerLine(gif: Gif, favorited: boolean): string {
  return providerName(gif.provider) + (gif.isClip ? ' · MP4' : '') + (favorited ? ' · In Favorites' : '');
}
// format.test.ts:6-7, 39-42: use the gif() factory: providerLine(gif({ provider: 'klipy', ad: true }), false) -> 'Klipy · Ad'
```

### Setup card hotkey (`SetupCard.svelte`, `App.svelte`)

`SetupCard.svelte:95` hard-codes the glyphs; add a prop to the `$props()` block (lines 9-14) and use `glyphs()` from `lib/hotkeys.ts:72` (returns `''` for unset).

`App.svelte:276` `panel:show` handler: add the snapshot re-read; `onSettings` (line 120) already stores the whole snapshot in `prefs`, so the card can read `prefs.hotkeys.open`. The mount is at line 1064.

```svelte
<SetupCard bind:this={setup} {slot} initialMessage={cardMessage} onsaved={keySaved} ontryfiner={tryFiner} />
```

## Shared Patterns

- **Native calls** only in `internal/platform` (interface, darwin, `.m`/`.h`, stub, Fake all together, or `-tags server` and tests stop compiling). Wails code only in `internal/shell`.
- **Errors to the webview** are `SettingsError{Kind}`; copy lives in the frontend, keyed by `kind`.
- **Logs** are fixed strings without paths or vendor text (`log.Printf("autostart: %s failed", op)`).
- **Settings state** flows Go to `settings:changed`; the webview does not render a set call's return value.

## No Analog Found

| File / piece | Role | Reason | Use instead |
|---|---|---|---|
| `unhandledrejection` listener in `main.ts` | bootstrap | no global window error handling exists | RESEARCH "FIXS-01" snippet |
| in-page `fetch` wrap in UAT | test | no tracked script intercepts requests | snippet above |
| `SMAppService` status read | native | `ServiceManagement` not linked yet | RESEARCH "FIXS-02" step 2 |
