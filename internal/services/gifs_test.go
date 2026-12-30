package services

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"reflect"
	"slices"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"gifsmith/internal/provider"
	"gifsmith/internal/provider/fakeapi"
	"gifsmith/internal/search"
)

// storedKey is a fixture with key already stored, as at a launch: nothing fetched, no probe.
func storedKey(t *testing.T, base, key string) settingsFixture {
	t.Helper()
	f := newSettings(t, base)
	if err := f.store.Set("giphy", key); err != nil {
		t.Fatal(err)
	}
	f.svc.Keys.Load()
	return f
}

func foundByID(t *testing.T, got search.Found) map[string]provider.Gif {
	t.Helper()
	if got.Items == nil || got.Unchecked == nil {
		t.Fatalf("Found has a nil list: %#v", got)
	}
	out := map[string]provider.Gif{}
	for _, g := range got.Items {
		out[g.ID] = g
	}
	return out
}

// Tracer: one saved ID becomes the same complete GIF a search returns, and no Clips probe starts.
func TestDetailsReturnsTheSearchedGif(t *testing.T) {
	f := storedKey(t, "", "uat-key-123")
	ctx := context.Background()
	got, err := f.gifs.Details(ctx, "giphy", []string{"giphy-1"})
	if err != nil {
		t.Fatal(err)
	}
	if f.hits.Load() != 1 || f.probes.Load() != 0 || f.clips.State() != search.ClipsUnknown {
		t.Errorf("Details: %d requests, %d probes, clips %s; want 1, 0, unknown", f.hits.Load(), f.probes.Load(), f.clips.State())
	}
	page, err := f.gifs.Search(ctx, "giphy", "cats", "")
	if err != nil {
		t.Fatal(err)
	}
	if g := foundByID(t, got)["giphy-1"]; len(got.Items) != 1 || !reflect.DeepEqual(g, page.Items[0]) || len(got.Unchecked) != 0 {
		t.Errorf("Details = %+v\nwant %+v", got, page.Items[0])
	}
}

func TestDetailsRefusesWithoutARequest(t *testing.T) {
	f := storedKey(t, "", "uat-key-123")
	ctx := context.Background()
	for _, tc := range []struct {
		p   string
		ids []string
	}{
		{"giphy", nil},
		{"giphy", []string{}},
		{"giphy", make101()},
		{"giphy", []string{"giphy-1", ""}},
		{"giphy", []string{strings.Repeat("a", provider.MaxIDBytes+1)}},
		{"klipy", []string{"klipy-1"}},
		{"finergifs", []string{"office-1"}},
		{"bogus", []string{"a"}},
	} {
		if _, err := f.gifs.Details(ctx, tc.p, tc.ids); err == nil {
			t.Errorf("Details(%s, %d ids) succeeded", tc.p, len(tc.ids))
		}
	}
	if n := f.hits.Load(); n != 0 {
		t.Errorf("refused calls made %d requests", n)
	}
	got, err := f.gifs.Details(ctx, "giphy", make101()[:100])
	if err != nil || len(got.Items) != 100 || f.hits.Load() != 1 {
		t.Errorf("100 IDs: %d items, %d requests, %v; want 100 and 1", len(got.Items), f.hits.Load(), err)
	}
	got, err = f.gifs.Details(ctx, "giphy", []string{"giphy-1,giphy-2"})
	if err != nil || len(got.Items)+len(got.Unchecked) != 0 || f.hits.Load() != 1 {
		t.Errorf("an ID with a comma: %+v, %d requests, %v; want not sent", got, f.hits.Load()-1, err)
	}
}

func make101() []string {
	ids := make([]string, 101)
	for i := range ids {
		ids[i] = "giphy-" + strconv.Itoa(i+1)
	}
	return ids
}

// GPHY-04: every way GIPHY might report a missing ID leaves the others whole.
func TestDetailsMissingIDs(t *testing.T) {
	f := storedKey(t, "", "uat-key-123")
	ctx := context.Background()
	got, err := f.gifs.Details(ctx, "giphy", []string{"giphy-3", "gone-1", "null-1", "giphy-4"})
	if err != nil || len(foundByID(t, got)) != 2 || len(got.Unchecked) != 0 || f.hits.Load() != 1 {
		t.Errorf("gone and null: %+v, %d requests, %v", got, f.hits.Load(), err)
	}
	before := f.hits.Load()
	got, err = f.gifs.Details(ctx, "giphy", append(make101()[:99], "notfound-1"))
	if n := f.hits.Load() - before; err != nil || len(foundByID(t, got)) != 99 || len(got.Unchecked) != 0 || n > 16 {
		t.Errorf("a 404 batch: %d items, unchecked %v, %d requests, %v; want 99, none, at most 16", len(got.Items), got.Unchecked, n, err)
	}
	got, err = f.gifs.Details(ctx, "giphy", []string{"notfound-1"})
	if err != nil || len(got.Items)+len(got.Unchecked) != 0 {
		t.Errorf("a 404 ID alone: %+v, %v", got, err)
	}
}

