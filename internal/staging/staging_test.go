package staging

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
	"unicode/utf8"

	"gifsmith/internal/provider"
	"gifsmith/internal/provider/fakeapi"
)

// newStore serves h (fakeapi media by default) and allows only that server's host.
func newStore(t *testing.T, h http.Handler) (*Store, string, *atomic.Int32) {
	t.Helper()
	if h == nil {
		h = fakeapi.Handler(fakeapi.Options{})
	}
	var hits atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		h.ServeHTTP(w, r)
	}))
	t.Cleanup(srv.Close)
	host := strings.TrimPrefix(srv.URL, "http://")
	s := &Store{Dir: t.TempDir(), HTTP: srv.Client(), Allow: func(_ provider.ID, u *url.URL) bool { return u.Host == host }}
	return s, srv.URL, &hits
}

func gif(base, name, title string) provider.Gif {
	return provider.Gif{Provider: provider.FinerGifs, ID: name, Title: title, DownloadURL: base + "/media/" + name + ".gif"}
}

func entries(t *testing.T, dir string) []string {
	t.Helper()
	var out []string
	_ = filepath.WalkDir(dir, func(p string, d os.DirEntry, err error) error {
		if p != dir {
			rel, _ := filepath.Rel(dir, p)
			out = append(out, rel)
		}
		return nil
	})
	return out
}

func noURL(t *testing.T, err error, base string) {
	t.Helper()
	if strings.Contains(err.Error(), base) || strings.Contains(err.Error(), "http") {
		t.Errorf("error text %q contains the URL", err)
	}
}

func TestFetchStagesGIF(t *testing.T) {
	s, base, _ := newStore(t, nil)
	p, err := s.Fetch(context.Background(), gif(base, "office-7", "Office moment 7"))
	if err != nil {
		t.Fatal(err)
	}
	rel, _ := filepath.Rel(s.Dir, p)
	if ok, _ := regexp.MatchString(`^[0-9a-f]{16}/office-moment-7\.gif$`, filepath.ToSlash(rel)); !ok {
		t.Errorf("staged at %q, want <16 hex>/office-moment-7.gif under Dir", rel)
	}
	b, err := os.ReadFile(p)
	if err != nil || !strings.HasPrefix(string(b), "GIF8") {
		t.Errorf("staged bytes start %q (err %v), want GIF8", b[:min(len(b), 6)], err)
	}
	for _, e := range entries(t, s.Dir) {
		if strings.HasSuffix(e, ".part") {
			t.Errorf("leftover %s", e)
		}
	}
}

func TestFetchNotGIF(t *testing.T) {
	s, base, _ := newStore(t, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html")
		_, _ = w.Write([]byte("<html>"))
	}))
	_, err := s.Fetch(context.Background(), gif(base, "x", "x"))
	if !errors.Is(err, ErrNotGIF) {
		t.Fatalf("err = %v, want ErrNotGIF", err)
	}
	noURL(t, err, base)
	if e := entries(t, s.Dir); len(e) != 0 {
		t.Errorf("Dir not empty after a rejected download: %q", e)
	}
}

func clip(base, name, title string) provider.Gif {
	return provider.Gif{Provider: provider.Clips, ID: name, Title: title, IsClip: true, DownloadURL: base + "/media/" + name + ".mp4"}
}

// D-15: a Clip is staged as <slug>.mp4 after the ftyp check.
func TestFetchStagesMP4(t *testing.T) {
	s, base, _ := newStore(t, nil)
	p, err := s.Fetch(context.Background(), clip(base, "clip-1-720p", "GIPHY clip 1"))
	if err != nil {
		t.Fatal(err)
	}
	rel, _ := filepath.Rel(s.Dir, p)
	if ok, _ := regexp.MatchString(`^[0-9a-f]{16}/giphy-clip-1\.mp4$`, filepath.ToSlash(rel)); !ok {
		t.Errorf("staged at %q, want <16 hex>/giphy-clip-1.mp4 under Dir", rel)
	}
	if b, err := os.ReadFile(p); err != nil || len(b) < 8 || string(b[4:8]) != "ftyp" {
		t.Errorf("staged bytes %q (err %v), want an ftyp box", b, err)
	}
}

