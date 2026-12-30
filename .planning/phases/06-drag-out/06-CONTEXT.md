# Phase 6: Drag-Out - Context

**Gathered:** 2026-12-30
**Status:** Design may start. No drag code before the user records a go (ROADMAP Phase 6 notes).

<domain>
## Phase Boundary

The user can drag any GIF from a provider grid, Favorites or Recents into another app. Panel, clipboard and ordinary clicking behave as if drag had always been there. Dragging from the preview or Details is out of scope.

</domain>

<decisions>
## Implementation Decisions

### Decided autonomously (06-RESEARCH.md recommendations)
- [Panel] Vanishes as the pointer leaves it, not when the drag starts. A slip released inside does nothing
- [File name] Same as Download, following "hide file names"
- [Progress] The existing tile spinner and footer text, no percentage
- [Go bar] Finder, Messages and TextEdit must pass. Apple's Mail and Notes apps are recorded as untested for drag (user, 2026-12-30: "Skip Mail", "I'm not testing Notes again"). Other apps are only recorded. Esc is not required
- [No-go] If no setting works, drop drag and go on with the milestone

- [Dragged files] All kept until Gifsmith quits, and cleared at launch. A second drag can then never break an app that reads the first file late, and spike step 8 is not needed

### Klipy
- Klipy drags work exactly like GIPHY ones, file retention included (user, 2026-12-29: "operate the same way that Giphy works"). This replaces the prompt Klipy delete in the ROADMAP notes and 06-RESEARCH.md

### Open until the spike is finished
- Event and panel settings: the defaults have worked so far (06-SPIKE-RESULTS.md)

</decisions>

<code_context>
## Existing Code Insights

- Read 06-RESEARCH.md for the patterns and 06-SPIKE-RESULTS.md for what is proven
- `Tile.svelte` is shared by all three grids; the `copying` flag and overlay already show progress
- Drag staging must create its folder on every drag
- Phases 7 and 8 are built on unmerged branches and change `App.svelte`, `actions.go` and `shell.go`. Plan against `gsd/phase-08-preview-suggestions-menu-bar-recents`, not main

</code_context>

<specifics>
## Specific Ideas

- The user's primary Mac: agents never send synthetic input, launch the desktop app, kill processes they did not start, or touch the real library or `~/Downloads`. Native checks are the user's.

</specifics>

<deferred>
## Deferred Ideas

- Drag from the preview or Details view (REQUIREMENTS.md, Future Requirements)

</deferred>
