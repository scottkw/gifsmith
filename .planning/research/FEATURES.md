# Feature Research

**Domain:** macOS menu bar / hotkey GIF launcher (Gifsmith), milestone v1.1 "Drag & Discover"
**Researched:** 2026-12-29
**Confidence:** MEDIUM. HIGH for current app behaviour (read from source) and vendor rules (vendor docs read as raw text). MEDIUM to LOW for comparable-tool behaviour and anything needing a native run, which was not done.

The v1.0 research that was in this file is in git history.

Tags: **[SRC]** this repo. **[DOC]** vendor docs. **[WEB]** third party. **[INF]** my design judgement. **[UNVERIFIED]** needs a spike or a live key.

## Read this first: five findings that change scope

1. **GIPHY's current docs forbid caching.** "Do not cache API responses or media URLs or cache or store copies of GIPHY's media assets" [DOC, best-practices page]. v1.0 ships an in-memory trending/search cache (10/5 min) and stores media URLs in favorites/recents JSON [SRC]. This predates v1.1, but menu bar Recents and suggestions both lean on it. HIGH that the text says this, MEDIUM on how strictly GIPHY applies it. Needs a user decision.
2. **Drag must not delete the clipboard's file.** `ActionService.stage` sweeps older staged files only because it has just written the pasteboard [SRC]. A drag writes no pasteboard, so reusing `stage` would leave the clipboard pointing at a deleted file. Fetch without sweeping.
3. **The panel would cover the drop target.** It is 720x480, floating, and hides on focus loss [SRC]. Drag needs explicit hide and restore rules (below).
4. **Klipy file actions already exist and are gated** by one build-time constant, `KlipyFileActionsCleared` [SRC]. "Prepare" means: gate the new surfaces (drag, menu bar) the same way, and add ad labelling. Small job.
5. **Suggestions can halve a free key.** One suggestion call per settled search doubles the spend against 100 calls/hour.

## Vendor terms that constrain these features

| Rule | Vendor | Source | Affects |
|------|--------|--------|---------|
| 100 calls/hour on beta/testing keys; production by application | GIPHY, Klipy | [DOC] | Suggestions, budget indicator. That suggestion endpoints count toward the 100 is implied by "searches/API calls" / "API requests" [UNVERIFIED per endpoint] |
| Do not cache API responses or media URLs, or store copies of media | GIPHY | [DOC] | Suggestions cache, stored recents, staged files |
| Do not store, mirror, re-host or retain copies without written approval | Klipy | [DOC] | Drag, menu bar copy, any thumbnail |
| Do not reorder, insert, remove or filter Search/Trending results | Both | [DOC] | Ad items must stay in place; label them, do not drop them |
| Do not mix providers in one grid/feed/result section | Both | [DOC] | Menu bar Recents must be grouped per provider |
| Do not strip or alter media URLs; load directly from the client | Both | [DOC] | Full-size preview loads the returned URL as is |
| Conspicuous "Powered By GIPHY" wherever the API is utilized | GIPHY | [DOC] | Preview and suggestion views keep the footer mark visible |
| "Search KLIPY" placeholder required; other marks optional | Klipy | [DOC] | Placeholder must not change when suggestions appear |
| Ads: items have `type: "ad"`; ads are enabled per API key in the Partner Panel; the ad `content` field is HTML for a WebView | Klipy | [DOC] | Ad labelling. No documented label wording or requirement |
| Do not interfere with ranking, measurement, attribution or monetization | Klipy | [DOC] | What file actions on an ad should do is unknown; ask Klipy |

The GIPHY API Terms of Service page returned 403, so only the developer docs were read.

## Feature Landscape

### 1. Drag a GIF out

**Payload [INF, consistent with SRC]:** one file URL to the same staged file Copy uses (GIF; MP4 for Clips; GIF for library items). No text URL beside it, matching decision D-12 (some targets would insert the link instead). Operation is **copy only**, never move, or Finder could take the staged file. Drag image is the tile. No Accessibility permission needed, so this is a paste route for people who never granted it.

**Panel behaviour [INF, UNVERIFIED natively]:**

