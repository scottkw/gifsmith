# Phase 8: Preview, Suggestions & Menu Bar Recents - Research

**Researched:** 2026-12-29 (repo at `f198a05`, Phase 5 plans 01-03 done, 04-07 pending)
**Domain:** Wails 3.2.0 macOS status-item menus; in-panel Svelte 5 overlay and chip row
**Confidence:** HIGH for code and Wails source facts, MEDIUM for anything that only a native run can show

**Tags used:** `[V: path:lines]` = I opened the source this session. `[I]` = inferred from that source, not run. `[A]` = assumption from general knowledge, not checked. `[DOC: file]` = from a planning document. Nothing was built or run; no web lookups were needed. Paths starting `$W/` are `/Users/ken/go/pkg/mod/github.com/wailsapp/wails/v3@v3.2.0/pkg/application/`. Line numbers in `App.svelte` will move as Phase 5 lands.

<user_constraints>
## User Constraints

No CONTEXT.md exists. Already decided by the user (from the task brief):

- Suggestions come only from saved past searches.
- Klipy behaves exactly like GIPHY.

Everything else under "Decisions for the user" is open.
</user_constraints>

## Decisions for the user

| # | Question | Recommendation | Why / cost |
|---|----------|----------------|------------|
| D1 | What is a GIPHY (and Clips) entry called in the menu once titles are no longer saved? | The search that found it plus time, e.g. `cat typing · 14:32`; time only when there is none (trending, entries converted from 1.0.1). Spend no request on titles. | Plain `GIF · 14:32` rows cannot be told apart. Fetching titles costs a request and keeps GIPHY data outside "results on screen" (GPHY-01). **Decide before Phase 7 freezes the storage format.** |
| D2 | How many recents in the menu? | Up to 5 per provider, groups in tab order (GIPHY, Clips, Klipy, Finer Gifs), newest first inside each | Matches the Recents tab; the GIF just used is always listed |
| D3 | How big is the preview? | Cover search, tabs and grid; keep the 32px footer (attribution must stay). About 704×432 usable | Covering only the grid area gives 332px of height, the same as Details today |
| D4 | Key for the Reduce Motion play control? | ⌘P, plus a clickable button | A keyboard-first app needs one; Space types into search, Enter copies, Tab is taken. ⌘P is unbound [V: `lib/grid.ts`, `routeKey`] |
| D5 | How is a menu copy confirmed? | Menu bar text beside the icon: `Copying…`, then `Copied` for about 1.5 s | No permission needed. A notification would need a new permission prompt; a sound is easy to miss |
| D6 | Does Tab do anything with an empty search box? | No. Tab acts only while there is typed text | SRCH-10/11 say "while typing" |

## Architectural Responsibility Map

| Capability | Primary tier | Secondary | Rationale |
|------------|--------------|-----------|-----------|
| Preview overlay, keys, Reduce Motion | Webview | Go shell (hide event, autoplay option) | All state is already in `App.svelte` |
| Suggestions | Webview | Go library (already stores searches) | Local filter; no Go change at all |
| Recents submenu | Go shell (`internal/shell`) | `main.go` wiring | Only the shell touches menus [V: `internal/shell/shell.go:1`] |
| Menu copy | Go services | Webview (error text only) | `ActionService.Copy` already does everything |
| Library change notice | Go library | `main.go` | `Store.write` is the one list writer |

<phase_requirements>
## Phase Requirements

| ID | Description (short) | Research support |
|----|---------------------|------------------|
| PREV-01 | ⌘Y preview; ⌘Y/Esc close before query/hide | Pattern 3 |
| PREV-02 | Arrows step; copy, paste, favorite, ⌘K act on shown GIF | Pattern 3 |
| PREV-03 | Reduce Motion still + play; Clips muted, looped | Pattern 4 |
| SRCH-10 | Past-search chips while typing, no requests | Pattern 5 |
| SRCH-11 | Tab runs first; Enter unchanged; never auto-select | Pattern 5 |
| MENU-01 | Recents submenu, grouped, kept current | Pattern 1 |
| MENU-02 | Click copies, no panel, confirmed | Pattern 2 |
| MENU-03 | Failure opens panel with error | Pattern 2 |
| KLPY-02 | Klipy drag and menu copy | "KLPY-02: what is left" |
</phase_requirements>