// An item GIPHY returned that Gifsmith cannot use was not removed: it comes back unchecked.
func TestDetailsUnusableItems(t *testing.T) {
	const whole = `"images":{"fixed_width":{"url":"https://m/p.gif"},"original":{"url":"https://m/o.gif"}}`
	const mp4 = `"video":{"assets":{"720p":{"url":"https://m/v.mp4"}}}`
	for p, items := range map[string]string{
		"giphy": `{"id":"ok",` + whole + `},{"id":"nopreview","images":{"original":{"url":"https://m/o.gif"}}},` +
			`{"id":"nofile","images":{"fixed_width":{"url":"https://m/p.gif"}}},{"id":"oddshape","images":[]}`,
		"clips": `{"id":"ok",` + whole + `,` + mp4 + `},{"id":"nopreview",` + mp4 + `},` +
			`{"id":"nofile",` + whole + `},{"id":"oddshape",` + whole + `,"video":[]}`,
	} {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			_, _ = io.WriteString(w, `{"data":[`+items+`,null],"meta":{"status":200,"response_id":"r"}}`)
		}))
		t.Cleanup(srv.Close)
		f := storedKey(t, srv.URL, "uat-key-123")
		got, err := f.gifs.Details(context.Background(), p, []string{"ok", "nopreview", "nofile", "oddshape", "gone"})
		slices.Sort(got.Unchecked)
		if err != nil || len(foundByID(t, got)) != 1 || !slices.Equal(got.Unchecked, []string{"nofile", "nopreview", "oddshape"}) {
			t.Errorf("%s: %+v, %v; want ok found, three unchecked, gone in neither", p, got, err)
		}
	}
}

func TestDetailsErrors(t *testing.T) {
	for id, want := range map[string]struct {
		kind   provider.Kind
		status int
	}{
		"synthetic-1": {provider.HTTP, 200},
		"blank-1":     {provider.HTTP, 200},
		"boom-1":      {provider.HTTP, 500},
		"ratelimit-1": {provider.RateLimited, 0},
	} {
		f := storedKey(t, "", "uat-key-123")
		got, err := f.gifs.Details(context.Background(), "giphy", []string{id, "giphy-1"})
		wantProviderErr(t, err, want.kind, provider.GIPHY, want.status)
		if len(got.Items) != 0 {
			t.Errorf("%s: %d items alongside an error", id, len(got.Items))
		}
		if blocked := f.svc.Svc.BlockedErr(provider.Clips) != nil; blocked != (id == "ratelimit-1") {
			t.Errorf("%s: shared budget blocked = %v", id, blocked)
		}
	}
	f := storedKey(t, "", "uat-key-123")
	_, err := f.gifs.Details(context.Background(), "giphy", []string{"flaky-1"})
	wantProviderErr(t, err, provider.HTTP, provider.GIPHY, 500)
	if got, err := f.gifs.Details(context.Background(), "giphy", []string{"flaky-1"}); err != nil || len(foundByID(t, got)) != 1 {
		t.Errorf("flaky, second time: %+v, %v", got, err)
	}
	cctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := f.gifs.Details(cctx, "giphy", []string{"giphy-1"}); !errors.Is(err, context.Canceled) {
		t.Errorf("cancelled: %v, want context.Canceled", err)
	}
}

// The fixture refuses a rating on a lookup, so a client that sends one cannot pass UAT.
func TestFixtureRefusesRatingOnLookup(t *testing.T) {
	srv := httptest.NewServer(fakeapi.Handler(fakeapi.Options{}))
	t.Cleanup(srv.Close)
	for _, path := range []string{"/giphy/v1/gifs", "/giphy/v1/content"} {
		resp, err := http.Get(srv.URL + path + "?api_key=uat-key-123&ids=giphy-1&limit=1&rating=pg-13")
		if err != nil {
			t.Fatal(err)
		}
		body, _ := io.ReadAll(resp.Body)
		_ = resp.Body.Close()
		if resp.StatusCode != 500 || !strings.Contains(string(body), "rating") {
			t.Errorf("%s with a rating: %d %q, want 500 naming rating", path, resp.StatusCode, body)
		}
	}
}