func TestFetchNotMP4(t *testing.T) {
	s, base, _ := newStore(t, nil)
	for _, g := range []provider.Gif{
		clip(base, "html-clip", "x"), // HTML page with 200
		{Provider: provider.Clips, ID: "g", Title: "x", IsClip: true, DownloadURL: base + "/media/office-1.gif"}, // a real GIF
	} {
		_, err := s.Fetch(context.Background(), g)
		if !errors.Is(err, ErrNotMP4) {
			t.Errorf("%s: err = %v, want ErrNotMP4", g.DownloadURL, err)
		}
		if e := entries(t, s.Dir); len(e) != 0 {
			t.Errorf("Dir not empty after a rejected download: %q", e)
		}
	}
	// A GIF item served an MP4 is still not a GIF.
	if _, err := s.Fetch(context.Background(), gif(base, "office-1", "x")); err != nil {
		t.Fatalf("GIF fetch: %v", err)
	}
	g := gif(base, "clip-1", "x")
	g.DownloadURL = base + "/media/clip-1.mp4"
	if _, err := s.Fetch(context.Background(), g); !errors.Is(err, ErrNotGIF) {
		t.Errorf("GIF item with MP4 bytes: err = %v, want ErrNotGIF", err)
	}
}

func TestFetchHTTPError(t *testing.T) {
	s, base, _ := newStore(t, http.NotFoundHandler())
	_, err := s.Fetch(context.Background(), gif(base, "x", "x"))
	if !errors.Is(err, ErrDownload) {
		t.Fatalf("err = %v, want ErrDownload", err)
	}
	noURL(t, err, base)
}

func TestFetchNetworkError(t *testing.T) {
	s := &Store{Dir: t.TempDir(), HTTP: http.DefaultClient, Allow: func(provider.ID, *url.URL) bool { return true }}
	_, err := s.Fetch(context.Background(), gif("http://127.0.0.1:1", "x", "x"))
	if !errors.Is(err, ErrDownload) {
		t.Fatalf("err = %v, want ErrDownload", err)
	}
	noURL(t, err, "127.0.0.1")
}

func TestFetchTooLarge(t *testing.T) {
	s, base, _ := newStore(t, nil)
	s.maxBytes = 64 // fakeapi GIFs are a few hundred bytes
	_, err := s.Fetch(context.Background(), gif(base, "office-1", "big"))
	if !errors.Is(err, ErrTooLarge) {
		t.Fatalf("err = %v, want ErrTooLarge", err)
	}
	noURL(t, err, base)
	if e := entries(t, s.Dir); len(e) != 0 {
		t.Errorf("Dir not empty after an oversized download: %q", e)
	}
}

func TestFetchDisallowedHost(t *testing.T) {
	s, base, hits := newStore(t, nil)
	s.Allow = nil // VendorAllow: the fixture host is not a vendor host
	_, err := s.Fetch(context.Background(), gif(base, "office-1", "x"))
	if !errors.Is(err, ErrNotAllowed) {
		t.Fatalf("err = %v, want ErrNotAllowed", err)
	}
	noURL(t, err, base)
	if n := hits.Load(); n != 0 {
		t.Errorf("%d requests made to a disallowed host", n)
	}
}

func TestFetchTraversalSlug(t *testing.T) {
	s, base, _ := newStore(t, nil)
	for _, title := range []string{"../../etc/passwd", "", "/", "..", "a/../../b"} {
		p, err := s.Fetch(context.Background(), gif(base, "office-2", title))
		if err != nil {
			t.Fatalf("title %q: %v", title, err)
		}
		rel, err := filepath.Rel(s.Dir, p)
		if err != nil || strings.HasPrefix(rel, "..") || filepath.Dir(filepath.Dir(rel)) != "." {
			t.Errorf("title %q staged at %q, outside <Dir>/<hash>/", title, p)
		}
	}
	if got := slug(""); got != "gif" {
		t.Errorf("slug(\"\") = %q, want gif", got)
	}
	if got := slug("../../etc/passwd"); got != "etc-passwd" {
		t.Errorf("slug(traversal) = %q, want etc-passwd", got)
	}
}