<research_summary>
## Summary

No new dependency, no new cgo, no new Go API to the webview except (optionally) one for D1. Preview and suggestions are small extensions of code that already exists. The menu is the only part with traps, and all of them are avoided by one choice: **create every menu item once at startup and afterwards only call `SetLabel` and `SetHidden`, all from one goroutine inside `application.InvokeSync`.** Never call `Update`, `Clear`, `Destroy` or `RemoveAccelerator` for Recents.

The real risk is not the menu. It is that Phase 7 removes the data a menu copy needs for GIPHY and Clips: a click then has to look the GIF up by ID (one request against the 100 per hour, can fail offline or rate limited, and for Clips may not work at all with an unapproved key). Phase 7 has not been planned or researched yet, so the menu's data path should be written against a one-function seam (`resolve(entry) -> Gif`).

**Primary recommendation:** fixed-slot submenu in `shell`, `ActionService.Copy` for the click, one `view: '' | 'details' | 'preview'` state replacing `detailsOpen`, and a pure `suggestions()` function in `lib/searches.ts`.
</research_summary>

<standard_stack>
## Standard Stack

Nothing to install. Wails `v3.2.0`, `@wailsio/runtime` 3.2.0, Svelte 5 (5.57.2 installed), Go stdlib [V: `frontend/package.json`, `node_modules/svelte/package.json`].

**Package Legitimacy Audit:** not applicable, this phase installs no packages.

| Instead of | Could use | Why not |
|------------|-----------|---------|
| Fixed item slots | Rebuild the submenu | See Pattern 1 table |
| Disabled items as group headers | `AddSectionHeader` | No-op below macOS 14 and returns no handle [V: `$W/menu.go:66`]; the app's minimum is 13.0 [V: `build/darwin/Info.plist:23-24`] |
| Menu bar text | Wails `notifications` service | Needs permission |
| `<img>`/`<video>` overlay | Quick Look, second window | Takes focus, panel hides [DOC: REQUIREMENTS "Out of Scope"] |
</standard_stack>

<architecture_patterns>
## Architecture Patterns

### Data flow

```
copy / paste / drag / remove / undo
        -> library.Store.write(recents) -> non-blocking signal (1-slot channel)
        -> one goroutine in main.go: Snapshot() -> labels
        -> shell.SetRecents (InvokeSync: SetLabel / SetHidden on fixed slots)

menu click (own goroutine)
        -> slot -> "provider:id" -> entry from Snapshot
        -> tray text "Copying…"
        -> resolve(entry)         [Klipy/Finer: stored Gif; GIPHY/Clips after Phase 7: lookup by ID]
        -> ActionService.Copy     -> staging download -> pasteboard -> Recents (loops back up)
        -> ok:    tray text "Copied", cleared after 1.5 s
        -> error: tray text cleared, shell.Show(), Emit("panel:copy-error", {kind, provider, isClip})
```

### Pattern 1: fixed-slot Recents submenu

**What the 3.2.0 source says about changing a menu at runtime:**

