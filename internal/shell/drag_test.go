//go:build server

package shell

import (
	"errors"
	"net"
	"reflect"
	"slices"
	"sync"
	"testing"
	"time"
	"unsafe"

	"gifsmith/internal/platform"

	"github.com/wailsapp/wails/v3/pkg/application"
)

// dragPlat is the Fake with the two drags it cannot act out: an answer before the drag image, and a
// failure after it.
type dragPlat struct {
	*platform.Fake
	noImage bool  // StartDrag answers DragEnd, DragErr without calling started
	lost    error // StartDrag fails with this after the drag has run
}

func (p *dragPlat) StartDrag(w unsafe.Pointer, path string, press int, started func()) (string, error) {
	if p.noImage {
		p.Note("StartDrag:" + path)
		return p.DragEnd, p.DragErr
	}
	end, err := p.Fake.StartDrag(w, path, press, started)
	if p.lost != nil {
		return "", p.lost
	}
	return end, err
}

// hidden is the panel's last Show or Hide. A server build's windows do nothing and report nothing,
// so this reads the option Wails 3.2.0 keeps.
func hidden(s *Shell) bool {
	return reflect.ValueOf(s.panel).Elem().FieldByName("options").FieldByName("Hidden").Bool()
}

// shared starts the app and its Shell once per process and leaves them running: Wails keeps one
// application, so a second -count run would be given the stopped one.
var shared = sync.OnceValues(func() (*Shell, error) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return nil, err
	}
	port := ln.Addr().(*net.TCPAddr).Port
	_ = ln.Close()
	app := application.New(application.Options{Name: "test", Server: application.ServerOptions{Host: "127.0.0.1", Port: port}})
	s := New(app, &dragPlat{Fake: &platform.Fake{}}, nil)
	go func() { _ = app.Run() }()
	up := make(chan struct{})
	go func() { s.onMain(func() {}); close(up) }()
	select {
	case <-up:
		return s, nil
	case <-time.After(10 * time.Second):
		return nil, errors.New("the app did not start")
	}
})

func TestDragKeepsThePanel(t *testing.T) {
	s, err := shared()
	if err != nil {
		t.Fatal(err)
	}
	app, p := s.app, s.plat.(*dragPlat)
	f := p.Fake

	// A listener gets the events of its name in emit order, so what it gets before the test's own
	// "end" is everything the code under test emitted.
	events := map[string]chan any{}
	for _, name := range []string{"drag:started", "panel:show", "panel:open-tab"} {
		ch := make(chan any, 100)
		events[name] = ch
		t.Cleanup(app.Event.On(name, func(e *application.CustomEvent) { ch <- e.Data }))
	}
	emitted := func(name string) (n int) {
		t.Helper()
		app.Event.Emit(name, "end")
		for {
			select {
			case data := <-events[name]:
				if data == "end" {
					return n
				}
				n++
			case <-time.After(10 * time.Second):
				t.Fatalf("no %s event", name)
			}
		}
	}

	// What a hotkey, the menu bar, a second launch, Esc and a lost focus do, on their own goroutine.
	others := func() {
		done := make(chan struct{})
		go func() {
			defer close(done)
			s.Toggle()
			s.Show()
			s.ShowTab("recents")
			s.Hide()
			s.OpenSettings()
			s.hidePanel()
		}()
		select {
		case <-done:
		case <-time.After(10 * time.Second):
			t.Error("a call made during a drag did not return")
		}
	}

	fail := errors.New("no session")
	for _, tc := range []struct {
		name       string
		end        string
		err, lost  error
		noImage    bool
		calls      []string // after StartDrag
		image      int      // drag:started events
		wasHidden  bool     // before the drag
		wantHidden bool     // after it
	}{
		{name: "dropped", end: platform.DragDropped, image: 1, wantHidden: true},
		{name: "cancelled", end: platform.DragCancelled, calls: []string{"FocusWebView"}, image: 1},
		{name: "lost after the start", lost: fail, calls: []string{"FocusWebView"}, image: 1},
		// Nothing for these: the panel is left as it is, shown or hidden.
		{name: "released", end: platform.DragReleased, noImage: true},
		{name: "hidden", end: platform.DragHidden, noImage: true, wasHidden: true, wantHidden: true},
		{name: "failed before the start", err: fail, noImage: true, wasHidden: true, wantHidden: true},
	} {
		s.Show()
		if tc.wasHidden {
			s.Hide()
		}
		emitted("panel:show")
		f.Calls, f.DragEnd, f.DragErr = nil, tc.end, tc.err
		p.noImage, p.lost = tc.noImage, tc.lost
		f.DuringDrag = func() {
			before := hidden(s)
			others()
			if hidden(s) != before {
				t.Errorf("%s: the panel was shown or hidden during the drag", tc.name)
			}
			if !tc.noImage { // the pointer has left the panel
				s.panel.Hide()
			}
		}
		press := f.Press()
		end, err := s.Drag("x.gif", press)
		if wantErr := errors.Join(tc.err, tc.lost); end != tc.end || (err == nil) != (wantErr == nil) {
			t.Errorf("%s: Drag = %q, %v; want %q, %v", tc.name, end, err, tc.end, wantErr)
		}
		if want := append([]string{"StartDrag:x.gif"}, tc.calls...); !slices.Equal(f.Calls, want) {
			t.Errorf("%s: calls = %q, want %q", tc.name, f.Calls, want)
		}
		if got := hidden(s); got != tc.wantHidden {
			t.Errorf("%s: panel hidden = %v, want %v", tc.name, got, tc.wantHidden)
		}
		if got := emitted("drag:started"); got != tc.image {
			t.Errorf("%s: %d drag:started events, want %d", tc.name, got, tc.image)
		}
		if n, m := emitted("panel:show"), emitted("panel:open-tab"); n != 0 || m != 0 {
			t.Errorf("%s: %d panel:show and %d panel:open-tab events", tc.name, n, m)
		}
	}

	// A drag that is over gives the panel back, after a failure too.
	f.Calls = nil
	s.Toggle()
	if !slices.Contains(f.Calls, "FocusWebView") || hidden(s) {
		t.Errorf("Toggle after the drags: calls %q, hidden %v", f.Calls, hidden(s))
	}
	s.Hide()
	if !hidden(s) {
		t.Error("Hide after the drags left the panel shown")
	}

	p.noImage, p.lost, f.DragEnd, f.DragErr, f.DuringDrag = false, nil, "", nil, nil
	old := f.Press()
	s.Show()
	f.Calls = nil
	if end, err := s.Drag("x.gif", old); end != platform.DragReleased || err != nil || len(f.Calls) != 0 {
		t.Errorf("a press from before the panel was shown: %q, %v, calls %q", end, err, f.Calls)
	}
}