func TestSlugCap(t *testing.T) {
	long := strings.Repeat("é", 100) // 200 bytes
	got := slug(long)
	if len(got) > 80 || !utf8.ValidString(got) || got != strings.Repeat("é", 40) {
		t.Errorf("slug(200-byte title) = %q (%d bytes), want 40 é (80 bytes)", got, len(got))
	}
	if got := slug("Bears. Beets. Battlestar Galactica."); got != "bears-beets-battlestar-galactica" {
		t.Errorf("slug = %q", got)
	}
}

func TestSweep(t *testing.T) {
	s, base, _ := newStore(t, nil)
	old, err := s.Fetch(context.Background(), gif(base, "office-3", "old"))
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(s.Dir, "sample.gif"), []byte("GIF89a"), 0o644); err != nil { // Phase 1 leftover
		t.Fatal(err)
	}
	keep, err := s.Fetch(context.Background(), gif(base, "office-4", "keep"))
	if err != nil {
		t.Fatal(err)
	}
	if err := s.Sweep(keep); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(keep); err != nil {
		t.Errorf("kept file gone: %v", err)
	}
	if _, err := os.Stat(old); !os.IsNotExist(err) {
		t.Errorf("old staged file still there (err %v)", err)
	}
	rel, _ := filepath.Rel(s.Dir, keep)
	if e := entries(t, s.Dir); len(e) != 2 || e[0] != filepath.Dir(rel) {
		t.Errorf("Dir entries = %q, want only %s", e, filepath.Dir(rel))
	}
}

func TestVendorAllow(t *testing.T) {
	cases := []struct {
		p    provider.ID
		u    string
		want bool
	}{
		{provider.GIPHY, "https://media2.giphy.com/x.gif", true},
		{provider.Clips, "https://media.giphy.com/x.gif", true},
		{provider.GIPHY, "https://giphy.com/x.gif", true},
		{provider.GIPHY, "http://media2.giphy.com/x.gif", false},
		{provider.GIPHY, "https://giphy.com.evil.test/x.gif", false},
		{provider.GIPHY, "https://evilgiphy.com/x.gif", false},
		{provider.GIPHY, "https://media2.giphy.com:8443/x.gif", false},
		{provider.Klipy, "https://static.klipy.com/x.gif", true},
		{provider.Klipy, "https://klipy.com/x.gif", true},
		{provider.Klipy, "https://media2.giphy.com/x.gif", false},
		{provider.FinerGifs, "https://media.thefinergifs.club/a.gif", true},
		{provider.FinerGifs, "https://api.thefinergifs.club/a.gif", false},
		{provider.GIPHY, "https://media.thefinergifs.club/a.gif", false},
		{"", "https://media2.giphy.com/x.gif", false},
	}
	for _, c := range cases {
		u, err := url.Parse(c.u)
		if err != nil {
			t.Fatal(err)
		}
		if got := VendorAllow(c.p, u); got != c.want {
			t.Errorf("VendorAllow(%s, %s) = %v, want %v", c.p, c.u, got, c.want)
		}
	}
}

