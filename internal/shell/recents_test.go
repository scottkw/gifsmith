package shell

import (
	"fmt"
	"reflect"
	"slices"
	"testing"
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
