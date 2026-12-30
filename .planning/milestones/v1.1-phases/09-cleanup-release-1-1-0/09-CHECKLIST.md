# Hands-on checklist for 1.1.0

**Status:** 1.1.0 was published as latest on 2026-12-30, at the user's word, before any step below was done. The public DMG matches its checksum and is notarized. What fails here goes into 1.1.1.

For the user, on the signed release build. About 15 minutes. Results so far are in `../06-drag-out/SESSION-RESULTS.md`; what passed there on the same code is not repeated.

## A. Update from 1.0.1 (criterion 4)

The user's own Mac already runs the converted library, so this needs a second Mac or macOS account with 1.0.1 and a few favorites. The update itself can be tested there: /Applications held 1.0.1 again when 1.1.0 was published. Only the conversion of 1.0.1 data is not repeated by that.

1. Gifsmith 1.0.1 offers 1.1.0. **Download and Open…** opens the DMG.
2. Replace the app and start it: keys, settings, favorites and recents are still there.

## B. The release build (criterion 3)

1. Hotkey, search, Return, ⌘V in TextEdit: the GIF moves. ⌘Return pastes by itself.
   ⌘5, Return on a GIPHY favorite, ⌘V: it moves too.
2. Settings: change and restore the hotkey; "Open Gifsmith at login" matches System Settings.
3. Klipy: copy one GIF; drag one to the Desktop with "Hide original file names" on. It is named `gifsmith-….gif` and moves.
   While dragging a wide or tall GIF, its picture at the pointer keeps its shape.
   With a slow connection, let go of a long GIF at once: "Ready. Drag it again.", and the next drag starts at once.
4. Menu bar > Recents: click a GIPHY row, then ⌘V; the same with a Klipy row. "Copied" shows beside the icon.
   Open the menu again: the GIF just copied is the first row of its provider.
5. Without Wi-Fi, click a GIPHY row: the panel opens on Recents with "Can't reach GIPHY. Check your connection."
   Still offline, ⌘5: GIPHY favorites show tiles with a reason, and none is gone once Wi-Fi is back.
6. ⌘Y opens the preview, → steps, Esc closes it. With Reduce Motion on it stands still until ⌘P.
   With the preview open, click another app, then press the hotkey: the grid shows, not the preview.
   A Clip in Safari, with test data: steps in `../06-drag-out/SESSION-06-07-08.md`, Part 4. It plays silently by itself.
7. Type "wa": a past search is offered, Tab runs it.
8. Settings > General, permission off: **Grant Access…** opens the page that lists Gifsmith.
9. Settings open, then ⌘H: CPU use of Gifsmith in Activity Monitor falls to about 0.
10. The library command in `SESSION-06-07-08.md`: two `.v1.bak` files, both counts 0.
