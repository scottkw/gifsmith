# Gifsmith 1.1.0

Drag GIFs straight into other apps, preview them large, and copy recent ones from the menu bar.

## New

- **Drag a GIF out of the panel** into another app. It lands as the full animated file, needs no extra permission, and leaves the GIF on your clipboard alone.
- **Large preview:** press **⌘Y**, then step through the results with the arrow keys.
- **Recents in the menu bar:** click a recent GIF to copy it without opening the panel.
- **Past searches while you type:** press **Tab** to run the first one. They cost no requests.
- **Klipy GIFs work like GIPHY ones:** copy, paste, square crop, download and drag. Klipy's ads now show an "Ad" label.
- **Requests left:** the panel shows a note when 25 or fewer of your 100 hourly requests remain. Settings → Keys shows the estimate for each key.

## Changed

- **GIPHY favorites and recents now need a connection.** GIPHY doesn't allow its data to be stored, so Gifsmith keeps only each GIF's ID and loads the rest when you open the tab. Klipy and Finer Gifs entries still show offline.
- **Your favorites and recents are converted on the first start.** Gifsmith 1.0.1 can't read the new files. The old ones are kept for 30 days as `favorites.json.v1.bak` and `recents.json.v1.bak` in `~/Library/Application Support/com.kenscott.gifsmith`.
- On macOS 27.3 and later, the permission for pasting is called "System & App Protection Override" in System Settings. Gifsmith's texts no longer use the old name.
- Many small fixes in settings, hotkeys, updates and the library.

## Install or update

- **From 1.0.0 or 1.0.1:** choose **Update to Gifsmith 1.1.0…** in the menu bar, or **Download and Open…** in Settings → General → Updates. Gifsmith checks the download's checksum, its Developer ID signature and its notarization, then opens the DMG. Quit Gifsmith, drag the new Gifsmith onto Applications, and choose **Replace**.
- **New install:** download `Gifsmith-1.1.0-arm64.dmg` and `Gifsmith-1.1.0-arm64.dmg.sha256` below, then run `shasum -a 256 -c Gifsmith-1.1.0-arm64.dmg.sha256`. It should print `Gifsmith-1.1.0-arm64.dmg: OK`. Open the DMG and drag Gifsmith onto Applications.

## Requirements

- macOS 13 (Ventura) or later, on Apple silicon
- Your own free GIPHY and/or Klipy API key. The Finer Gifs Club needs none.

## Known limits

- GIPHY Clips need a GIPHY key that GIPHY has approved for Clips.
- Dragging is tested in Finder, Messages and TextEdit. Whether a GIF moves after the drop depends on the app.
