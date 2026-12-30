package services

import (
	"bytes"
	"context"
	"errors"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"sync/atomic"
	"testing"

	"gifsmith/internal/platform"
	"gifsmith/internal/provider"
	"gifsmith/internal/staging"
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

// transport answers a drag's downloads in the test's place.
type transport func(*http.Request) (*http.Response, error)

func (f transport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

// holdDrags keeps every download of a dragged file back until the gate is released; n counts them.
func holdDrags(t *testing.T, s *ActionService) (g *gate, n *atomic.Int32) {
	g, n = newGate(t), new(atomic.Int32)
	s.DragStaging.HTTP = &http.Client{Transport: transport(func(r *http.Request) (*http.Response, error) {
		n.Add(1)
		g.reached <- struct{}{}
		<-g.open
		return http.DefaultTransport.RoundTrip(r)
	})}
	return g, n
}

type dragged struct {
	end string
	err error
}

func drag(s *ActionService, g provider.Gif) <-chan dragged {
	ch := make(chan dragged, 1)
	go func() {
		end, err := s.Drag(context.Background(), g)
		ch <- dragged{end, err}
	}()
	return ch
}

// queuedInKeep reports a drag that waits for another drag's download of the same GIF.
func queuedInKeep() bool {
	buf := make([]byte, 1<<20)
	for _, g := range strings.Split(string(buf[:runtime.Stack(buf, true)]), "\n\n") {
		if strings.Contains(g, "[sync.Mutex.Lock") && strings.Contains(g, "staging.(*Store).Keep(") {
			return true
		}
	}
	return false
}

func TestDragAgainWhileDownloading(t *testing.T) {
	f := &platform.Fake{}
	s, fx := newService(t, f)
	rec := &recentsRecorder{}
	s.Recents = rec
	held, requests := holdDrags(t, s)
	first := drag(s, fx.gif)
	await(t, held.reached, "the download")
	f.EndPress() // let go, and the next press
	second := drag(s, fx.gif)
	until(t, func() bool { return requests.Load() == 2 || queuedInKeep() }, "the second drag to wait for the download")
	held.release()
	if d := result(t, first, "the first drag"); d != (dragged{end: platform.DragReleased}) {
		t.Errorf("the first drag = %+v, want released", d)
	}
	if d := result(t, second, "the second drag"); d != (dragged{end: platform.DragDropped}) {
		t.Errorf("the second drag = %+v, want dropped", d)
	}
	if n := requests.Load(); n != 1 {
		t.Errorf("%d requests, want 1", n)
	}
	if len(f.Calls) != 1 || !strings.HasPrefix(f.Calls[0], "StartDrag:") {
		t.Errorf("calls = %q, want one StartDrag", f.Calls)
	}
	if !slices.Equal(rec.keys, []string{"finergifs:office-1"}) {
		t.Errorf("recorded %q, want the GIF once", rec.keys)
	}
}

func TestDragLetGoCostsNothing(t *testing.T) {
	f := &platform.Fake{ButtonUp: true}
	s, fx := newService(t, f)
	rec := &recentsRecorder{}
	s.Recents = rec
	if end, err := s.Drag(context.Background(), fx.gif); end != platform.DragReleased || err != nil {
		t.Errorf("Drag with the button up = %q, %v; want released", end, err)
	}
	if fx.hits.Load() != 1 || len(f.Calls) != 0 || len(rec.keys) != 0 {
		t.Errorf("%d requests, calls %q, recorded %q; want the download only", fx.hits.Load(), f.Calls, rec.keys)
	}
	f.ButtonUp = false
	if end, err := s.Drag(context.Background(), fx.gif); end != platform.DragDropped || err != nil {
		t.Errorf("the next Drag = %q, %v", end, err)
	}
	if fx.hits.Load() != 1 {
		t.Errorf("the next drag made a request: %d in all", fx.hits.Load())
	}
}

func TestDragReleasedWhileACopyRuns(t *testing.T) {
	f := &platform.Fake{}
	s, fx := newService(t, f)
	held, _ := holdDrags(t, s)
	answer := drag(s, fx.gif)
	await(t, held.reached, "the download")
	done := occupy(s)
	defer done()
	f.EndPress()
	held.release()
	if d := result(t, answer, "the drag"); d != (dragged{end: platform.DragReleased}) {
		t.Errorf("Drag = %+v, want released and not busy", d)
	}
	if len(f.Calls) != 0 {
		t.Errorf("calls = %q", f.Calls)
	}
}

func TestDragHeldWhileACopyRunsIsBusy(t *testing.T) {
	f := &platform.Fake{}
	s, fx := newService(t, f)
	rec := &recentsRecorder{}
	s.Recents = rec
	done := occupy(s)
	defer done()
	if end, err := s.Drag(context.Background(), fx.gif); !errors.Is(err, ErrBusy) || end != "" {
		t.Errorf("Drag = %q, %v; want busy", end, err)
	}
	if len(f.Calls) != 0 || len(rec.keys) != 0 {
		t.Errorf("calls %q, recorded %q", f.Calls, rec.keys)
	}
}

// draggedPath is the file of the last drag.
func draggedPath(t *testing.T, f *platform.Fake, s *ActionService, g provider.Gif) string {
	t.Helper()
	if end, err := s.Drag(context.Background(), g); end != platform.DragDropped || err != nil {
		t.Fatalf("Drag = %q, %v", end, err)
	}
	return strings.TrimPrefix(f.Calls[len(f.Calls)-1], "StartDrag:")
}

func TestDragAndClipboardKeepTheirFiles(t *testing.T) {
	ctx := context.Background()
	for _, klipy := range []bool{false, true} {
		f := &platform.Fake{}
		s, fx, k := klipyService(t, f)
		g := fx.gif
		if klipy {
			g = k
			g.SourceURL = "https://klipy.example.test/gifs/x" // what Copy link copies
		}
		other := squareOf(g, "wide-1")
		first := draggedPath(t, f, s, g)
		for name, copyIt := range map[string]func() (Result, error){
			"Copy":       func() (Result, error) { return s.Copy(ctx, other) },
			"CopyText":   func() (Result, error) { return s.CopyText(ctx, g, "link") },
			"CopySquare": func() (Result, error) { return s.CopySquare(ctx, other) },
		} {
			if _, err := copyIt(); err != nil {
				t.Fatalf("%s %s: %v", g.Provider, name, err)
			}
			if !exists(first) {
				t.Errorf("%s: %s removed the dragged file", g.Provider, name)
			}
		}
		if _, err := s.Copy(ctx, g); err != nil {
			t.Fatal(err)
		}
		onClipboard := stagedPath(t, f)
		second := draggedPath(t, f, s, other)
		if !exists(onClipboard) {
			t.Errorf("%s: a drag removed the clipboard's file", g.Provider)
		}
		if first == second || !exists(first) || !exists(second) {
			t.Errorf("%s: two dragged GIFs do not both stay: %v, %v", g.Provider, exists(first), exists(second))
		}
	}
}

func TestDragHideFileNamesSwitchedOn(t *testing.T) {
	f := &platform.Fake{}
	s, fx := newService(t, f)
	hide := false
	s.HideFilenames = func() bool { return hide }
	named := draggedPath(t, f, s, fx.gif)
	hide = true
	hidden := draggedPath(t, f, s, fx.gif)
	if got := filepath.Base(hidden); got != "gifsmith-office-1.gif" {
		t.Errorf("second file = %q, want the hidden name", got)
	}
	if !exists(named) || filepath.Base(named) == filepath.Base(hidden) {
		t.Errorf("first file %q is gone or has the second's name", filepath.Base(named))
	}
}

func TestDragFailingMediaKinds(t *testing.T) {
	huge := transport(func(*http.Request) (*http.Response, error) {
		body := io.MultiReader(strings.NewReader("GIF89a"), io.LimitReader(zeros{}, 50<<20))
		return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(body)}, nil
	})
	for name, tc := range map[string]struct {
		want string
		set  func(t *testing.T, s *ActionService, g *provider.Gif)
	}{
		"the drag folder cannot be written": {"download_failed", func(t *testing.T, s *ActionService, _ *provider.Gif) {
			file := filepath.Join(t.TempDir(), "file")
			if err := os.WriteFile(file, nil, 0o600); err != nil {
				t.Fatal(err)
			}
			s.DragStaging = &staging.Store{Dir: file, HTTP: s.DragStaging.HTTP, Allow: s.DragStaging.Allow}
		}},
		"not a GIF": {"not_media", func(_ *testing.T, _ *ActionService, g *provider.Gif) {
			g.DownloadURL = strings.Replace(g.DownloadURL, "office-1", "html-1", 1)
		}},
		"too large": {"too_large", func(_ *testing.T, s *ActionService, _ *provider.Gif) {
			s.DragStaging.HTTP = &http.Client{Transport: huge}
		}},
		"address outside the allowlist": {"not_allowed", func(_ *testing.T, _ *ActionService, g *provider.Gif) {
			g.DownloadURL = "https://evil.example.test/a.gif"
		}},
		"no address": {"not_allowed", func(_ *testing.T, _ *ActionService, g *provider.Gif) { g.DownloadURL = "" }},
	} {
		f := &platform.Fake{}
		s, fx := newService(t, f)
		g := fx.gif
		tc.set(t, s, &g)
		if end, err := s.Drag(context.Background(), g); actionKind(err) != tc.want || end != "" {
			t.Errorf("%s: Drag = %q, %v; want kind %s", name, end, err, tc.want)
		}
		if len(f.Calls) != 0 {
			t.Errorf("%s: calls = %q", name, f.Calls)
		}
	}
}

func TestDragLogsNoContent(t *testing.T) {
	var buf bytes.Buffer
	old := log.Writer()
	log.SetOutput(&buf)
	t.Cleanup(func() { log.SetOutput(old) })

	f := &platform.Fake{}
	s, fx := newService(t, f)
	g := fx.gif
	g.ID, g.Title, g.Query = "secret-77", "Secret title", "secret search"
	g.DownloadURL = strings.Replace(g.DownloadURL, "office-1", "secret-77", 1)
	bad := g
	bad.DownloadURL = strings.Replace(g.DownloadURL, "secret-77", "broken-77", 1)
	bad.ID = "broken-77"
	ctx := context.Background()
	_, _ = s.Drag(ctx, g) // dropped
	_, _ = s.Drag(ctx, bad)
	f.DragErr = errors.New("no session")
	_, _ = s.Drag(ctx, g)
	f.DragErr, f.ButtonUp = nil, true
	_, _ = s.Drag(ctx, g)

	got := buf.String()
	for _, want := range []string{"drag finergifs: dropped", "drag finergifs: the GIF download failed", "drag finergifs: no session", "drag finergifs: released"} {
		if !strings.Contains(got, want) {
			t.Errorf("log misses %q:\n%s", want, got)
		}
	}
	for _, secret := range []string{"Secret", "secret", "-77", "127.0.0.1", "http://", s.DragStaging.Dir} {
		if strings.Contains(got, secret) {
			t.Errorf("log contains %q:\n%s", secret, got)
		}
	}
}

// The turn a drag holds keeps a failed menu bar copy, which shows the panel, waiting.
func TestDragHoldsTheTurn(t *testing.T) {
	ctx := context.Background()
	r := newMenuRig(t)
	bad := r.item(provider.FinerGifs, "broken-1", "Broken pick")
	if err := r.lib.Touch(bad); err != nil {
		t.Fatal(err)
	}
	running := newGate(t)
	r.s.DragStaging = &staging.Store{Dir: t.TempDir(), HTTP: r.s.Staging.HTTP, Allow: r.s.Staging.Allow}
	r.s.StartDrag = func(string, int) (string, error) {
		running.reached <- struct{}{}
		<-running.open
		return platform.DragDropped, nil
	}
	answer := drag(r.s, r.item(provider.FinerGifs, "dl-1", "Drag pick"))
	await(t, running.reached, "the drag")

	click := r.click("finergifs:broken-1")
	r.waiting()
	if _, err := r.s.Copy(ctx, r.item(provider.FinerGifs, "dl-2", "Copy pick")); !errors.Is(err, ErrBusy) {
		t.Errorf("Copy during a drag: %v, want busy", err)
	}
	r.mu.Lock()
	shown := slices.Clone(r.shown)
	r.mu.Unlock()
	if len(shown) != 0 {
		t.Errorf("the panel was shown on %q during the drag", shown)
	}
	running.release()
	if d := result(t, answer, "the drag"); d != (dragged{end: platform.DragDropped}) {
		t.Errorf("Drag = %+v", d)
	}
	await(t, click, "the click")
	if !slices.Equal(r.shown, []string{"recents"}) || len(r.fails) != 1 {
		t.Errorf("after the drag: shown %q, reports %+v", r.shown, r.fails)
	}
}
