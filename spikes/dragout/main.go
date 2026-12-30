//go:build dragspike && darwin

// Drag Spike: throwaway go/no-go build for Phase 6 (06-RESEARCH.md, Plan 1). It never ships; delete
// the folder once the result is recorded. Only the user runs it: bash spikes/dragout/run.sh
package main

/*
#cgo CFLAGS: -x objective-c -mmacosx-version-min=13.0
#cgo LDFLAGS: -framework Cocoa -framework ImageIO
#include <stdlib.h>
#include "drag_darwin.h"
*/
import "C"

import (
	"embed"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"sync/atomic"
	"time"
	"unsafe"

	"gifsmith/internal/platform"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

const (
	bundleID    = "com.kenscott.gifsmith.dragspike"
	hotkey      = "Ctrl+Option+Cmd+J" // not one of the installed app's
	slowWait    = 3 * time.Second
	deleteGrace = 30 * time.Second
	// A focus loss queued during a drag reaches the hook a few ms after it (06-RESEARCH, pitfall 6).
	lateFocusLoss = 150 * time.Millisecond
	panelWidth    = 720
	panelHeight   = 480
)

//go:embed index.html
var page embed.FS

var (
	// The only messages the page may send.
	pageMessage = regexp.MustCompile(`^(?:ready|hide|drag:(?:gif|mp4|slow|big)|page: [a-z0-9 =]{1,80})$`)
	// The only files the spike creates, and so the only names it may delete.
	dragFile = regexp.MustCompile(`^spike-[0-9]+\.(?:gif|mp4)$`)

	fixtures = map[string]string{"gif": "small.gif", "mp4": "clip.mp4", "slow": "small.gif", "big": "big.gif"}

	eventNames = []string{"synthesized", "real mouse-down", "current event"}
	leaveNames = []string{"order out", "transparent", "stay visible"}
	outcomes   = map[C.int]string{
		C.DSFailed: "failed", C.DSReleased: "released", C.DSHidden: "panel was hidden",
		C.DSCancelled: "cancelled", C.DSDropped: "dropped",
	}
)

func logf(format string, args ...any) {
	line := C.CString(strings.TrimSpace(fmt.Sprintf(format, args...)))
	defer C.free(unsafe.Pointer(line))
	C.dsLog(line)
}

type stderrLog struct{}

func (stderrLog) Write(p []byte) (int, error) { logf("%s", p); return len(p), nil }

type spike struct {
	app         *application.App
	plat        platform.Platform
	panel       *application.WebviewWindow
	dir         string // the spike's own cache folder
	fixtureDir  string
	mu          sync.Mutex   // serialises show and hide; window callbacks must not take it
	event       atomic.Int32 // index into eventNames
	leave       atomic.Int32 // index into leaveNames
	deleteAfter atomic.Bool
	busy        atomic.Bool // one drag at a time; guards the two fields below
	number      int
	slowReady   bool        // the last slow drag was released early, so its file is "downloaded"
	dragging    atomic.Bool // holds back hide on focus loss, and the hotkey
}

func main() {
	log.SetFlags(0)
	log.SetOutput(stderrLog{})
	cache, err := os.UserCacheDir()
	if err != nil {
		log.Fatal(err)
	}
	exe, err := os.Executable()
	if err != nil {
		log.Fatal(err)
	}
	s := &spike{
		plat:       platform.New(),
		dir:        filepath.Join(cache, bundleID),
		fixtureDir: filepath.Join(filepath.Dir(exe), "..", "Resources", "fixtures"),
	}
	if err := os.MkdirAll(s.dir, 0o700); err != nil {
		log.Fatal(err)
	}
	if err := clearDragFiles(s.dir); err != nil { // an earlier run's
		log.Fatal(err)
	}

	assets := http.NewServeMux()
	assets.Handle("/", application.BundledAssetFileServer(page))
	assets.Handle("/fixtures/", http.StripPrefix("/fixtures/", http.FileServerFS(os.DirFS(s.fixtureDir))))
	s.app = application.New(application.Options{
		Name:              "Drag Spike",
		Assets:            application.AssetOptions{Handler: assets},
		Mac:               application.MacOptions{ActivationPolicy: application.ActivationPolicyAccessory},
		RawMessageHandler: func(_ application.Window, msg string, _ *application.OriginInfo) { s.message(msg) },
	})
	s.newPanel()
	s.newMenus()
	s.app.Event.OnApplicationEvent(events.Common.ApplicationStarted, func(*application.ApplicationEvent) {
		C.dsInstall()
		logf("accessibility trusted=%v (the drag must work with false)", s.plat.AccessibilityTrusted(false))
		if err := s.app.GlobalShortcut.Register(hotkey, s.toggle); err != nil {
			logf("hotkey %s: %v", hotkey, err)
		}
	})
	if err := s.app.Run(); err != nil {
		log.Fatal(err)
	}
}

// newPanel copies the panel options from internal/shell/shell.go.
func (s *spike) newPanel() {
	s.panel = s.app.Window.NewWithOptions(application.WebviewWindowOptions{
		Name:            "panel",
		Width:           panelWidth,
		Height:          panelHeight,
		URL:             "/",
		Frameless:       true,
		Hidden:          true,
		DisableResize:   true,
		HideOnEscape:    false,
		HideOnFocusLost: true,
		Mac: application.MacWindow{
			WindowClass:      application.MacWindowClassPanel,
			PanelPreferences: application.MacPanelPreferences{NonActivating: true},
			CollectionBehavior: application.MacWindowCollectionBehaviorCanJoinAllSpaces |
				application.MacWindowCollectionBehaviorFullScreenAuxiliary,
			WindowLevel: application.MacWindowLevelFloating,
		},
	})
	s.panel.RegisterHook(events.Common.WindowClosing, func(e *application.WindowEvent) {
		e.Cancel()
		s.panel.Hide()
	})
	s.panel.RegisterHook(events.Common.WindowLostFocus, func(e *application.WindowEvent) {
		held := s.dragging.Load()
		if held {
			e.Cancel()
		}
		logf("focus lost: hide held back=%v", held)
	})
}

func (s *spike) newMenus() {
	appMenu := s.app.NewMenu()
	appMenu.AddRole(application.AppMenu)
	appMenu.AddRole(application.EditMenu)
	s.app.Menu.SetApplicationMenu(appMenu)

	menu := s.app.NewMenu()
	menu.Add("Open Drag Spike (Ctrl+Option+Cmd+J)").OnClick(func(*application.Context) { s.show() })
	menu.AddSeparator()
	s.addVariants(menu.AddSubmenu("Event"), eventNames, &s.event)
	s.addVariants(menu.AddSubmenu("Panel on leaving"), leaveNames, &s.leave)
	menu.AddCheckbox("Delete file 30 s after drop", false).OnClick(func(c *application.Context) {
		s.deleteAfter.Store(c.IsChecked())
		s.variantsChanged()
	})
	menu.AddSeparator()
	menu.Add("Quit Drag Spike").OnClick(func(*application.Context) {
		time.AfterFunc(3*time.Second, func() { os.Exit(0) }) // Quit works even if AppKit is stuck
		s.app.Quit()
	})
	tray := s.app.SystemTray.New()
	tray.SetLabel("DRAG SPIKE")
	tray.SetMenu(menu)
}

func (s *spike) addVariants(menu *application.Menu, names []string, choice *atomic.Int32) {
	for i, name := range names {
		menu.AddRadio(name, i == 0).OnClick(func(*application.Context) {
			choice.Store(int32(i))
			s.variantsChanged()
		})
	}
}

func (s *spike) variantsChanged() {
	del := "off"
	if s.deleteAfter.Load() {
		del = "on"
	}
	v := fmt.Sprintf("Event: %s | Panel on leaving: %s | Delete after drop: %s", eventNames[s.event.Load()], leaveNames[s.leave.Load()], del)
	logf("variants: %s", v)
	s.panel.ExecJS(fmt.Sprintf("showVariants(%q)", v)) // plain ASCII, so %q is valid JavaScript
}

func (s *spike) status(text string) { s.panel.ExecJS(fmt.Sprintf("showStatus(%q)", text)) }

func (s *spike) toggle() {
	if s.dragging.Load() {
		logf("hotkey ignored: a drag is running")
		return
	}
	if s.panel.IsVisible() {
		s.hide()
		return
	}
	s.show()
}

func (s *spike) hide() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.panel.Hide()
}

