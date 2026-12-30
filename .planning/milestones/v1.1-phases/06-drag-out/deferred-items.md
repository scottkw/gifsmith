# Phase 6 deferred items

- `TestRecentCopyEveryOrderOfEvents/downloading_DPS` (internal/services/turn_test.go, from Phase 8) fails now and then in race runs with `panel request refused: another action is still running`. Seen once during 06-01. Cause: a race in the test, not in drag code. The download from `D` waits behind the menu copy; after `P` it may still hold the panel turn when the test issues `S`, which is then refused, as it should be. Forced by holding that download until `S`: 5 of 5 runs fail with the same message. Fix: in `runOrder`, wait for `saving` after a successful panel request, as the `M` case does. Full output of the failed run: `06-01-race-FAIL-TestRecentCopyEveryOrderOfEvents.log` in the session scratchpad (not kept in the repository).

**Resolved** in c6c1071 (Phase 8 branch, merged here): the matrix waits for that download. 480 of 480 affected runs pass, 460 of 480 before.
  status: acknowledged
