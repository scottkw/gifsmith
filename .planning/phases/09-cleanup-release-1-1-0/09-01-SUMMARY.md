---
phase: 09-cleanup-release-1-1-0
plan: 01
subsystem: release
tags: [cleanup, release]
provides:
  - "v1.1.0, published as latest"
requirements-completed: [FIXS-04, FIXS-05, RELS-09]
completed: 2026-12-30
---

# Phase 9: Cleanup and release 1.1.0

**Every open v1.0 review finding has an outcome, and Gifsmith 1.1.0 is signed, notarized and published. The user's Mac was updated from 1.0.1 to it.**

The phase ran without a PLAN file: the fixes were made on side branches from 09-FINDINGS.md while Phases 5 to 8 were built.

- Findings: outcomes in 09-FINDINGS.md. 08 W1 is accepted as a known limit.
- Checks on 1c2ae28: 55 of 55 browser scripts and 140 frontend tests. The race tests and lint ran on b286c7c; only documents and three test scripts changed after that. GitHub's CI passed on 1c2ae28.
- Three browser scripts failed under load and were fixed (f504126). Each had a gap in the script, not in the app.
- Release run 52823644475: both notarizations accepted. The public DMG matches its checksum.
- Criterion 4: `/Applications` went from 1.0.1 to 1.1.0, "all good". The library had been converted earlier by the test build, so the update did not convert 1.0.1 data itself.
- Criterion 3, the hands-on checklist, was not done. The user ended testing. See 09-CHECKLIST.md.