// A redirect is checked against the allowlist on every hop (WR-03).
func TestFetchRedirectAllowlist(t *testing.T) {
	var offHits atomic.Int32
	off := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { offHits.Add(1) }))
	t.Cleanup(off.Close)
	media := fakeapi.Handler(fakeapi.Options{})
	s, base, _ := newStore(t, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/media/away.gif":
			http.Redirect(w, r, off.URL+"/x.gif", http.StatusFound)
		case "/media/home.gif":
			http.Redirect(w, r, "/media/office-7.gif", http.StatusFound)
		case "/media/loop.gif":
			http.Redirect(w, r, "/media/loop.gif", http.StatusFound)
		default:
			media.ServeHTTP(w, r)
		}
	}))
	_, err := s.Fetch(context.Background(), gif(base, "away", "Away"))
	if !errors.Is(err, ErrNotAllowed) || offHits.Load() != 0 {
		t.Errorf("redirect off the allowlist: err %v, off-host hits %d; want ErrNotAllowed, 0", err, offHits.Load())
	}
	if _, err := s.Fetch(context.Background(), gif(base, "home", "Home")); err != nil {
		t.Errorf("redirect within the allowlist: %v", err)
	}
	if _, err := s.Fetch(context.Background(), gif(base, "loop", "Loop")); !errors.Is(err, ErrNotAllowed) {
		t.Errorf("redirect loop: %v, want ErrNotAllowed", err)
	}
}

func TestPageAllow(t *testing.T) {
	for _, tc := range []struct {
		p    provider.ID
		u    string
		want bool
	}{
		{provider.GIPHY, "https://giphy.com/gifs/x", true},
		{provider.Clips, "https://giphy.com/clips/x", true},
		{provider.GIPHY, "https://media.giphy.com/x", true},
		{provider.Klipy, "https://klipy.com/x", false},
		{provider.Klipy, "https://giphy.com/gifs/x", false},
		{provider.FinerGifs, "https://giphy.com/gifs/x", false},
		{provider.GIPHY, "http://giphy.com/x", false},
		{provider.GIPHY, "https://giphy.com:8443/x", false},
		{provider.GIPHY, "https://evilgiphy.com/x", false},
		{provider.GIPHY, "https://giphy.com.evil.example/x", false},
		{provider.GIPHY, "file:///etc/passwd", false},
	} {
		u, err := url.Parse(tc.u)
		if err != nil {
			t.Fatal(err)
		}
		if got := PageAllow(tc.p, u); got != tc.want {
			t.Errorf("PageAllow(%s, %s) = %v, want %v", tc.p, tc.u, got, tc.want)
		}
	}
}

func TestClear(t *testing.T) {
	s, base, _ := newStore(t, nil)
	for _, n := range []string{"office-1", "office-2"} {
		if _, err := s.Fetch(context.Background(), gif(base, n, n)); err != nil {
			t.Fatal(err)
		}
	}
	if err := s.Clear(); err != nil {
		t.Fatal(err)
	}
	if e := entries(t, s.Dir); len(e) != 0 {
		t.Errorf("Dir holds %q after Clear, want nothing", e)
	}
	if _, err := os.Stat(s.Dir); err != nil {
		t.Errorf("Clear removed Dir itself: %v", err)
	}
	missing := &Store{Dir: filepath.Join(t.TempDir(), "never-created")}
	if err := missing.Clear(); err != nil {
		t.Errorf("Clear on a missing Dir = %v, want nil", err)
	}
}

func TestFileStem(t *testing.T) {
	g := provider.Gif{Title: "Office moment 1", ID: "office-1"}
	for _, c := range []struct {
		title, id string
		hide      bool
		want      string
	}{
		{"Office moment 1", "office-1", false, "office-moment-1-office-1"},
		{"Office moment 1", "../../etc", false, "office-moment-1-etc"},
		{"Office moment 1", "a/b c?d", false, "office-moment-1-abcd"},
		{"Office moment 1", "..", false, "office-moment-1"},
		{"", "office-1", false, "gif-office-1"},
		{"Office moment 1", "office-1", true, "gifsmith-office-1"},
		{"Office moment 1", "/..", true, "gifsmith"},
	} {
		g.Title, g.ID = c.title, c.id
		if got := FileStem(g, c.hide); got != c.want {
			t.Errorf("FileStem(%q, %q, %v) = %q, want %q", c.title, c.id, c.hide, got, c.want)
		}
	}
	g.ID = strings.Repeat("a", 100)
	if got := FileStem(g, false); got != "office-moment-1-"+strings.Repeat("a", 64) {
		t.Errorf("long id: FileStem = %q, want the id capped at 64 bytes", got)
	}
}

