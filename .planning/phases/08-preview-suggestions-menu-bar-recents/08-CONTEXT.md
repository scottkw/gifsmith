# Phase 8: Preview, Suggestions & Menu Bar Recents - Context

**Gathered:** 2026-12-29
**Status:** Ready for planning

<domain>
## Phase Boundary
A large preview, past searches while typing, and recent GIFs in the menu bar. Goal, criteria and notes: ROADMAP.md Phase 8. Requirements PREV-01 to PREV-03, SRCH-10, SRCH-11, MENU-01 to MENU-03, KLPY-02. Findings: 08-RESEARCH.md.
</domain>

<decisions>
## Implementation Decisions

### Chosen by the user (2026-12-29)
- **[Menu name]** A GIPHY or Clips entry is named by the search that found it plus the time, for example "cat typing · 14:32", or only the time when there was no search. No request is made for titles. Phase 7 stores the search text.
- **[Suggestions]** Only from saved past searches (milestone decision).
- **[Klipy]** Exactly like GIPHY (milestone decision).

### Taken from research as the default (the user can still object)
- **[Menu size]** Up to 5 recents per provider, groups in tab order, newest first.
- **[Preview size]** Covers search, tabs and grid; the 32px footer with the attribution stays.
- **[Play key]** ⌘P plus a clickable button for the Reduce Motion play control.
- **[Copy confirmation]** Menu bar text beside the icon: "Copying…", then "Copied" for about 1.5 s. No notification permission.
- **[Tab]** Does nothing with an empty search box.
- **[Menu items]** Created once at startup; afterwards only SetLabel and SetHidden, from one goroutine inside InvokeSync.

### Claude's Discretion
Matching details for suggestions, preview markup, test structure.
</decisions>

<specifics>
## Specific Ideas
- Build order for parallel work: suggestions, then preview (both change App.svelte), and the menu shell in its own checkout. Menu copy waits for Phase 7's storage format.
</specifics>

<deferred>
## Deferred Ideas
- Provider-supplied suggestions; drag from the preview.
</deferred>
