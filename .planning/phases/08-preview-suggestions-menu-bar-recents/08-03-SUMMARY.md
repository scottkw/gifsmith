---
phase: 08-preview-suggestions-menu-bar-recents
plan: 03
subsystem: ui
tags: [svelte, preview, keyboard, clips, uat]

requires:
  - phase: 08-preview-suggestions-menu-bar-recents
    provides: 08-01 suggestions (endChip, pick, the Tab rule)
  - phase: 07-giphy-compliance-request-budget
    provides: 07-01 search-bar note and 07-02 placeholder props
provides:
  - "⌘Y preview: the selected GIF in a 704x432 box, stepping with ← →, every grid action on the item shown"
  - "one view state ('' | 'details' | 'preview') in App.svelte"
affects: [07-04 (App.svelte, Footer.svelte merge), 08-04, 08-06]

actuals:
  tokens: 16100
  tasks: 2
  commits: 4
commits: 4
plan_head_before: 272ce67
plan_head_after: a2210c4b1b7233adfbd94d35ed01e14e15c978cb

key-files:
  created:
    - frontend/src/components/Preview.svelte
    - frontend/src/lib/preview.ts
    - frontend/src/lib/preview.test.ts
    - scripts/uat/23-preview.js
  modified:
    - frontend/src/App.svelte
    - frontend/src/components/Footer.svelte
    - frontend/src/lib/grid.ts
    - frontend/src/lib/actions.ts
    - scripts/uat/08-action-menu.js
    - scripts/uat/18-default-actions.js
    - scripts/uat/18-grid-size.js

key-decisions:
  - "The layer's styles live in Preview.svelte (its root covers main down to the footer), so App.svelte only mounts it"
  - "A Clip's video is paused and emptied when it leaves the page, so it cannot go on loading or start later"

requirements-completed: [PREV-01, PREV-02]

coverage:
  - id: D1
    description: "⌘Y shows the selected GIF large; ⌘Y or Esc goes back with query, selection and scroll kept"
    requirement: PREV-01
    verification:
      - kind: unit
        ref: "frontend/src/lib/grid.test.ts#routeKey maps Cmd+Y"
        status: pass
      - kind: automated_ui
        ref: "scripts/uat/23-preview.js (sections 1 to 5, 8, 19)"
        status: pass
    human_judgment: true
    rationale: "Only headless Chromium was used; the native panel and WKWebView are unchecked"
  - id: D2
    description: "← → step through results and library; actions, badges, removal and closing rules"
    requirement: PREV-02
    verification:
      - kind: unit
        ref: "frontend/src/lib/preview.test.ts, actions.test.ts#Preview sits just above Show Details"
        status: pass
      - kind: automated_ui
        ref: "scripts/uat/23-preview.js (sections 6, 7, 9 to 18)"
        status: pass
    human_judgment: false

duration: 35min
completed: 2026-12-29
status: complete
---

# Phase 8 Plan 03: ⌘Y preview Summary

**⌘Y shows the selected GIF large with the footer still visible, ← → step through the results, and every grid action works on the GIF shown.**

## Commits

| Task | Commit | What |
|------|--------|------|
| 1 | fb223f1 | Preview.svelte, positionText, ⌘Y, one view state, footer position |
| 2 | 29a4cc9 | menu row, badges, star, busy overlay, closing rules |
| test | 49d1f85 | an edit must close the preview at once |
| test | a2210c4 | Recents row count; wait for the library re-read |

## Red and green

Task 1: the `preview.test.ts` import and the `routeKey` test failed, and 23-preview stopped at `⌘Y did not open the preview`. Task 2: 7 tests in actions.test.ts and the scripts 08, 18-default-actions and 23-preview failed before the code. Each guard was then removed on its own and 23-preview failed:

