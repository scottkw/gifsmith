#!/bin/bash
# Builds and opens the Phase 6 drag spike. --build-only does everything except open it.
# Writes only to bin/dragspike/. The app itself writes to ~/Library/Caches/com.kenscott.gifsmith.dragspike/.
set -euo pipefail

build_only=false
case "${1:-}" in
  "") ;;
  --build-only) build_only=true ;;
  *) echo "usage: bash spikes/dragout/run.sh [--build-only]" >&2; exit 2 ;;
esac

cd "$(dirname "${BASH_SOURCE[0]}")/../.."
export PATH="$PATH:/opt/homebrew/bin:/usr/local/go/bin"
out="$PWD/bin/dragspike"
app="$out/DragSpike.app"

if pgrep -x -U "$(id -u)" dragspike >/dev/null; then
  echo "Drag Spike is still open. Click DRAG SPIKE in the menu bar, choose Quit Drag Spike, then run this again." >&2
  echo "Nothing was changed." >&2
  exit 1
fi

mkdir -p "$out"
work=$(mktemp -d "$out/build.XXXXXX")
trap 'rm -rf "$work"' EXIT
new="$work/DragSpike.app"
fixtures="$new/Contents/Resources/fixtures"
mkdir -p "$new/Contents/MacOS" "$fixtures"

echo "Making the test files..."
ff() { ffmpeg -nostdin -loglevel error "$@"; }
ff -f lavfi -i testsrc=size=320x240:rate=10:duration=4 "$fixtures/small.gif"
ff -f lavfi -i testsrc=size=640x360:rate=30:duration=5 -c:v libx264 -pix_fmt yuv420p -movflags +faststart "$fixtures/clip.mp4"
ff -f lavfi -i testsrc=size=640x480:rate=15:duration=10,noise=alls=12:allf=t "$fixtures/big.gif"

echo "Building..."
MACOSX_DEPLOYMENT_TARGET=13.0 CGO_ENABLED=1 CGO_CFLAGS=-mmacosx-version-min=13.0 CGO_LDFLAGS=-mmacosx-version-min=13.0 \
  go build -mod=readonly -tags production,dragspike -trimpath -buildvcs=false -o "$new/Contents/MacOS/dragspike" ./spikes/dragout

cat > "$new/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>CFBundleExecutable</key>
	<string>dragspike</string>
	<key>CFBundleIdentifier</key>
	<string>com.kenscott.gifsmith.dragspike</string>
	<key>CFBundleName</key>
	<string>Drag Spike</string>
	<key>CFBundlePackageType</key>
	<string>APPL</string>
	<key>CFBundleShortVersionString</key>
	<string>0.0.1</string>
	<key>CFBundleVersion</key>
	<string>1</string>
	<key>LSMinimumSystemVersion</key>
	<string>13.0</string>
	<key>LSUIElement</key>
	<true/>
	<key>NSHighResolutionCapable</key>
	<true/>
</dict>
</plist>
PLIST
plutil -lint -s "$new/Contents/Info.plist"
codesign --force --sign - "$new"
codesign --verify --strict "$new"

rm -rf "$app"
mv "$new" "$app"
echo "Built $app"
$build_only && exit 0

log="$out/spike-$(date +%Y%m%d-%H%M%S).log"
: > "$log"
open --stderr "$log" "$app"
echo "Opened. Look for DRAG SPIKE in the menu bar; Ctrl+Option+Cmd+J opens the panel."
echo "Steps: $PWD/spikes/dragout/CHECKLIST.md"
echo "Log:   $log"
