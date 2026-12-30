package services

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/http/httptest"
	"net/url"
	"path"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"gifsmith/internal/library"
	"gifsmith/internal/platform"
	"gifsmith/internal/provider"
	"gifsmith/internal/provider/fakeapi"
	"gifsmith/internal/search"
	"gifsmith/internal/staging"
)

// The menu bar texts as the rig records them: text|how long.
const (
	copying = "Copying…|0s"
	copied  = "Copied|1.5s"
	cleared = "|0s"
)

// gate holds a caller of pass until release.
type gate struct {
	reached, open chan struct{}
	once          sync.Once
}

func newGate(t *testing.T) *gate {
	g := &gate{reached: make(chan struct{}, 8), open: make(chan struct{})}
	t.Cleanup(g.release)
	return g
}

func (g *gate) release() { g.once.Do(func() { close(g.open) }) }

func await(t *testing.T, ch <-chan struct{}, what string) {
	t.Helper()
	select {
	case <-ch:
	case <-time.After(10 * time.Second):
		t.Fatalf("timed out waiting for %s", what)
	}
}

// hookPlatform is platform.Fake with a step before a file reaches the clipboard.
type hookPlatform struct {
	*platform.Fake
	beforeCopy func()
}

func (h *hookPlatform) CopyFile(p string) error {
	if h.beforeCopy != nil {
		h.beforeCopy()
	}
	return h.Fake.CopyFile(p)
}

type menuRig struct {
	t      *testing.T
	f      *platform.Fake
	plat   *hookPlatform
	s      *ActionService
	lib    *library.Store
	c      *RecentCopier
	media  string
	holds  sync.Map // media file name -> *gate
	mu     sync.Mutex
	texts  []string
	fails  []RecentCopyError
	shown  []string   // the tab each failure showed the panel on
	asked  [][]string // the ids of each lookup
	lookup func(context.Context, string, []string) (search.Found, error)
	app    context.Context // main.go gives every click app.Context()
	quit   context.CancelFunc
}

// newMenuRig wires a RecentCopier as main.go does, over a real library and the fixture server. The
// lookup is the real GifService.Details.
func newMenuRig(t *testing.T) *menuRig {
	t.Helper()
	r := &menuRig{t: t, f: &platform.Fake{Trusted: true, Frontmost: prevApp}}
	r.app, r.quit = context.WithCancel(context.Background())
	t.Cleanup(r.quit)
	h := fakeapi.Handler(fakeapi.Options{})
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, q *http.Request) {
		if g, ok := r.holds.LoadAndDelete(path.Base(q.URL.Path)); ok {
			g.(*gate).reached <- struct{}{}
			select {
			case <-g.(*gate).open:
			case <-q.Context().Done():
				return
			}
		}
		h.ServeHTTP(w, q)
	}))
	t.Cleanup(srv.Close)
	r.media = srv.URL + "/media/"
	// Every fixture server of this test is on 127.0.0.1, the lookup's too.
	allow := func(_ provider.ID, u *url.URL) bool { return u.Scheme == "http" && u.Hostname() == "127.0.0.1" }
	r.plat = &hookPlatform{Fake: r.f}
	r.lib = &library.Store{Dir: t.TempDir(), Allow: allow}
	r.s = &ActionService{Platform: r.plat, Staging: &staging.Store{Dir: t.TempDir(), HTTP: srv.Client(), Allow: allow},
		Hide: func() { r.f.Note("hide") }, Previous: func() platform.App { return prevApp }, Sleep: func(time.Duration) {},
		Recents: r.lib, DownloadsDir: func() string { return t.TempDir() }}
	gifs := storedKey(t, "", "uat-key-123").gifs
	r.lookup = gifs.Details
	r.c = &RecentCopier{
		Snapshot: r.lib.Snapshot,
		Details: func(ctx context.Context, p string, ids []string) (search.Found, error) {
			r.mu.Lock()
			r.asked = append(r.asked, ids)
			get := r.lookup
			r.mu.Unlock()
			return get(ctx, p, ids)
		},
		Actions: r.s,
		Status: func(text string, d time.Duration) {
			r.mu.Lock()
			defer r.mu.Unlock()
			r.texts = append(r.texts, text+"|"+d.String())
		},
		Show: func(tab string) {
			r.mu.Lock()
			defer r.mu.Unlock()
			r.shown = append(r.shown, tab)
		},
		Fail: func(e RecentCopyError) {
			r.mu.Lock()
			defer r.mu.Unlock()
			r.fails = append(r.fails, e)
		},
	}
	// Oldest first: every entry a test clicks has to move to get to the top.
	for _, g := range []provider.Gif{
		r.item(provider.Klipy, "klipy-1", "Klipy pick"),
		{Provider: provider.GIPHY, ID: "giphy-1", Query: "office"},
		{Provider: provider.Clips, ID: "clip-1"},
		{Provider: provider.GIPHY, ID: "giphy-2"},
		r.item(provider.FinerGifs, "other-1", "Other pick"),
	} {
		if err := r.lib.Touch(g); err != nil {
			t.Fatal(err)
		}
	}
	return r
}

