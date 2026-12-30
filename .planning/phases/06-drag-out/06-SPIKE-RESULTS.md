# Phase 6 drag spike: results

**Status:** in progress. No go or no-go recorded by the user yet.
**Settings:** Event `synthesized`, Panel on leaving `order out` (both defaults), macOS 27.3.1, Accessibility off.
**Log:** `bin/dragspike/spike-20261230-094626.log` (git-ignored)

| Step | Result | Source |
|---|---|---|
| 1 Clipboard | Pasteboard change count unchanged in all 3 drags. ⌘V after a drag not reported | log |
| 2 Finder, GIF | Accepted, moves | user, log |
| 2 Messages, GIF | Accepted, moves | user, log |
| 2 Messages, MP4 | Accepted, shown as a still picture. Whether it plays when clicked: not reported | user, log |
| 2 Finder MP4; Mail, Notes, TextEdit | Not run | |
| 3 to 9 | Not run | |

The no-go conditions (no drag starts, or Finder and Messages both refuse) are ruled out.

## Learned
- A synthesized event starts a session, and ordering the panel out does not end it (assumptions A1 and A2 hold).
- Apps can read a file under `~/Library/Caches/<id>/` (A5 holds for Finder and Messages).
- The first attempt failed because the drag cache folder, made only at launch, was gone the next day. Drag staging must create its folder on every drag, as `staging.Store.Fetch` does.
- Notes on macOS 27.3.1 shows every GIF still (seen in Phase 5), so a still GIF there counts as a pass.
