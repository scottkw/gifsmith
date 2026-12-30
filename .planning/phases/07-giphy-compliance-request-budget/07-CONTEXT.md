# Phase 7: GIPHY Compliance & Request Budget - Context

**Gathered:** 2026-12-29
**Status:** Ready for planning

<domain>
## Phase Boundary
Follow GIPHY's no-caching rule without losing a favorite or recent, and show when requests run low. Goal, criteria and notes: ROADMAP.md Phase 7. Requirements BUDG-01 to BUDG-03, GPHY-01 to GPHY-04. Findings: 07-RESEARCH.md.
</domain>

<decisions>
## Implementation Decisions

### Chosen by the user (2026-12-29)
- **[Reload]** Results already loaded may be shown again for up to 10 minutes: tab switches, reopening the panel, returning to Favorites or Recents. On the next show after 10 minutes, fetch again. A new or retyped search always fetches.
- **[Backup]** Keep the old library files as `favorites.json.v1.bak` and `recents.json.v1.bak`, and delete them automatically after 30 days.
- **[Menu name]** (for Phase 8, but it fixes the format here) a GIPHY or Clips recent stores the user's own search text that found it, beside the ID and time. Phase 8 shows "cat typing · 14:32", or only the time when there is no search. No request is ever made for a title.
- Comply with GIPHY's rule (milestone decision). Klipy and Finer Gifs entries stay as they are.

### Taken from research as the default (the user can still object)
- **[Filter]** On the first filter keystroke in Favorites or Recents, fetch details for all GIPHY and Clips entries of that tab (1 request per 100). This is the one exception to "only what is on screen".
- **[Staged file]** The copied file stays in the cache folder until the next copy or quit, as today.
- **[Order]** Counter first, then the request wasters (04 IN-F04 and bootClips), then cache removal, then the library change.
- The 6 old findings assigned to this phase in 09-FINDINGS.md are fixed here: 04 IN-F04; 02 IN-08, IN-10, IN-11; 03 IN-01, IN-05. For 02 IN-08: once the re-probe is spent, say "Reopen Gifsmith to check Clips again" and drop the Try Again button.

### Claude's Discretion
Counter storage, package layout, placeholder design within the UI contract, test structure.
</decisions>

<specifics>
## Specific Ideas
- The first run of any build with this phase converts the real library that the installed 1.0.1 also uses. The user backs up that folder before the first native run; no agent touches it.
- Two facts need the user's GIPHY key: Clips lookup by ID, and how an unknown ID comes back in a batch. Plan so that either answer works.
</specifics>

<deferred>
## Deferred Ideas
- GIPHY also asks not to change returned URLs or filter results. The app strips the query string from copied links and drops duplicates within a page. Recorded only.
</deferred>