func (r *menuRig) item(p provider.ID, id, title string) provider.Gif {
	return provider.Gif{Provider: p, ID: id, Title: title, PreviewURL: r.media + id + ".gif", DownloadURL: r.media + id + ".gif"}
}

// hold makes the server keep the download of id back.
func (r *menuRig) hold(id string) *gate {
	g := newGate(r.t)
	r.holds.Store(id+".gif", g)
	return g
}

// holdLookup keeps back the next lookup only. obeys: it ends when its context does, as a real one
// does; otherwise it answers late whatever happened meanwhile. fail, if set, is its answer.
func (r *menuRig) holdLookup(obeys bool, fail error) (g *gate, cancelled chan struct{}) {
	g, cancelled = newGate(r.t), make(chan struct{})
	r.mu.Lock()
	defer r.mu.Unlock()
	real := r.lookup
	r.lookup = func(ctx context.Context, p string, ids []string) (search.Found, error) {
		r.mu.Lock()
		r.lookup = real
		r.mu.Unlock()
		g.reached <- struct{}{}
		done := ctx.Done()
		if !obeys {
			done = nil
		}
		select {
		case <-g.open:
		case <-done:
			close(cancelled)
			return search.Found{}, ctx.Err()
		}
		if fail != nil {
			return search.Found{}, fail
		}
		return real(context.WithoutCancel(ctx), p, ids)
	}
	return g, cancelled
}

// click runs a menu bar click in its own goroutine, as Wails does.
func (r *menuRig) click(key string) <-chan struct{} {
	done := make(chan struct{})
	go func() {
		defer close(done)
		r.c.Copy(r.app, key)
	}()
	return done
}

// counted waits until n requests have taken a number.
func (r *menuRig) counted(n uint64) {
	r.t.Helper()
	until(r.t, func() bool { return requests(r.s) >= n }, fmt.Sprintf("%d requests", n))
}

// waiting waits until somebody is waiting for a turn.
func (r *menuRig) waiting() {
	r.t.Helper()
	until(r.t, func() bool { return someoneWaits(r.s) }, "somebody to wait for a turn")
}

// until polls for a state another goroutine is on its way to; it proves nothing about order by time.
func until(t *testing.T, done func() bool, what string) {
	t.Helper()
	for end := time.Now().Add(10 * time.Second); !done(); time.Sleep(time.Millisecond) {
		if time.Now().After(end) {
			t.Fatalf("timed out waiting for %s", what)
		}
	}
}

func result[T any](t *testing.T, ch <-chan T, what string) (v T) {
	t.Helper()
	select {
	case v = <-ch:
	case <-time.After(10 * time.Second):
		t.Fatalf("timed out waiting for %s", what)
	}
	return v
}

// writes is every clipboard write in order: a staged file's name, or a copied text.
func (r *menuRig) writes() []string {
	var out []string
	for _, c := range r.f.Calls {
		if p, ok := strings.CutPrefix(c, "CopyFile:"); ok {
			out = append(out, filepath.Base(p))
		} else if s, ok := strings.CutPrefix(c, "CopyText:"); ok {
			out = append(out, s)
		}
	}
	return out
}

func (r *menuRig) clipboard() string {
	w := r.writes()
	if len(w) == 0 {
		return ""
	}
	return w[len(w)-1]
}

func (r *menuRig) recents() []library.Entry { return r.lib.Snapshot().Recents }

// shows checks what the menu bar said and what was reported.
func (r *menuRig) shows(texts []string, fails ...RecentCopyError) {
	r.t.Helper()
	r.mu.Lock()
	defer r.mu.Unlock()
	if !slices.Equal(r.texts, texts) {
		r.t.Errorf("menu bar texts = %q, want %q", r.texts, texts)
	}
	if !slices.Equal(r.fails, fails) {
		r.t.Errorf("reports = %+v, want %+v", r.fails, fails)
	}
}

// A stored entry is copied from what it holds: no lookup, no panel, no ⌘V.
func TestRecentCopyStored(t *testing.T) {
	r := newMenuRig(t)
	await(t, r.click("klipy:klipy-1"), "the click")
	r.shows([]string{copying, copied})
	if r.asked != nil {
		t.Errorf("lookups = %q, want none", r.asked)
	}
	if got := r.writes(); !slices.Equal(got, []string{"klipy-pick.gif"}) {
		t.Errorf("clipboard writes = %q", got)
	}
	if e := r.recents()[0]; e.Gif.ID != "klipy-1" {
		t.Errorf("first in Recents = %s, want klipy-1", e.Gif.ID)
	}
	for _, c := range r.f.Calls {
		if c == "hide" || c == "PasteShortcut" || strings.HasPrefix(c, "AccessibilityTrusted") {
			t.Errorf("a menu click did %q", c)
		}
	}
}