// saveDir is an empty destination folder outside the staging Dir.
func saveDir(t *testing.T) string { t.Helper(); return t.TempDir() }

func TestSaveGIF(t *testing.T) {
	s, base, _ := newStore(t, nil)
	dir := saveDir(t)
	p, err := s.Save(context.Background(), gif(base, "office-1", "Office moment 1"), dir, false)
	if err != nil {
		t.Fatal(err)
	}
	if want := filepath.Join(dir, "office-moment-1-office-1.gif"); p != want {
		t.Errorf("saved at %q, want %q", p, want)
	}
	b, err := os.ReadFile(p)
	if err != nil || !strings.HasPrefix(string(b), "GIF8") {
		t.Errorf("saved bytes start %q (err %v), want GIF8", b[:min(len(b), 6)], err)
	}
	if fi, err := os.Stat(p); err != nil || fi.Mode().Perm() != 0o644 {
		t.Errorf("mode = %v (err %v), want 0644", fi.Mode().Perm(), err)
	}
	if e := entries(t, dir); len(e) != 1 {
		t.Errorf("dir holds %q, want only the saved file (no .part)", e)
	}
	if e := entries(t, s.Dir); len(e) != 0 {
		t.Errorf("a download went through staging: %q", e)
	}
}

func TestSaveCollisionNeverOverwrites(t *testing.T) {
	s, base, _ := newStore(t, nil)
	dir := saveDir(t)
	g := gif(base, "office-1", "Office moment 1")
	first, err := s.Save(context.Background(), g, dir, false)
	if err != nil {
		t.Fatal(err)
	}
	before, _ := os.Stat(first)
	for _, want := range []string{"office-moment-1-office-1 (2).gif", "office-moment-1-office-1 (3).gif"} {
		p, err := s.Save(context.Background(), g, dir, false)
		if err != nil || p != filepath.Join(dir, want) {
			t.Errorf("Save = %q, %v; want %s", p, err, want)
		}
	}
	after, _ := os.Stat(first)
	if !after.ModTime().Equal(before.ModTime()) || after.Size() != before.Size() {
		t.Error("the first download changed after later saves")
	}
}

func TestSavePreexistingFileUntouched(t *testing.T) {
	s, base, _ := newStore(t, nil)
	dir := saveDir(t)
	mine := filepath.Join(dir, "office-moment-1-office-1.gif")
	if err := os.WriteFile(mine, []byte("the user's own file"), 0o644); err != nil {
		t.Fatal(err)
	}
	p, err := s.Save(context.Background(), gif(base, "office-1", "Office moment 1"), dir, false)
	if err != nil || p != filepath.Join(dir, "office-moment-1-office-1 (2).gif") {
		t.Errorf("Save = %q, %v; want the (2) name", p, err)
	}
	if b, _ := os.ReadFile(mine); string(b) != "the user's own file" {
		t.Errorf("pre-existing file now holds %q", b)
	}
}

func TestSaveClipMP4(t *testing.T) {
	s, base, _ := newStore(t, nil)
	dir := saveDir(t)
	p, err := s.Save(context.Background(), clip(base, "clip-1-720p", "GIPHY clip 1"), dir, false)
	if err != nil || p != filepath.Join(dir, "giphy-clip-1-clip-1-720p.mp4") {
		t.Fatalf("Save(clip) = %q, %v; want giphy-clip-1-clip-1-720p.mp4", p, err)
	}
	if b, _ := os.ReadFile(p); len(b) < 8 || string(b[4:8]) != "ftyp" {
		t.Errorf("saved bytes %q, want an ftyp box", b)
	}
}

