---
phase: 08-preview-suggestions-menu-bar-recents
plan: 04
subsystem: ui
tags: [svelte, preview, video, reduce-motion, uat]

requires:
  - phase: 08-preview-suggestions-menu-bar-recents
    provides: 08-03 ⌘Y preview (Preview.svelte, one view state)
provides:
  - "Preview media states: Clips play muted and looped, spinner after 300 ms, fallbacks, broken-media sentence"
  - "Reduce Motion in the preview: still first frame, Play button, ⌘P"
  - "lib/firstFrame.ts, shared by tile and preview"
  - "fakeapi serves a playable 2 s H.264 clip with a tone, with byte ranges"
affects: [07-04 (App.svelte, LibraryGrid.svelte merge), 08-06, 08-07]

actuals:
  tokens: 13500
  tasks: 2
  commits: 3
commits: 3
plan_head_before: 1555f99c9e27a7846cafd92fcae17e3dcd6f271d
plan_head_after: 87106563b7dfd4d35433db0c81194719cf2397e8

key-files:
  created:
    - frontend/src/lib/firstFrame.ts
    - internal/provider/fakeapi/clip.mp4
    - scripts/uat/23-preview-media.js
  modified:
    - frontend/src/components/Preview.svelte
    - frontend/src/components/Tile.svelte
    - frontend/src/components/ResultGrid.svelte
    - frontend/src/components/LibraryGrid.svelte
    - frontend/src/App.svelte
    - frontend/src/lib/grid.ts
    - frontend/src/lib/grid.test.ts
    - internal/provider/fakeapi/fakeapi.go
    - scripts/uat/23-preview.js

key-decisions:
  - "The 300 ms spinner delay is a CSS animation delay, not a timer: it starts over with each new element and dies with it"
  - "Every img and video in the preview has its src removed when it leaves the page, and firstFrame drops a load in flight"
  - "Under Reduce Motion a Clip whose GIFs both fail keeps Play; the MP4 sentence shows only after the video failed too"
  - "The selected grid tile is a still while the preview covers it under Reduce Motion (new grid prop covered)"

requirements-completed: [PREV-01, PREV-03]

coverage:
  - id: D1
    description: "A Clip plays by itself, muted and looped, without controls"
    requirement: PREV-03
    verification:
      - kind: automated_ui
        ref: "scripts/uat/23-preview-media.js (section 7)"
        status: pass
    human_judgment: true
    rationale: "Headless Chromium and a fixture clip only; no real GIPHY Clip, no WKWebView"
  - id: D2
    description: "Slow and failed renditions: spinner, small one kept, GIF instead of a failed video, sentence when nothing loads"
    requirement: PREV-01
    verification:
      - kind: automated_ui
        ref: "scripts/uat/23-preview-media.js (sections 1 to 6, 8 to 10)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Reduce Motion: still, Play and ⌘P, reset on step, close and hide, live setting change"
    requirement: PREV-03
    verification:
      - kind: unit
        ref: "frontend/src/lib/grid.test.ts#routeKey maps Cmd+P"
        status: pass
      - kind: automated_ui
        ref: "scripts/uat/23-preview-media.js (sections 11 to 21)"
        status: pass
    human_judgment: true
    rationale: "Reduce Motion was emulated in the page; the Mac's setting and the native panel are unchecked"

duration: 95min
completed: 2026-12-29
status: complete
---

# Phase 8 Plan 04: preview media Summary

**The preview plays Clips muted, says so when a file is slow or broken, and stays still under Reduce Motion until Play or ⌘P.**

## Commits

| Task | Commit | What |
|------|--------|------|
| 1 | 8c357dc | media states, release on every element, fixture clip |
| 2 | eefe195 | firstFrame module, still, Play button, ⌘P |
| test | 8710656 | a broken small GIF does not stay while the full one loads |

## Red and green