func TestRecentCopyLooksUp(t *testing.T) {
	r := newMenuRig(t)
	await(t, r.click("giphy:giphy-1"), "the click")
	r.shows([]string{copying, copied})
	if !reflect.DeepEqual(r.asked, [][]string{{"giphy-1"}}) {
		t.Errorf("lookups = %q, want one for giphy-1", r.asked)
	}
	if got := r.clipboard(); got != "giphy-moment-1.gif" {
		t.Errorf("clipboard = %q", got)
	}
	if e := r.recents()[0]; e.Gif.ID != "giphy-1" || e.Query != "office" {
		t.Errorf("first in Recents = %s %q, want giphy-1 with its search", e.Gif.ID, e.Query)
	}
	await(t, r.click("clips:clip-1"), "the clip")
	if got := r.clipboard(); got != "giphy-clip-1.mp4" {
		t.Errorf("clipboard = %q, want the clip's MP4", got)
	}
}

func TestRecentCopyFailures(t *testing.T) {
	lookupFails := func(e provider.Error) func(*menuRig) {
		return func(r *menuRig) {
			r.lookup = func(context.Context, string, []string) (search.Found, error) { return search.Found{}, &e }
		}
	}
	lookupAnswers := func(f search.Found) func(*menuRig) {
		return func(r *menuRig) {
			r.lookup = func(context.Context, string, []string) (search.Found, error) { return f, nil }
		}
	}
	touch := func(id string) func(*menuRig) {
		return func(r *menuRig) {
			if err := r.lib.Touch(r.item(provider.FinerGifs, id, "Bad media")); err != nil {
				r.t.Fatal(err)
			}
		}
	}
	for _, tc := range []struct {
		name, key string
		setup     func(*menuRig)
		want      RecentCopyError
	}{
		{"network", "giphy:giphy-1", lookupFails(provider.Error{Kind: provider.Network, Provider: provider.GIPHY}),
			RecentCopyError{Kind: "network"}},
		{"timeout", "giphy:giphy-1", lookupFails(provider.Error{Kind: provider.Timeout, Provider: provider.GIPHY}),
			RecentCopyError{Kind: "timeout"}},
		{"rate limited", "giphy:giphy-1", lookupFails(provider.Error{Kind: provider.RateLimited, Provider: provider.GIPHY, Status: 429, RetryAfterSec: 120}),
			RecentCopyError{Kind: "rate_limited", Status: 429, RetryAfterSec: 120}},
		{"no key", "giphy:giphy-1", lookupFails(provider.Error{Kind: provider.KeyMissing, Provider: provider.GIPHY}),
			RecentCopyError{Kind: "key_missing"}},
		{"key rejected", "giphy:giphy-1", lookupFails(provider.Error{Kind: provider.KeyRejected, Provider: provider.GIPHY, Status: 401}),
			RecentCopyError{Kind: "key_rejected", Status: 401}},
		{"clips not approved", "clips:clip-1", lookupFails(provider.Error{Kind: provider.ClipsDisabled, Provider: provider.Clips, Status: 403}),
			RecentCopyError{Kind: "clips_disabled", Status: 403}},
		{"server error", "giphy:giphy-1", lookupFails(provider.Error{Kind: provider.HTTP, Provider: provider.GIPHY, Status: 500}),
			RecentCopyError{Kind: "http", Status: 500}},
		{"no answer for the id", "giphy:giphy-1", lookupAnswers(search.Found{Unchecked: []string{"giphy-1"}}),
			RecentCopyError{Kind: "http"}},
		{"not returned", "giphy:giphy-1", lookupAnswers(search.Found{}), RecentCopyError{Kind: "not_returned"}},
		{"download fails", "finergifs:broken-1", touch("broken-1"), RecentCopyError{Kind: "download_failed"}},
		{"not a GIF", "finergifs:html-1", touch("html-1"), RecentCopyError{Kind: "not_media"}},
		{"clipboard refuses", "klipy:klipy-1", func(r *menuRig) { r.f.CopyErr = errors.New("refused") },
			RecentCopyError{Kind: "copy_failed"}},
		{"no longer in Recents", "giphy:giphy-99", func(*menuRig) {}, RecentCopyError{Kind: "not_in_recents"}},
		{"unknown provider", "bogus:klipy-1", func(*menuRig) {}, RecentCopyError{Kind: "not_in_recents"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := newMenuRig(t)
			tc.setup(r)
			before := r.recents()
			await(t, r.click(tc.key), "the click")
			p, id, _ := strings.Cut(tc.key, ":")
			tc.want.Provider, tc.want.ID = provider.ID(p), id
			r.shows([]string{copying, cleared}, tc.want)
			// WR-02: the panel is shown naming the tab the report goes to, so nothing is fetched behind it.
			if !slices.Equal(r.shown, []string{"recents"}) {
				t.Errorf("panel shown on %q, want recents", r.shown)
			}
			if tc.want.Kind != "copy_failed" && r.writes() != nil {
				t.Errorf("clipboard writes = %q, want none", r.writes())
			}
			if tc.want.Kind == "not_in_recents" && r.asked != nil {
				t.Errorf("lookups = %q, want none", r.asked)
			}
			if !reflect.DeepEqual(r.recents(), before) {
				t.Errorf("Recents changed: %+v", r.recents())
			}
		})
	}
}