func TestSaveNotMediaLeavesNothing(t *testing.T) {
	s, base, _ := newStore(t, nil)
	for name, want := range map[string]error{"html-1": ErrNotGIF, "broken-1": ErrDownload} {
		dir := saveDir(t)
		_, err := s.Save(context.Background(), gif(base, name, "Office moment 1"), dir, false)
		if !errors.Is(err, want) {
			t.Errorf("%s: err = %v, want %v", name, err, want)
		}
		if e := entries(t, dir); len(e) != 0 {
			t.Errorf("%s: dir holds %q, want nothing (not even a temp file)", name, e)
		}
	}
}

func TestSaveFolderErrors(t *testing.T) {
	s, base, _ := newStore(t, nil)
	ro := saveDir(t)
	if err := os.Chmod(ro, 0o500); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(ro, 0o700) })
	for _, dir := range []string{filepath.Join(saveDir(t), "missing"), ro} {
		_, err := s.Save(context.Background(), gif(base, "office-1", "Office moment 1"), dir, false)
		if !errors.Is(err, ErrFolder) {
			t.Errorf("%s: err = %v, want ErrFolder", dir, err)
			continue
		}
		if strings.Contains(err.Error(), dir) || strings.Contains(err.Error(), "/") {
			t.Errorf("error text %q holds a path", err)
		}
	}
	if _, err := os.Stat(filepath.Join(filepath.Dir(ro), "missing")); err == nil {
		t.Error("Save created the missing folder")
	}
}

// Traversal ids (Klipy slugs, Finer "..") never leave the destination folder.
func TestSaveTraversalID(t *testing.T) {
	s, base, _ := newStore(t, nil)
	dir := saveDir(t)
	for _, id := range []string{"../../escape", "..", "a/../../b"} {
		g := gif(base, "office-1", "Office moment 1")
		g.ID = id
		p, err := s.Save(context.Background(), g, dir, false)
		if err != nil {
			t.Fatalf("%q: %v", id, err)
		}
		if filepath.Dir(p) != dir {
			t.Errorf("%q: saved at %q, outside %q", id, p, dir)
		}
	}
}

// Invariant: the destination is a parameter; any folder gets the same naming and hide rule.
// A quit mid-download leaves a temp file behind; the next Save removes it once it is an hour old.
func TestSaveRemovesStaleParts(t *testing.T) {
	s, base, _ := newStore(t, nil)
	dir := t.TempDir()
	old := time.Now().Add(-2 * time.Hour)
	write := func(name string, mod time.Time) string {
		p := filepath.Join(dir, name)
		if err := os.WriteFile(p, []byte("x"), 0o600); err != nil {
			t.Fatal(err)
		}
		if err := os.Chtimes(p, mod, mod); err != nil {
			t.Fatal(err)
		}
		return p
	}
	stale := write(".gifsmith-111.part", old)
	kept := []string{
		write(".gifsmith-222.part", time.Now()), // may still be downloading
		write("gifsmith-333.part", old),
		write(".gifsmith-444.gif", old),
		write("notes.part", old),
	}
	if _, err := s.Save(context.Background(), gif(base, "office-1", ""), dir, false); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(stale); !errors.Is(err, os.ErrNotExist) {
		t.Errorf("stale part file still there: %v", err)
	}
	for _, p := range kept {
		if _, err := os.Stat(p); err != nil {
			t.Errorf("%s: %v", filepath.Base(p), err)
		}
	}
}

