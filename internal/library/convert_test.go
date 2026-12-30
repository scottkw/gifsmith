package library

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"testing"
	"time"

	"gifsmith/internal/provider"
	"gifsmith/internal/staging"
)

// The version 1 fixture has its own structs: a change to the store's types must not change what
// release 1.0.1 wrote.
type oldGif struct {
	Provider    string   `json:"provider"`
	ID          string   `json:"id"`
	Title       string   `json:"title"`
	PreviewURL  string   `json:"previewUrl"`
	DownloadURL string   `json:"downloadUrl"`
	IsClip      bool     `json:"isClip"`
	Ad          bool     `json:"ad,omitempty"`
	Width       int      `json:"width,omitempty"`
	Height      int      `json:"height,omitempty"`
	Size        int64    `json:"size,omitempty"`
	Tags        []string `json:"tags,omitempty"`
	PageURL     string   `json:"pageUrl,omitempty"`
	SourceURL   string   `json:"sourceUrl,omitempty"`
	MediumURL   string   `json:"mediumUrl,omitempty"`
	GifURL      string   `json:"gifUrl,omitempty"`
}

type oldEntry struct {
	Gif oldGif `json:"gif"`
	At  int64  `json:"at"`
}

var providers = []string{"giphy", "clips", "klipy", "finergifs"}

// oldList is n entries over all four providers. Times are not in order: nothing may sort by them.
func oldList(tag string, n int) []oldEntry {
	out := make([]oldEntry, n)
	for i := range out {
		p, id := providers[i%4], fmt.Sprintf("%s-%d", tag, i)
		base := "https://" + host + "/" + id
		g := oldGif{Provider: p, ID: id, Title: fmt.Sprintf("Ünïcode 日本 <&> %d ", i) + strings.Repeat("long ", i%90),
			PreviewURL: base + "-200w.gif", DownloadURL: base + ".gif", Width: 480, Height: 270, Size: int64(1000 + i),
			Tags: []string{"office", "чай", strings.Repeat("t", 100)}, SourceURL: "https://example.org/" + id}
		switch p {
		case "giphy":
			g.PageURL, g.MediumURL = base+"-page", base+"-medium.gif"
		case "clips":
			g.IsClip, g.PageURL, g.GifURL, g.DownloadURL = true, base+"-page", base+".gif", base+".mp4"
		case "klipy":
			g.Ad = i%8 == 2
		}
		out[i] = oldEntry{Gif: g, At: 1_700_000_000_000 + int64((i*7919)%n)}
	}
	return out
}

