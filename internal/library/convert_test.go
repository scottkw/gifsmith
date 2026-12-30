package library

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"

	"gifsmith/internal/provider"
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