// A lookup marks a rejected GIPHY key as search does.
func TestDetailsRejectedKey(t *testing.T) {
	f := storedKey(t, "", "bad-key-123")
	_, err := f.gifs.Details(context.Background(), "giphy", []string{"giphy-1"})
	wantProviderErr(t, err, provider.KeyRejected, provider.GIPHY, 401)
	if !f.svc.Keys.Rejected(provider.GIPHY) {
		t.Error("a 401 lookup did not mark GIPHY rejected")
	}
}

// One dead Clip among saved ones: the others load, and the key is not called unapproved.
func TestDetailsOneDeadClip(t *testing.T) {
	f := storedKey(t, "", "uat-key-123")
	got, err := f.gifs.Details(context.Background(), "clips", []string{"notfound-1", "clip-2"})
	if err != nil || len(foundByID(t, got)) != 1 || len(got.Unchecked) != 0 {
		t.Errorf("Details = %+v, %v; want clip-2 found, notfound-1 in neither", got, err)
	}
}

// IN-03: a 401 for a key that was replaced while the request was out says nothing about the new one.
func TestReplacedKeyNotMarkedRejected(t *testing.T) {
	ctx := context.Background()
	for name, call := range map[string]func(settingsFixture) error{
		"search":   func(f settingsFixture) error { _, err := f.gifs.Search(ctx, "giphy", "cats", ""); return err },
		"trending": func(f settingsFixture) error { _, err := f.gifs.Trending(ctx, "giphy", ""); return err },
		"details":  func(f settingsFixture) error { _, err := f.gifs.Details(ctx, "giphy", []string{"a"}); return err },
	} {
		var f settingsFixture
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			if err := f.svc.Keys.Set(provider.GIPHY, "new-key-456"); err != nil {
				t.Error(err)
			}
			w.WriteHeader(http.StatusUnauthorized)
		}))
		t.Cleanup(srv.Close)
		f = storedKey(t, srv.URL, "old-key-123")
		wantProviderErr(t, call(f), provider.KeyRejected, provider.GIPHY, 401)
		if f.svc.Keys.Rejected(provider.GIPHY) {
			t.Errorf("%s: the old key's 401 marked the new key rejected", name)
		}
	}
}

// A refused Clips lookup is about Clips approval: the GIPHY key is not marked.
func TestDetailsClipsRefused(t *testing.T) {
	for _, tc := range []struct {
		name, key, id string
		denied        bool
		status        int
		requests      int32
	}{
		{"401", "bad-key-123", "clip-1", false, 401, 1},
		{"403", "uat-key-123", "clip-1", true, 403, 1},
		{"404", "uat-key-123", "notfound-1", false, 404, 3}, // the batch, then each ID
	} {
		t.Run(tc.name, func(t *testing.T) {
			var hits atomic.Int32
			h := fakeapi.Handler(fakeapi.Options{ClipsDenied: tc.denied})
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				hits.Add(1)
				h.ServeHTTP(w, r)
			}))
			t.Cleanup(srv.Close)
			f := storedKey(t, srv.URL, tc.key)
			_, err := f.gifs.Details(context.Background(), "clips", []string{tc.id, "notfound-2"})
			wantProviderErr(t, err, provider.ClipsDisabled, provider.Clips, tc.status)
			if f.svc.Keys.Rejected(provider.GIPHY) {
				t.Error("a refused Clips lookup marked the GIPHY key rejected")
			}
			if hits.Load() != tc.requests || f.probes.Load() != 0 {
				t.Errorf("%d requests, %d probes; want %d and 0", hits.Load(), f.probes.Load(), tc.requests)
			}
		})
	}
}

// clipsProbe replaces the Clips probe with one that answers *err; unknown waits until it ran.
func clipsProbe(f settingsFixture, err *error) {
	f.clips.Probe = func(context.Context) error { f.probes.Add(1); return *err }
}

func probed(t *testing.T, f settingsFixture, n int32) {
	t.Helper()
	deadline := time.Now().Add(3 * time.Second)
	for f.probes.Load() < n || f.clips.State() == search.ClipsChecking {
		if time.Now().After(deadline) {
			t.Fatalf("%d probes, clips %s", f.probes.Load(), f.clips.State())
		}
		time.Sleep(5 * time.Millisecond)
	}
}