| Moment | Expected |
|--------|----------|
| Press and move a few points | Drag starts. Click, double-click (copy) and right-click (menu) still work |
| Pointer inside panel | Panel stays; dropping back on it does nothing |
| Pointer leaves panel | Panel gets out of the way (make it invisible rather than destroy the drag source) |
| Drop accepted | Panel stays hidden. Record Recents and save the search, as Copy does [SRC] |
| Drop rejected or Esc | Panel returns with the same query and selection. Nothing recorded |
| After drop | Klipy: delete after the same 30 s grace as paste. Others: keep until the next copy/drag or quit |

**Timing problem:** a drag starts immediately, but the full file is only downloaded on demand. Options: (a) start fetching on mouse-down and begin the drag when the file is ready; (b) an AppKit file promise, which downloads at drop. Prefer (a): web and Electron targets are commonly reported not to accept promises [UNVERIFIED, LOW]. Spike this first.

**Complication [SRC]:** `main`'s `onmousedown` calls `preventDefault()` on everything except inputs, and tiles set `draggable="false"`. Keep that; detect the drag threshold in JS and start a native drag session from Go/cgo.

**Table stakes**

| Feature | Why expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Drag from any grid (provider, Favorites, Recents) | Mac GIF pickers commonly offer it (Quickgif, GIF Bar, Hard G) [WEB, from v1.0 research] | HIGH | Native drag source; needs staging |
| Animated file arrives, not a still or a small preview | The reason to drag | MEDIUM | Must be the download rendition. WebKit's own image drag would send the preview, so do not use it |
| Panel out of the way, restored on cancel | Otherwise the drop target is hidden | MEDIUM | `HideOnFocusLost` interacts |
| Busy state while the file fetches; error toast on failure | Silent no-op reads as broken | LOW | Reuse tile overlay and error copy |
| Gated Klipy drag behaves like Enter: drags the link as text | PROJECT.md: gated the same way; `effectiveAction` already maps file actions to link [SRC] | LOW | Plus a toast saying why |

**Differentiators:** drag from the preview and details image (LOW once the grid works).

**Anti-features**

| Feature | Why not | Instead |
|---------|---------|---------|
| HTML5 `draggable=true` on tiles | Sends the preview rendition or bytes WebKit holds; bypasses the Klipy gate and staging | Native drag session |
| Modifier-drag for link or square variants | Hidden modes, more testing | Action menu already has them |
| Multi-select drag | No multi-select exists | One GIF |
| Per-app drop workarounds | Full paste matrix is deferred | Verify TextEdit, Messages, Mail, Notes, Finder; list the rest as untested |

### 2. Search suggestions

**Keyboard rule [INF]: Enter must still act on the selected GIF.** Never auto-select a suggestion and never use a dropdown that captures Enter or the arrows. Reuse the existing chip row [SRC]:

- Typing shows results as today. Tile 0 stays selected, so type then Enter is unchanged.
- **Tab** puts the first suggestion (or the selected chip) in the box and searches at once. Tab is currently routed to nothing [SRC], so there is no conflict.
- **Up from the first row** enters the chips, Left/Right move, Enter runs, Down returns. This already works for recent searches.
- **Cmd+Backspace** on a chip deletes a recent search [SRC]; make it a no-op on provider suggestions.
- IME composition is already excluded from key routing [SRC].
- A row appearing while typing shifts the grid by its 32 px. Reserve the space or accept one shift; do not let it flicker per keystroke.

**Endpoints [DOC]**

| Provider | Completion | Related | Trending terms |
|----------|-----------|---------|----------------|
| GIPHY | `/v1/gifs/search/tags?q=` | `/v1/tags/related/{term}` | `/v1/trending/searches` |
| Klipy | `/api/v1/{key}/autocomplete/{q}` | `/api/v1/{key}/search-suggestions/{q}` | only in the Tenor-compatible API |
| Clips | none of its own; GIPHY terms probably apply [UNVERIFIED] | | |
| Finer Gifs | none | none | none |

Whether beta keys can call all three GIPHY endpoints is not stated [UNVERIFIED]. Probe with a real key before committing.

**Table stakes**

| Feature | Why expected | Complexity | Notes |
|---------|--------------|------------|-------|
| While typing, chips of your own matching recent searches | Instant, free, works on all four providers including Finer Gifs | LOW | Extends `chipsVisible` [SRC]. Zero vendor risk. Do this first |
| Tab accepts; Enter behaviour unchanged | Core value: type, Enter | LOW | |
| Suggestion failures are silent | A suggestion must never replace results with an error | LOW | A 429 still feeds the shared budget block |

