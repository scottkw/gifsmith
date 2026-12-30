---
phase: 07-giphy-compliance-request-budget
plan: 02
subsystem: ui
tags: [svelte, typescript, placeholders, giphy, python]

requires:
  - phase: 06
    provides: library grid, tiles, footer and Details pane as they are now
provides:
  - lib/details.ts, the pure rules for what to ask GIPHY for, retry and forget
  - placeholderFor and clipsSpentText, the retry menu row, sections(..., keep)
  - optional placeholder props on Tile, LibraryGrid, Footer and DetailsPane
  - scripts/giphy-check.py, the user's check with their own key
affects: [07-04, 07-06, 08-06]

actuals:
  tokens: 14500
  tasks: 3
  commits: 5

tech-stack:
  added: []
  patterns: [pure lib module tested with node --test, optional props that leave existing views unchanged]

key-files:
  created:
    - frontend/src/lib/details.ts
    - frontend/src/lib/details.test.ts
    - scripts/giphy-check.py
  modified:
    - frontend/src/lib/errors.ts
    - frontend/src/lib/actions.ts
    - frontend/src/lib/library.ts
    - frontend/src/components/Tile.svelte
    - frontend/src/components/LibraryGrid.svelte
    - frontend/src/components/Footer.svelte
    - frontend/src/components/DetailsPane.svelte

key-decisions:
  - "placeholderFor sets retryAt only while a known wait is running, so the soonest retryAt is never in the past"
  - "forget(d, 'all') drops every failure; answers and lookups in flight stay"
  - "A visible tile brings its block only if it is itself not held, so a fully held screen costs no request"
  - "The check script uses no proxy and follows no redirect, so api.giphy.com is the only destination"

# Building blocks only: both requirements are met for the user once 07-04 wires them.
requirements-completed: [GPHY-02, GPHY-04]

status: complete
duration: 15min
completed: 2026-12-29
plan_head_before: 25a77f715bc054e65b6972879dc6c59acc378691
plan_head_after: 8b880762c9a1bda2f01b92290397f2b052bc073e
commits: 5
---

# Phase 7 Plan 02: Placeholder parts and the GIPHY check Summary

**Pure rules and copy for GIPHY library entries without details, optional placeholder props on four components, and a 3-request GIPHY check that keeps the key in memory only.**

Nothing changes for a user yet: App.svelte passes none of the new props until 07-04.

## Commits

| Task | Commit | What |
|------|--------|------|
| 1 (red) | 51e7df7 | failing tests for details, errors, actions, library |
| 1 | 47ee5f0 | lib/details.ts, placeholderFor, retry row, keep |
| 2 | 94bd8b7 | four components |
| 3 (red) | 9791087 | the script's self-test against an empty main |
| 3 | 8b88076 | the check |

## The user's command

```
python3 -I scripts/giphy-check.py
```

It asks for the key (nothing shows), then for a Clip address or Enter. With the self-test's server it prints lines of this form (the numbers are the fake's):

```
1. Trending: HTTP 200
2. Lookup by ID: HTTP 200
   asked for 31, returned 30
   real IDs that came back: 30 of 30
   made-up ID: left out
   order kept: yes
   response_id set: yes
   answer size: 0.00 MB
   limit headers: none
3. Clip lookup: HTTP 200
   the Clip came back: yes
   it has an MP4: yes
Copy the lines above into the chat.
```

## Red, then green

- Task 1: 4 test files failed before the code (missing module, missing export, no menu rows, no keep), 122 of 122 pass after.
- Mutations of details.ts, each failing at least one test, then restored: BLOCK 101; matching by place; asking for failed entries again; FRESH_MS doubled; onShow never dropping old answers.
- Task 2: no component test setup exists, so a temporary harness mounted the four components with real placeholderFor output in headless dev-browser. It failed against the old components (accessible names) and passed after. It also caught a 4px gap between the two label lines (icon plus 2 lines was 56px, the UI contract says 52px), fixed before the commit. The harness was deleted and is not committed; 07-04's 22-placeholders.js is the permanent check.
- The harness also passed both layout backstops in headless Chromium at 720px: every label inside its tile and clear of badge and star in all three grid sizes, and every footer sentence whole beside the GIPHY mark and the longest hints.
- Task 3: all 12 cases failed against an empty main. Two later cases (unknown ID as an empty object; no limit line on a connection error) failed before their fix. 13 of 13 pass with /usr/bin/python3 3.9.6 and Homebrew python3 3.15.3.

## The key check script: second read

Read top to bottom after it was finished. No path prints or stores the key: exceptions give their type name only, header values are printed only when they are digits, the body is reduced to counts and yes/no.

Also proven from outside, on both Pythons, with a pty, a Python audit hook and ps against a local server: 3 requests; the key not on the terminal, not in ps arguments or environment; no child process; environment unchanged; nothing opened for writing except /dev/tty; loopback connections only.

Mutations of a scratch copy, each failing the self-test: redirects followed, rating sent on the lookup, raw header values printed, the exception text and parameters printed, the echo guard removed, a fourth request, the argument echoed.

Limits:
- Header names (not values) are GIPHY's text and are printed.
- A key pasted by mistake at the second prompt (the Clip, which echoes) would show on screen and go to GIPHY as an ID.
- No proxy is used, so behind a mandatory proxy the check reports "no answer".
- Never run against api.giphy.com; TLS to it is untested (both Pythons load CA certificates).

## Verification

- `pnpm --dir frontend run test`: 122 of 122. `run check`: 0 errors, 0 warnings. `run build`: ok.
- UAT: all 40 scripts in scripts/uat pass on ports 8289 and 9445, one after another, none rerun. This includes the plan's five (12-library, 13-details, 14-backstops, 17-polish, 21-klipy-ad).
- Acceptance greps: "GIPHY didn't return this" 1, "Searching…" 2, "Details unavailable" 1; app.css unchanged; App.svelte and api.ts untouched.

## Deviations from Plan

None in scope or behavior. Small choices the plan left open are under key-decisions. When "Enable Automatic Paste…" is showing, it still takes the place of the hints, placeholder or not: it is not a hint row, and it offers neither Copy nor Paste.

## Self-Check: PASSED

- Files found: lib/details.ts, lib/details.test.ts, scripts/giphy-check.py.
- Commits 51e7df7, 47ee5f0, 94bd8b7, 9791087, 8b88076 are ancestors of HEAD.
