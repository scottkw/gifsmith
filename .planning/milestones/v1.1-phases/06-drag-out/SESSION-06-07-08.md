# One session for Phases 6, 7 and 8

Replaces the user steps of 06-04 Task 2, 07-06 Tasks 2 and 3, and 08-07 Task 2. Claude gives one part at a time and checks the log, the branch and the commit, so the user does not have to. "Your shortcut" is the Open Gifsmith shortcut. Mail and Notes are left out for drag.

## Part 1. Copy of the library (2 minutes, before anything is installed)

The new version converts the saved favorites and recents when it first starts.

1. Quit Gifsmith from its menu bar menu.
2. Run the copy line. It must end with `Backup is good`:
   `[ ! -e ~/gifsmith-library-backup ] && cp -Rp ~/Library/"Application Support"/com.kenscott.gifsmith ~/gifsmith-library-backup && diff -r ~/Library/"Application Support"/com.kenscott.gifsmith ~/gifsmith-library-backup && echo "Backup is good"`
3. Run the conversion on the copy. It must say `same order`:
   `cd /Users/ken/dev/gifsmith && GIFSMITH_LIBRARY_COPY=~/gifsmith-library-backup go test ./internal/library -run TestLibraryCopyDryRun -count=1 -v`

Gate: Part 2 starts only after `Backup is good` and `same order`. If Gifsmith was used in between, repeat Part 1 after renaming the old copy.

## Part 2. Install and drag (8 minutes)

1. `cd /Users/ken/dev/gifsmith && wails3 task darwin:install:dev SIGN_IDENTITY=CDFE7587937A4EC107396D63FF4E7B63DF6F15F1`
2. System Settings > Privacy & Security > Accessibility: Gifsmith off.
3. Shortcut, search "wave", Enter on a GIF.
4. TextEdit document. Shortcut, pull another GIF a little and hold inside the panel until its picture hangs on the pointer, then drop it in the document. It lands and moves. ⌘V then pastes the GIF of step 3.
5. TextEdit full screen: drag another GIF in. Leave full screen.
6. Shortcut, ⌘3: drag a Klipy GIF into a Messages chat with yourself and send it. It moves.
7. Shortcut, ⌘1: pull a GIF until its picture appears, let go inside the panel. Nothing happens. Then drag a GIF over Calculator and let go: the panel comes back with the search and that GIF selected, and typing works.
8. Pull a long GIF not used today and let go at once: "Ready. Drag it again." Drag it again: it starts at once.
9. Click, right-click (Esc), scroll, double-click: border, menu, scroll, "Copied".
10. Accessibility on again.

## Part 3. Library, requests and menu bar recents (6 minutes)

1. Shortcut, ⌘5: all favorites are there with the counts of Part 1, newest first. ⌘6: the same for Recents, the dragged GIFs first. Note any tile that shows a reason instead of a GIF.
2. In Recents, type a word from a GIPHY title: only matches stay.
3. Settings > Keys: "About N of 100 requests left this hour." Test lowers it.
4. Settings > Downloads: tick "Hide original file names", drag a GIF to the Desktop: gifsmith-….gif. Untick it and delete the file.
5. Menu bar > Recents: grouped, at most 5 each. Click a GIPHY row: "Copying…", "Copied", panel stays closed. ⌘V in TextEdit works. The same with a Klipy row.
6. Click a row and open the menu again at once: does the GIF jump to the top while you look, or only the next time? Both are fine.
7. Wi-Fi off, click a GIPHY row: the panel opens on Recents with "Can't reach GIPHY. Check your connection." Wi-Fi on, Enter: copied.

## Part 4. Preview and suggestions (5 minutes)

1. Search GIPHY, ⌘Y: the GIF fills the panel. → five times: each moves, "6 of 50+".
2. Click TextEdit, shortcut again: the grid, not the preview.
3. Type "wa": "wave" is offered as an earlier search. Tab runs it.
4. System Settings > Accessibility > Motion > Reduce motion on. ⌘Y: still, with a Play button. ⌘P plays and stops. Set it back.
5. Clip with test data in Safari: `cd /Users/ken/dev/gifsmith && bash scripts/smoke-browser-loop.sh --serve`, open http://127.0.0.1:9245, key `uat-key-123`, Clips tab, right-click a Clip, Preview: it plays without sound. Another Safari tab and back: closed. Ctrl-C.

## After the session (Claude)

- `! grep -qE 'api_key=|api\.klipy\.com/api/v1/[^/]+/' bin/install-dev.log`
- The user runs `cd ~/Library/"Application Support"/com.kenscott.gifsmith && ls *.v1.bak; grep -c 'giphy.com' favorites.json recents.json`: two .v1.bak files, both counts 0
- `git checkout -- build/darwin/Assets.car build/windows/icon.ico`
- Results into 06-04, 07-06 and 08-07 SUMMARY; way back to 1.0.1: 07-06-PLAN.md Task 3
