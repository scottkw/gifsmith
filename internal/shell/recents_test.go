package shell

import (
	"fmt"
	"reflect"
	"slices"
	"sync"
	"testing"
	"testing/synctest"
	"time"
	"unsafe"

	"gifsmith/internal/services"

	"github.com/wailsapp/wails/v3/pkg/application"
)

// shown lists the items a user would see; disabled ones are in brackets.
func shown(m *application.Menu) []string {
	var out []string
	for i := 0; m.ItemAt(i) != nil; i++ {
		if it := m.ItemAt(i); !it.Hidden() {
			l := it.Label()
			if !it.Enabled() {
				l = "[" + l + "]"
			}
			out = append(out, l)
		}
	}
	return out
}

// clickAll runs the callback Wails would run for every item that has one, hidden ones too: the
// package exports no way to click an item.
func clickAll(m *application.Menu) {
	for i := 0; m.ItemAt(i) != nil; i++ {
		f := reflect.ValueOf(m.ItemAt(i)).Elem().FieldByName("callback")
		if cb := *(*func(*application.Context))(unsafe.Pointer(f.UnsafeAddr())); cb != nil {
			cb(nil)
		}
	}
}

func group(header string, n int) services.MenuGroup {
	g := services.MenuGroup{Header: header}
	for i := range n {
		g.Rows = append(g.Rows, services.MenuRow{Key: fmt.Sprintf("%s:%d", header, i), Label: fmt.Sprintf("%s row %d", header, i)})
	}
	return g
}

func TestRecentsMenu(t *testing.T) {
	menu := application.NewMenu()
	var picked []string
	r := newRecentsMenu(menu, func(k string) { picked = append(picked, k) })
	check := func(step string, wantShown, wantPicked []string) {
		t.Helper()
		if got := shown(menu); !slices.Equal(got, wantShown) {
			t.Errorf("%s: shown = %q, want %q", step, got, wantShown)
		}
		picked = nil
		clickAll(menu)
		if !slices.Equal(picked, wantPicked) {
			t.Errorf("%s: clicking every item picked %q, want %q", step, picked, wantPicked)
		}
	}
	check("before any call", []string{"[No recent GIFs]"}, nil)

	r.apply([]services.MenuGroup{group("GIPHY", 2), group("Clips", 0), group("Klipy", 1)}, "")
	check("three groups",
		[]string{"[GIPHY]", "GIPHY row 0", "GIPHY row 1", "[Klipy]", "Klipy row 0"},
		[]string{"GIPHY:0", "GIPHY:1", "Klipy:0"})

	// Every slot, two rows more than fit: each shown row hands over its own key.
	var full []services.MenuGroup
	var wantShown, wantPicked []string
	for _, h := range []string{"GIPHY", "Clips", "Klipy", "Finer Gifs"} {
		full = append(full, group(h, 7))
		wantShown = append(wantShown, "["+h+"]")
		for i := range 5 {
			wantShown = append(wantShown, fmt.Sprintf("%s row %d", h, i))
			wantPicked = append(wantPicked, fmt.Sprintf("%s:%d", h, i))
		}
	}
	r.apply(full, "")
	check("seven rows a group", wantShown, wantPicked)

	const note = "Couldn't load Recents. Reopen Gifsmith."
	r.apply(nil, note)
	check("note", []string{"[" + note + "]"}, nil)
}

func TestTrayText(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		var mu sync.Mutex // set runs on timer goroutines too
		var set []string  // every text handed to the menu bar
		tr := &trayText{set: func(s string) {
			mu.Lock()
			defer mu.Unlock()
			set = append(set, s)
		}}
		check := func(step string, want ...string) {
			t.Helper()
			synctest.Wait()
			mu.Lock()
			defer mu.Unlock()
			if !slices.Equal(set, want) {
				t.Errorf("%s: set %q, want %q", step, set, want)
			}
			set = nil
		}

		tr.show("Copied", 1500*time.Millisecond)
		time.Sleep(1400 * time.Millisecond)
		check("before its time", "Copied")
		time.Sleep(200 * time.Millisecond)
		check("after 1.6 s", "")

		tr.show("Copied", 1500*time.Millisecond)
		time.Sleep(time.Second)
		tr.show("Copying…", 0)
		time.Sleep(time.Hour)
		check("a newer text stays", "Copied", "Copying…")

		tr.show("Copied", 1500*time.Millisecond)
		tr.show("", 0)
		check("removed at once", "Copied", "")
		time.Sleep(time.Hour)
		check("the older timer changes nothing")
	})
}

func TestTrayTextConcurrent(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		var got string
		tr := &trayText{set: func(s string) { got = s }}
		var wg sync.WaitGroup
		for _, text := range []string{"Copying…", "Copied"} {
			wg.Go(func() {
				for range 100 {
					tr.show(text, time.Second)
				}
			})
		}
		wg.Wait()
		time.Sleep(2 * time.Second)
		synctest.Wait()
		if got != "" {
			t.Errorf("text left: %q", got)
		}
	})
}

// whole lists every item, hidden ones too, with a submenu's items indented under it.
func whole(m *application.Menu, indent string) []string {
	var out []string
	for i := 0; m.ItemAt(i) != nil; i++ {
		it := m.ItemAt(i)
		l := it.Label()
		if it.IsSeparator() {
			l = "---"
		}
		if it.Hidden() {
			l += " (hidden)"
		}
		if !it.Enabled() {
			l = "[" + l + "]"
		}
		out = append(out, indent+l)
		if it.IsSubmenu() {
			out = append(out, whole(it.GetSubmenu(), indent+"  ")...)
		}
	}
	return out
}

func TestTrayMenu(t *testing.T) {
	got := whole((&Shell{}).trayMenu(), "")
	want := []string{"Open Gifsmith", "Open Gifsmith (hidden)", "Recents", "  [No recent GIFs]"}
	for range recentGroups { // a header and the rows per provider, all hidden until there are recents
		want = append(want, "  [ (hidden)]")
		for range recentRows {
			want = append(want, "   (hidden)")
		}
	}
	want = append(want, "Settings…", "Update to Gifsmith… (hidden)", "---", "Quit Gifsmith")
	if !slices.Equal(got, want) {
		t.Errorf("tray menu = %q\nwant %q", got, want)
	}
}
