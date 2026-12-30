# User session for Phases 6, 7 and 8: results (2026-12-30)

Build: ecf417d, macOS 27.3.1, log `bin/install-dev.log` (no key patterns). "Log" means Gifsmith recorded it.

| Check | Result | Source |
|---|---|---|
| Library copy and dry run | 43 favorites, 50 recents before and after, same order | user's output |
| Install, first start with conversion | No errors | log |
| Drag into TextEdit, copied GIF still on the clipboard | Pass | user, log |
| Drag into full-screen TextEdit | Pass | user, log |
| Drag into Messages | Pass, with a GIPHY GIF | user, log |
| Release inside the panel; refused by Calculator | Pass, `cancelled` | user, log |
| Letting go early | Message not seen: every download was finished before the release. The text is covered headless only | user, log |
| Favorites, Recents, filter, requests left, Test | "All good" | user |
| Finer Gifs down | The right message is shown; the server answers 530 | screenshot, own request |
| Klipy drag; "Hide original file names" on a dragged file | **Not done**: the log and the staging folders show no drag after 12:17 | log |
| Menu bar Recents: copy, Klipy row, order, offline | **Not done**: the log shows no copy after 12:11 | log |
| Preview, suggestions, Reduce Motion, Clip in Safari | Not run yet | |

The user said "all good" to the two "not done" rows and then "Please move on". They count as untested on the user's Mac, not as passed. Headless tests cover them, except the native menu, the text beside the icon and a real Klipy drop.

## Found on the way

- macOS 27.3 moved the permission for apps like Gifsmith from Privacy & Security > Accessibility to "System & App Protection Override". The step "Accessibility off" was skipped; the spike's log shows drags with the permission off. Gifsmith's own texts still say Accessibility: Phase 9.