// proven is Clips' private note that a GIFs call worked with this key.
func proven(c *search.Clips) bool { return reflect.ValueOf(c).Elem().FieldByName("proven").Bool() }

// 02 IN-10: two identical trending calls are two real requests now, and the probe still starts once.
func TestIdenticalTrendingCallsProbeOnce(t *testing.T) {
	f := storedKey(t, "", "uat-key-123")
	ctx := context.Background()
	for range 2 {
		if _, err := f.gifs.Trending(ctx, "giphy", ""); err != nil {
			t.Fatal(err)
		}
	}
	if s := waitClips(t, f.clips); s != search.ClipsEnabled || f.hits.Load() != 2 || f.probes.Load() != 1 {
		t.Errorf("clips %s, %d requests, %d probes; want enabled, 2, 1", s, f.hits.Load(), f.probes.Load())
	}
}

// 02 IN-10: wherever the GIPHY key is marked rejected, the proof goes with it.
func TestRejectedKeyIsNoLongerProven(t *testing.T) {
	for name, reject := range map[string]func(t *testing.T, f settingsFixture){
		"search": func(t *testing.T, f settingsFixture) {
			_, err := f.gifs.Search(context.Background(), "giphy", "revoked", "")
			wantProviderErr(t, err, provider.KeyRejected, provider.GIPHY, 401)
		},
		"lookup": func(t *testing.T, f settingsFixture) {
			_, err := f.gifs.Details(context.Background(), "giphy", []string{"revoked-1"})
			wantProviderErr(t, err, provider.KeyRejected, provider.GIPHY, 401)
		},
		"Test in Settings": func(t *testing.T, f settingsFixture) {
			if err := f.store.Set("giphy", "bad-key-123"); err != nil {
				t.Fatal(err)
			}
			f.svc.Keys.Load()
			wantProviderErr(t, f.svc.TestKey(context.Background(), "giphy"), provider.KeyRejected, provider.GIPHY, 401)
		},
	} {
		t.Run(name, func(t *testing.T) {
			f := storedKey(t, "", "uat-key-123")
			ctx := context.Background()
			var probeErr error = &provider.Error{Kind: provider.Timeout, Provider: provider.Clips}
			clipsProbe(f, &probeErr)
			if _, err := f.gifs.Trending(ctx, "giphy", ""); err != nil {
				t.Fatal(err)
			}
			probed(t, f, 1)
			reject(t, f)
			probeErr = &provider.Error{Kind: provider.KeyRejected, Provider: provider.Clips, Status: 401}
			st, err := f.gifs.CheckClips(ctx)
			if st != "unknown" || err == nil {
				t.Errorf("re-check after a rejected key: %q, %v; want unknown, not \"not approved\"", st, err)
			}
		})
	}
}

// A rejected Clips search uses the same key, so it takes the proof back too.
func TestRejectedClipsSearchIsNoLongerProven(t *testing.T) {
	f := storedKey(t, "", "uat-key-123")
	ctx := context.Background()
	if _, err := f.gifs.Trending(ctx, "giphy", ""); err != nil {
		t.Fatal(err)
	}
	if s := waitClips(t, f.clips); s != search.ClipsEnabled || !proven(f.clips) {
		t.Fatalf("clips %s, proven %v", s, proven(f.clips))
	}
	_, err := f.gifs.Search(ctx, "clips", "revoked", "")
	wantProviderErr(t, err, provider.KeyRejected, provider.Clips, 401)
	if proven(f.clips) {
		t.Error("the key still counts as proven")
	}
}

// 02 IN-08: the webview is told when the one re-check is used up, in every row.
func TestProvidersClipsSpent(t *testing.T) {
	f := storedKey(t, "", "uat-key-123")
	ctx := context.Background()
	var probeErr error = &provider.Error{Kind: provider.Timeout, Provider: provider.Clips}
	clipsProbe(f, &probeErr)
	spent := func(want bool, when string) {
		t.Helper()
		for _, p := range f.gifs.Providers(ctx) {
			if p.ClipsSpent != want {
				t.Errorf("%s: %s clipsSpent = %v, want %v", when, p.ID, p.ClipsSpent, want)
			}
		}
	}
	if _, err := f.gifs.Trending(ctx, "giphy", ""); err != nil {
		t.Fatal(err)
	}
	probed(t, f, 1)
	spent(false, "after the probe")
	if st, err := f.gifs.CheckClips(ctx); st != "unknown" || err == nil {
		t.Fatalf("re-check: %q, %v", st, err)
	}
	spent(true, "after the re-check")
}
