---
phase: 07-giphy-compliance-request-budget
plan: 06
subsystem: testing
tags: [regression, native-session, conversion]
provides:
  - "Full checks and the conversion of the user's real library"
affects: [08, 09]
requirements-completed: [BUDG-01, BUDG-02, BUDG-03, GPHY-01, GPHY-02, GPHY-03, GPHY-04]
completed: 2026-12-30
---

# 07-06: Full regression, backup, copy test and native session

**The user's library was converted on their Mac: 43 favorites and 50 recents, none lost in the copy test, same order.**

The checks ran once for Phases 6, 7 and 8 together, on `ecf417d` ([session](../06-drag-out/SESSION-RESULTS.md)). That replaces the TESTED_COMMIT steps in the plan.

## Results

- Automatic checks: all pass, see 06-04-SUMMARY.md. They include the named checks of the six v1.0 findings handled in this phase.
- Backup: "Backup is good".
- Conversion of the copy: favorites 43 before and after (GIPHY 43); recents 50 before and after (GIPHY 34, Klipy 16); same order.
- GIPHY check with the real key: run by the user earlier, see 07-GIPHY-CHECK.md.
- First start of the new build: no error in the log.
- Favorites, Recents, the title filter, the requests-left line and Test: "All good" (user).

## Not done

- Offline: a GIPHY favorite without Wi-Fi. Covered by browser scripts only.
- The check that the converted files hold no GIPHY address and that both `.v1.bak` files exist. Agents may not read the library; the command is in SESSION-06-07-08.md. Go tests cover it on fixtures.

Both go to the Phase 9 checklist. Going back to 1.0.1: 07-06-PLAN.md, Task 3.