// panelActions are the six that write the clipboard.
func panelActions(r *menuRig) map[string]func() error {
	ctx := context.Background()
	g := r.item(provider.FinerGifs, "wide-1", "Panel pick")
	of := func(_ Result, err error) error { return err }
	return map[string]func() error{
		"copy":         func() error { return of(r.s.Copy(ctx, g)) },
		"paste":        func() error { return of(r.s.Paste(ctx, g)) },
		"copy link":    func() error { return of(r.s.CopyText(ctx, g, "link")) },
		"paste link":   func() error { return of(r.s.PasteText(ctx, g, "link")) },
		"copy square":  func() error { return of(r.s.CopySquare(ctx, g)) },
		"paste square": func() error { return of(r.s.PasteSquare(ctx, g)) },
	}
}

// What the panel was asked after the click stays on the clipboard, however the lookup ends.
func TestRecentCopyOvertakenByPanel(t *testing.T) {
	for name := range panelActions(&menuRig{}) {
		for _, fail := range []error{nil, &provider.Error{Kind: provider.Network, Provider: provider.GIPHY}} {
			t.Run(fmt.Sprintf("%s, lookup error %v", name, fail != nil), func(t *testing.T) {
				r := newMenuRig(t)
				lookup, _ := r.holdLookup(true, fail)
				done := r.click("giphy:giphy-1")
				await(t, lookup.reached, "the lookup")
				if err := panelActions(r)[name](); err != nil {
					t.Fatalf("%s: %v", name, err)
				}
				writes, after := r.writes(), r.recents()
				lookup.release()
				await(t, done, "the click")
				r.shows([]string{copying, cleared})
				if !slices.Equal(r.writes(), writes) {
					t.Errorf("clipboard writes after %s = %q, then %q", name, writes, r.writes())
				}
				if !reflect.DeepEqual(r.recents(), after) {
					t.Errorf("the overtaken click changed Recents: %+v", r.recents())
				}
			})
		}
	}
}

func TestRecentCopyOvertakenWhilePanelDownloads(t *testing.T) {
	r := newMenuRig(t)
	lookup, _ := r.holdLookup(true, nil)
	done := r.click("giphy:giphy-1")
	await(t, lookup.reached, "the lookup")
	download := r.hold("panel-1")
	panel := make(chan error, 1)
	go func() {
		_, err := r.s.Copy(context.Background(), r.item(provider.FinerGifs, "panel-1", "Panel pick"))
		panel <- err
	}()
	await(t, download.reached, "the panel's download")
	lookup.release()
	await(t, done, "the click")
	r.shows([]string{copying, cleared})
	download.release()
	if err := <-panel; err != nil {
		t.Fatal(err)
	}
	if got := r.writes(); !slices.Equal(got, []string{"panel-pick.gif"}) {
		t.Errorf("clipboard writes = %q, want the panel's only", got)
	}
}

// Every order of a menu click (M), a panel copy (C) and a panel paste (P): the last one asked is on
// the clipboard, whether each ends before the next or the menu's lookup is still out meanwhile.
func TestRecentCopyEveryOrder(t *testing.T) {
	file := map[byte]string{'M': "giphy-moment-1.gif", 'C': "copy-pick.gif", 'P': "paste-pick.gif"}
	for _, order := range []string{"MCP", "MPC", "CMP", "CPM", "PMC", "PCM"} {
		for _, overlap := range []bool{false, true} {
			t.Run(fmt.Sprintf("%s overlap %v", order, overlap), func(t *testing.T) {
				r := newMenuRig(t)
				var lookup *gate
				if overlap {
					lookup, _ = r.holdLookup(true, nil)
				}
				var menu <-chan struct{}
				for i := range len(order) {
					var err error
					switch order[i] {
					case 'M':
						menu = r.click("giphy:giphy-1")
						if overlap {
							await(t, lookup.reached, "the lookup")
						} else {
							await(t, menu, "the click")
						}
					case 'C':
						_, err = r.s.Copy(context.Background(), r.item(provider.FinerGifs, "copy-1", "Copy pick"))
					case 'P':
						_, err = r.s.Paste(context.Background(), r.item(provider.FinerGifs, "paste-1", "Paste pick"))
					}
					if err != nil {
						t.Fatalf("%c: %v", order[i], err)
					}
				}
				if overlap {
					lookup.release()
					await(t, menu, "the click")
				}
				if got, want := r.clipboard(), file[order[2]]; got != want {
					t.Errorf("clipboard = %q, want %q (writes %q)", got, want, r.writes())
				}
				if r.fails != nil {
					t.Errorf("reports = %+v", r.fails)
				}
			})
		}
	}
}

