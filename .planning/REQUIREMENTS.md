# Requirements: Gifsmith v1.1 Drag & Discover

**Defined:** 2026-12-29
**Core Value:** Hotkey → type → Enter puts the right GIF on the clipboard (or into the frontmost app) in seconds, without Raycast.

## v1.1 Requirements

### Drag-out

- [x] **DRAG-01**: User can drag a GIF from a provider grid, Favorites or Recents into another app, where it lands as the full animated file (MP4 for Clips), without needing Accessibility permission
- [x] **DRAG-02**: The panel gets out of the way during a drag, stays hidden after an accepted drop, and returns with the same query and selection if the drag is cancelled or refused
- [x] **DRAG-03**: Click, double-click, right-click and scrolling still work as before, and dropping a GIF back on the panel does nothing
- [x] **DRAG-04**: User sees progress while the file downloads and an error if it fails; if they let go too early they are told to drag again, and that next drag starts at once
- [x] **DRAG-05**: Dragging never changes or removes the GIF on the clipboard, an accepted drop is recorded in Recents, and the dragged file honours "hide file names"

### Preview

- [x] **PREV-01**: User can press ⌘Y to see the selected GIF as large as the panel allows, and ⌘Y or Esc to close it (Esc closes the preview before clearing the query or hiding the panel)
- [x] **PREV-02**: While previewing, user can step through results with the arrow keys and use the normal copy, paste, favorite and ⌘K actions on the GIF shown
- [x] **PREV-03**: Preview honours Reduce Motion with a still and a play control, and Clips play muted and looped

### Search suggestions

- [x] **SRCH-10**: While typing, user sees matching past searches as chips, for every provider, without spending any requests
- [x] **SRCH-11**: User can press Tab to run the first suggestion; Enter still acts on the selected GIF and a suggestion is never selected automatically

### Request budget

- [x] **BUDG-01**: User sees a small "about N left" note for the active provider only when 25 or fewer of the 100 hourly requests remain, in a warning colour at 10 or fewer
- [x] **BUDG-02**: User can see the estimated requests left for each key in Settings
- [x] **BUDG-03**: The estimate survives a relaunch, counts GIPHY and Clips together, disappears for keys shown to have a higher limit, and never blocks a search by itself

### Menu bar Recents

- [x] **MENU-01**: User can open a Recents submenu from the menu bar icon, newest first, grouped by provider and kept up to date
- [x] **MENU-02**: Clicking a recent copies that GIF without opening the panel or pasting, and user sees a confirmation
- [x] **MENU-03**: If that copy fails, the panel opens and shows the error

### Klipy

- [x] **KLPY-01**: User can copy, paste, square-crop and download Klipy GIFs as files, exactly as with GIPHY
- [x] **KLPY-02**: User can drag Klipy GIFs out and copy them from menu bar Recents, exactly as with GIPHY
- [x] **KLPY-03**: Klipy items marked as ads show an "Ad" label and stay in their original position

### GIPHY compliance

- [x] **GPHY-01**: GIPHY and Clips API responses are not cached, in memory or on disk, beyond the results currently shown
- [x] **GPHY-02**: GIPHY and Clips favorites and recents store only the GIF's ID and Gifsmith's own data (such as when it was added); details are fetched again when needed, up to 100 GIFs per request
- [x] **GPHY-03**: Existing favorites and recents are converted on upgrade with no entry lost and the order kept
- [x] **GPHY-04**: When details can't be fetched (offline, rate limited, removed by GIPHY), user sees a placeholder with the reason, can retry or remove the entry, and nothing is deleted automatically

### Fixes

