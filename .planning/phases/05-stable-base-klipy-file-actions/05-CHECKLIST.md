# Phase 5 check on your Mac

About 15 minutes. You can pause between steps and keep using your Mac. Just finish each step before you switch to something else.
"Your shortcut" is your Open Gifsmith shortcut. The test build shares your settings, keys and favorites with the installed app.

Tell Claude the numbers of any steps that did not match and what you saw, plus your notes from the steps marked **Note**.

## Install

1. In Terminal: `go install github.com/wailsapp/wails/v3/cmd/wails3@v3.2.0`. This updates wails3 for every project on this Mac.
2. In Terminal: `cd /Users/ken/dev/gifsmith && wails3 task darwin:install:dev`. It quits Gifsmith, then opens the test build. Your copy in /Applications is not touched.

## Panel and menu bar

3. Click the menu bar icon. There is one "Open Gifsmith" with your shortcut next to it, then Settings… and Quit.
4. Click into a new note in Notes, press your shortcut and type "cat". The text goes into the panel, and the menu bar still says Notes.
5. Press Esc twice. The first clears the text, the second hides the panel. You can type in Notes again.
6. Press your shortcut, then click the note. The panel hides.
7. With any app in full screen, press your shortcut. The panel shows over it. Press Esc.
8. In Notes, press your shortcut, pick a GIPHY GIF and press Return. When the panel is gone, press ⌘V. The GIF appears.
9. **Note.** In Notes, press your shortcut and press ⌘Return on a GIF. It appears without ⌘V. If macOS asks for Accessibility, allow it and note that it asked.
10. In Gifsmith Settings → Hotkeys, record a different Open shortcut and press it. The panel opens, and the menu bar menu shows the new shortcut. Set your old one again.

## Klipy

11. In TextEdit, press your shortcut, press ⌘3, search, and press Return on a GIF. When the panel is gone, press ⌘V. The GIF appears and moves. (Notes on macOS 27.3.1 shows pasted GIFs still.)
12. In Notes, press your shortcut and press ⌘Return on a Klipy GIF. It appears without ⌘V. Wait a minute, then press ⌘V. It appears again.
13. In Notes, press your shortcut, press ⌘K on a clearly wide Klipy GIF, go down with ↓ to Copy Square GIF and press Return. When the panel is gone, press ⌘V. The GIF is square.
14. Press your shortcut and press ⌘S on a Klipy GIF. It says "Downloaded to …". Press ⌘R, also after the message is gone. The file is selected in Finder.

## Open at login

Put Gifsmith Settings → General beside System Settings → General → Login Items.

15. In Gifsmith, tick "Open Gifsmith at login". If it is already ticked, untick it and tick it again. Gifsmith is on in the System Settings list.
16. **Note.** In System Settings, turn Gifsmith off with its switch, or remove it with − if there is no switch. Within about 2 seconds the Gifsmith box unticks by itself. Note which one you used.
17. **Note.** Tick the box in Gifsmith again. Good: it stays ticked and System Settings shows it on. Also good: it unticks and says "macOS has this switched off. Turn on Gifsmith in System Settings → General → Login Items." Anything else is not good.
18. If it unticked, turn Gifsmith on in System Settings. The box ticks by itself and the message goes away.
19. Turn Gifsmith off in System Settings once more. Quit Gifsmith from its menu bar menu, then open Gifsmith from the Applications folder in your home folder.
20. **Note.** Is Gifsmith on or off in each window now? If you used the switch, we expect it off in both. If you used the − button, Gifsmith may turn itself on again, which is fine. Then set the box the way you want it.

## Going back to your installed version

Quit Gifsmith, delete Gifsmith from the Applications folder in your **home** folder, and open the one in /Applications.