// CR-01: the last thing asked for is on the clipboard, also when a menu copy is still downloading:
// a panel copy or paste stops it instead of being refused.
func TestRecentCopyPanelOvertakesTheDownload(t *testing.T) {
	want := map[string]string{"copy": "panel-pick.gif", "paste": "panel-pick.gif", "copy link": "", "paste link": "",
		"copy square": "panel-pick-square.gif", "paste square": "panel-pick-square.gif"}
	for name, file := range want {
		t.Run(name, func(t *testing.T) {
			r := newMenuRig(t)
			download := r.hold("klipy-1")
			done := r.click("klipy:klipy-1")
			await(t, download.reached, "the download")
			act := panelActions(r)[name]
			panel := make(chan error, 1)
			go func() { panel <- act() }()
			if err := result(t, panel, "the panel"); err != nil {
				t.Fatalf("%s: %v", name, err)
			}
			await(t, done, "the click") // its download was cancelled: nothing released it
			if file == "" {
				file = r.media + "wide-1.gif"
			}
			if got := r.writes(); !slices.Equal(got, []string{file}) {
				t.Errorf("clipboard writes = %q, want the panel's %q only", got, file)
			}
			r.shows([]string{copying, cleared})
		})
	}
}

// A menu copy that is past its download cannot be stopped: the panel waits for it and writes after it,
// so it never writes between the panel's write and its ⌘V. A second panel action is refused meanwhile.
func TestRecentCopyPanelWaitsForTheMenuWrite(t *testing.T) {
	r := newMenuRig(t)
	write := newGate(t)
	var once sync.Once
	r.plat.beforeCopy = func() {
		once.Do(func() {
			write.reached <- struct{}{}
			<-write.open
		})
	}
	done := r.click("klipy:klipy-1")
	await(t, write.reached, "the menu's write")
	panel := make(chan error, 1)
	go func() {
		_, err := r.s.Paste(context.Background(), r.item(provider.FinerGifs, "paste-1", "Paste pick"))
		panel <- err
	}()
	r.waiting()
	if _, err := r.s.Copy(context.Background(), r.item(provider.FinerGifs, "copy-1", "Copy pick")); !errors.Is(err, ErrBusy) {
		t.Errorf("a second panel action: err = %v, want busy", err)
	}
	r.shows([]string{copying, cleared}) // Copying… went when the panel asked, not when the write ended
	write.release()
	if err := result(t, panel, "the paste"); err != nil {
		t.Fatal(err)
	}
	await(t, done, "the click")
	if got := r.writes(); !slices.Equal(got, []string{"klipy-pick.gif", "paste-pick.gif"}) {
		t.Errorf("clipboard writes = %q, want the menu's, then the paste's", got)
	}
	if last := r.f.Calls[len(r.f.Calls)-1]; last != "PasteShortcut" {
		t.Errorf("last call = %q, want PasteShortcut after the paste's write (%q)", last, r.f.Calls)
	}
}

// IN-03: Copying… goes when the panel asks, not when a slow lookup returns.
func TestRecentCopyTextGoesAtOnce(t *testing.T) {
	r := newMenuRig(t)
	lookup, _ := r.holdLookup(false, nil) // it ignores the cancel and answers late
	done := r.click("giphy:giphy-1")
	await(t, lookup.reached, "the lookup")
	if _, err := r.s.Copy(context.Background(), r.item(provider.FinerGifs, "copy-1", "Copy pick")); err != nil {
		t.Fatal(err)
	}
	r.shows([]string{copying, cleared})
	lookup.release()
	await(t, done, "the click")
	r.shows([]string{copying, cleared})
}

