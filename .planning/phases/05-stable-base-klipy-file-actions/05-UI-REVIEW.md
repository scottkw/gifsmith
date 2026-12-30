# Phase 5 — UI Review

**Audited:** 2026-12-30 (HEAD e3c9dc2)
**Baseline:** 05-UI-SPEC.md
**Screenshots:** captured (server-mode build with fake providers, headless Chromium), in `/private/tmp/claude-501/s/175178840109/scratchpad/ui05/shots/` (temporary)
**Interaction captures:** off. Interaction states come from the headless browser loop.

No BLOCKER. Nothing here has to be fixed before merge.

## Pillar Scores

| Pillar | Score | Key finding |
|--------|-------|-------------|
| 1. Copywriting | 3/4 | Contract strings are exact; a few new error strings are not recorded in the spec |
| 2. Visuals | 4/4 | Badge and menu render as specified; the menu's fold cuts the Download row (existing list height) |
| 3. Color | 4/4 | Badge is white on `--scrim`, no new accent use; login error reads in both themes |
| 4. Typography | 4/4 | No new size or weight; badge uses `--label` |
| 5. Spacing | 4/4 | 576px card, 21px step lines, 4px badge inset |
| 6. Experience Design | 3/4 | Library footer hints leave the contract when filter text is present |

**Overall: 22/24**

## Top 3 Fixes (all optional, none before merge)

1. **Library footer with filter text** (`frontend/src/App.svelte:1185`): the spec lists `↵ {primary}  ⌘K Actions  ⌘⌫ Remove` for the library, but with filter text the footer shows `↵ Copy  ⌘↵ Paste  ⌘K Actions`. The behaviour is deliberate (⌘⌫ edits the text then). Record it in the UI-SPEC.
2. **Unlisted copy** (`frontend/src/lib/errors.ts:115-116`, `194`): add the download `too_large` / `not_allowed` and `test_not_started` strings to the spec, which says "No new copy".
3. **First pointer move in the action menu is ignored** (`frontend/src/components/ActionMenu.svelte:45-48`): leave as is unless it is noticed natively.

## Detailed Findings

### 1. Copywriting (3/4)
- WARNING (low, not before merge): `lib/errors.ts:115-116`, `194` add user-facing strings the contract does not list.
- Verified on screen: `Ad`, `Klipy · Ad · In Favorites`, setup step 3 with `⌃⌥⌘G`, and the "macOS has this switched off" message. The `, ad` tile name and the not-bound line pass `21-klipy-ad.js` and `21-setup-hotkey.js`.
- The removed Klipy gate messages are gone. Settings General and Downloads show no leftover gap.

### 2. Visuals (4/4)
- Info: `ActionMenu.svelte:158` (`max-height: 224px`, list 240px with padding against 404px of content). A Klipy item now has 11 rows, so `Download GIF` is half visible and the square actions are below the fold. GIPHY has the same list height, and the spec fixes the row order.
- Badge sits top left on tiles (all three sizes) and on the Details preview, and coexists with the favorite star.
- On Small's middle column the menu narrows to 278px; no label truncates.

### 3. Color (4/4)
- Info: `Tile.svelte` `.badge` and `DetailsPane.svelte:95-105` use `var(--scrim)` with `#fff`, as the contract states. Legible on the light and dark fixtures captured.
- Highlight uses `--surface-active`; no accent added.

### 4. Typography (4/4)
- Info: badge, provider line, step 3 (combo inherits the line's style) and login message use the existing tokens. No new size or weight in the diff.

### 5. Spacing (4/4)
- Info: measured card `x=72, width=576, bottom=426.6`, footer at `y=448`; all three step lines 21px with the default combo. The longest combo and the menu bar line pass `21-setup-hotkey.js`.
- The login message wraps to three lines inside the 272px control column without overflow.

### 6. Experience Design (3/4)
- WARNING (low, not before merge): `App.svelte:1185`, footer contract deviation above.
- Info (not before merge): `ActionMenu.svelte:45-48`. Measured: one pointer jump onto Copy Link left Copy GIF highlighted; the next 2px move took it. A real mouse sends many move events, and a click runs the row under the pointer.
- Info (not before merge): `App.svelte:690`, ⌘R with nothing downloaded yet does nothing and says nothing.
- `21-klipy-ad.js`, `21-setup-hotkey.js` and `21-login-item.js` pass: ad label in search, Details, Favorites, Recents, broken image and Reduce Motion; live hotkey text keeps typed key, focus and error; login box follows outside changes, keeps its value on a failed read, ignores late reads, stops polling when hidden.

## Not checked
- The native app: WKWebView rendering and text widths, real pointer events, the real login item and System Settings, real Klipy responses, real paste.
- VoiceOver output (names were checked as attributes only).
- The `too_large` / `not_allowed` toasts on screen, including whether they fit the footer.
- Broken-image and Reduce Motion states were run by the existing script but not reviewed by eye.
- Backend code, the cancelled-search fix and the Wails upgrade's visual parity (no before/after comparison).

Registry audit: not applicable (no `components.json`).

## Files Audited
`frontend/src/App.svelte`, `components/{Tile,DetailsPane,SetupCard,ActionMenu}.svelte`, `settings/{General,Downloads}Pane.svelte`, `settings/SettingsApp.svelte`, `lib/{actions,errors,popover,prefs,format}.ts`, and the frontend diff `main...HEAD`.
