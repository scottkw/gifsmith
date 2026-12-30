# Phase 5: Stable Base & Klipy File Actions - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-12-29
**Phase:** 05-stable-base-klipy-file-actions
**Areas discussed:** Setup card, Ad label

---

## Setup card

| Option | Description | Selected |
|--------|-------------|----------|
| Point to the menu bar | "Reopen Gifsmith from the menu bar" when the Open hotkey is unset | |
| Leave out how | "Reopen Gifsmith" | |
| You decide | Claude picks the wording | ✓ |

**User's choice:** You decide
**Notes:** Claude chose the menu bar wording.

---

## Ad label

| Option | Description | Selected |
|--------|-------------|----------|
| Everywhere | Label also kept in Favorites and Recents; one optional saved field | |
| Search results only | No saved-file change | |
| You decide | Claude chooses | ✓ |

**User's choice:** You decide
**Notes:** Claude chose everywhere, with an optional field.

---

## Decided autonomously

[auto] [Wails] — Q: "How is the upgrade landed?" → Selected: "First, in its own commit" (reversible technical — decided autonomously: one commit to revert)
[auto] [Klipy] — Q: "Flip the gate or remove it?" → Selected: "Remove it" (reversible technical — decided autonomously: restorable from git)
[auto] [Klipy] — Q: "Default actions on Klipy items?" → Selected: "Follow Settings, as on GIPHY" (reversible technical — decided autonomously: one function)
[auto] [Klipy] — Q: "Staged file cleanup?" → Selected: "Unchanged" (reversible technical — decided autonomously: no change made)
[auto] [Search error] — Q: "Where is the cancelled-search error fixed?" → Selected: "In Go" (reversible technical — decided autonomously: a few local lines)
[auto] [Login item] — Q: "How does the checkbox stay current?" → Selected: "Re-read while visible and on focus" (reversible technical — decided autonomously: local to one pane)
[auto] [Ad label] — Q: "How does the label look?" → Selected: "The MP4 badge style" (reversible technical — decided autonomously: one badge)

## Claude's Discretion

Setup card wording with no Open hotkey; whether the "Ad" label persists in the library.

## Deferred Ideas

None
