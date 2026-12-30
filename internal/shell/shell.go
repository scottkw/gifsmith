// Package shell owns the Wails panel and Settings windows and the tray. No cgo here.
package shell

import (
	"log"
	"sync"
	"sync/atomic"
	"time"
	"unsafe"

	"gifsmith/internal/platform"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

const (
	PanelWidth     = 720
	PanelHeight    = 480
	SettingsWidth  = 640
	SettingsHeight = 520
)

// lateFocusLoss outlasts the focus loss that ordering the panel out during a drag can report late.
const lateFocusLoss = 150 * time.Millisecond

type Shell struct {
	app   *application.App
	plat  platform.Platform
	panel *application.WebviewWindow
	// settings is a normal titled window, created hidden once and never closed.
	settings *application.WebviewWindow
	// openItem is the tray "Open Gifsmith" with the Open hotkey; openPlain replaces it while there is
	// none, because removing an accelerator crashes Wails 3.2.0 (wailsapp/wails#6893).
	openItem  *application.MenuItem
	openPlain *application.MenuItem
	// updateItem is the tray "Update to Gifsmith {latest}…" item, hidden until a check finds one.
	updateItem *application.MenuItem
	recents    *recentsMenu
	trayText   trayText
	// OnRecent copies the recent with this key ("provider:id"), in its own goroutine. Set before
	// app.Run.
	OnRecent func(key string)
	// OnSettingsInactive runs when Settings hides or loses focus (main: resume suspended hotkeys).
	// Set before app.Run.
	OnSettingsInactive func()
	// Hotkey, menu and bound calls each run on their own goroutine; mu serialises
	// Toggle/Show/Hide/OpenSettings and guards prev and settingsPlaced.
	mu             sync.Mutex
	prev           platform.App // frontmost app when the panel was last shown
	dragging       atomic.Bool  // set while a drag runs; written with mu held, read by window callbacks without it
	settingsPlaced bool         // the first Settings show of a launch is centred; later ones keep the user's spot

	// vmu guards the two values below; it is never held across a window call, so window
	// callbacks (which must not take mu) may take it.
	vmu          sync.Mutex
	settingsPrev int    // pid frontmost when Settings opened; it gets focus back on close
	theme        string // last applied theme pref; "" (System) follows macOS changes
}

// New creates the panel and Settings windows once (hidden; never closed) and the tray.
// trayIcon is the menu bar template PNG, supplied by the caller (embedded in main).
func New(app *application.App, plat platform.Platform, trayIcon []byte) *Shell {
	s := &Shell{app: app, plat: plat}
	s.panel = app.Window.NewWithOptions(application.WebviewWindowOptions{
		Name:          "panel",
		Width:         PanelWidth,
		Height:        PanelHeight,
		URL:           "/",
		Frameless:     true,
		Hidden:        true,
		DisableResize: true,
		HideOnEscape:  false, // the page owns Esc: clear the query first, then PanelService.Hide
		Mac: application.MacWindow{
			WindowClass:      application.MacWindowClassPanel,
			PanelPreferences: application.MacPanelPreferences{NonActivating: true},
			CollectionBehavior: application.MacWindowCollectionBehaviorCanJoinAllSpaces |
				application.MacWindowCollectionBehaviorFullScreenAuxiliary,
			WindowLevel: application.MacWindowLevelFloating,
		},
	})
	// NSPanel cancelOperation or ⌘W must never destroy the only panel. s.panel.Hide directly,
	// not s.Hide: this runs inside a window callback and must not take s.mu.
	s.panel.RegisterHook(events.Common.WindowClosing, func(e *application.WindowEvent) {
		e.Cancel()
		s.hidePanel()
	})

	// Click-away hides. Not Wails' HideOnFocusLost: that skips onMain's quit check.
	s.panel.OnWindowEvent(events.Common.WindowLostFocus, func(*application.WindowEvent) { s.hidePanel() })

	s.settings = app.Window.NewWithOptions(application.WebviewWindowOptions{
		Name:                "settings",
		Title:               "Gifsmith Settings",
		Width:               SettingsWidth,
		Height:              SettingsHeight,
		URL:                 "/settings.html",
		Hidden:              true,
		DisableResize:       true,
		MinimiseButtonState: application.ButtonDisabled,
		MaximiseButtonState: application.ButtonHidden,
		// ⌘W hides like the red button; Esc is deliberately unbound (macOS settings windows stay open).
		KeyBindings: map[string]func(application.Window){"Cmd+W": func(application.Window) { s.HideSettings() }},
	})
	// The red button hides Settings; it is never destroyed.
	s.settings.RegisterHook(events.Common.WindowClosing, func(e *application.WindowEvent) {
		e.Cancel()
		s.HideSettings()
	})
	// A recorder loses its keys with the window: hotkeys must never stay suspended.
	s.settings.OnWindowEvent(events.Common.WindowLostFocus, func(*application.WindowEvent) { s.settingsInactive() })

	// Replaces Wails' default menu: no File (⌘W), View (⌘R reload, zoom) or Window (⌘M).
	// App keeps ⌘Q/⌘H; Edit keeps ⌘X/⌘C/⌘V/⌘A/⌘Z for text fields.
	appMenu := app.NewMenu()
	appMenu.AddRole(application.AppMenu)
	appMenu.AddRole(application.EditMenu)
	app.Menu.SetApplicationMenu(appMenu)

	// Tray is independent of hotkeys, so Open works even if the hotkey fails.
	// No window is attached: with only a menu, a click opens the menu.
	tray := app.SystemTray.New()
	tray.SetTemplateIcon(trayIcon)
	tray.SetMenu(s.trayMenu())
	s.trayText.set = tray.SetLabel
	log.Printf("tray menu ready")

	// System follows macOS live: refresh the native backgrounds when the OS appearance changes.
	app.Event.OnApplicationEvent(events.Common.ThemeChanged, func(*application.ApplicationEvent) {
		s.vmu.Lock()
		system := s.theme == ""
		s.vmu.Unlock()
		if system {
			s.ApplyTheme("")
		}
	})
	return s
}

// trayMenu builds the menu bar menu and keeps the items that change later. It needs no running app.
func (s *Shell) trayMenu() *application.Menu {
	menu := application.NewMenu()
	s.openItem = menu.Add("Open Gifsmith").OnClick(func(*application.Context) { s.Show() })
	s.openPlain = menu.Add("Open Gifsmith").SetHidden(true).OnClick(func(*application.Context) { s.Show() })
	s.recents = newRecentsMenu(menu.AddSubmenu("Recents"), func(key string) {
		if s.OnRecent != nil {
			s.OnRecent(key)
		}
	})
	// Key equivalents are display only: a tray menu takes keys only while it is open.
	menu.Add("Settings…").SetAccelerator("CmdOrCtrl+,").OnClick(func(*application.Context) { s.OpenSettings() })
	s.updateItem = menu.Add("Update to Gifsmith…").SetHidden(true).OnClick(func(*application.Context) { s.RevealUpdates() })
	menu.AddSeparator()
	menu.Add("Quit Gifsmith").SetAccelerator("CmdOrCtrl+Q").OnClick(func(*application.Context) { s.app.Quit() })
	return menu
}

// onMain runs a window call on the main thread, or skips it once the app is quitting: Wails has freed
// the windows by then, and its own check runs before the call waits for the main thread (3.2.0), so a
// call queued behind the quit crashed. macOS quits the app when its login item is switched off.
func (s *Shell) onMain(call func()) {
	application.InvokeSync(func() {
		if s.app.Context().Err() == nil {
			call()
		}
	})
}

func (s *Shell) visible(w *application.WebviewWindow) (v bool) {
	s.onMain(func() { v = w.IsVisible() })
	return v
}

func (s *Shell) Toggle() {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.dragging.Load() {
		return
	}
	if s.visible(s.panel) {
		s.onMain(func() { s.panel.Hide() })
		return
	}
	s.show("")
}

func (s *Shell) Show() {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.dragging.Load() {
		return
	}
	s.show("")
}

// ShowOn shows the panel for a caller whose next event switches to the library tab. It needs no
// dragging check: that caller, the failed menu bar copy, waits for the turn a drag holds.
func (s *Shell) ShowOn(tab string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.show(tab)
}

// show shows the panel. tab names the library tab the caller opens next ("" = none), so the page
// fetches nothing for the provider tab it is about to leave.
func (s *Shell) show(tab string) {
	s.plat.EndPress() // a press from before this show starts no drag
	app, err := s.plat.FrontmostApp()
	if err != nil {
		log.Printf("frontmost app: %v", err)
		app = platform.App{} // never paste into a target left over from an earlier show
	}
	s.prev = app
	if wa := s.plat.CursorScreenWorkArea(); wa.Width > 0 && wa.Height > 0 { // zero: no screen, keep position
		s.onMain(func() { s.panel.SetPosition(panelOrigin(wa, PanelWidth, PanelHeight)) })
	}
	s.onMain(func() { s.panel.Show() })
	s.onMain(func() { s.panel.Focus() }) // Show() alone never makes a non-activating panel key
	s.onMain(func() { s.plat.FocusWebView(s.panel.NativeWindow()) })
	s.app.Event.Emit("panel:show", tab)
}

// ShowTab shows the panel if needed and asks the page for a library tab; the page hides the panel
// instead when it was already showing that tab (Favorites/Recents hotkeys toggle).
func (s *Shell) ShowTab(tab string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.dragging.Load() {
		return
	}
	visible := s.visible(s.panel)
	if !visible {
		s.show(tab)
	}
	s.app.Event.Emit("panel:open-tab", map[string]any{"tab": tab, "wasVisible": visible})
}

// SetOpenAccelerator shows accel as the tray Open Gifsmith key equivalent ("" = none: unregistered).
func (s *Shell) SetOpenAccelerator(accel string) {
	s.openItem.SetHidden(accel == "")
	s.openPlain.SetHidden(accel != "")
	if accel != "" { // SetAccelerator("") is an error
		application.InvokeSync(func() { s.openItem.SetAccelerator(accel) }) // AppKit: main thread only
	}
}

// SetUpdate shows the tray item for version ("" hides it). The MenuItem setters dispatch to the
// main thread themselves, so this takes no lock.
func (s *Shell) SetUpdate(version string) {
	if version == "" {
		s.updateItem.SetHidden(true)
		return
	}
	s.updateItem.SetLabel("Update to Gifsmith " + version + "…")
	s.updateItem.SetHidden(false)
}

// RevealUpdates opens Settings at General with the Updates section in view.
func (s *Shell) RevealUpdates() {
	s.app.Event.Emit("settings:reveal", "updates")
	s.OpenSettings()
}

func (s *Shell) settingsInactive() {
	if s.OnSettingsInactive != nil {
		s.OnSettingsInactive()
	}
}

func (s *Shell) Hide() {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.dragging.Load() {
		return
	}
	s.onMain(func() { s.panel.Hide() })
}

// Previous is the app that was frontmost when the panel was last shown.
func (s *Shell) Previous() platform.App {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.prev
}

// OpenSettings hides the panel, then shows and focuses Settings: Focus activates the accessory
// app so the window is key and takes typing. Re-opening brings it to front; the page keeps its pane.
func (s *Shell) OpenSettings() {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.dragging.Load() {
		return
	}
	s.onMain(func() { s.panel.Hide() })
	if !s.visible(s.settings) { // a re-open keeps the app captured at the first open
		app, err := s.plat.FrontmostApp()
		if err != nil {
			log.Printf("frontmost app: %v", err)
		}
		s.vmu.Lock()
		s.settingsPrev = app.PID
		s.vmu.Unlock()
	}
	if !s.settingsPlaced {
		if wa := s.plat.CursorScreenWorkArea(); wa.Width > 0 && wa.Height > 0 {
			s.onMain(func() { s.settings.SetPosition(settingsOrigin(wa, SettingsWidth, SettingsHeight)) })
		}
		s.settingsPlaced = true
	}
	s.onMain(func() { s.settings.Show() })
	s.onMain(func() { s.settings.Focus() })
	s.app.Event.Emit("settings:show")
}

// PickFolder shows the native folder picker as a sheet on the Settings window (Choose… is
// clicked there, so it is visible), starting in start; a cancel returns "" and nil.
func (s *Shell) PickFolder(start string) (string, error) {
	return s.app.Dialog.OpenFile().
		CanChooseFiles(false).
		CanChooseDirectories(true).
		CanCreateDirectories(true).
		SetDirectory(start).
		AttachToWindow(s.settings).
		PromptForSingleSelection()
}

// HideSettings hides Settings and, when the panel is not up, asks the app that was frontmost when
// it opened to come back (best effort). Window callbacks call it, so it never takes s.mu.
func (s *Shell) HideSettings() {
	s.onMain(func() { s.settings.Hide() })
	s.app.Event.Emit("settings:hide") // General stops its Accessibility poll
	s.settingsInactive()
	s.vmu.Lock()
	pid := s.settingsPrev
	s.vmu.Unlock()
	if pid != 0 && !s.visible(s.panel) {
		if err := s.plat.ActivateApp(pid); err != nil {
			log.Printf("settings closed: %v", err)
		}
	}
}

// ApplyTheme sets the native appearance ("" follows macOS) and both windows' backgrounds to --bg.
func (s *Shell) ApplyTheme(theme string) {
	s.vmu.Lock()
	s.theme = theme
	s.vmu.Unlock()
	if err := s.plat.SetAppearance(theme); err != nil {
		log.Printf("appearance: %v", err)
	}
	bg := application.NewRGB(0xFF, 0xFF, 0xFF)
	if theme == "dark" || (theme == "" && s.app.Env.IsDarkMode()) {
		bg = application.NewRGB(0x1E, 0x1E, 0x1E)
	}
	s.onMain(func() { s.panel.SetBackgroundColour(bg) })
	s.onMain(func() { s.settings.SetBackgroundColour(bg) })
}

// hidePanel is for window callbacks, so it takes no lock. A drag orders the panel out itself.
func (s *Shell) hidePanel() {
	if !s.dragging.Load() {
		s.onMain(func() { s.panel.Hide() })
	}
}

// Drag drags the file at path out of the panel while press is held, and blocks until that is over.
// The panel stays hidden after an accepted drop and comes back as it was after any other end.
func (s *Shell) Drag(path string, press int) (string, error) {
	s.mu.Lock() // a show or hide under way ends first; mu is not held while the drag runs
	s.dragging.Store(true)
	s.mu.Unlock()
	defer s.dragging.Store(false)
	var win unsafe.Pointer
	s.onMain(func() { win = s.panel.NativeWindow() })
	started := false
	end, err := s.plat.StartDrag(win, path, press, func() {
		started = true
		s.app.Event.Emit("drag:started")
	})
	switch {
	case !started: // the panel was not touched
	case end == platform.DragDropped:
		s.onMain(func() { s.panel.Hide() })
	default: // not show(): the page keeps its state, and nothing is reset
		s.onMain(func() { s.panel.Show() })
		s.onMain(func() { s.panel.Focus() })
		s.onMain(func() { s.plat.FocusWebView(s.panel.NativeWindow()) })
		time.Sleep(lateFocusLoss)
	}
	return end, err
}
