# Drag Spike checklist

This test decides whether Gifsmith can drag GIFs out of its panel. It takes about 20 minutes.
You can pause between steps and keep using your Mac. Just finish each step before you switch to something else.

Steps are marked **Required** (decides go or no-go), **Needed later** (does not decide, but settles a later choice) or **Optional**.

## Start

1. In the project folder, run `bash spikes/dragout/run.sh`. It prints where the log is.
2. Look for **DRAG SPIKE** in the menu bar. This is the test app, not your installed Gifsmith.
3. Press **Ctrl+Option+Cmd+J** to open or close its cream-coloured panel. The menu can open it too.
4. If macOS asks to give Drag Spike any permission, say no and note what it asked for. Dragging must work without one.

The top of the panel shows the settings in use. Leave them as they are unless a step fails.
Clicking another app closes the panel, as in Gifsmith. So put the target window where you can see it first, then open the panel.

## If a step fails

Change one setting in the DRAG SPIKE menu, open the panel and repeat the step. Try them in this order:

| What went wrong | Change |
|---|---|
| No picture follows the pointer, or the panel says the drag did not start | **Event** to `real mouse-down`, then `current event` |
| The drag starts, but no app accepts the drop | **Panel on leaving** to `transparent` |
| `transparent` does not help either | **Panel on leaving** to `stay visible`. This one only helps find the cause: the panel then closes after the drop, and it cannot count as a pass |

A go needs **one** set of settings that passes every required step. If you change a setting, repeat the required steps with it.
Settings that worked: ______________________

## Steps

Write a result in each blank, or just tell Claude.

**1. The clipboard is left alone. Required.**
Copy any word. Drag the **GIF** tile to a Finder window. Then press ⌘V in a text field: your word should appear.
Result: ______________________

**2. Drop into apps. Required for the first five.**
Drag the **GIF** tile, then the **MP4** tile, into each one. The MP4 tile shows the GIF as its picture, but it drags a real video.
The test GIF and video both show a counter, so it is easy to see whether they move.
Write "moves", "still picture", "text only" or "nothing".
The panel should disappear when the pointer leaves it, and stay gone after the drop.

| App | | GIF | MP4 |
|---|---|---|---|
| Finder window (open the files to check) | Required | | |
| Messages, in a chat **with yourself**: drop, then send | Required | | |
| Mail, in a new message **to yourself**: drop, then send | Required | | |
| Notes | Required | | |
| TextEdit (Format > Make Rich Text) | Required | | |
| Desktop | Optional | | |
| Finder with the **Big GIF** tile (10 MB) | Optional | | n/a |
| Chrome or Firefox: an upload box or a draft, no need to send | Optional | | |
| Signal (Note to Self), or another app you use | Optional | | |

**3. Full screen. Required.**
Put Notes or TextEdit in full screen. Open the panel over it and drag the GIF in.
Result: ______________________

**4. Drops that nothing accepts. Required.**
Type a few letters in the panel's text box first. Then drag the GIF and let go:

- over Calculator: ______________________
- over the menu bar: ______________________
- inside the panel, without leaving it: ______________________

After each one, check that the panel is there with your letters still in it, that typing works, and that clicking another app closes it.

**5. The Slow tile. Required.**
It waits 3 seconds, like a download.

- Drag it a little and keep holding for 5 seconds. A picture should appear at the pointer. Let go inside the panel: ______________________
- Drag it again, but let go after 1 second. Wait until the panel says "Ready. Drag it again." Nothing should stick to the pointer: ______________________
- Drag it once more. It should start at once: ______________________

**6. Ordinary clicks still work. Required.**
The bottom line of the panel names the last mouse event.

- Click, double-click, right-click and Ctrl-click a tile. The line should say `click`, `dblclick`, `contextmenu` and `contextmenu`: ______________________
- Scroll the tiles: ______________________
- Drag a GIF to Finder, open the panel again and click a tile once. It should get a blue border straight away: ______________________

**7. Esc during a drag. Needed later.**
Type a few letters in the panel. Drag the GIF out over another app and press Esc while still holding.
Did the drag stop? Did the panel come back with your letters?
Result: ______________________

**8. How long the file must exist. Needed later.**
In the menu, turn on **Delete file 30 s after drop**. It deletes only the test copy, never your files.
For each one: drop, **wait 45 seconds**, then send. Did the whole GIF arrive?

- Messages, **to yourself**: ______________________
- Mail, **to yourself**: ______________________
- A web mail draft **to yourself** (optional): ______________________

Then turn the setting off, and drop two GIFs into one Messages draft to yourself before sending. Did both arrive?
Result: ______________________

**9. The hotkey during a drag. Optional.**
Press Ctrl+Option+Cmd+J while dragging. Nothing should happen.
Result: ______________________

## Finish

1. Choose **Quit Drag Spike** in the DRAG SPIKE menu.
2. Delete the `spike-…` files you dropped in Finder or on the Desktop.
3. Tell Claude **go** or **no-go**, and what failed. Leave the log where it is: Claude can read it from the project folder.

**Go:** one set of settings passes every required step.
**No-go:** no set can start a drag, or both Finder and Messages refuse the drop.
**Anything in between:** say what failed, and Claude will read the log with you.

If the panel ever seems stuck, wait 10 seconds: it recovers by itself. **Quit Drag Spike** always works.