func TestSaveAnyFolderHideName(t *testing.T) {
	s, base, _ := newStore(t, nil)
	dir := filepath.Join(saveDir(t), "Chosen Folder")
	if err := os.Mkdir(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	p, err := s.Save(context.Background(), gif(base, "office-1", "Office moment 1"), dir, true)
	if err != nil || p != filepath.Join(dir, "gifsmith-office-1.gif") {
		t.Errorf("Save(hide) = %q, %v; want gifsmith-office-1.gif in the chosen folder", p, err)
	}
}

func TestFetchMaxCap(t *testing.T) {
	s, base, _ := newStore(t, nil)
	if _, err := s.FetchMax(context.Background(), gif(base, "office-1", "big"), 64); !errors.Is(err, ErrTooLarge) {
		t.Fatalf("FetchMax(64) err = %v, want ErrTooLarge", err)
	}
	if e := entries(t, s.Dir); len(e) != 0 {
		t.Errorf("Dir not empty after an oversized download: %q", e)
	}
	p, err := s.FetchMax(context.Background(), gif(base, "office-1", "Office moment 1"), 1<<20)
	if err != nil || !strings.HasSuffix(p, "office-moment-1.gif") {
		t.Fatalf("FetchMax(1 MB) = %q, %v", p, err)
	}
}

func TestWriteDerived(t *testing.T) {
	s, base, _ := newStore(t, nil)
	g := gif(base, "office-1", "Office moment 1")
	orig, err := s.Fetch(context.Background(), g)
	if err != nil {
		t.Fatal(err)
	}
	p, err := s.WriteDerived(g, "square", []byte("GIF89a-derived"))
	if err != nil {
		t.Fatal(err)
	}
	rel, _ := filepath.Rel(s.Dir, p)
	if ok, _ := regexp.MatchString(`^[0-9a-f]{16}/office-moment-1-square\.gif$`, filepath.ToSlash(rel)); !ok {
		t.Errorf("derived at %q, want <16 hex>/office-moment-1-square.gif under Dir", rel)
	}
	if filepath.Dir(p) == filepath.Dir(orig) {
		t.Error("derived file shares the original's directory: Sweep(derived) would keep the original")
	}
	if b, err := os.ReadFile(p); err != nil || string(b) != "GIF89a-derived" {
		t.Errorf("derived bytes = %q, %v", b, err)
	}
	for _, e := range entries(t, s.Dir) {
		if strings.HasSuffix(e, ".part") {
			t.Errorf("leftover %s", e)
		}
	}
}

func TestKeep(t *testing.T) {
	ctx := context.Background()
	for name, tc := range map[string]struct {
		clip, hide bool
		want       string
	}{
		"gif":    {want: "the-office-a1.gif"},
		"clip":   {clip: true, want: "the-office-a1.mp4"},
		"hidden": {hide: true, want: "gifsmith-a1.gif"},
	} {
		t.Run(name, func(t *testing.T) {
			s, base, hits := newStore(t, nil)
			g := gif(base, "a1", "The Office")
			if tc.clip {
				g = clip(base, "a1", "The Office")
			}
			saved, err := s.Save(ctx, g, saveDir(t), tc.hide)
			if err != nil {
				t.Fatal(err)
			}
			hits.Store(0)
			path, err := s.Keep(ctx, g, tc.hide)
			if err != nil {
				t.Fatal(err)
			}
			rel, _ := filepath.Rel(s.Dir, path)
			if !regexp.MustCompile(`^[0-9a-f]{16}/` + regexp.QuoteMeta(tc.want) + `$`).MatchString(rel) {
				t.Errorf("Keep = %q under Dir, want <16 hex>/%s", rel, tc.want)
			}
			if filepath.Base(path) != filepath.Base(saved) {
				t.Errorf("Keep names it %q, Save %q", filepath.Base(path), filepath.Base(saved))
			}
			want, err := os.ReadFile(saved)
			if err != nil {
				t.Fatal(err)
			}
			if got, err := os.ReadFile(path); err != nil || string(got) != string(want) {
				t.Errorf("kept file: %d bytes, %v; want the %d of the download", len(got), err, len(want))
			}
			again, err := s.Keep(ctx, g, tc.hide)
			if err != nil || again != path || hits.Load() != 1 {
				t.Errorf("second Keep = %q, %v after %d requests; want the same file after 1", again, err, hits.Load())
			}
			if err := os.RemoveAll(s.Dir); err != nil {
				t.Fatal(err)
			}
			if again, err = s.Keep(ctx, g, tc.hide); err != nil || again != path || hits.Load() != 2 {
				t.Errorf("Keep after the folder was deleted = %q, %v after %d requests", again, err, hits.Load())
			}
			if _, err := os.Stat(path); err != nil {
				t.Error(err)
			}
		})
	}
}

func TestKeepFailureLeavesNothing(t *testing.T) {
	s, base, hits := newStore(t, nil)
	for _, name := range []string{"broken-1", "html-1"} {
		if path, err := s.Keep(context.Background(), gif(base, name, "x"), false); err == nil || path != "" {
			t.Errorf("Keep(%s) = %q, %v; want an error", name, path, err)
		}
	}
	if got := entries(t, s.Dir); len(got) != 0 {
		t.Errorf("a failed download left %q", got)
	}
	hits.Store(0)
	g := gif(base, "a1", "x")
	g.DownloadURL = "https://evil.example.test/a1.gif"
	if _, err := s.Keep(context.Background(), g, false); !errors.Is(err, ErrNotAllowed) || hits.Load() != 0 {
		t.Errorf("address outside the allowlist: %v after %d requests", err, hits.Load())
	}
}

// queued reports that a goroutine waits inside Keep for the download of its GIF to end.
func queued() bool {
	buf := make([]byte, 1<<20)
	for _, g := range strings.Split(string(buf[:runtime.Stack(buf, true)]), "\n\n") {
		if strings.Contains(g, "[sync.Mutex.Lock") && strings.Contains(g, "staging.(*Store).Keep(") {
			return true
		}
	}
	return false
}

// Two downloads of one GIF would write the same .part file, so the second caller waits. A failed
// first try leaves it its own, and no other GIF waits.
func TestKeepOneDownloadPerGIF(t *testing.T) {
	var sameGIF atomic.Int32
	open := make(chan struct{})
	h := fakeapi.Handler(fakeapi.Options{})
	s, base, hits := newStore(t, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/a1.gif") && sameGIF.Add(1) == 1 {
			<-open
			http.Error(w, "broken", http.StatusInternalServerError)
			return
		}
		h.ServeHTTP(w, r)
	}))
	release := sync.OnceFunc(func() { close(open) })
	t.Cleanup(release) // before the server's Close, which waits for its handlers
	type kept struct {
		path string
		err  error
	}
	keep := func(name string) <-chan kept {
		ch := make(chan kept, 1)
		go func() {
			path, err := s.Keep(context.Background(), gif(base, name, "x"), false)
			ch <- kept{path, err}
		}()
		return ch
	}
	answer := func(ch <-chan kept, who string) kept {
		t.Helper()
		select {
		case k := <-ch:
			return k
		case <-time.After(10 * time.Second):
			t.Fatalf("%s got no answer", who)
			return kept{}
		}
	}
	until := func(done func() bool) {
		t.Helper()
		for end := time.Now().Add(10 * time.Second); !done(); time.Sleep(time.Millisecond) {
			if time.Now().After(end) {
				t.Fatal("timed out")
			}
		}
	}

	first := keep("a1")
	until(func() bool { return sameGIF.Load() == 1 })
	second := keep("a1")
	until(func() bool { return sameGIF.Load() == 2 || queued() })
	if n := sameGIF.Load(); n != 1 {
		t.Errorf("%d requests for one GIF at once", n)
	}
	if k := answer(keep("b2"), "another GIF"); k.err != nil {
		t.Errorf("another GIF, with a1 held up: %v", k.err)
	}
	release()
	if k := answer(first, "the first"); !errors.Is(k.err, ErrDownload) {
		t.Errorf("the first = %q, %v; want ErrDownload", k.path, k.err)
	}
	k := answer(second, "the second")
	if fi, err := os.Stat(k.path); k.err != nil || err != nil || fi.Size() == 0 {
		t.Errorf("the second, after its own try: %q, %v, %v", k.path, k.err, err)
	}
	if n := hits.Load(); n != 3 {
		t.Errorf("%d requests, want 3: a1 twice, b2 once", n)
	}
}