**Differentiators**

| Feature | Value | Complexity | Notes |
|---------|-------|------------|-------|
| Related terms from GIPHY/Klipy, fetched only after results land and typing pauses | "Find the right one faster" | MEDIUM | Reuse the 1.5 s idle point (`SAVE_IDLE_MS`). Route through the 429 guard. Stop when the budget is low. Show in vendor order |
| Settings toggle for provider suggestions | Lets a free-key user keep all 100 calls for search | LOW | Only if suggestions are automatic |

**Anti-features**

| Feature | Why not | Instead |
|---------|---------|---------|
| Autocomplete on every keystroke | Exhausts a free key in minutes; live search already covers partial words | Idle-only related terms |
| Ghost text in the input | Fights IME, selection and Enter | Chips |
| Category tiles / trending terms on the empty box | Costs a call per panel open (no caching under GIPHY's rule); recent chips and Trending already fill it | Skip for v1.1 |
| Suggestions for Finer Gifs built from another vendor | Sends one provider's query to another | Recents only |

### 3. Quick full-size preview

**Key: Cmd+Y**, which toggles Raycast's Quick Look [WEB, Raycast manual] and Finder's. **Not Space:** the search field always has focus, so Space is a typed character (and `cat typing` needs it). Cmd+Y is unused in Gifsmith [SRC]; the global hotkeys are three-modifier combos.

**Preview vs details (Cmd+I)**

| | Preview (new) | Details (existing) |
|--|---------------|--------------------|
| Purpose | Look at it before sending | Read about it |
| Content | Media only, as large as the content area | Medium rendition plus title, size, dimensions, tags, links |
| Rendition | Show medium at once, swap to the download rendition when loaded | `mediumUrl`, else preview [SRC] |

**Table stakes**

| Feature | Complexity | Notes |
|---------|------------|-------|
| Cmd+Y toggles; Esc closes preview before clearing the query or hiding | LOW | Add to the existing Esc chain [SRC] |
| Arrows step through results while open | LOW | Details already does Left/Right; in preview Up/Down can step too |
| Enter, Cmd+Enter, Cmd+K, Cmd+Shift+F act on the shown GIF; typing closes it | LOW | Same as details [SRC] |
| Aspect ratio kept; footer (hints and attribution) stays | LOW | Overlay inside the panel, like `details-layer` |
| Clips play muted and looped; "Preview" row in Cmd+K | LOW | New `ActionId`; "Show Details" row is the pattern |

Preview and details are mutually exclusive; opening one closes the other. Media loads are not API calls [UNVERIFIED against the vendors' counters].

**Differentiators:** click-and-hold to peek (skip unless asked; it collides with drag-start).

**Anti-features**

| Feature | Why not | Instead |
|---------|---------|---------|
| Separate preview window | Takes focus, panel hides (`HideOnFocusLost`) | In-panel overlay |
| Native `QLPreviewPanel` | Needs a downloaded file (Klipy gate) and takes key focus | `<img>` / `<video>` |
| Auto-preview on hover or selection | Downloads originals while arrowing | Explicit Cmd+Y |
| Zoom, scrub, frame stepping | Not a viewer | None |

### 4. Request-budget indicator

It helps only when a limit is near or explains a block. A permanent "97/100" nags, and is wrong for production keys (Klipy production is unlimited [DOC]).

**Recommended [INF]**

| Remaining | Show |
|-----------|------|
| More than 25 | Nothing in the panel; exact figure in Settings next to the key |
| 25 or fewer | Small quiet "about N left" for the active provider |
| 10 or fewer | Warning colour; suggestions stop |
| Blocked (429) | Existing retry countdown, unchanged [SRC] |

**Table stakes**

| Feature | Complexity | Notes |
|---------|------------|-------|
| Count every real API call over a rolling 60 minutes | LOW | One place: `httpx.GetJSON`, so key verification, the Clips probe and suggestions are included. Cache hits and media downloads excluded |
| GIPHY and Clips share one count; Finer Gifs has none; key change resets | LOW | `budget()` already maps this [SRC] |
| Survives relaunch | LOW | Persist timestamps; otherwise quit and reopen shows a false 100 |
| Worded as an estimate | LOW | The app cannot see other uses of the key. Vendor window type and remaining-quota headers are [UNVERIFIED]; read headers if a live call shows them |
| More than 100 successful calls in a window without a 429 hides the indicator | LOW | Self-detects a production key, no setting needed |

**Placement:** footer left already holds the attribution mark and centre holds status [SRC]. Put it by the provider pill or in the status slot when idle; never cover the GIPHY mark.

**Differentiators:** none needed. **Anti-features:** progress bar or percentage; modal or notification warnings; blocking a search locally because the estimate says 0 (the vendor's 429 is the authority).

### 5. Recents in the menu bar

**Click copies; it never pastes.** Clipboard managers do the same: in Maccy a click or Enter copies and Option-click pastes [WEB, README]. Pasting from a menu would depend on knowing the target app, and copy needs no permission.

**Table stakes**

| Feature | Complexity | Notes |
|---------|------------|-------|
| "Recent GIFs" submenu, newest first, grouped under a header per provider, about 5 each | MEDIUM | Grouping keeps the no-blending rule. Rebuild the menu when the library changes |
| Click runs the existing Copy (Clips: MP4; gated Klipy: copy link) without opening the panel | LOW | Reuse `ActionService` so gate, lock, staging and Recents apply |
| Visible confirmation, and visible failure | MEDIUM | No panel means no footer toast, and the download takes time. Flash the menu bar icon; on failure show the panel with the error |
| Truncated titles; disabled "No recent GIFs" when empty | LOW | Vendor titles are long and untrusted |

**Differentiators:** "Show All Recents" item opening the panel tab (LOW, worth it). Option-click to paste (defer: modifier access in a Wails menu callback is [UNVERIFIED]). Thumbnails (defer).

**Anti-features**

| Feature | Why not | Instead |
|---------|---------|---------|
| Thumbnails in v1.1 | Fetching and holding media outside a view, on every menu rebuild; Klipy and GIPHY storage rules | Titles |
| Animated thumbnails | NSMenu is the wrong surface | Cmd+6 tab |
| Favorites, search or delete in the menu | A second UI for the panel | Panel |

Attribution in a titles-only menu is not addressed by either vendor [UNVERIFIED]; naming the provider in the header is the cheap safe choice.

### 6. Klipy ad labelling and file actions (prepared, off)

No written clearance yet (email sent 2026-10-20) [SRC]. Ad `content` is HTML [DOC]; the mapper keeps ads that have GIF renditions in place, unlabelled, and skips those without [SRC].

**Table stakes**

| Feature | Complexity | Notes |
|---------|------------|-------|
| "Ad" badge on tile, preview, details and accessibility label, keyed on `type == "ad"` | LOW | Needs an `isAd` field on `Gif`. Label now; it does not depend on clearance |
| Ad items stay where Klipy put them | none | Already true |
| No file actions, drag or favorite-caching paths for ad items, even after clearance, until Klipy says otherwise | LOW | Conservative [INF]; some ad media is off `klipy.com` and already fails the allowlist [SRC] |
| Drag and menu bar honour the same gate, with a test for both flag states | LOW | One constant flips everything |

**Anti-features**

| Feature | Why not | Instead |
|---------|---------|---------|
| Rendering ad HTML in the panel webview | Third-party script next to bound Go methods (paste, files) | Show only the GIF rendition; skip HTML-only items as now; raise with Klipy |
| A runtime setting to enable Klipy files | Clearance is the developer's, not the user's | Build-time constant |
| Hiding ads | Forbidden (remove/suppress) | Label |
| Enabling Klipy files "for now" | Retention rule | Wait for the written answer |

Ask Klipy in a follow-up: does clearance cover drag-out and menu bar copy, what label they want, and what a user may do with an ad item.

## Keyboard map: conflicts

| Key | Today [SRC] | v1.1 | Verdict |
|-----|-------------|------|---------|
| Space | Types in search box | Not used | Conflict if used for preview |
| Cmd+Y | Unused | Preview | Free |
| Tab | Captured, does nothing (also held in Cmd+K filter) | Accept suggestion | Free; leave setup card and Cmd+K alone |
| Up from first row / Enter on chip | Recent-search chips | Also suggestion chips | Extend, same behaviour |
| Cmd+Backspace | Remove recent search / library item | No-op on suggestion chips | Guard needed |
| Esc | Details, then query, then hide | Preview joins the first step; during drag cancels the drag | Order matters |
| Double-click / right-click | Copy / menu | Unchanged | Drag needs a movement threshold |
| Cmd+I | Details | Unchanged | Exclusive with preview |

## Feature Dependencies

```
Drag-out
  requires  staging.Fetch without sweep (clipboard safety)
  requires  native drag source + panel hide/restore   (spike)
  enhances  Recents (records on accepted drop)

Menu bar Recents -> ActionService.Copy -> staging, Klipy gate
Preview          -> existing details overlay and key routing
Local suggestions -> existing recent searches and chip row
Provider suggestions -> request counter (stop when low) -> 429 guard
Budget indicator -> counter in httpx.GetJSON + small persisted file
Ad label         -> isAd on Gif (Klipy mapper)
Klipy clearance  -> gates drag and menu file copy for Klipy
```

- Build the counter before provider suggestions.
- Build drag after confirming staging rules; menu bar copy shares the "file action with no panel toast" concern.
- Preview and ad labelling are independent.

## MVP Definition

### Launch With (v1.1)

- [ ] Drag-out from all grids, with panel hide/restore (headline feature; spike first)
- [ ] Cmd+Y preview
- [ ] Recent-search matches as you type, Tab to accept
- [ ] Request counter and low-budget indicator
- [ ] Menu bar Recents, click to copy
- [ ] Klipy ad badge; drag and menu gated

### Add in v1.1 if the probe passes

- [ ] GIPHY/Klipy related terms at idle: confirm endpoints work on a beta key and decide the budget trade

### Future Consideration

- [ ] Menu thumbnails, Option-click paste
- [ ] Trending terms and category chips
- [ ] Modifier-drag variants

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| Drag-out | HIGH | HIGH | P1 |
| Preview | HIGH | LOW | P1 |
| Local suggestions | MEDIUM | LOW | P1 |
| Budget counter and indicator | MEDIUM | LOW | P1 |
| Menu bar Recents | MEDIUM | MEDIUM | P1 |
| Klipy ad label and gating | MEDIUM (compliance) | LOW | P1 |
| Provider suggestions | MEDIUM | MEDIUM | P2 |
| Menu thumbnails / Option-paste | LOW | MEDIUM | P3 |

## Competitor Feature Analysis

| Feature | Comparable tools | Gifsmith approach |
|---------|------------------|-------------------|
| Drag-out | Quickgif, GIF Bar, Hard G list it [WEB]; their panel behaviour was not verified | File URL, panel steps aside |
| Preview | Raycast and Finder Quick Look (Cmd+Y) [WEB] | Cmd+Y overlay |
| Suggestions | Slack/Discord-style chips (general knowledge, LOW) | Chips, never steal Enter |
| Budget indicator | No comparable picker found (they hide the key); not searched exhaustively | Silent until low |
| Menu bar recents | Maccy: click copies, Option-click pastes [WEB] | Click copies |

## Open Questions for the User

1. GIPHY's no-caching rule versus the existing cache and stored recents: accept as is, or change?
2. Provider suggestions: automatic at idle (spends calls, stops when low), on demand via Tab, or recent-searches only?
3. Menu bar click for gated Klipy items: copy the link (recommended) or omit them?
4. Should drag to Finder honour "hide file names"?
5. Send Klipy a follow-up covering drag, menu copy and ad handling?

## Sources

- Repo source: `frontend/src/App.svelte`, `components/`, `lib/{grid,actions,prefs,providers}.ts`, `internal/{search,shell,services,staging,library,provider}` and `v1.0 04-KLIPY-EMAIL.md` (HIGH)
- https://docs.klipy.com/integration-requirements.md , /attribution.md , /getting-started.md , /advertisements.md , /advertisements/receiving-an-ad.md , /search-suggestions-and-autocomplete/{autocomplete,search-suggestions}.md , /gifs-api/gifs-share-trigger-api.md (raw text)
- https://developers.giphy.com/docs/api/ and /docs/api/best-practices/ (raw text); /docs/api/endpoint/ (summarising fetch, MEDIUM)
- https://manual.raycast.com/keyboard-shortcuts.md (summarising fetch)
- https://raw.githubusercontent.com/p0deje/Maccy/master/README.md (summarising fetch)
- The GSD confidence seam rates any single web fetch LOW; ratings above reflect direct reading of the vendor's own text. Research-store caching was skipped to keep this run to one written file.

---
*Feature research for: Gifsmith v1.1 Drag & Discover*
*Researched: 2026-12-29*
