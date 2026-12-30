package services

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"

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

// A refused Clips lookup is about Clips approval: the GIPHY key is not marked, and nothing is split.
func TestDetailsClipsRefused(t *testing.T) {
	for _, tc := range []struct {
		name, key, id string
		denied        bool
		status        int
	}{
		{"401", "bad-key-123", "clip-1", false, 401},
		{"403", "uat-key-123", "clip-1", true, 403},
		{"404", "uat-key-123", "notfound-1", false, 404},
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
			_, err := f.gifs.Details(context.Background(), "clips", []string{tc.id, "clip-2"})
			wantProviderErr(t, err, provider.ClipsDisabled, provider.Clips, tc.status)
			if f.svc.Keys.Rejected(provider.GIPHY) {
				t.Error("a refused Clips lookup marked the GIPHY key rejected")
			}
			if hits.Load() != 1 || f.probes.Load() != 0 {
				t.Errorf("%d requests, %d probes; want 1 and 0", hits.Load(), f.probes.Load())
			}
		})
	}
}