- [x] **FIXS-01**: Switching tabs or typing during a search never raises a cancelled-search error (the 18-backstops UAT script passes 20 runs in a row)
- [x] **FIXS-02**: The launch-at-login checkbox shows the real macOS state when it changes while Settings is open
- [x] **FIXS-03**: The setup card shows the user's current Open hotkey after a rebind
- [x] **FIXS-04**: All 30 Info findings in 04-REVIEW are closed (fixed, already fixed, or accepted where the finding itself asks for no change), and the dead `panel:status` listener is gone
- [x] **FIXS-05**: The Info findings still open from the Phase 2 and Phase 3 reviews (up to 16, listed in 02-REVIEW-DISPOSITION and 03-REVIEW-DISPOSITION) are closed on the same terms as FIXS-04

### Platform and release

- [x] **RELS-08**: App runs on Wails v3.2.0 (Go module, CLI and @wailsio/runtime all pinned to it) and the v1.0 native checks pass again
- [x] **RELS-09**: User on 1.0.1 can update to a signed, notarized 1.1.0 through the in-app update check

## Supersedes v1.0

- **RELS-04** (Klipy file actions off without written clearance): replaced by KLPY-01 and KLPY-02. User decision, 2026-12-29.
- **LIBR-04** (Favorites and Recents render without API calls): no longer true for GIPHY and Clips, replaced by GPHY-02 and GPHY-04. Still holds for Klipy and Finer Gifs.

## Future Requirements

- Provider-supplied suggestions (GIPHY/Klipy related terms)
- Drag from the preview or details view
- Rest of the v1.0 paste matrix (Slack, Discord, Telegram, Safari and Chrome composers)

## Out of Scope

| Feature | Reason |
|---------|--------|
| Windows build | Dropped by the user, 2026-12-29 |
| Offline media cache for favorites | Dropped by the user; vendor terms restrict storing media |
| Autocomplete on every keystroke | Would use up a free key in minutes |
| Separate preview window or native Quick Look | Takes focus, which hides the panel |
| Thumbnails or paste in the menu bar Recents | Text-only menu; the previous app is unreliable there |
| Moving (rather than copying) a dragged file | Finder could take the staged file |
| Blended cross-provider results | Forbidden by GIPHY and Klipy terms |

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| DRAG-01 | Phase 6 | Complete |
| DRAG-02 | Phase 6 | Complete |
| DRAG-03 | Phase 6 | Complete |
| DRAG-04 | Phase 6 | Complete (automatic tests only) |
| DRAG-05 | Phase 6 | Complete |
| PREV-01 | Phase 8 | Complete (automatic tests only) |
| PREV-02 | Phase 8 | Complete (automatic tests only) |
| PREV-03 | Phase 8 | Complete (automatic tests only) |
| SRCH-10 | Phase 8 | Complete (automatic tests only) |
| SRCH-11 | Phase 8 | Complete (automatic tests only) |
| BUDG-01 | Phase 7 | Complete |
| BUDG-02 | Phase 7 | Complete |
| BUDG-03 | Phase 7 | Complete |
| MENU-01 | Phase 8 | Complete (automatic tests only) |
| MENU-02 | Phase 8 | Complete (automatic tests only) |
| MENU-03 | Phase 8 | Complete (automatic tests only) |
| KLPY-01 | Phase 5 | Complete |
| KLPY-02 | Phase 8 | Complete (automatic tests only) |
| KLPY-03 | Phase 5 | Complete |
| GPHY-01 | Phase 7 | Complete |
| GPHY-02 | Phase 7 | Complete |
| GPHY-03 | Phase 7 | Complete |
| GPHY-04 | Phase 7 | Complete |
| FIXS-01 | Phase 5 | Complete |
| FIXS-02 | Phase 5 | Complete |
| FIXS-03 | Phase 5 | Complete |
| FIXS-04 | Phase 9 | Complete |
| FIXS-05 | Phase 9 | Complete |
| RELS-08 | Phase 5 | Complete |
| RELS-09 | Phase 9 | Complete |

**Coverage:**
- v1.1 requirements: 30 total
- Mapped to phases: 30
- Unmapped: 0

---
*Requirements defined: 2026-12-29*
