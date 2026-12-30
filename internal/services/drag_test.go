package services

import (
	"context"
	"errors"
	"io"
	"net/http"
	"os"
	"slices"
	"strings"
	"testing"

	"gifsmith/internal/platform"
	"gifsmith/internal/provider"
)

// touched keeps what was recorded in Recents, query included.
type touched []provider.Gif

func (r *touched) Touch(g provider.Gif) error { *r = append(*r, g); return nil }

// dragGifs are a GIPHY, a Klipy and a Clips item on the fixture host, each with a search text.
func dragGifs(fx fixture) []provider.Gif {
	base, _, _ := strings.Cut(fx.gif.DownloadURL, "/media/")
	return []provider.Gif{
		{Provider: provider.GIPHY, ID: "giphy-1", Title: "GIPHY moment 1", Query: "cats", DownloadURL: base + "/media/giphy-1.gif"},
		{Provider: provider.Klipy, ID: "8041071659142945", Title: "Klipy moment 1", Query: "cats", DownloadURL: base + "/media/klipy-1-hd.gif"},
		{Provider: provider.Clips, ID: "clip-1", Title: "GIPHY clip 1", Query: "cats", IsClip: true, DownloadURL: base + "/media/clip-1.mp4"},
	}
}

func TestDragDropped(t *testing.T) {
	_, fx := newService(t, &platform.Fake{})
	for i := range dragGifs(fx) {
		f := &platform.Fake{}
		s, fx := newService(t, f)
		g := dragGifs(fx)[i]
		var rec touched
		s.Recents = &rec
		end, err := s.Drag(context.Background(), g)
		if err != nil || end != platform.DragDropped {
			t.Fatalf("%s: Drag = %q, %v", g.Provider, end, err)
		}
		// The one platform call: no CopyFile and no CopyText, so the clipboard is left alone.
		if len(f.Calls) != 1 || !strings.HasPrefix(f.Calls[0], "StartDrag:"+s.DragStaging.Dir) {
			t.Fatalf("%s: calls = %q", g.Provider, f.Calls)
		}
		resp, err := http.Get(g.DownloadURL)
		if err != nil {
			t.Fatal(err)
		}
		want, err := io.ReadAll(resp.Body)
		_ = resp.Body.Close()
		if err != nil {
			t.Fatal(err)
		}
		got, err := os.ReadFile(strings.TrimPrefix(f.Calls[0], "StartDrag:"))
		if err != nil || !slices.Equal(got, want) {
			t.Errorf("%s: dragged file has %d bytes, %v; want the %d of the download", g.Provider, len(got), err, len(want))
		}
		if len(rec) != 1 || rec[0].ID != g.ID || rec[0].Query != "cats" {
			t.Errorf("%s: recorded %+v, want the item with its query", g.Provider, rec)
		}
		if ents, _ := os.ReadDir(fx.dir); len(ents) != 0 {
			t.Errorf("%s: the clipboard's staging folder holds %d entries", g.Provider, len(ents))
		}
	}
}

func TestDragNotAcceptedRecordsNothing(t *testing.T) {
	for _, end := range []string{platform.DragCancelled, platform.DragReleased, platform.DragHidden, "error"} {
		f := &platform.Fake{DragEnd: end}
		if end == "error" {
			f.DragEnd, f.DragErr = "", errors.New("no session")
		}
		s, fx := newService(t, f)
		var rec touched
		s.Recents = &rec
		got, err := s.Drag(context.Background(), fx.gif)
		if end == "error" {
			if actionKind(err) != "drag_failed" || got != "" {
				t.Errorf("Drag = %q, %v; want kind drag_failed", got, err)
			}
		} else if err != nil || got != end {
			t.Errorf("Drag = %q, %v; want %q", got, err, end)
		}
		if len(rec) != 0 {
			t.Errorf("%s: recorded %+v", end, rec)
		}
	}
}

func TestServiceShutdownClearsDraggedFiles(t *testing.T) {
	s, fx := newService(t, &platform.Fake{})
	if _, err := s.Copy(context.Background(), fx.gif); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Drag(context.Background(), fx.gif); err != nil {
		t.Fatal(err)
	}
	dirs := []string{fx.dir, s.DragStaging.Dir}
	for _, dir := range dirs {
		if ents, _ := os.ReadDir(dir); len(ents) != 1 {
			t.Fatalf("%s holds %d entries before quit, want 1", dir, len(ents))
		}
	}
	if err := s.ServiceShutdown(); err != nil {
		t.Fatal(err)
	}
	for _, dir := range dirs {
		if ents, _ := os.ReadDir(dir); len(ents) != 0 {
			t.Errorf("%s holds %d entries after quit", dir, len(ents))
		}
	}
}