// Actions that leave the clipboard alone wait for a menu copy without stopping it, then work.
func TestRecentCopyOtherActionsWait(t *testing.T) {
	ctx := context.Background()
	g := provider.Gif{SourceURL: "https://example.org/x", Provider: provider.FinerGifs}
	for name, tc := range map[string]struct {
		call string // what the platform records once it ran
		act  func(*menuRig) error
	}{
		"download": {"", func(r *menuRig) error {
			_, err := r.s.Download(ctx, r.item(provider.FinerGifs, "dl-1", "Download pick"))
			return err
		}},
		"show in finder": {"RevealFile:", func(r *menuRig) error { return r.s.ShowDownload(ctx) }},
		"open page":      {"OpenURL:", func(r *menuRig) error { return r.s.OpenPage(ctx, giphyGif) }},
		"open source":    {"OpenURL:", func(r *menuRig) error { return r.s.OpenSource(ctx, g) }},
		"accessibility": {"AccessibilityTrusted:true", func(r *menuRig) error {
			_, err := r.s.RequestAccessibility(ctx)
			return err
		}},
	} {
		t.Run(name, func(t *testing.T) {
			r := newMenuRig(t)
			if _, err := r.s.Download(ctx, r.item(provider.FinerGifs, "dl-0", "Earlier")); err != nil {
				t.Fatal(err) // something for Show in Finder
			}
			download := r.hold("klipy-1")
			done := r.click("klipy:klipy-1")
			await(t, download.reached, "the download")
			act := make(chan error, 1)
			go func() { act <- tc.act(r) }()
			r.waiting()
			download.release()
			if err := result(t, act, name); err != nil {
				t.Fatalf("%s: %v", name, err)
			}
			await(t, done, "the click")
			r.shows([]string{copying, copied})
			if tc.call != "" && !slices.ContainsFunc(r.f.Calls, func(c string) bool { return strings.HasPrefix(c, tc.call) }) {
				t.Errorf("calls = %q, want %s", r.f.Calls, tc.call)
			}
		})
	}
}

// A click made while a panel paste is between its write and ⌘V leaves that paste alone: the click's
// write, and its failure's panel, come after ⌘V and a moment for the target app to read.
func TestRecentCopyClickDuringPaste(t *testing.T) {
	for _, tc := range []struct{ name, key, after string }{
		{"copy", "klipy:klipy-1", "CopyFile:klipy-pick.gif"},
		{"failure", "finergifs:broken-1", "fail:download_failed"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := newMenuRig(t)
			if err := r.lib.Touch(r.item(provider.FinerGifs, "broken-1", "Bad media")); err != nil {
				t.Fatal(err)
			}
			r.c.Fail = func(e RecentCopyError) { r.f.Note("fail:" + e.Kind) }
			paste := newGate(t)
			var once sync.Once
			r.s.Sleep = func(time.Duration) {
				r.f.Note("sleep")
				once.Do(func() {
					paste.reached <- struct{}{}
					<-paste.open
				})
			}
			panel := make(chan error, 1)
			go func() {
				_, err := r.s.Paste(context.Background(), r.item(provider.FinerGifs, "paste-1", "Paste pick"))
				panel <- err
			}()
			await(t, paste.reached, "the paste, panel hidden")
			done := r.click(tc.key)
			r.waiting()
			paste.release()
			if err := result(t, panel, "the paste"); err != nil {
				t.Fatal(err)
			}
			await(t, done, "the click")
			var got []string
			for _, c := range r.f.Calls {
				if p, ok := strings.CutPrefix(c, "CopyFile:"); ok {
					c = "CopyFile:" + filepath.Base(p)
				}
				if c != "FrontmostApp" && !strings.HasPrefix(c, "AccessibilityTrusted") {
					got = append(got, c)
				}
			}
			want := []string{"CopyFile:paste-pick.gif", "hide", "sleep", "PasteShortcut", "sleep", tc.after}
			if !slices.Equal(got, want) {
				t.Errorf("calls = %q, want %q", got, want)
			}
		})
	}
}

// Clicks and panel copies all at once: a single panel is never refused, and its last copy wins.
func TestRecentCopyClicksAndPanelAtOnce(t *testing.T) {
	r := newMenuRig(t)
	keys := []string{"klipy:klipy-1", "giphy:giphy-1", "clips:clip-1", "giphy:giphy-2", "finergifs:other-1"}
	var wg sync.WaitGroup
	for range 3 {
		for _, k := range keys {
			wg.Go(func() { r.c.Copy(r.app, k) })
		}
	}
	g := r.item(provider.FinerGifs, "copy-1", "Copy pick")
	for range 10 {
		if _, err := r.s.Copy(context.Background(), g); err != nil {
			t.Errorf("panel copy: %v", err)
		}
	}
	wg.Wait()
	if _, err := r.s.Copy(context.Background(), g); err != nil {
		t.Fatal(err)
	}
	if got := r.clipboard(); got != "copy-pick.gif" || r.fails != nil {
		t.Errorf("clipboard = %q, reports = %+v", got, r.fails)
	}
}

func TestRecentCopySecondClickDuringLookup(t *testing.T) {
	for _, obeys := range []bool{true, false} {
		t.Run(fmt.Sprintf("lookup obeys its context %v", obeys), func(t *testing.T) {
			r := newMenuRig(t)
			lookup, cancelled := r.holdLookup(obeys, nil)
			first := r.click("giphy:giphy-1")
			await(t, lookup.reached, "the lookup")
			second := r.click("giphy:giphy-2")
			if obeys {
				await(t, cancelled, "the first lookup to be cancelled")
			} else {
				r.counted(2)
				lookup.release() // a late answer for the first click
			}
			await(t, first, "the first click")
			await(t, second, "the second click")
			r.shows([]string{copying, cleared, copying, copied})
			if got := r.writes(); !slices.Equal(got, []string{"giphy-moment-2.gif"}) {
				t.Errorf("clipboard writes = %q, want the second's only", got)
			}
		})
	}
}

