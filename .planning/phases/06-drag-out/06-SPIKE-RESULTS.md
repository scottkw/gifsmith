# Phase 6 drag spike: results

**Status:** finished 2026-12-30. Every step that was run passes on the default settings. **Go** recorded by the user on 2026-12-30 ("Go, build it").
**Settings:** Event `synthesized`, Panel on leaving `order out` (both defaults), macOS 27.3.1, Accessibility off.
**Log:** `bin/dragspike/spike-20261230-094626.log` (git-ignored)

| Step | Result | Source |
|---|---|---|
| 1 Clipboard | Pasteboard change count unchanged in every drag. ⌘V after a drag not reported | log |
| 2 Finder, GIF | Accepted, moves | user, log |
| 2 Messages, GIF | Accepted, moves | user, log |
| 2 Messages, MP4 | Accepted, still until clicked, then plays | user, log |
| 2 TextEdit, GIF | Accepted, moves | user, log |
| 2 TextEdit, MP4 | Accepted, video with a player overlay | user, log |
| 2 Web mail in Chrome (optional), GIF and MP4 | Accepted. GIF moves inline, MP4 is an attachment. Chrome was frontmost; the site was not named | user, log |
| 2 Apple's Mail app | Skipped by the user: untested | user |
| 2 Apple's Notes app | Not run as a drag: the log has none. The user declined it ("It worked before"); the Phase 5 test there was a paste | user, log |
| 2 Finder MP4 | Not run | |
| 3 Full screen | GIF dragged into TextEdit. The log cannot tell full screen apart | user ("all good"), log |
| 4 Refused drop over the menu bar | operation 0; panel back, visible and key, 500 ms later; letters kept | user, log |
| 4 Over Calculator; inside the panel | Not run | |
| 5 Slow tile, released early | `released`, twice, although the button was down again for a second press by then. The next drag started at once, twice | user, log |
| 5 Slow tile, held for the whole download | Not run | |
| 6 Click, double-click, right-click, Ctrl-click, scroll | Correct events, no drag started | user, log |
| 7 Esc, 8 retention, 9 hotkey | Not run. 8 is not needed: files are kept until quit | |

The no-go conditions (no drag starts, or Finder and Messages both refuse) are ruled out.

## Learned
- A synthesized event starts a session, and ordering the panel out does not end it (assumptions A1 and A2 hold).
- Apps can read a file under `~/Library/Caches/<id>/` (A5 holds for Finder and Messages).
- The first attempt failed because the drag cache folder, made only at launch, was gone the next day. Drag staging must create its folder on every drag, as `staging.Store.Fetch` does.
- Notes on macOS 27.3.1 shows every GIF still (seen in Phase 5), so a still GIF there counts as a pass.
- `pressedMouseButtons` plus the mouse-down count tells the presses apart (A7 holds for an early release).
- The spike refuses a second press while the first download runs. The real feature must let it take over (06-UI-SPEC.md, section 2).
- Still to check natively in the finished feature: a drag held for the whole download, a release inside the panel, a drop over Calculator, and full screen.