func (s *spike) show() {
	s.mu.Lock()
	defer s.mu.Unlock()
	if wa := s.plat.CursorScreenWorkArea(); wa.Width > 0 && wa.Height > 0 {
		s.panel.SetPosition(wa.X+(wa.Width-panelWidth)/2, wa.Y+wa.Height/6)
	}
	s.reveal()
}

// reveal shows the panel where it was, focused. s.mu is held.
func (s *spike) reveal() {
	C.dsResetPanel(s.panel.NativeWindow())
	s.panel.Show()
	s.panel.Focus()
	s.plat.FocusWebView(s.panel.NativeWindow())
}

func (s *spike) message(msg string) {
	mouseDowns := C.dsMouseDowns() // first: it identifies the press this message belongs to
	if !pageMessage.MatchString(msg) {
		logf("page message refused")
		return
	}
	logf("%s", msg)
	switch kind, isDrag := strings.CutPrefix(msg, "drag:"); {
	case isDrag:
		s.drag(kind, mouseDowns)
	case msg == "ready": // ExecJS before this would be dropped
		s.variantsChanged()
	case msg == "hide":
		s.hide()
	}
}

func (s *spike) drag(kind string, mouseDowns C.int) {
	if !s.busy.CompareAndSwap(false, true) {
		logf("drag refused: one is already running")
		return
	}
	defer s.busy.Store(false)
	if kind == "slow" && !s.slowReady {
		s.status("Slow tile: pretending to download for 3 s. Keep holding, or let go.")
		time.Sleep(slowWait)
	}
	s.number++
	path := filepath.Join(s.dir, fmt.Sprintf("spike-%d%s", s.number, filepath.Ext(fixtures[kind])))
	if err := os.MkdirAll(s.dir, 0o700); err != nil { // the cache folder can be cleaned away while this runs
		logf("folder: %v", err)
	}
	if err := copyNew(filepath.Join(s.fixtureDir, fixtures[kind]), path); err != nil {
		logf("copy: %v", err)
		s.status("Could not make the test file. See the log.")
		return
	}
	logf("drag %s: file=%s event=%s panel=%s", kind, filepath.Base(path), eventNames[s.event.Load()], leaveNames[s.leave.Load()])

	clipboard := C.dsClipboardCount()
	cpath := C.CString(path)
	defer C.free(unsafe.Pointer(cpath))
	s.dragging.Store(true)
	defer s.dragging.Store(false)
	window := s.panel.NativeWindow()
	outcome := C.dsDrag(window, cpath, mouseDowns, C.int(s.event.Load()), C.int(s.leave.Load()))
	logf("outcome: %s, clipboard untouched=%v", outcomes[outcome], clipboard == C.dsClipboardCount())

	if kind == "slow" {
		s.slowReady = outcome == C.DSReleased
	}
	s.mu.Lock()
	switch outcome {
	case C.DSDropped:
		s.panel.Hide()
		C.dsResetPanel(window)
	case C.DSCancelled, C.DSFailed:
		s.reveal()
	}
	s.mu.Unlock()
	s.panel.ExecJS("dragEnded()")
	switch outcome {
	case C.DSDropped:
		s.status("Dropped " + filepath.Base(path) + ".")
	case C.DSReleased:
		s.status("Ready. Drag it again.")
	case C.DSCancelled:
		s.status("Cancelled or refused.")
	case C.DSHidden:
		s.status("The panel was closed, so nothing was dragged.")
	default:
		s.status("The drag did not start or did not finish. Try the next Event variant.")
	}
	if outcome == C.DSDropped && s.deleteAfter.Load() {
		time.AfterFunc(deleteGrace, func() {
			logf("delete %s: error=%v", filepath.Base(path), deleteDragFile(path, s.dir))
		})
	}
	time.AfterFunc(500*time.Millisecond, func() {
		when := C.CString("500 ms after the drag")
		defer C.free(unsafe.Pointer(when))
		C.dsLogPanel(window, when)
	})
	time.Sleep(lateFocusLoss)
}

// copyNew never overwrites: an existing dst is an error.
func copyNew(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer func() { _ = in.Close() }()
	out, err := os.OpenFile(dst, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		_ = out.Close()
		return err
	}
	return out.Close()
}

// deleteDragFile removes one file the spike made: directly in dir, with a drag file's name.
func deleteDragFile(path, dir string) error {
	if filepath.Dir(path) != dir || !dragFile.MatchString(filepath.Base(path)) {
		return fmt.Errorf("refused: %s is not a drag file", filepath.Base(path))
	}
	return os.Remove(path)
}

func clearDragFiles(dir string) error {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return err
	}
	for _, e := range entries {
		if e.Type().IsRegular() && dragFile.MatchString(e.Name()) {
			if err := deleteDragFile(filepath.Join(dir, e.Name()), dir); err != nil {
				return err
			}
		}
	}
	return nil
}