| Removed | Failure |
|---------|---------|
| visibilitychange listener | `a hidden panel: the preview stayed open` |
| the close in `onInput` | `a letter (at once, not when the search lands): the preview is open` |
| the close on ⌘, | `⌘,: the preview stayed open` |
| `use:release` | `the video after Esc: [true,false,true], want [true,false,false]` |
| star / busy overlay | `no star after ⌘⇧F` / `no busy overlay over the media box` |
| `class:under` | `grid under the preview: ["visible",true]` |
| `inPreview` | a `Preview` row in the preview's menu |
| `!loaded` on the low image | `want only giphy-1.gif` |

The release check shows that Chromium already pauses a removed video; `release` also drops its source.

## Final checks

- `pnpm --dir frontend run test`: 133 pass. `run check`: 0 errors, 0 warnings. `run build`: ok.
- Smoke: SMOKE OK.
- All 44 UAT scripts once, one after another: 42 passed. The two failures:
  - `18-grid-size`: a real gap. It counts the Recents menu rows (15, now 16). Fixed, passes alone.
  - `23-preview`: a race in the new script. `⌘5` re-reads the library and selects the first item when the answer lands, which could be after the script's arrow presses. Run alone before the fix it failed 3 of 3; with the wait it passed 3 of 3.
- `13-chips` failed once during Task 2's verify run; the message was not captured. It then passed alone 7 times and in the full run.
- No change to go.mod, go.sum, the pnpm lockfile, bindings or internal/.
- Screenshots of wide, tall and tiny GIFs were looked at. The fixture's "wide" GIF (48x32) is narrower than the box, so a 400x100 and an 8x8 image were also swapped into the preview in a scratch script: full width with bands above and below, undistorted; the tiny one scaled up.

## Deviations from Plan

1. **[Rule 1] 18-grid-size.js** also asserts a menu row count; the plan listed three scripts, and 13-details.js needed no change.
2. **[Rule 2] `release` on the video** (not in the plan): pause and drop `src` when the element is destroyed.
3. **Layer styles** are in Preview.svelte, not App.svelte.
4. **Branch:** commits are on `gsd/p08-a` as instructed, outside the executor's usual `agent-*` namespace.
5. **TDD commits:** red runs were made before the code; test and code share one `feat` commit per task.
6. **Tooling slip:** five UAT runs during the work left out the required PATH line, so they used the global dev-browser 1.0.0 on the default ports 8089 and 9245. Nothing else was listening there (the harness refuses a taken port). Its headless browser and daemon were stopped; a profile remains in `~/.dev-browser/v1/browsers/gifsmith-uat`. All results above are from dev-browser 0.2.9 on 8389 and 9545.

## Names 08-04 and 08-06 rely on

- `lib/preview.ts`: `positionText(index, count, more, title)`.
- `Preview.svelte` props `gif`, `favorite`, `overlay`, `onmenu`; inside: `.box`, `key`, `loaded`, `name`, `release`.
- `App.svelte`: `view`, `shown`, `detail`, `previewing`. `footerCenter` moved below `pageView`.
- `KeyAction` and `ActionId` `'preview'`; `ActionCtx.inPreview`; Footer prop `backLabel`.
- 07-04/08-06: `runAction('preview')` has no placeholder check yet, and App passes Preview no placeholder. The placeholder menu already has no Preview row.

## Known gaps (planned for later)

- A GIF or MP4 that fails to load leaves an empty box, and there is no loading spinner (08-04).
- Reduce Motion is not honored in the preview, and ⌘P is not captured (08-04).

## Not checked

- The native app: `visibilitychange` on a real panel hide, and video autoplay and release in WKWebView.
- A real MP4: the fixture one has no frames, so the script gives the element a recorded WebM.
- CPU and memory with large GIPHY renditions, and whether WebKit stops decoding the hidden grid (08-07).
- A real input method (the composition update is a synthetic InputEvent), VoiceOver, the dark theme.
- README's key table has no ⌘Y row.

## Self-Check: PASSED

The four created files exist and the four commits are on gsd/p08-a.
