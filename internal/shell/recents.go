package shell

import (
	"sync"
	"time"

	"gifsmith/internal/services"

	"github.com/wailsapp/wails/v3/pkg/application"
)

const (
	recentGroups = 4 // providers
	recentRows   = 5 // per provider
)

// recentsMenu is the tray's Recents submenu. Every item is made once, before the tray runs, and
// afterwards only changes its label and visibility: rebuilding a menu in Wails 3.2.0 leaks its
// labels and shows hidden submenus and separators again.
type recentsMenu struct {
	pick   func(key string)
	note   *application.MenuItem
	groups [recentGroups]struct {
		header *application.MenuItem
		rows   [recentRows]*application.MenuItem
	}
	mu   sync.Mutex // guards keys; never held across a main-thread hop
	keys [recentGroups][recentRows]string
}

func newRecentsMenu(menu *application.Menu, pick func(key string)) *recentsMenu {
	r := &recentsMenu{pick: pick, note: menu.Add("No recent GIFs").SetEnabled(false)}
	for g := range r.groups {
		r.groups[g].header = menu.Add("").SetEnabled(false).SetHidden(true)
		for i := range r.groups[g].rows {
			r.groups[g].rows[i] = menu.Add("").SetHidden(true).OnClick(func(*application.Context) { r.click(g, i) })
		}
	}
	return r
}

// click runs in its own goroutine (Wails). The key is read now, so a row that was just clicked can
// only have changed in the microseconds since.
func (r *recentsMenu) click(g, i int) {
	r.mu.Lock()
	key := r.keys[g][i]
	r.mu.Unlock()
	if key != "" {
		r.pick(key)
	}
}

// apply changes labels and keys together. Once the app runs, main thread only.
func (r *recentsMenu) apply(groups []services.MenuGroup, note string) {
	r.note.SetLabel(note).SetHidden(note == "")
	r.mu.Lock()
	defer r.mu.Unlock()
	for g := range r.groups {
		var in services.MenuGroup
		if g < len(groups) {
			in = groups[g]
		}
		r.groups[g].header.SetLabel(in.Header).SetHidden(len(in.Rows) == 0)
		for i, item := range r.groups[g].rows {
			var row services.MenuRow
			if i < len(in.Rows) {
				row = in.Rows[i]
			}
			r.keys[g][i] = row.Key
			item.SetLabel(row.Label).SetHidden(row.Key == "")
		}
	}
}

// SetRecents shows groups (in menu order) in the tray's Recents submenu, under the disabled line
// note when it is not "". Call it from one goroutine, never the main one, and only after app.Run
// started.
func (s *Shell) SetRecents(groups []services.MenuGroup, note string) {
	application.InvokeSync(func() { s.recents.apply(groups, note) })
}

// trayText is the text beside the menu bar icon. A later text cancels an earlier one's removal.
type trayText struct {
	mu  sync.Mutex // held across set, which waits for the main thread; the main thread never takes it
	gen int
	set func(string)
}

func (t *trayText) show(text string, clearAfter time.Duration) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.gen++
	t.set(text)
	if clearAfter > 0 {
		gen := t.gen
		time.AfterFunc(clearAfter, func() {
			t.mu.Lock()
			defer t.mu.Unlock()
			if t.gen == gen {
				t.set("")
			}
		})
	}
}

// TrayText shows text beside the menu bar icon ("" = icon only), for clearAfter if that is not 0.
// Only after app.Run started, and never from the main thread.
func (s *Shell) TrayText(text string, clearAfter time.Duration) { s.trayText.show(text, clearAfter) }