func oldFile(t *testing.T, entries []oldEntry) []byte {
	t.Helper()
	b, err := json.Marshal(struct {
		Version int        `json:"version"`
		Items   []oldEntry `json:"items"`
	}{1, entries})
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func put(t *testing.T, dir, name string, b []byte) {
	t.Helper()
	if err := os.WriteFile(filepath.Join(dir, name), b, 0o600); err != nil {
		t.Fatal(err)
	}
}

// get is the bytes of dir/name, "" when it is not there.
func get(t *testing.T, dir, name string) string {
	t.Helper()
	b, err := os.ReadFile(filepath.Join(dir, name))
	if err != nil && !os.IsNotExist(err) {
		t.Fatal(err)
	}
	return string(b)
}

// names are the files in dir, sorted.
func names(t *testing.T, dir string) []string {
	t.Helper()
	ents, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	out := []string{}
	for _, e := range ents {
		out = append(out, e.Name())
	}
	return out
}

// checkConverted fails unless dir/name.json is version 2 and holds exactly old, in order.
func checkConverted(t *testing.T, dir, name string, old []oldEntry) {
	t.Helper()
	var f struct {
		Version int
		Items   []map[string]any
	}
	if err := json.Unmarshal([]byte(get(t, dir, name+".json")), &f); err != nil {
		t.Fatalf("%s: %v", name, err)
	}
	if f.Version != 2 || len(f.Items) != len(old) {
		t.Fatalf("%s: version %d with %d items, want 2 with %d", name, f.Version, len(f.Items), len(old))
	}
	for i, o := range old {
		b, _ := json.Marshal(o)
		var want map[string]any
		_ = json.Unmarshal(b, &want)
		if o.Gif.Provider == "giphy" || o.Gif.Provider == "clips" {
			want["gif"] = map[string]any{"provider": o.Gif.Provider, "id": o.Gif.ID}
		}
		if !reflect.DeepEqual(f.Items[i], want) {
			t.Fatalf("%s item %d:\n got %v\nwant %v", name, i, f.Items[i], want)
		}
	}
}

// checkSnapshot fails unless es is old in order: GIPHY and Clips as IDs, the others in full.
func checkSnapshot(t *testing.T, es []Entry, old []oldEntry) {
	t.Helper()
	if len(es) != len(old) {
		t.Fatalf("%d entries, want %d", len(es), len(old))
	}
	for i, o := range old {
		want := provider.Gif{Provider: provider.ID(o.Gif.Provider), ID: o.Gif.ID, IsClip: o.Gif.IsClip}
		if o.Gif.Provider == "klipy" || o.Gif.Provider == "finergifs" {
			b, _ := json.Marshal(o.Gif)
			want = provider.Gif{}
			_ = json.Unmarshal(b, &want)
		}
		if !reflect.DeepEqual(es[i].Gif, want) || es[i].At != o.At || es[i].Query != "" {
			t.Fatalf("entry %d = %+v, want %+v at %d", i, es[i], want, o.At)
		}
	}
}

func TestConvertLargeLibrary(t *testing.T) {
	s := newStore(t)
	fav, rec := oldList("fav", 1000), oldList("rec", 50)
	favOld, recOld := oldFile(t, fav), oldFile(t, rec)
	put(t, s.Dir, "favorites.json", favOld)
	put(t, s.Dir, "recents.json", recOld)

	snap := s.Snapshot()
	if len(snap.Unreadable) != 0 {
		t.Fatalf("unreadable %v", snap.Unreadable)
	}
	checkSnapshot(t, snap.Favorites, fav)
	checkSnapshot(t, snap.Recents, rec)
	checkConverted(t, s.Dir, "favorites", fav)
	checkConverted(t, s.Dir, "recents", rec)
	for name, old := range map[string][]byte{"favorites.json.v1.bak": favOld, "recents.json.v1.bak": recOld} {
		if get(t, s.Dir, name) != string(old) {
			t.Errorf("%s differs from the old file", name)
		}
		if fi, err := os.Stat(filepath.Join(s.Dir, name)); err != nil || fi.Mode().Perm() != 0o600 {
			t.Errorf("%s: %v %v, want mode 0600", name, err, fi)
		}
	}
	want := []string{"favorites.json", "favorites.json.v1.bak", "recents.json", "recents.json.v1.bak"}
	if got := names(t, s.Dir); !slices.Equal(got, want) {
		t.Errorf("files %v, want %v", got, want)
	}
	// The next launch reads the same lists back.
	again := (&Store{Dir: s.Dir, Allow: allow}).Snapshot()
	checkSnapshot(t, again.Favorites, fav)
	checkSnapshot(t, again.Recents, rec)
}

func TestConvertMissingAndEmpty(t *testing.T) {
	for name, c := range map[string]struct{ fav, rec []oldEntry }{
		"only favorites":  {fav: oldList("fav", 8)},
		"only recents":    {rec: oldList("rec", 8)},
		"empty favorites": {fav: []oldEntry{}},
		"no file":         {},
	} {
		s := newStore(t)
		want := []string{}
		for _, f := range []struct {
			name    string
			entries []oldEntry
		}{{"favorites.json", c.fav}, {"recents.json", c.rec}} {
			if f.entries != nil {
				put(t, s.Dir, f.name, oldFile(t, f.entries))
				want = append(want, f.name, f.name+".v1.bak")
			}
		}
		snap := s.Snapshot()
		if len(snap.Unreadable) != 0 {
			t.Errorf("%s: unreadable %v", name, snap.Unreadable)
		}
		checkSnapshot(t, snap.Favorites, c.fav)
		checkSnapshot(t, snap.Recents, c.rec)
		if got := names(t, s.Dir); !slices.Equal(got, want) {
			t.Errorf("%s: files %v, want %v", name, got, want)
		}
		if c.fav != nil {
			checkConverted(t, s.Dir, "favorites", c.fav)
		}
	}
}

// pair puts a version 1 favorites.json and recents.json in s.Dir.
func pair(t *testing.T, s *Store) (fav, rec []oldEntry) {
	t.Helper()
	fav, rec = oldList("fav", 40), oldList("rec", 40)
	put(t, s.Dir, "favorites.json", oldFile(t, fav))
	put(t, s.Dir, "recents.json", oldFile(t, rec))
	return fav, rec
}

// state is every file in dir with its content.
func state(t *testing.T, dir string) map[string]string {
	t.Helper()
	m := map[string]string{}
	for _, n := range names(t, dir) {
		m[n] = get(t, dir, n)
	}
	return m
}

// refused fails unless both lists are unreadable (never shown empty as if read) and refuse writes.
func refused(t *testing.T, s *Store, what string) {
	t.Helper()
	if got := s.Snapshot().Unreadable; !slices.Equal(got, []string{"favorites", "recents"}) {
		t.Errorf("%s: unreadable %v, want both lists", what, got)
	}
	for op, err := range map[string]error{
		"Touch":       s.Touch(gifN(provider.GIPHY, "new")),
		"SetFavorite": s.SetFavorite(gifN(provider.GIPHY, "new"), true),
	} {
		if !errors.Is(err, ErrUnreadable) {
			t.Errorf("%s: %s = %v, want ErrUnreadable", what, op, err)
		}
	}
}

// converted fails unless s now reads both lists and the files hold them, with their backups.
func converted(t *testing.T, s *Store, fav, rec []oldEntry) {
	t.Helper()
	snap := s.Snapshot()
	if len(snap.Unreadable) != 0 {
		t.Fatalf("unreadable %v", snap.Unreadable)
	}
	checkSnapshot(t, snap.Favorites, fav)
	checkSnapshot(t, snap.Recents, rec)
	checkConverted(t, s.Dir, "favorites", fav)
	checkConverted(t, s.Dir, "recents", rec)
	for name, old := range map[string][]oldEntry{"favorites.json.v1.bak": fav, "recents.json.v1.bak": rec} {
		if get(t, s.Dir, name) != string(oldFile(t, old)) {
			t.Errorf("%s differs from the old file", name)
		}
	}
}

func chmod(t *testing.T, path string, mode os.FileMode) {
	t.Helper()
	if err := os.Chmod(path, mode); err != nil {
		t.Fatal(err)
	}
}

// Each crash point, as the files it would leave behind.
func TestConvertAfterCrash(t *testing.T) {
	for name, crash := range map[string]func(s *Store, fav, rec []oldEntry){
		"half-written temp file": func(s *Store, fav, _ []oldEntry) {
			put(t, s.Dir, "favorites.json.123.tmp", oldFile(t, fav)[:100])
		},
		"backup made, temp not yet removed": func(s *Store, fav, _ []oldEntry) {
			put(t, s.Dir, "favorites.json.123.tmp", oldFile(t, fav))
			if err := os.Link(filepath.Join(s.Dir, "favorites.json.123.tmp"), filepath.Join(s.Dir, "favorites.json.v1.bak")); err != nil {
				t.Fatal(err)
			}
		},
		"backup made, list still version 1": func(s *Store, fav, _ []oldEntry) {
			put(t, s.Dir, "favorites.json.v1.bak", oldFile(t, fav))
		},
		"favorites converted, recents not": func(s *Store, fav, rec []oldEntry) {
			other := newStore(t)
			put(t, other.Dir, "favorites.json", oldFile(t, fav))
			other.Snapshot()
			for _, n := range names(t, other.Dir) {
				put(t, s.Dir, n, []byte(get(t, other.Dir, n)))
			}
		},
	} {
		t.Run(name, func(t *testing.T) {
			s := newStore(t)
			fav, rec := pair(t, s)
			crash(s, fav, rec)
			converted(t, s, fav, rec)
			baks := slices.DeleteFunc(names(t, s.Dir), func(n string) bool { return !strings.HasSuffix(n, ".bak") })
			if len(baks) != 2 {
				t.Errorf("backups %v, want one per list", baks)
			}
		})
	}
}

func TestConvertReadOnlyFolder(t *testing.T) {
	s := newStore(t)
	fav, rec := pair(t, s)
	before := state(t, s.Dir)
	t.Cleanup(func() { _ = os.Chmod(s.Dir, 0o700) })
	chmod(t, s.Dir, 0o500)
	refused(t, s, "read-only folder")
	if got := state(t, s.Dir); !reflect.DeepEqual(got, before) {
		t.Errorf("read-only folder changed: %v", names(t, s.Dir))
	}
	chmod(t, s.Dir, 0o700)
	converted(t, s, fav, rec)
}

// breakBackup makes one step of the backup fail until the returned func runs.
func breakBackup(t *testing.T, step string) (restore func()) {
	t.Helper()
	write, sync, closeFile, link := backupWrite, backupSync, backupClose, backupLink
	restore = func() { backupWrite, backupSync, backupClose, backupLink = write, sync, closeFile, link }
	t.Cleanup(restore)
	switch step {
	case "write": // the disk fills up half-way
		backupWrite = func(f *os.File, b []byte) (int, error) {
			n, _ := f.Write(b[:len(b)/2])
			return n, syscall.ENOSPC
		}
	case "sync":
		backupSync = func(*os.File) error { return syscall.ENOSPC }
	case "close":
		backupClose = func(f *os.File) error { _ = f.Close(); return syscall.EIO }
	case "link":
		backupLink = func(string, string) error { return syscall.EIO }
	}
	return restore
}

func TestBackupStepFails(t *testing.T) {
	for _, step := range []string{"write", "sync", "close", "link"} {
		t.Run(step, func(t *testing.T) {
			s := newStore(t)
			fav, rec := pair(t, s)
			before := state(t, s.Dir)
			restore := breakBackup(t, step)
			refused(t, s, step)
			if got := state(t, s.Dir); !reflect.DeepEqual(got, before) {
				t.Errorf("files %v, want the two old ones, byte for byte", names(t, s.Dir))
			}
			restore()
			converted(t, s, fav, rec)
		})
	}
}

func TestBackupHalfWrittenIsNotTrusted(t *testing.T) {
	s := newStore(t)
	fav, _ := pair(t, s)
	half := oldFile(t, fav)[:200]
	put(t, s.Dir, "favorites.json.v1.bak", half)
	if snap := s.Snapshot(); len(snap.Unreadable) != 0 {
		t.Fatalf("unreadable %v", snap.Unreadable)
	}
	if get(t, s.Dir, "favorites.json.v1.bak") != string(half) {
		t.Error("the file that had the backup's name was replaced")
	}
	dated, _ := filepath.Glob(filepath.Join(s.Dir, "favorites.json.v1.?*.bak"))
	if len(dated) != 1 || get(t, s.Dir, filepath.Base(dated[0])) != string(oldFile(t, fav)) {
		t.Errorf("dated backups %v, want one with the old file", dated)
	}
}

func day(n int) time.Time { return time.Date(2027, 1, 1, 12, 0, 0, 0, time.UTC).AddDate(0, 0, n) }

// launch is a Store as a start of the app on day n would have it.
func launch(dir string, n int) *Store {
	return &Store{Dir: dir, Allow: allow, Now: func() time.Time { return day(n) }}
}

// Back to 1.0.1 and forward again: the identical backup is used again and its 30 days start over.
func TestBackupUsedAgainCountsAsNew(t *testing.T) {
	dir := t.TempDir()
	old := oldFile(t, oldList("fav", 8))
	put(t, dir, "favorites.json", old)
	launch(dir, 0).Snapshot()
	put(t, dir, "favorites.json", old)
	want := []string{"favorites.json", "favorites.json.v1.bak"}
	for _, n := range []int{40, 69} {
		launch(dir, n).Snapshot()
		if got := names(t, dir); !slices.Equal(got, want) {
			t.Fatalf("day %d: files %v, want %v", n, got, want)
		}
	}
	launch(dir, 71).Snapshot()
	if got := names(t, dir); !slices.Equal(got, want[:1]) {
		t.Errorf("day 71: files %v, want the backup gone", got)
	}
}

func TestConvertBackupThereAndFolderReadOnly(t *testing.T) {
	s := newStore(t)
	fav, rec := pair(t, s)
	put(t, s.Dir, "favorites.json.v1.bak", oldFile(t, fav))
	put(t, s.Dir, "recents.json.v1.bak", oldFile(t, rec))
	before := state(t, s.Dir)
	t.Cleanup(func() { _ = os.Chmod(s.Dir, 0o700) })
	chmod(t, s.Dir, 0o500)
	refused(t, s, "only the version 2 write can fail")
	if got := state(t, s.Dir); !reflect.DeepEqual(got, before) {
		t.Errorf("read-only folder changed: %v", names(t, s.Dir))
	}
	// The backup step passed (it gave the backup a new time), so the failure was the list's write.
	if fi, err := os.Stat(filepath.Join(s.Dir, "favorites.json.v1.bak")); err != nil || fi.ModTime().UnixMilli() > 5_000 {
		t.Errorf("backup time %v (%v), want the Store's now", fi.ModTime(), err)
	}
}

func TestConvertRefusesDamaged(t *testing.T) {
	one := oldList("x", 4)
	bad := func(change func(es []oldEntry)) []byte {
		es := slices.Clone(one)
		change(es)
		return oldFile(t, es)
	}
	for name, content := range map[string][]byte{
		"damaged JSON":             oldFile(t, one)[:300],
		"empty file":               {},
		"version 3":                []byte(`{"version":3,"items":[]}`),
		"no version":               []byte(`{"items":[]}`),
		"unknown provider":         bad(func(es []oldEntry) { es[0].Gif.Provider = "tenor" }),
		"empty ID":                 bad(func(es []oldEntry) { es[0].Gif.ID = "" }),
		"the same item twice":      bad(func(es []oldEntry) { es[3] = es[0] }),
		"klipy with a bad address": bad(func(es []oldEntry) { es[2].Gif.DownloadURL = "https://evil.test/a.gif" }),
	} {
		s := newStore(t)
		put(t, s.Dir, "favorites.json", content)
		if got := s.Snapshot().Unreadable; !slices.Equal(got, []string{"favorites"}) {
			t.Errorf("%s: unreadable %v, want [favorites]", name, got)
		}
		if err := s.SetFavorite(gifN(provider.GIPHY, "new"), true); !errors.Is(err, ErrUnreadable) {
			t.Errorf("%s: SetFavorite = %v, want ErrUnreadable", name, err)
		}
		if got := state(t, s.Dir); !reflect.DeepEqual(got, map[string]string{"favorites.json": string(content)}) {
			t.Errorf("%s: files %v, want the file alone and unchanged", name, names(t, s.Dir))
		}
	}
}

func TestConvertTwiceKeepsBackups(t *testing.T) {
	dir := t.TempDir()
	fav := oldList("fav", 8)
	older := []byte(`{"version":1,"items":[]}`)
	put(t, dir, "favorites.json", oldFile(t, fav))
	put(t, dir, "favorites.json.v1.bak", older)
	launch(dir, 0).Snapshot()
	after := state(t, dir)
	dated := fmt.Sprintf("favorites.json.v1.%d.bak", day(0).Unix())
	if after["favorites.json.v1.bak"] != string(older) || after[dated] != string(oldFile(t, fav)) {
		t.Fatalf("files %v, want the older backup kept and %s beside it", names(t, dir), dated)
	}
	list := filepath.Join(dir, "favorites.json")
	if err := os.Chtimes(list, day(-5), day(-5)); err != nil {
		t.Fatal(err)
	}
	launch(dir, 1).Snapshot()
	if got := state(t, dir); !reflect.DeepEqual(got, after) {
		t.Errorf("a second launch changed the files: %v", names(t, dir))
	}
	if fi, err := os.Stat(list); err != nil || !fi.ModTime().Equal(day(-5)) {
		t.Errorf("the list was written again (%v)", err)
	}
}

// aged puts a file into dir whose modification time is age days before day(100).
func aged(t *testing.T, dir, name, content string, age int) {
	t.Helper()
	put(t, dir, name, []byte(content))
	if err := os.Chtimes(filepath.Join(dir, name), day(100-age), day(100-age)); err != nil {
		t.Fatal(err)
	}
}

const emptyList = `{"version":2,"items":[]}`

func TestPruneAfter30Days(t *testing.T) {
	s := launch(t.TempDir(), 100)
	keep := []string{
		"favorites.json", "recents.json", "searches.json", "settings.json",
		"searches.json.1.tmp", "settings.json.1.tmp", "settings.json.20260101-000000.bak",
		"favorites.json.bak", "budget.json",
	}
	for _, n := range keep {
		content := "x"
		if n == "favorites.json" || n == "recents.json" {
			content = emptyList
		}
		aged(t, s.Dir, n, content, 90)
	}
	for _, n := range []string{"favorites.json.v1.bak", "favorites.json.v1.5.bak", "recents.json.v1.bak",
		"recents.json.v1.5.bak", "favorites.json.7.tmp", "recents.json.7.tmp"} {
		aged(t, s.Dir, n, "x", 31)
	}
	for _, n := range []string{"favorites.json.v1.9.bak", "recents.json.v1.9.bak", "recents.json.9.tmp"} {
		aged(t, s.Dir, n, "x", 29)
		keep = append(keep, n)
	}
	s.Snapshot()
	slices.Sort(keep)
	if got := names(t, s.Dir); !slices.Equal(got, keep) {
		t.Errorf("files %v, want %v", got, keep)
	}
}

func TestPruneOnlyBesideAReadableList(t *testing.T) {
	s := launch(t.TempDir(), 100)
	aged(t, s.Dir, "favorites.json", "{not json", 90)
	aged(t, s.Dir, "favorites.json.v1.bak", "x", 90)
	aged(t, s.Dir, "recents.json.v1.bak", "x", 90) // no recents.json: this may be the only copy
	s.Snapshot()
	want := []string{"favorites.json", "favorites.json.v1.bak", "recents.json.v1.bak"}
	if got := names(t, s.Dir); !slices.Equal(got, want) {
		t.Fatalf("files %v, want %v", got, want)
	}
	aged(t, s.Dir, "favorites.json", emptyList, 90)
	s.Snapshot() // the list reads now, the same day
	want = []string{"favorites.json", "recents.json.v1.bak"}
	if got := names(t, s.Dir); !slices.Equal(got, want) {
		t.Errorf("files %v, want %v", got, want)
	}
}

// Once a day per run; a failed delete waits for the next one.
func TestPruneOnceADay(t *testing.T) {
	now := day(100)
	s := &Store{Dir: t.TempDir(), Allow: allow, Now: func() time.Time { return now }}
	aged(t, s.Dir, "favorites.json", emptyList, 0)
	aged(t, s.Dir, "favorites.json.v1.bak", "x", 31)
	t.Cleanup(func() { _ = os.Chmod(s.Dir, 0o700) })
	chmod(t, s.Dir, 0o500)
	s.Snapshot() // the delete fails
	chmod(t, s.Dir, 0o700)
	for _, c := range []struct {
		after time.Duration
		there bool
	}{{time.Hour, true}, {25 * time.Hour, false}} {
		now = day(100).Add(c.after)
		s.Snapshot()
		if got := get(t, s.Dir, "favorites.json.v1.bak") != ""; got != c.there {
			t.Errorf("after %v: backup there = %v, want %v", c.after, got, c.there)
		}
	}
}

func TestConvertConcurrentFirstLoad(t *testing.T) {
	s := newStore(t)
	fav, rec := oldList("fav", 40), oldList("rec", 20)
	put(t, s.Dir, "favorites.json", oldFile(t, fav))
	put(t, s.Dir, "recents.json", oldFile(t, rec))
	var links atomic.Int32
	link := backupLink
	t.Cleanup(func() { backupLink = link })
	backupLink = func(a, b string) error { links.Add(1); return link(a, b) }

	var wg sync.WaitGroup
	for i := range 10 {
		wg.Add(2)
		go func() { defer wg.Done(); s.Snapshot() }()
		go func() {
			defer wg.Done()
			if err := s.Touch(gifN(provider.Klipy, fmt.Sprint("t", i))); err != nil {
				t.Error(err)
			}
		}()
	}
	wg.Wait()
	snap := s.Snapshot()
	if links.Load() != 2 || len(snap.Recents) != 30 {
		t.Errorf("%d backups made and %d recents, want 2 and 30", links.Load(), len(snap.Recents))
	}
	checkSnapshot(t, snap.Favorites, fav)
	checkSnapshot(t, snap.Recents[10:], rec)
}

// dryRun converts a copy, made inside work, of the library in from, and returns one line per list.
// It only reads from. Its lines and errors carry counts and reasons, never a title, ID or address.
func dryRun(from, work string) (lines []string, err error) {
	live := func(p string) bool { return strings.Contains(strings.ToLower(p), "application support") }
	if !filepath.IsAbs(from) {
		return nil, errors.New("give the folder as an absolute path")
	}
	if live(from) {
		return nil, errors.New("that is inside Application Support: give a copy of the folder")
	}
	real, err := filepath.EvalSymlinks(from)
	if err != nil {
		return nil, errors.New("no such folder")
	}
	if live(real) {
		return nil, errors.New("that leads into Application Support: give a copy of the folder")
	}
	s := &Store{Dir: work, Allow: staging.VendorAllow} // the rule of the real app
	before := map[string][]Entry{}
	for _, name := range []string{"favorites", "recents"} {
		b, err := os.ReadFile(filepath.Join(real, name+".json"))
		if errors.Is(err, os.ErrNotExist) {
			continue
		}
		var f listFile
		if err == nil {
			err = json.Unmarshal(b, &f)
		}
		if err == nil {
			err = s.check(f)
		}
		if err == nil {
			err = os.WriteFile(filepath.Join(work, name+".json"), b, 0o600)
		}
		if err != nil {
			return nil, fmt.Errorf("%s: unreadable: %w", name, err)
		}
		before[name] = f.Items
	}
	if len(before) == 0 {
		return nil, errors.New("neither favorites.json nor recents.json is in that folder")
	}
	if u := s.Snapshot().Unreadable; len(u) != 0 {
		return nil, fmt.Errorf("could not convert %v", u)
	}
	again := (&Store{Dir: work, Allow: staging.VendorAllow}).Snapshot() // what is on disk now
	for _, l := range []struct {
		name  string
		after []Entry
	}{{"favorites", again.Favorites}, {"recents", again.Recents}} {
		old, ok := before[l.name]
		if !ok {
			lines = append(lines, l.name+": not there")
			continue
		}
		count := map[provider.ID]int{}
		same := len(old) == len(l.after)
		for i := 0; same && i < len(old); i++ {
			a, b := old[i], l.after[i]
			count[b.Gif.Provider]++
			same = key(a.Gif) == key(b.Gif) && a.At == b.At
			if same && !idOnly(a.Gif.Provider) {
				x, _ := json.Marshal(a.Gif)
				y, _ := json.Marshal(b.Gif)
				same = string(x) == string(y)
			}
		}
		if !same {
			return nil, fmt.Errorf("%s: %d before, %d after, NOT the same entries", l.name, len(old), len(l.after))
		}
		lines = append(lines, fmt.Sprintf("%s: %d before, %d after (giphy %d, clips %d, klipy %d, finergifs %d), same order",
			l.name, len(old), len(l.after), count[provider.GIPHY], count[provider.Clips], count[provider.Klipy], count[provider.FinerGifs]))
	}
	return lines, nil
}

// The user's check before the real library is converted: see dryRun. Run it on a copy.
//
//	GIFSMITH_LIBRARY_COPY=~/gifsmith-library-backup go test ./internal/library -run TestLibraryCopyDryRun -count=1 -v
func TestLibraryCopyDryRun(t *testing.T) {
	from := os.Getenv("GIFSMITH_LIBRARY_COPY")
	if from == "" {
		t.Skip("set GIFSMITH_LIBRARY_COPY to a folder holding a copy of the library")
	}
	lines, err := dryRun(from, t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	for _, l := range lines {
		t.Log(l)
	}
}

// vendorFile is a version 1 list whose addresses the real allowlist accepts.
func vendorFile(t *testing.T, es []oldEntry) []byte {
	t.Helper()
	hosts := map[string]string{"giphy": "media.giphy.com", "clips": "media.giphy.com", "klipy": "static.klipy.com", "finergifs": "media.thefinergifs.club"}
	es = slices.Clone(es)
	for i := range es {
		g := &es[i].Gif
		for _, f := range []*string{&g.PreviewURL, &g.DownloadURL, &g.PageURL, &g.MediumURL, &g.GifURL} {
			*f = strings.Replace(*f, host, hosts[g.Provider], 1)
		}
	}
	return oldFile(t, es)
}

// IN-04: a folder with neither list must not pass for a checked library.
func TestLibraryCopyEmptyFolder(t *testing.T) {
	if lines, err := dryRun(t.TempDir(), t.TempDir()); err == nil {
		t.Errorf("an empty folder passed: %q", lines)
	}
}

func TestLibraryCopyOnMadeFolder(t *testing.T) {
	from := t.TempDir()
	put(t, from, "favorites.json", vendorFile(t, oldList("fav", 41)))
	before := state(t, from)
	stamp, err := os.Stat(filepath.Join(from, "favorites.json"))
	if err != nil {
		t.Fatal(err)
	}
	lines, err := dryRun(from, t.TempDir())
	want := []string{"favorites: 41 before, 41 after (giphy 11, clips 10, klipy 10, finergifs 10), same order", "recents: not there"}
	if err != nil || !slices.Equal(lines, want) {
		t.Fatalf("lines %q, %v; want %q", lines, err, want)
	}
	if fi, err := os.Stat(filepath.Join(from, "favorites.json")); err != nil || !fi.ModTime().Equal(stamp.ModTime()) || !reflect.DeepEqual(state(t, from), before) {
		t.Errorf("the dry run wrote into the folder it was given: %v", names(t, from))
	}

	// An entry that would make the list unreadable: the reason, and nothing about the entry.
	es := oldList("secret", 4)
	es[3] = es[0]
	put(t, from, "recents.json", vendorFile(t, es))
	_, err = dryRun(from, t.TempDir())
	if err == nil || !strings.Contains(err.Error(), "recents: unreadable: duplicate item") || strings.Contains(err.Error(), "secret") {
		t.Errorf("duplicate entry: %v", err)
	}

	// A made-up folder of that name, never the real one.
	live := filepath.Join(t.TempDir(), "Application Support", "copy")
	if err := os.MkdirAll(live, 0o700); err != nil {
		t.Fatal(err)
	}
	link := filepath.Join(t.TempDir(), "link")
	if err := os.Symlink(live, link); err != nil {
		t.Fatal(err)
	}
	for _, p := range []string{live, link, "relative/folder"} {
		if lines, err := dryRun(p, t.TempDir()); err == nil {
			t.Errorf("dryRun(%s) = %q, want it refused", p, lines)
		}
	}
}