func TestRecentCopySecondClickDuringDownload(t *testing.T) {
	r := newMenuRig(t)
	download := r.hold("klipy-1")
	first := r.click("klipy:klipy-1")
	await(t, download.reached, "the download")
	second := r.click("finergifs:other-1")
	await(t, first, "the first click")
	await(t, second, "the second click")
	r.shows([]string{copying, cleared, copying, copied})
	if got := r.writes(); !slices.Equal(got, []string{"other-pick.gif"}) {
		t.Errorf("clipboard writes = %q, want the second's only", got)
	}
}

// Past its download a copy cannot be cancelled: later clicks wait for it, and only the last copies.
func TestRecentCopyClicksWaitForTheRunningOne(t *testing.T) {
	r := newMenuRig(t)
	write := newGate(t)
	var once sync.Once
	r.plat.beforeCopy = func() {
		once.Do(func() {
			write.reached <- struct{}{}
			<-write.open
		})
	}
	first := r.click("klipy:klipy-1")
	await(t, write.reached, "the write")
	second := r.click("giphy:giphy-2")
	r.counted(2)
	r.waiting()
	third := r.click("finergifs:other-1")
	r.counted(3)
	write.release()
	for _, done := range []<-chan struct{}{first, second, third} {
		await(t, done, "a click")
	}
	r.shows([]string{copying, cleared, copying, cleared, copying, copied})
	if got := r.writes(); !slices.Equal(got, []string{"klipy-pick.gif", "other-pick.gif"}) {
		t.Errorf("clipboard writes = %q", got)
	}
}

func TestRecentCopyManyClicksAtOnce(t *testing.T) {
	r := newMenuRig(t)
	keys := []string{"klipy:klipy-1", "giphy:giphy-1", "clips:clip-1", "giphy:giphy-2", "finergifs:other-1"}
	var wg sync.WaitGroup
	for range 3 {
		for _, k := range keys {
			wg.Go(func() { r.c.Copy(context.Background(), k) })
		}
	}
	wg.Wait()
	if r.fails != nil || len(r.texts) == 0 || r.texts[len(r.texts)-1] != copied {
		t.Errorf("reports = %+v, texts %q", r.fails, r.texts)
	}
}

// Actions that write nothing to the clipboard, and refused ones, leave the menu copy alone.
func TestRecentCopyNotOvertaken(t *testing.T) {
	ctx := context.Background()
	r := newMenuRig(t)
	lookup, _ := r.holdLookup(true, nil)
	done := r.click("giphy:giphy-1")
	await(t, lookup.reached, "the lookup")
	g := r.item(provider.FinerGifs, "panel-1", "Panel pick")
	if _, err := r.s.Download(ctx, g); err != nil {
		t.Fatal(err)
	}
	if err := r.s.ShowDownload(ctx); err != nil {
		t.Fatal(err)
	}
	if err := r.s.OpenPage(ctx, giphyGif); err != nil {
		t.Fatal(err)
	}
	g.SourceURL = "https://example.org/x"
	if err := r.s.OpenSource(ctx, g); err != nil {
		t.Fatal(err)
	}
	if _, err := r.s.RequestAccessibility(ctx); err != nil {
		t.Fatal(err)
	}
	free := occupy(r.s) // something else is running
	for name, act := range panelActions(r) {
		if err := act(); !errors.Is(err, ErrBusy) {
			t.Errorf("%s: err = %v, want busy", name, err)
		}
	}
	free()
	lookup.release()
	await(t, done, "the click")
	r.shows([]string{copying, copied})
	if got := r.clipboard(); got != "giphy-moment-1.gif" {
		t.Errorf("clipboard = %q", got)
	}
}

// A panel copy that began before the click: the click is the later request, so its GIF ends up on
// the clipboard, whether the panel's copy is finished when the lookup ends or the click has to wait
// for it (WR-01).
func TestRecentCopyPanelBegunBeforeTheClick(t *testing.T) {
	for _, finished := range []bool{true, false} {
		t.Run(fmt.Sprintf("finished %v", finished), func(t *testing.T) {
			r := newMenuRig(t)
			download := r.hold("panel-1")
			panel := make(chan error, 1)
			go func() {
				_, err := r.s.Copy(context.Background(), r.item(provider.FinerGifs, "panel-1", "Panel pick"))
				panel <- err
			}()
			await(t, download.reached, "the panel's download")
			lookup, _ := r.holdLookup(true, nil)
			done := r.click("giphy:giphy-1")
			await(t, lookup.reached, "the lookup")
			if finished {
				download.release()
				if err := result(t, panel, "the panel"); err != nil {
					t.Fatal(err)
				}
				lookup.release()
			} else {
				lookup.release()
				r.waiting()
				r.shows([]string{copying})
				download.release()
				if err := result(t, panel, "the panel"); err != nil {
					t.Fatal(err)
				}
			}
			await(t, done, "the click")
			r.shows([]string{copying, copied})
			if got := r.writes(); !slices.Equal(got, []string{"panel-pick.gif", "giphy-moment-1.gif"}) {
				t.Errorf("clipboard writes = %q", got)
			}
		})
	}
}

