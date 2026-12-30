---
phase: 08-preview-suggestions-menu-bar-recents
plan: 06
subsystem: ui
tags: [svelte, menu-bar, recents, preview, placeholders, uat]
status: complete

requires:
  - phase: 07-giphy-compliance-request-budget
    provides: "07-02 placeholderFor and placeholder props; 07-04 unloaded, tryAgain, ON_PLACEHOLDER"
  - phase: 08-preview-suggestions-menu-bar-recents
    provides: 08-03 and 08-04 preview
provides:
  - "a panel:copy-error listener: Recents, the failed entry, the reason in the footer (panel half of MENU-03)"
  - "the preview shows an entry without details as its state and reason; ⌘Y closes over one"
affects: [08-05, 08-07]

actuals:
  tokens: 12900
  tasks: 2
  commits: 3
commits: 3
plan_head_before: 423910f3f993c65b1f7540e31ab4e86af91be110
plan_head_after: 10fcd2e0bdf74e34f23bf579800ceddc9e1ff5e7

key-files:
  created:
    - frontend/src/lib/menuError.ts
    - frontend/src/lib/menuError.test.ts
    - scripts/uat/23-menu-error.js
    - scripts/uat/23-preview-library.js
  modified:
    - frontend/src/App.svelte
    - frontend/src/components/Preview.svelte
    - frontend/src/lib/actions.test.ts
    - scripts/uat/23-suggestions.js

key-decisions:
  - "Try Again clears a footer message, so a menu error gives way to the entry's own state on ↵"
  - "A kind the UI-SPEC has no menu text for (folder_unwritable, unknown ones) reads as a failed download"

requirements-completed: [MENU-03, PREV-01, PREV-02, SRCH-10]

coverage:
  - id: D1
    description: "A failed menu copy shows Recents on the failed entry with the reason, whole, until the next keystroke or selection change"
    requirement: MENU-03
    verification:
      - kind: unit
        ref: "frontend/src/lib/menuError.test.ts"
        status: pass
      - kind: automated_ui
        ref: "scripts/uat/23-menu-error.js"
        status: pass
    human_judgment: true
    rationale: "The event was sent into the page; Go's side, the native panel and WebKit's text widths are unchecked"
  - id: D2
    description: "The preview over loading, failed and removed entries; ⌘Y, ⌘⌫, ⌘K, ↵ and the Esc button there"
    requirement: PREV-02
    verification:
      - kind: unit
        ref: "frontend/src/lib/actions.test.ts#a placeholder menu has no Preview row"
        status: pass
      - kind: automated_ui
        ref: "scripts/uat/23-preview-library.js"
        status: pass
    human_judgment: false
  - id: D3
    description: "Typing with matching chips uses up one request, as without them"
    requirement: SRCH-10
    verification:
      - kind: automated_ui
        ref: "scripts/uat/23-suggestions.js (section 1)"
        status: pass
    human_judgment: false

duration: 30min
completed: 2026-12-29
---

# Phase 8 Plan 06: menu copy errors and preview over entries without details Summary

**A failed copy from the menu bar now opens Recents on that entry with the reason in the footer, and the ⌘Y preview shows entries without details as their state instead of an empty box.**

## Commits

| Task | Commit | What |
|------|--------|------|
| 1 | 8bf039f | menuError.ts, the panel:copy-error listener, `switchLib(id, want)`, 23-menu-error |
| 1 | f3486f9 | 23-suggestions counts requests left |
| 2 | 10fcd2e | Preview `placeholder` prop, ⌘Y closing over one, footer sentence, 23-preview-library |

## The event listened for

`panel:copy-error` with `{ provider: string; id: string; kind: string; status?: number; retryAfterSec?: number }`, after `panel:show`. It is the plan's contract unchanged, and matches the `RecentCopyError` JSON fields on `gsd/p08-b` at db0becd. An event without a string `provider` and `id` is ignored.

## Red and green

Red before the code: the unit test (`Cannot find module menuError.ts`), 23-menu-error (never reached Recents), 23-preview-library (`2 of 4` where the reason belongs). Then each part was removed on its own:

| Removed | Failure |
|---------|---------|
| select the first entry before the refresh | `a gone entry, Recents open: selected "GIPHY moment 5"` |
| `query = ''` | `from the GIPHY tab: selected "GIF 19 …"` |
| `clearTransient` in tryAgain | the menu message stayed over a lookup |
| the provider/ID check | 23-menu-error failed |
| a longer message (width check) | `cut off:` naming each entry and string |
| an added search per keystroke with chips | `4 with saved searches, 1 without` |
| closing over a placeholder | `removed: the preview, after ⌘Y, stayed open` |
| the refusal to open on one | `from the grid: ⌘Y opened the preview` |
| Preview's `placeholder` prop | `box over the removed GIF` |
| no pulse under Reduce Motion | `"pulse":"moving"` |
| the Esc button's name (Footer) | 23-preview-library failed |
| (added) close the preview when details land | `after the details arrived` |

The new `actions.test.ts` case passed from the start: the placeholder menu already had no Preview row. The `!placeholder` check in `togglePlay` has no visible effect, because new details start a new element anyway.

## Final checks

- `pnpm --dir frontend run test`: 138 pass. `run check`: 0 errors, 0 warnings. `run build`: ok.
- Smoke test and all 50 UAT scripts once, one after another: 51 of 51 passed. No script was edited afterwards.
- No change to go.mod, go.sum, the pnpm lockfile, bindings, internal/ or main.go.
- Screenshots of the preview over a removed, a failed and a loading entry, light and dark, were looked at.

## Deviations from Plan

1. **Footer.svelte was not changed.** After the merge the placeholder's Esc Back button is the shared `escBack` snippet, which already takes `backLabel` as its name.
2. **[Rule 1] Try Again clears the footer message.** Without it "Download failed. Press ↵ to try again." stayed while the lookup that ↵ started was running.
3. **`folder_unwritable` reads as a failed download.** It is in the contract's list, has no row in the UI-SPEC, and the panel's text for it would be cut.
4. **TDD commits:** red runs were made before the code; test and code share one `feat` commit per task.
5. **Branch:** commits are on `gsd/p08-a`, as instructed.

## Depends on a fix outside this plan

`setResults` still resets the selection when a provider's answer lands on a library tab. After a menu failure this can happen for real: `panel:show` fetches again if the tab's GIPHY or Clips results are over 10 minutes old, and that answer would move the selection from the failed entry to the first one (from reading the code; the same reset was seen in this script when ⌘1 fetched trending). The orchestrator's `if (p === active && !libTab)` covers it. 23-menu-error waits for the provider's answer, so it does not test this case.

## For 08-05

`recentcopy.go` sends `invalid_item` when the entry has left Recents. The panel then selects the first entry and says "GIF details incomplete. Pick another.", which does not fit that cause.

## Not checked

- The native app (never launched), a real menu click, and Go's event reaching the page.
- The merged tree with 08-05.
- WebKit: footer widths are headless Chromium's. VoiceOver.
- The dark theme for the menu error message (it uses `--destructive`, checked in light).

## Self-Check: PASSED

The four created files exist and 8bf039f, f3486f9 and 10fcd2e are ancestors of HEAD.
