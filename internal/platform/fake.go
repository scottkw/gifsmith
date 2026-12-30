package platform

import (
	"cmp"
	"strconv"
	"sync"
	"unsafe"
)

// Fake records calls in order; tests read Calls after the code under test returns.
type Fake struct {
	mu        sync.Mutex
	Calls     []string
	CopyErr   error // CopyFile and CopyText
	OpenErr   error
	WorkArea  Rect
	Trusted   bool
	Frontmost App
	PasteErr  error
	RevealErr error
	// FrontmostErr makes FrontmostApp fail (nil frontmostApplication during app switches or at the lock screen).
	FrontmostErr error
	// ActivateSetsFrontmost makes ActivateApp succeed; otherwise it is declined (Frontmost unchanged).
	ActivateSetsFrontmost bool
	// Lang and Region are what SystemLocale reports ("" = none, as in the server build).
	Lang, Region string
	// NeedsApproval is what LoginItemNeedsApproval reports.
	NeedsApproval bool
	press         int // EndPress calls so far
	// ButtonUp makes Press report that no button is held.
	ButtonUp bool
	// DragEnd and DragErr are what StartDrag returns ("" = dropped); DuringDrag runs in the middle of it.
	DragEnd    string
	DragErr    error
	DuringDrag func()
}

func (f *Fake) Note(s string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.Calls = append(f.Calls, s)
}

func (f *Fake) CopyFile(path string) error {
	f.Note("CopyFile:" + path)
	return f.CopyErr
}

func (f *Fake) CopyText(text string) error {
	f.Note("CopyText:" + text)
	return f.CopyErr
}

func (f *Fake) OpenURL(u string) error {
	f.Note("OpenURL:" + u)
	return f.OpenErr
}

func (f *Fake) FocusWebView(unsafe.Pointer) { f.Note("FocusWebView") }

func (f *Fake) CursorScreenWorkArea() Rect {
	f.Note("CursorScreenWorkArea")
	return f.WorkArea
}

func (f *Fake) FrontmostApp() (App, error) {
	f.Note("FrontmostApp")
	if f.FrontmostErr != nil {
		return App{}, f.FrontmostErr
	}
	return f.Frontmost, nil
}

func (f *Fake) ActivateApp(pid int) error {
	f.Note("ActivateApp:" + strconv.Itoa(pid))
	if f.ActivateSetsFrontmost {
		f.Frontmost = App{PID: pid}
	}
	return nil
}

func (f *Fake) AccessibilityTrusted(prompt bool) bool {
	f.Note("AccessibilityTrusted:" + strconv.FormatBool(prompt))
	return f.Trusted
}

func (f *Fake) OpenAccessibilitySettings() error {
	f.Note("OpenAccessibilitySettings")
	return nil
}

// LoginItemNeedsApproval is a status read, so it is not noted in Calls.
func (f *Fake) LoginItemNeedsApproval() bool { return f.NeedsApproval }

func (f *Fake) RevealFile(path string) error {
	f.Note("RevealFile:" + path)
	return f.RevealErr
}

func (f *Fake) PasteShortcut() error {
	f.Note("PasteShortcut")
	return f.PasteErr
}

func (f *Fake) SystemLocale() (string, string) { return f.Lang, f.Region }

func (f *Fake) SetAppearance(mode string) error {
	f.Note("SetAppearance:" + mode)
	return nil
}

// Press is a status read, so it is not noted in Calls.
func (f *Fake) Press() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.ButtonUp {
		return 0
	}
	return f.press + 1
}

func (f *Fake) EndPress() {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.press++
}

func (f *Fake) StartDrag(_ unsafe.Pointer, path string, press int, started func()) (string, error) {
	if f.Press() != press {
		return DragReleased, nil
	}
	f.Note("StartDrag:" + path)
	if f.DragErr != nil {
		return "", f.DragErr
	}
	started()
	if f.DuringDrag != nil {
		f.DuringDrag()
	}
	return cmp.Or(f.DragEnd, DragDropped), nil
}