Both tasks were run red first. Task 1: the script stopped at `left loading or playing` (old Preview.svelte kept images). Task 2: the `routeKey` test failed and the script stopped at `no Play button`. Each piece was then removed on its own and `23-preview-media` failed:

| Removed | Failure |
|---------|---------|
| `muted`, `autoplay`, `loop` | `clip video` / `the Clip does not play` / `clip video` |
| the video's `onerror` | `failed video` |
| the spinner delay | `spinner for a fast item` |
| release (all, or only the video's) | `left loading or playing` |
| the dead state | `no broken-media sentence` |
| dropping the full img on error | `failed full GIF` |
| dropping the small img on error | `the broken small GIF is taken away` |
| `covered` on the grid | `a GIF under Reduce Motion` |
| `playing` reset per item | `→ while playing: no Play button` |
| media state reset per play (small, full) | `still while nothing has loaded on a replay` / `small GIF under a full one still loading` |
| hiding the canvas | `the still stayed on top` |
| the Clip exception to dead | `sentence before the video was tried` |
| firstFrame dropping its load | `still loading after Esc` |
| the gifUrl fallback | `the MP4 asked for as an image` |
| `play` in routeKey | `⌘P: no Pause button` |

One mutant survives by design: `togglePlay` without its `reduced` check changes nothing that can be seen.

## Final checks

- `pnpm --dir frontend run test`: 134 pass. `run check`: 0 errors, 0 warnings. `run build`: ok.
- `gofmt`, `go vet . ./internal/...`, `go test -race ./internal/...`: ok. The desktop build does not depend on fakeapi. clip.mp4 is 14,990 bytes.
- All 45 UAT scripts once, one after another: 45 passed. `23-preview-media` got one more assertion afterwards and passed 3 of 3.
- One earlier failure: `23-preview` stopped at `the low rendition is not there at once`, a check made while a `page.route` is active. It then passed 3 of 3 alone and in the full run; the old Preview.svelte passed 3 of 3. I take it to be timing (routing turns Chromium's cache off), which is not proven.
- No change to go.mod, go.sum, the pnpm lockfile or bindings.
- Screenshots of the still, the spinner and the broken state were looked at.

## Deviations from Plan

1. **[Rule 2] ResultGrid.svelte and LibraryGrid.svelte** (not in the plan): the selected tile under the preview stayed an animated img, against "no animated image in the page for the shown item". New prop `covered`; two lines in App.svelte.
2. **[Rule 2] release on images** too, and firstFrame removes the src of a load in flight (the plan moved it unchanged except for its argument). It also skips a redraw for an unchanged source, as the old string argument did.
3. **Spinner delay** is CSS, not a 300 ms timer.
4. **A Clip with two failed GIFs** under Reduce Motion keeps Play instead of "nothing loads": the video was not tried yet, so the sentence would claim something unknown.
5. **23-preview.js**: one comment updated (the fixture MP4 now has frames).
6. **Plan acceptance** `! go list -deps . | grep -q fakeapi` passes.

## Names 08-06 relies on

- `Preview.svelte`: props `gif`, `favorite`, `overlay`, `reduced`, `onmenu`; export `togglePlay()`. Inside: `key`, `playing`, `live`, `dead`, `release`, classes `.loading`, `.dead`, `.play`, `.under`.
- `App.svelte`: `previewLayer`, `previewing`, `reducedMotion`.
- `ResultGrid` and `LibraryGrid` prop `covered`.
- `lib/firstFrame.ts`: `firstFrame(canvas, { src, loaded?, failed })`, type `Still`.
- `KeyAction` `'play'`.

## Not checked

- The native app: WKWebView playback, looping and release of a video, `visibilitychange` on a real panel hide, the Mac's Reduce Motion setting, VoiceOver.
- A real GIPHY Clip (the user's key is not approved for Clips), the dark theme.
- CPU and memory with large renditions (08-07).

## Self-Check: PASSED

The three created files exist and the three commits are on gsd/p08-a.