// Every wait ends when the app's context ends.
func TestRecentCopyQuitEndsWaits(t *testing.T) {
	t.Run("a click behind a download", func(t *testing.T) {
		r := newMenuRig(t)
		download := r.hold("dl-1")
		save := make(chan error, 1)
		go func() {
			_, err := r.s.Download(context.Background(), r.item(provider.FinerGifs, "dl-1", "Download pick"))
			save <- err
		}()
		await(t, download.reached, "the download")
		done := r.click("klipy:klipy-1")
		r.waiting()
		r.quit()
		await(t, done, "the click, the download still running")
		if r.writes() != nil {
			t.Errorf("clipboard writes = %q after quit", r.writes())
		}
		download.release()
		if err := result(t, save, "the download"); err != nil {
			t.Fatal(err)
		}
	})
	t.Run("a download behind a menu copy", func(t *testing.T) {
		r := newMenuRig(t)
		menu := r.hold("klipy-1")
		done := r.click("klipy:klipy-1")
		await(t, menu.reached, "the menu's download")
		save := make(chan error, 1)
		go func() {
			_, err := r.s.Download(context.Background(), r.item(provider.FinerGifs, "dl-1", "Download pick"))
			save <- err
		}()
		r.waiting()
		r.quit()
		if err := result(t, save, "the download"); err != nil {
			t.Fatal(err)
		}
		await(t, done, "the click")
	})
	t.Run("the panel's own context", func(t *testing.T) {
		r := newMenuRig(t)
		menu := r.hold("klipy-1")
		done := r.click("klipy:klipy-1")
		await(t, menu.reached, "the menu's download")
		ctx, cancel := context.WithCancel(context.Background())
		save := make(chan error, 1)
		go func() {
			_, err := r.s.Download(ctx, r.item(provider.FinerGifs, "dl-1", "Download pick"))
			save <- err
		}()
		r.waiting()
		cancel()
		if err := result(t, save, "the download"); !errors.Is(err, context.Canceled) {
			t.Fatalf("err = %v, want cancelled", err)
		}
		menu.release()
		await(t, done, "the click")
		if _, err := r.s.Download(context.Background(), r.item(provider.FinerGifs, "dl-2", "Again")); err != nil {
			t.Fatalf("the turn was not given back: %v", err)
		}
	})
}

// IN-02: quitting is no failure. The download or lookup it cuts short reports nothing and shows no panel.
func TestRecentCopyQuitReportsNothing(t *testing.T) {
	for _, key := range []string{"klipy:klipy-1", "giphy:giphy-1"} {
		t.Run(key, func(t *testing.T) {
			r := newMenuRig(t)
			var reached <-chan struct{}
			if key == "klipy:klipy-1" {
				reached = r.hold("klipy-1").reached
			} else {
				g, _ := r.holdLookup(true, nil)
				reached = g.reached
			}
			done := r.click(key)
			await(t, reached, "the request")
			r.quit()
			await(t, done, "the click")
			r.shows([]string{copying})
			if r.shown != nil || r.writes() != nil {
				t.Errorf("panel shown on %q, clipboard writes %q", r.shown, r.writes())
			}
		})
	}
}

func TestRecentCopyLogsNoContent(t *testing.T) {
	r := newMenuRig(t)
	bad := r.item(provider.FinerGifs, "broken-77", "Secret title")
	for _, g := range []provider.Gif{bad, {Provider: provider.GIPHY, ID: "giphy-77", Query: "secret search"}} {
		if err := r.lib.Touch(g); err != nil {
			t.Fatal(err)
		}
	}
	var buf bytes.Buffer
	old := log.Writer()
	log.SetOutput(&buf)
	t.Cleanup(func() { log.SetOutput(old) })

	await(t, r.click("finergifs:broken-77"), "the download failure")
	await(t, r.click("giphy:giphy-77"), "the success")
	r.lookup = func(context.Context, string, []string) (search.Found, error) {
		return search.Found{}, &provider.Error{Kind: provider.Network, Provider: provider.GIPHY}
	}
	await(t, r.click("giphy:giphy-77"), "the lookup failure")

	got := buf.String()
	for _, want := range []string{"menu copy finergifs: download_failed", "menu copy giphy: network"} {
		if !strings.Contains(got, want) {
			t.Errorf("log misses %q:\n%s", want, got)
		}
	}
	for _, secret := range []string{"Secret", "secret", "-77", "127.0.0.1", "http://"} {
		if strings.Contains(got, secret) {
			t.Errorf("log contains %q:\n%s", secret, got)
		}
	}
}