| Fact | Evidence |
|------|----------|
| `submenu.Update()` does nothing visible: a submenu `Menu` never has an `impl`, so it builds a new, detached `NSMenu` | [V: `$W/menu.go:88-110`, `$W/menu_darwin_shared.go:31-40`, `$W/menu_darwin.go:99-107`] [I] |
| `Update()` on the tray menu does `[menu removeAllItems]` and recreates **every** item, Open and Update rows included | [V: `$W/menu_darwin.go:89-127`] |
| On rebuild, `hidden` is re-applied only in `case text, checkbox, radio, sectionHeader:`, so a hidden submenu or separator reappears | [V: `$W/menu_darwin.go:116-121`] |
| `newMenuItem` does `menuItem.title = [NSString stringWithUTF8String:label];` and frees the tooltip but never `label`, so every rebuild leaks the label strings | [V: `$W/menuitem_darwin.go:28-49`] |
| `Clear()` on a submenu takes the `if m.impl == nil` branch and never releases the `NSMenuItem`s (leak). `Destroy()` releases them | [V: `$W/menu.go:119-152`] |
| `SetLabel`, `SetHidden`, `SetEnabled` change the live `NSMenuItem`; each is main-thread safe on its own | [V: `$W/menuitem_darwin.go` setters] |
| `MenuItem` fields and `impl` have no lock; a rebuild replaces `impl` and releases the old object while another goroutine may be calling a setter | [V: `$W/menuitem.go`, `$W/menu_darwin.go:95`] [I] |
| `InvokeSync` runs inline on the main thread, otherwise via `CFRunLoopPerformBlock(... kCFRunLoopCommonModes ...)`, which also runs while a menu is open | [V: `$W/application.go:1131-1134`, `$W/mainthread_darwin.go:20`] [I for "while open"] |
| `RemoveAccelerator` crashes 3.2.0 (wailsapp/wails#6893) | [DOC: 05-RESEARCH; V: comment in `internal/shell/shell.go`]. Recents items never get an accelerator |

**Rebuild vs fixed pool**

| | Rebuild (`Destroy` + `Add` + `trayMenu.Update`) | Fixed pool (`SetLabel` / `SetHidden`) |
|---|---|---|
| Leaks | label C strings every time | none |
| Races | must serialise with `SetOpenAccelerator`, `SetUpdate` | only one writer of these items |
| Open menu | all rows are torn down; an open submenu will likely close [A] | rows change in place [I] |
| Click on a stale row | ID may be gone | IDs live forever |
| Code | similar | similar |

Use the pool: per provider one disabled header plus 5 hidden items, plus one disabled `No recent GIFs` item (25 items). No item-count limit matters at this size (NSMenu scrolls when too tall [A]).

**Menu open while it changes:** only possible if a copy or drag finishes while the user has the menu open. Rows may shift under the pointer. The click handler must resolve the key **when clicked** from the slots last written, so the click copies what the row says. Wails tracks "menu displayed" only internally, so deferring updates is not available [V: `$W/menu.go` `displayed`]. Upstream may not repaint an open menu (#6154, noted in PITFALLS; not rechecked).

**Threading rules**
- Do not call `InvokeSync` from `main()` before `app.Run`: the function is queued until Run and the caller blocks forever [V: `$W/application.go:1121-1130`, `$W/mainthread.go`]. Do the first fill from the `ApplicationStarted` handler's goroutine.
- Do not call back into the library from inside the change hook: `Store.mu` is held [V: `internal/library/store.go:190`, callers hold `s.mu`].
- One consumer goroutine keeps updates in order; `go onChange()` per write can apply an old snapshot last.

**Long titles:** NSMenu does not truncate; the menu just gets wide [A]. In Go, collapse whitespace with `strings.Fields` and cut to about 40 **runes** plus `…`. Never slice by bytes: invalid UTF-8 makes `stringWithUTF8String:` return nil, and a nil title raises an Objective-C exception [A]. Library titles may be 500 runes [V: `internal/provider/provider.go`, `MaxTitleRunes = 500`].

**Ad entries:** append `· Ad` (KLPY-03 applies to every surface) [I]. `Gif.Ad` arrives with plan 05-06.

```go
// internal/shell, sketch. Shell knows nothing about providers or the library.
type Recent struct{ Key, Label string }                 // Key = "giphy:abc"
type RecentGroup struct{ Header string; Items []Recent } // groups in slot order

// in New(), after the Open items:
sub := menu.AddSubmenu("Recents")
s.none = sub.Add("No recent GIFs").SetEnabled(false)
// per group: sub.Add(header).SetEnabled(false).SetHidden(true), then 5 x
// sub.Add("").SetHidden(true).OnClick(func(*application.Context){ s.OnRecent(s.keyAt(g, i)) })

func (s *Shell) SetRecents(groups []RecentGroup) // store keys under a small mutex, unlock,
// then application.InvokeSync(func(){ SetLabel / SetHidden })
```

Items must be created before the tray runs (in `New`), with `SetHidden(true)` set as a field; `processMenu` honours it [V: `$W/menu_darwin.go:119-120`].

### Pattern 2: click to copied file, no panel

- Menu callbacks already run off the main thread on their own goroutine [V: `$W/application.go:774`, `$W/menuitem.go` `handleClick`: `go func() { ... m.callback(ctx) }`].
- `ActionService.Copy` is the whole path: `TryLock` on `busy`, `stage` (download, `CopyFile`, sweep), `recent(g, "copy")` [V: `internal/services/actions.go:113-130`]. It never touches `Hide` or `Previous`, so it works with the panel closed.
- **Panel-bound services:** only `Paste`, `PasteText`, `PasteSquare` (they use `Hide`, `Previous`). Never call them from the menu. The "Copied — press ⌘V" message and auto-hide are frontend behaviour; ignore `Result.Message` here.
- Put the glue in a package-level function in `services` (not a method: exported methods on a bound service are exposed to JS), testable with `platform.Fake`.
- Confirmation: nothing exists today for feedback without the panel. `SystemTray.SetLabel` is available, safe off the main thread, and the default `iconPosition: NSImageLeading` shows text beside the icon [V: `$W/systemtray.go:112,122-132`; `$W/systemtray_darwin.m` `systemTraySetLabel`]. `SetLabel("")` removes it. Reuse one timer so a second copy does not have its text cleared early. Visual result unverified.
- Failure: `sh.Show()` then `app.Event.Emit("panel:copy-error", …)`. `Show` emits `panel:show`, whose handler clears the status line; events are delivered through one serialising mailbox, so the error lands after [V: `$W/events.go:129-131,191`; `App.svelte:278-297`].
- Frontend composes the text with `actionErrorText(kind, gif, 'copy')` [V: `lib/errors.ts:106-120`], the same as the footer. GIPHY lookup failures after Phase 7 are `provider.Error`, not `ActionError`; map them to Phase 7's placeholder reasons.
- `busy`: the panel silently ignores it, but from the menu the user would believe the clicked GIF was copied. Treat it as a failure with its own line ("Another copy is still running. Try again.").
- The `panel:status` listener (`App.svelte:298`) has no emitter and FIXS-04 wants it gone. Add a new event; do not revive it.
- Also emit `library:changed` (or call `refreshLibrary` in the new handler): `panel:show` already refreshes [V: `App.svelte`, panel:show handler], so this only matters if the panel stays visible during a menu click (unknown).

### Pattern 3: preview overlay

**State:** replace `detailsOpen` with `let view = $state<'' | 'details' | 'preview'>('')`. Every place that resets Details then resets the preview for free: `panel:show` (:280), `switchTo` (:485), `switchLib` (:501), `setResults` (:566), printable key (:607), Esc (:663), `applyLibrary`, footer back. `!detail` guards (chips at :621, `aria-activedescendant`, `toggleMenu` at :727) become `!view`.

**Layout:** a layer like `.details-layer` but positioned on `main` (`position: relative` on `main`; `inset: 0 0 32px 0`). The search input stays mounted and focused under it, so every key keeps working. Footer stays visible and already reuses the right hints (`↵ …  ⌘K Actions  Esc Back`, `hints='details'`); its back button's "Close Details" label needs to be generic [V: `components/Footer.svelte:66-73`].

**Keys**

| Key | Behaviour | Where |
|-----|-----------|-------|
| ⌘Y | toggle; no-op with nothing selected | `routeKey` returns `'preview'`; add `runAction('preview')` |
| Esc | menu (ActionMenu handles it itself) → preview/Details → query → hide | existing `case 'escape'` |
| ← → | step ±1, preview follows `items[selected]` | existing; ↑ ↓ do nothing, as in Details |
| paging | unchanged: `select(move(…)); if (nearEnd(…)) loadMore()` runs with the grid still mounted | existing |
| ↵ ⌘↵ ⌘⇧F ⌘S ⌘K … | unchanged, act on `items[selected]` | existing |
| printable key | closes preview, types | existing line :607 |

⌘Y conflicts: none. No match in `frontend/src` or in Wails' edit/app role items; Redo is ⇧⌘Z [V: grep, `$W/menuitem_roles.go:49-51`]. It costs one paging request when arrowing near the end, which is normal paging.

**⌘K:** `toggleMenu` requires `tile || detail`; include preview and use `placeInDetails` [V: `lib/popover.ts`]. Add a `Preview` row (`⌘Y`) to `lib/actions.ts`, omitted while previewing. Adding a row breaks exact row lists in `lib/actions.test.ts:18`, `scripts/uat/08-action-menu.js:43,161` and possibly `13-details.js`; update them.

**Removing the shown item** (unfavorite on Favorites, remove from Recents): `applyLibrary` already clamps to the next item and closes the overlay when the list empties.

**Library placeholders (Phase 7):** ⌘Y on an entry whose details are not loaded must be a no-op. This is the one point where preview depends on Phase 7.

### Pattern 4: what to load, motion, Clips

Renditions already on `Gif` [V: `internal/provider/giphy/giphy.go:207-214`, `klipy.go:136-157`, `finergifs.go:82`]:

| Provider | `previewUrl` | `mediumUrl` | `downloadUrl` |
|----------|--------------|-------------|----------------|
| GIPHY | fixed_width | fixed_height | original GIF |
| Klipy | sm GIF | md GIF | HD GIF, else MD |
| Clips | fixed_width GIF | none | **MP4** (`gifUrl` = original GIF) |
| Finer Gifs | full GIF | none | same file |

- GIF: show `mediumUrl || previewUrl` at once, put `downloadUrl` on top, drop the underlay on its `load` (otherwise transparent GIFs show both). Keep the low one on error. `object-fit: contain`. Key the whole element by `provider:id` so arrowing destroys the previous one.
- Clips: `<video src={downloadUrl} autoplay muted loop playsinline poster={previewUrl} draggable="false">`. Svelte 5 sets `muted` as a property [V: `RegularElement.js:627-629`]. To remove doubt about autoplay, set `Mac.WebviewPreferences{EnableAutoplayWithoutUserAction: application.Enabled}` on the panel window [V: `$W/webview_window_options.go:844-846`, `$W/webview_window_darwin.go:166-167`].
- Reduce Motion: render the first-frame canvas plus a Play button; mount `<img>`/`<video>` only after Play; reset on item change. Reuse `firstFrame` from `Tile.svelte:35` (move it to `lib/`, now two users). `reducedMotion` is already live in `App.svelte`.
- Grid behind the preview: an opaque layer does not stop the tiles decoding. `visibility: hidden` on `.view` while previewing is one line and keeps layout, the virtualizer and tile ids. That WebKit then pauses GIF decoding is [A]; check CPU natively. Do not use `display: none` (breaks the virtualizer).
- **Panel hidden:** there is no `panel:hide` event, so a video keeps playing after click-away. macOS Wails emits `WindowHide` on occlusion change, which covers click-away and Go hides [V: `$W/webview_window_darwin.m:575-581`]. Add `s.panel.OnWindowEvent(events.Common.WindowHide, …Emit("panel:hide"))` (no locks inside) and set `view = ''`. That it fires on `orderOut:` here is [I]. Phase 6 also hides the panel during a drag; a preview cannot be open then (nothing to drag from), so no clash.

### Pattern 5: suggestions

**Where past searches live:** `searches.json`, per provider, newest first, at most 20 (`SearchesMax  = 20`), deduped case-insensitively, 2-100 runes [V: `internal/library/store.go:29,364-368,430-446`]. The page already holds them as `library.searches[active]`. Saved after 1.5 s idle with results, or on copy [V: `lib/searches.ts`, `App.svelte` `maybeSave`, `act`:893].

```ts
// lib/searches.ts: imports nothing from api, so it cannot make a request.
export function suggestions(query: string, saved: string[] = []): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return saved.slice(0, CHIP_MAX); // today's behaviour
  const hits = saved.filter((s) => s.toLowerCase().includes(q) && s.toLowerCase() !== q);
  const starts = (s: string) => s.toLowerCase().startsWith(q);
  return [...hits.filter(starts), ...hits.filter((s) => !starts(s))].slice(0, CHIP_MAX);
}
```

- Rule: from 1 character, case-insensitive substring, prefix matches first, then recency, exact text excluded (which also stops the idle save of the current query from reshuffling the row).
- Show for: provider tabs only, not on library tabs or behind a setup/Clips card (today's `chipsVisible` conditions minus "query is empty"). Works on Finer Gifs.
- **Chips beside existing chips:** same component, same row, same `aria-label="Recent searches"`. Nothing new to style.
- **Layout:** the row is 32px; the view goes 364 ↔ 332. While characters are only appended, matches can only shrink, so the row disappears at most once and never flickers back. No space reservation needed. [I]
- **Tab:** `routeKey` already returns `'tab'` and the handler already `preventDefault`s it, with no effect [V: `lib/grid.ts:68`, `App.svelte:674`]. Add: if no `view`, not Shift, query non-empty and chips exist, `runChip(chips[Math.max(chip, 0)])`. Focus stays in the input. The action menu swallows its own Tab; the setup card's input is disabled so card Tab stays native.
- **Enter / auto-select:** `chip` stays -1 until ↑ from the first grid row or ↓ with no grid; `onInput` already resets it. No change.
- **⌘⌫** on a chip deletes a past search, correct since every chip is one.
- Known effect of the existing idle save: half-typed queries ("happy c") get saved and will now show up as suggestions. Acceptable; ⌘⌫ removes them. [I]
- Edge: after Tab, old results stay selected until the new ones land, so a very fast Enter copies from the old set (same as today's 450 ms debounce).
- **Proof of no request:** (1) the function is pure; (2) unit test; (3) UAT: with saved "office", type one character (below the 2-rune search threshold): chips appear and the count of `/wails/runtime` Search calls stays 0; (4) with 2+ characters, the Search count is the same with and without history. After Phase 7, also assert the requests-left value is unchanged. Note that typing itself still spends requests; only the chips are free.
- `lib/searches.test.ts` asserts chips hidden with query `'c'`; that expectation changes. `13-chips.js` checks "chip row shown with a query" after an exact rerun, which the exact-match exclusion keeps true [I].

### KLPY-02: what is left

Phase 6 delivers Klipy drag (its criterion 1 names Klipy). Phase 5 plans 04-05 remove the gate (`KlipyFileActionsCleared` is still in `actions.go` at `f198a05`). So Phase 8 adds **no Klipy-specific code**: menu copy goes through `Copy` like any provider. Owed: a Go test that a Klipy entry from the menu path puts a file on the fake pasteboard, a check that no `klipy` branch exists in the menu code, and the user's native menu copy and drag check. The staged file stays until the next copy or quit, as with a panel copy. Ignore "copy the link instead" in the milestone research.

### Anti-patterns
- Rebuilding the tray menu for Recents, or calling `Update()` on the submenu.
- Holding a Go mutex across `InvokeSync`.
- A bound method that takes a key or path from JS for menu copy (not needed; the menu is Go-only).
- Keeping GIPHY titles or URLs in a Go map "just for the menu" after Phase 7.
- A second state flag for preview next to `detailsOpen`.
</architecture_patterns>

<dont_hand_roll>
## Don't Hand-Roll

| Problem | Don't build | Use instead |
|---------|-------------|-------------|
| Menu copy | a second download/pasteboard path | `ActionService.Copy` |
| Group order in the menu | own ordering | slot order as `lib/library.ts` `sections` (GIPHY, Clips, Klipy, Finer) |
| Still frame | new canvas code | `firstFrame` from `Tile.svelte` |
| Menu placement in preview | new math | `placeInDetails` |
| Error copy | Go strings in the panel | `actionErrorText` |
| Native notification | cgo | tray text |
</dont_hand_roll>

<common_pitfalls>
## Common Pitfalls

1. **Menu rebuild leaks and resurrects hidden items.** Use fixed slots (Pattern 1).
2. **Startup deadlock** from `InvokeSync` before `app.Run`.
3. **Byte-truncated title** can crash AppKit. Truncate by runes; test with emoji.
4. **Phase 7 breaks menu copy silently.** Entries become ID-only. Plan the `resolve` seam and a test with an ID-only entry.
5. **`Touch` rebuilds the entry** (`Entry{Gif: g, At: s.now()}` [V: `store.go:232-245`]), so a D1 query field is lost on every re-copy unless `Touch` carries it over.
6. **A slow failed menu copy pops the panel** while the user is typing elsewhere (download deadline 45 s). The requirement asks for it; note it in the native checklist.
7. **Menu bar hidden in full screen:** the "Copied" text may not be seen. [A]
8. **Video or large GIF keeps running** after the panel hides (needs `panel:hide`).
9. **GIPHY originals can be large**; arrowing fast starts many downloads. One keyed element is enough for now; add a short delay before the full rendition only if it proves slow.
10. **Tab with Shift** also returns `'tab'`; check `shiftKey`.
</common_pitfalls>

## What can be built early (separate checkout)

Branch **after Phase 5 is done** (at least after plan 05-06): plans 05-04 to 05-07 still edit `App.svelte`, `main.go`, `actions.ts`, `errors.ts`, `Tile.svelte`, `DetailsPane.svelte`, `provider.go`, `actions.go`, `fakeapi.go`.

| Part | Depends on 6/7? | Files | Merge risk with 6/7 |
|------|-----------------|-------|---------------------|
| A. Suggestions | No | `frontend/src/lib/searches.ts`, `searches.test.ts`, `App.svelte` (chips derived, `tab` case), new `scripts/uat/22-suggestions.js`, check `13-chips.js` | Low |
| B. Preview, provider grids and Klipy/Finer library entries | No (GIPHY library placeholders: small follow-up after 7) | new `components/Preview.svelte`, `App.svelte`, `components/Footer.svelte`, `components/Tile.svelte` + new `lib/firstFrame.ts`, `lib/grid.ts` + test, `lib/actions.ts` + test, `internal/shell/shell.go` (hide event, autoplay option), `scripts/uat/08-action-menu.js`, `13-details.js`, new preview UAT | Medium: 6 edits `Tile.svelte`, `shell.go`, `App.svelte` |
| C. Menu shell half | No | new `internal/shell/recents.go` (slots, `SetRecents`, `OnRecent`, label truncation) + `recents_test.go`; a few lines in `shell.go` `New` | Low |
| D. Menu wiring, change hook, copy glue | **Yes (7)** for entry format, lookup and GIPHY labels | `internal/library/store.go`, `main.go`, new `internal/services/recentcopy.go` + test, `App.svelte` (error event) | Do after 7 |

A and B both touch `App.svelte`; run them one after the other.

## Testing: headless vs user-only

**Headless browser** (server build, `platform.Fake`, no tray; use `dev-browser` 0.2.9 first on `PATH`, `/Users/ken/.nvm/versions/node/v24.22.1/bin`, because 1.0.0 in Homebrew runs none of the scripts [DOC: 05-RESEARCH]):
- Suggestions: everything, including request counting by wrapping `window.fetch`.
- Preview: ⌘Y, Esc order, arrows and paging, favorite/remove while open, ⌘K, image `src` per provider, Reduce Motion (`page.emulateMedia({reducedMotion})`, as `17-polish.js:83`), video attributes, `panel:hide` via `window._wails.dispatchWailsEvent`.
- Menu error text: dispatch `panel:copy-error` the same way.

**Go unit tests:** slot/label building and truncation, key lookup on click, change signal (with `-race`), copy glue with `platform.Fake` and a test media server (success, Klipy, download failure, busy, ID-only entry after 7).

**Only the user** (agents must not open menus or send input): submenu appearance and width; live update, also with the menu open; click then ⌘V in another app; confirmation visibility, including over a full-screen app; failure opening the panel; Klipy menu copy and drag; Clip autoplay and loop in WKWebView (the fixture MP4 is only an `ftyp` box and cannot play [V: `fakeapi.go:380-381`]); large real GIF load, CPU and memory; video stops on click-away.

## Project Constraints (from CLAUDE.md)

- Go: `go fmt`, `golangci-lint`, context-aware functions. TS: `camelCase`, `PascalCase` components, types.
- pnpm for Node. No global installs.
- GSD workflow for edits; Ponytail applies to code-writing agents; `/ponytail-review` before ship.
- Browser UAT through `dev-browser`; do not ask the user to check browser behaviour.
- No silent fallbacks; abstractions need 3 uses.
- macOS only; keys never in the binary; paste needs Accessibility, copy must not.
- Never kill Node; on this Mac never send desktop input or broad `pkill` [DOC: user memory].

## Security Domain (ASVS level 1)

| Category | Applies | Control |
|----------|---------|---------|
| V2/V3/V4 auth, session, access | No | local single-user app |
| V5 input validation | Yes | entries pass `library.Validate` with the media allowlist [V: `store.go:88`, `Validate`]; menu titles are plain `NSMenuItem` text, truncated; Svelte escapes chip text; no new bound method takes a URL or path |
| V6 cryptography | No | |
| Logging | Yes | log provider and error kind only, never titles, queries or URLs (existing rule in `actions.go`) |

Threats: hostile or huge vendor title in the menu (truncate by runes); looked-up URL after Phase 7 must still pass the staging allowlist (`Copy` → `Staging.Fetch` enforces it).

<open_questions>
## Open Questions (riskiest first)

1. **What does Phase 7 leave in a GIPHY/Clips entry, and how is it looked up?** Phase 7 is unplanned. Each menu copy then needs one request. Recommendation: Phase 7 exposes one `resolve(ctx, provider, id) (Gif, error)`; decide D1 first.
   **RESOLVED** by 07-05 (an entry holds provider, ID, isClip and the search text) and 07-03 (`GifService.Details`, one ID allowed); used in 08-05.
2. **Can an ordinary key look up a Clip by ID?** Unverified [DOC: ROADMAP Phase 7]. If not, Clips rows will always fail to copy; consider hiding them then.
   **RESOLVED** by 08-05 and 08-06: the rows stay and the panel names the reason, so either answer works. The fact itself comes from 07-06 Task 2 (`scripts/giphy-check.py`).
3. **Do live item changes look right with the menu open, and does the tray text show?** Source says the APIs apply in place; only the user can see it.
   **OPEN, holds nothing up:** the menu of 08-02 is right at the next opening in any case. The user looks at both in 08-07 Task 2, steps 4 and 6.
4. **Clip autoplay in this WKWebView**, and whether `visibility: hidden` really pauses grid GIFs.
   **RESOLVED** for the video by 08-04: a WKWebView probe during planning showed that a muted video starts by itself, loops and pauses when its window is hidden. **OPEN, holds nothing up,** for the grid: 08-03 assumes it, and the user sees in 08-07 Task 2, step 9, whether the preview runs smoothly.
5. **Does `WindowHide` fire on `orderOut:` for the non-activating panel?** If not, use `document.visibilitychange` or also hook `WindowLostFocus` (without disturbing Phase 6's drag hook).
   **RESOLVED** by 08-03: the page gets `visibilitychange` when the panel is ordered out (same probe), so no window event is needed.
</open_questions>

<sota_updates>
## Superseded statements in the milestone research

| Old | Now |
|-----|-----|
| Rebuild submenu with `Destroy()` + `Update()` (STACK.md, written for beta.30) | Fixed slots |
| Tray copy of gated Klipy copies the link (ARCHITECTURE, FEATURES) | Klipy copies the file |
| Provider suggestion endpoints | Out: past searches only |
| Group header as `AddSectionHeader` | Disabled item (macOS 13 floor) |
</sota_updates>

<sources>
## Sources

**Primary (HIGH):** Wails 3.2.0 source (`menu.go`, `menuitem.go`, `menu_darwin*.go`, `menuitem_darwin*.go`, `systemtray*.go/.m`, `mainthread*.go`, `application.go`, `events.go`, `webview_window*.go/.m`); repo code at `f198a05` (`internal/shell`, `library`, `services`, `provider`, `platform`, `main.go`, `wire_server.go`, `frontend/src`, `scripts`).

**Secondary (MEDIUM):** `.planning/ROADMAP.md`, `REQUIREMENTS.md`, `research/{ARCHITECTURE,FEATURES,PITFALLS,STACK}.md`, `phases/05-*/05-RESEARCH.md`, `05-UI-SPEC.md`.

**Tertiary (LOW):** AppKit and WebKit behaviour marked `[A]`.
</sources>

<metadata>
## Metadata

- Standard stack: HIGH (nothing new)
- Architecture: HIGH for preview and suggestions; MEDIUM for menu copy because of Phase 7
- Pitfalls: HIGH for the menu source facts; MEDIUM/LOW for native behaviour
- Valid until: Phase 7 lands or Wails is upgraded

**Ready for planning:** preview and suggestions yes (after a UI-SPEC, D3, D4, D6); menu after D1, D2, D5 and Phase 7's entry format.
</metadata>
