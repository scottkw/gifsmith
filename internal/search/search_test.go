package search

import (
	"context"
	"errors"
	"slices"
	"sync"
	"testing"
	"time"

	"gifsmith/internal/provider"
)

// fakeProv counts calls and answers with a fixed page or error.
type fakeProv struct {
	mu    sync.Mutex
	calls int
	page  provider.Page
	err   error
}

func (f *fakeProv) answer() (provider.Page, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls++
	return f.page, f.err
}

func (f *fakeProv) Search(context.Context, string, string) (provider.Page, error) { return f.answer() }
func (f *fakeProv) Trending(context.Context, string) (provider.Page, error)       { return f.answer() }

func (f *fakeProv) n() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.calls
}

type clock struct{ t time.Time }

func (c *clock) now() time.Time          { return c.t }
func (c *clock) advance(d time.Duration) { c.t = c.t.Add(d) }

func page(ids ...string) provider.Page {
	pg := provider.Page{Items: []provider.Gif{}, Next: "n"}
	for _, id := range ids {
		pg.Items = append(pg.Items, provider.Gif{ID: id})
	}
	return pg
}

func ids(pg provider.Page) []string {
	out := []string{}
	for _, g := range pg.Items {
		out = append(out, g.ID)
	}
	return out
}

func setup(p provider.ID) (*Service, *fakeProv, *clock) {
	f := &fakeProv{page: page("a", "b")}
	c := &clock{t: time.Date(2026, 10, 17, 12, 0, 0, 0, time.UTC)}
	return New(map[provider.ID]provider.Provider{p: f}, c.now), f, c
}

var ctx = context.Background()

func TestTrendingTTL(t *testing.T) {
	s, f, c := setup(provider.Klipy)
	for range 2 {
		if _, err := s.Trending(ctx, provider.Klipy, ""); err != nil {
			t.Fatal(err)
		}
	}
	if f.n() != 1 {
		t.Fatalf("calls inside TTL = %d, want 1", f.n())
	}
	c.advance(TrendingTTL + time.Second)
	_, _ = s.Trending(ctx, provider.Klipy, "")
	if f.n() != 2 {
		t.Fatalf("calls after TTL = %d, want 2", f.n())
	}
}

func TestSearchTTL(t *testing.T) {
	s, f, c := setup(provider.Klipy)
	_, _ = s.Search(ctx, provider.Klipy, "dwight", "")
	c.advance(4 * time.Minute)
	_, _ = s.Search(ctx, provider.Klipy, " dwight ", "") // trimmed query shares the entry
	if f.n() != 1 {
		t.Fatalf("calls inside TTL = %d, want 1", f.n())
	}
	c.advance(time.Minute + time.Second)
	_, _ = s.Search(ctx, provider.Klipy, "dwight", "")
	if f.n() != 2 {
		t.Fatalf("calls after TTL = %d, want 2", f.n())
	}
}

func TestSeparateKeys(t *testing.T) {
	f := &fakeProv{page: page("a")}
	k := &fakeProv{page: page("a")}
	s := New(map[provider.ID]provider.Provider{provider.FinerGifs: f, provider.Klipy: k}, nil)
	_, _ = s.Search(ctx, provider.FinerGifs, "dwight", "")
	_, _ = s.Search(ctx, provider.FinerGifs, "jim", "")
	_, _ = s.Search(ctx, provider.FinerGifs, "dwight", "24")
	_, _ = s.Trending(ctx, provider.FinerGifs, "")
	_, _ = s.Search(ctx, provider.Klipy, "dwight", "")
	if f.n() != 4 || k.n() != 1 {
		t.Fatalf("finergifs calls %d (want 4), klipy calls %d (want 1)", f.n(), k.n())
	}
}

func rateLimited(t *testing.T, err error) *provider.Error {
	t.Helper()
	var pe *provider.Error
	if !errors.As(err, &pe) || pe.Kind != provider.RateLimited {
		t.Fatalf("err = %v, want rate_limited", err)
	}
	return pe
}

func TestBlockKnownRetry(t *testing.T) {
	s, f, c := setup(provider.GIPHY)
	f.err = &provider.Error{Kind: provider.RateLimited, Provider: provider.GIPHY, RetryAfterSec: 120}
	_, err := s.Search(ctx, provider.GIPHY, "dwight", "")
	if pe := rateLimited(t, err); pe.RetryAfterSec != 120 {
		t.Fatalf("first RetryAfterSec = %d, want 120", pe.RetryAfterSec)
	}
	f.err = nil
	c.advance(30 * time.Second)
	_, err = s.Trending(ctx, provider.GIPHY, "") // any request to the provider is blocked
	if pe := rateLimited(t, err); pe.RetryAfterSec != 90 || pe.Provider != provider.GIPHY {
		t.Fatalf("blocked err = %+v, want giphy RetryAfterSec 90", pe)
	}
	if f.n() != 1 {
		t.Fatalf("calls while blocked = %d, want 1", f.n())
	}
	c.advance(91 * time.Second) // +121 s
	if _, err := s.Search(ctx, provider.GIPHY, "dwight", ""); err != nil {
		t.Fatalf("after block: %v", err)
	}
	if f.n() != 2 {
		t.Fatalf("calls after block = %d, want 2", f.n())
	}
}

func TestBlockUnknownRetry(t *testing.T) {
	s, f, c := setup(provider.GIPHY)
	f.err = &provider.Error{Kind: provider.RateLimited, Provider: provider.GIPHY}
	_, _ = s.Search(ctx, provider.GIPHY, "dwight", "")
	f.err = nil
	c.advance(30 * time.Second)
	_, err := s.Search(ctx, provider.GIPHY, "dwight", "")
	if pe := rateLimited(t, err); pe.RetryAfterSec != 0 {
		t.Fatalf("unknown retry became %d", pe.RetryAfterSec)
	}
	if f.n() != 1 {
		t.Fatalf("calls while blocked = %d, want 1", f.n())
	}
	c.advance(31 * time.Second) // +61 s
	if _, err := s.Search(ctx, provider.GIPHY, "dwight", ""); err != nil {
		t.Fatalf("after MinBlock: %v", err)
	}
	if f.n() != 2 {
		t.Fatalf("calls after MinBlock = %d, want 2", f.n())
	}
}

func TestShortRetryAfterBlocksMinBlock(t *testing.T) {
	s, f, c := setup(provider.GIPHY)
	f.err = &provider.Error{Kind: provider.RateLimited, Provider: provider.GIPHY, RetryAfterSec: 5}
	_, _ = s.Search(ctx, provider.GIPHY, "dwight", "")
	c.advance(30 * time.Second)
	_, err := s.Search(ctx, provider.GIPHY, "dwight", "")
	if pe := rateLimited(t, err); pe.RetryAfterSec != 30 {
		t.Fatalf("RetryAfterSec = %d, want 30 (MinBlock floor)", pe.RetryAfterSec)
	}
	if f.n() != 1 {
		t.Fatalf("calls = %d, want 1", f.n())
	}
}

func TestNoCacheOnError(t *testing.T) {
	for _, kind := range []provider.Kind{provider.Network, provider.Timeout, provider.HTTP} {
		s, f, _ := setup(provider.FinerGifs)
		f.err = &provider.Error{Kind: kind, Provider: provider.FinerGifs, Status: 500}
		_, _ = s.Search(ctx, provider.FinerGifs, "dwight", "")
		f.err = nil
		if _, err := s.Search(ctx, provider.FinerGifs, "dwight", ""); err != nil {
			t.Fatalf("%s: second call blocked or cached the error: %v", kind, err)
		}
		if f.n() != 2 {
			t.Fatalf("%s: calls = %d, want 2", kind, f.n())
		}
	}
}

func TestCancelNotCachedNotBlocked(t *testing.T) {
	s, f, _ := setup(provider.Klipy)
	f.err = context.Canceled
	_, err := s.Search(ctx, provider.Klipy, "dwight", "")
	if !errors.Is(err, context.Canceled) {
		t.Fatalf("err = %v, want context.Canceled as is", err)
	}
	f.err = nil
	if _, err := s.Search(ctx, provider.Klipy, "dwight", ""); err != nil {
		t.Fatalf("after cancel: %v", err)
	}
	if f.n() != 2 {
		t.Fatalf("calls = %d, want 2", f.n())
	}
}

func TestDedupeNonKlipy(t *testing.T) {
	s, f, _ := setup(provider.FinerGifs)
	f.page = page("a", "b", "a", "c")
	pg, _ := s.Search(ctx, provider.FinerGifs, "dwight", "")
	if got := ids(pg); !slices.Equal(got, []string{"a", "b", "c"}) {
		t.Fatalf("finergifs ids = %v, want [a b c]", got)
	}
	if pg.Next != "n" {
		t.Fatalf("Next = %q, lost by dedupe", pg.Next)
	}
	if got := ids(f.page); !slices.Equal(got, []string{"a", "b", "a", "c"}) {
		t.Fatalf("dedupe mutated the provider's slice: %v", got)
	}
}

func TestNoDedupeKlipy(t *testing.T) {
	s, f, _ := setup(provider.Klipy)
	f.page = page("a", "b", "a", "c")
	pg, _ := s.Trending(ctx, provider.Klipy, "")
	if got := ids(pg); !slices.Equal(got, []string{"a", "b", "a", "c"}) {
		t.Fatalf("klipy ids = %v, want unchanged [a b a c]", got)
	}
}

func TestSeedInvalidate(t *testing.T) {
	s, f, _ := setup(provider.Klipy)
	s.Seed(provider.Klipy, "", page("seeded"))
	pg, err := s.Trending(ctx, provider.Klipy, "")
	if err != nil || !slices.Equal(ids(pg), []string{"seeded"}) || f.n() != 0 {
		t.Fatalf("seeded trending = %v, %v, calls %d; want [seeded], nil, 0", ids(pg), err, f.n())
	}
	f.err = &provider.Error{Kind: provider.RateLimited, Provider: provider.Klipy, RetryAfterSec: 600}
	_, _ = s.Search(ctx, provider.Klipy, "dwight", "")
	f.err = nil
	s.Invalidate(provider.Klipy)
	pg, err = s.Trending(ctx, provider.Klipy, "")
	if err != nil || !slices.Equal(ids(pg), []string{"a", "b"}) || f.n() != 2 {
		t.Fatalf("after Invalidate = %v, %v, calls %d; want [a b], nil, 2", ids(pg), err, f.n())
	}
}

// GPHY-01: the same GIPHY or Clips call is asked again, and nothing of the answer is kept.
func TestGiphyNeverCached(t *testing.T) {
	for _, p := range []provider.ID{provider.GIPHY, provider.Clips} {
		s, f, _ := setup(p)
		s.Seed(p, "", page("seeded"))
		for range 2 {
			if pg, err := s.Trending(ctx, p, ""); err != nil || !slices.Equal(ids(pg), []string{"a", "b"}) {
				t.Fatalf("%s trending = %v, %v; want the provider's [a b]", p, ids(pg), err)
			}
		}
		for range 2 {
			if _, err := s.Search(ctx, p, "dwight", ""); err != nil {
				t.Fatal(err)
			}
		}
		if f.n() != 4 || len(s.cache) != 0 {
			t.Errorf("%s: %d calls, %d cached pages; want 4 and 0", p, f.n(), len(s.cache))
		}
	}
}

func TestKlipyAndFinerStillCached(t *testing.T) {
	for _, p := range []provider.ID{provider.Klipy, provider.FinerGifs} {
		s, f, _ := setup(p)
		for range 2 {
			_, _ = s.Trending(ctx, p, "")
			_, _ = s.Search(ctx, p, "dwight", "")
		}
		s.Seed(p, "24", page("seeded"))
		pg, err := s.Trending(ctx, p, "24")
		if err != nil || !slices.Equal(ids(pg), []string{"seeded"}) || f.n() != 2 {
			t.Errorf("%s: %d calls, seeded page %v, %v; want 2 and [seeded]", p, f.n(), ids(pg), err)
		}
	}
}

func TestUnknownProvider(t *testing.T) {
	s, _, _ := setup(provider.GIPHY)
	if _, err := s.Search(ctx, provider.Klipy, "dwight", ""); err == nil {
		t.Fatal("want error for unconfigured provider")
	}
	if _, err := s.Trending(ctx, provider.ID("nope"), ""); err == nil {
		t.Fatal("want error for unknown provider")
	}
}

func TestConcurrent(t *testing.T) {
	f := &fakeProv{page: page("a", "a", "b")}
	s := New(map[provider.ID]provider.Provider{provider.Klipy: f}, nil)
	var wg sync.WaitGroup
	for i := range 20 {
		wg.Go(func() {
			q := []string{"x", "y", "z"}[i%3]
			_, _ = s.Search(ctx, provider.Klipy, q, "")
			_, _ = s.Trending(ctx, provider.Klipy, "")
			if i%7 == 0 {
				s.Invalidate(provider.Klipy)
			}
		})
	}
	wg.Wait()
}

// GIPHY GIFs and Clips share one key, so one 429 budget and one Invalidate (CR-01).
func TestClipsShareGiphyBudget(t *testing.T) {
	g, cl := &fakeProv{page: page("a")}, &fakeProv{page: page("c")}
	c := &clock{t: time.Date(2026, 10, 17, 12, 0, 0, 0, time.UTC)}
	s := New(map[provider.ID]provider.Provider{provider.GIPHY: g, provider.Clips: cl}, c.now)

	g.err = &provider.Error{Kind: provider.RateLimited, Provider: provider.GIPHY, RetryAfterSec: 120}
	_, _ = s.Trending(ctx, provider.GIPHY, "")
	_, err := s.Search(ctx, provider.Clips, "dwight", "")
	if pe := rateLimited(t, err); pe.Provider != provider.Clips || pe.RetryAfterSec != 120 || cl.n() != 0 {
		t.Fatalf("clips after a GIPHY 429: %+v, calls %d; want clips rate_limited 120, 0 calls", pe, cl.n())
	}
	if s.BlockedErr(provider.Clips) == nil {
		t.Error("BlockedErr(clips) = nil inside the GIPHY block")
	}
	g.err = nil
	c.advance(121 * time.Second)

	cl.err = &provider.Error{Kind: provider.RateLimited, Provider: provider.Clips}
	_, _ = s.Trending(ctx, provider.Clips, "")
	if _, err := s.Trending(ctx, provider.GIPHY, ""); g.n() != 1 {
		t.Fatalf("GIPHY after a Clips 429: %v, calls %d; want blocked, 1 call", err, g.n())
	}

	err = s.Guard(provider.Clips, func() error { t.Fatal("Guard called into a block"); return nil })
	_ = rateLimited(t, err)

	cl.err = nil
	s.Invalidate(provider.GIPHY)
	if _, err := s.Trending(ctx, provider.Clips, ""); err != nil {
		t.Fatalf("clips after Invalidate(giphy): %v", err)
	}
	s.Invalidate(provider.GIPHY)
	_, _ = s.Trending(ctx, provider.Clips, "")
	if cl.n() != 3 {
		t.Errorf("clips calls = %d, want 3 (never cached)", cl.n())
	}

	s2, _, _ := setup(provider.GIPHY)
	_ = s2.Guard(provider.Clips, func() error { return &provider.Error{Kind: provider.RateLimited, Provider: provider.Clips} })
	if s2.BlockedErr(provider.GIPHY) == nil {
		t.Error("a Guard 429 did not block the GIPHY budget")
	}
}

// gatedProv blocks each call until release, then answers with page or err.
type gatedProv struct {
	started chan struct{}
	release chan struct{}
	page    provider.Page
	err     error
}

func (g *gatedProv) answer() (provider.Page, error) {
	g.started <- struct{}{}
	<-g.release
	return g.page, g.err
}

func (g *gatedProv) Search(context.Context, string, string) (provider.Page, error) { return g.answer() }
func (g *gatedProv) Trending(context.Context, string) (provider.Page, error)       { return g.answer() }

// A request made with the old key that lands after Invalidate must not restore
// its 429 block or overwrite the new key's seeded page (WR-01).
func TestInvalidateDropsInFlightResult(t *testing.T) {
	for name, tc := range map[string]struct {
		page provider.Page
		err  error
	}{
		"429":     {err: &provider.Error{Kind: provider.RateLimited, Provider: provider.Klipy, RetryAfterSec: 600}},
		"success": {page: page("old")},
	} {
		t.Run(name, func(t *testing.T) {
			g := &gatedProv{started: make(chan struct{}, 1), release: make(chan struct{}), page: tc.page, err: tc.err}
			s := New(map[provider.ID]provider.Provider{provider.Klipy: g}, nil)
			done := make(chan struct{})
			go func() {
				defer close(done)
				_, _ = s.Trending(ctx, provider.Klipy, "")
			}()
			<-g.started
			s.Invalidate(provider.Klipy) // SaveKey: new key stored, then Invalidate + Seed
			s.Seed(provider.Klipy, "", page("new"))
			close(g.release)
			<-done
			if s.BlockedErr(provider.Klipy) != nil {
				t.Error("the old key's 429 blocked the new key")
			}
			pg, err := s.Trending(ctx, provider.Klipy, "")
			if err != nil || !slices.Equal(ids(pg), []string{"new"}) {
				t.Errorf("trending after the late answer = %v, %v; want the seeded [new]", ids(pg), err)
			}
		})
	}
}

// GIPHY keeps no pages, but its old key's late 429 must not block the new key either.
func TestInvalidateDropsOldGiphyKey429(t *testing.T) {
	g := &gatedProv{started: make(chan struct{}, 1), release: make(chan struct{}), err: &provider.Error{Kind: provider.RateLimited, Provider: provider.GIPHY, RetryAfterSec: 600}}
	s := New(map[provider.ID]provider.Provider{provider.GIPHY: g}, nil)
	done := make(chan struct{})
	go func() { _, _ = s.Trending(ctx, provider.GIPHY, ""); close(done) }()
	<-g.started
	s.Invalidate(provider.GIPHY)
	close(g.release)
	<-done
	if s.BlockedErr(provider.GIPHY) != nil {
		t.Error("the old key's 429 blocked the new key")
	}
}

// Flush (a provider parameter changed) drops cached pages of the budget but keeps a 429 block.
func TestFlushKeepsRateLimitBlock(t *testing.T) {
	g, k := &fakeProv{page: page("a")}, &fakeProv{page: page("k")}
	c := &clock{t: time.Date(2026, 10, 17, 12, 0, 0, 0, time.UTC)}
	s := New(map[provider.ID]provider.Provider{provider.GIPHY: g, provider.Klipy: k}, c.now)
	for _, p := range []provider.ID{provider.GIPHY, provider.Klipy} {
		f := map[provider.ID]*fakeProv{provider.GIPHY: g, provider.Klipy: k}[p]
		_, _ = s.Trending(ctx, p, "")
		f.err = &provider.Error{Kind: provider.RateLimited, Provider: p, RetryAfterSec: 120}
		_, _ = s.Search(ctx, p, "dog", "")
		f.err = nil
		s.Flush(p)
		before := f.n()
		_, err := s.Search(ctx, p, "cat", "")
		if pe := rateLimited(t, err); pe.RetryAfterSec != 120 || f.n() != before {
			t.Fatalf("%s after Flush: %+v, %d new calls; want still rate_limited, none", p, pe, f.n()-before)
		}
	}
	c.advance(121 * time.Second) // inside the Klipy page's TTL
	before := k.n()
	_, _ = s.Trending(ctx, provider.Klipy, "")
	if k.n() != before+1 {
		t.Errorf("klipy calls after Flush = %d, want 1 (the cached page was dropped)", k.n()-before)
	}
	s.Invalidate(provider.GIPHY) // a key change still lifts a block
	g.err = &provider.Error{Kind: provider.RateLimited, Provider: provider.GIPHY}
	_, _ = s.Trending(ctx, provider.GIPHY, "")
	g.err = nil
	s.Invalidate(provider.GIPHY)
	if _, err := s.Trending(ctx, provider.GIPHY, ""); err != nil {
		t.Errorf("Invalidate did not lift the block: %v", err)
	}
}

func TestFlushKeepsOtherProviders(t *testing.T) {
	f, k := &fakeProv{page: page("a")}, &fakeProv{page: page("k")}
	s := New(map[provider.ID]provider.Provider{provider.FinerGifs: f, provider.Klipy: k}, nil)
	_, _ = s.Trending(ctx, provider.FinerGifs, "")
	_, _ = s.Trending(ctx, provider.Klipy, "")
	s.Flush(provider.FinerGifs)
	_, _ = s.Trending(ctx, provider.FinerGifs, "")
	_, _ = s.Trending(ctx, provider.Klipy, "")
	if f.n() != 2 || k.n() != 1 {
		t.Errorf("calls finergifs %d klipy %d; want 2 and 1", f.n(), k.n())
	}
}

// A 429 that lands after a Flush still blocks the budget: only a key change voids it.
func TestFlushInFlight429StillBlocks(t *testing.T) {
	g := &gatedProv{started: make(chan struct{}, 1), release: make(chan struct{}), err: &provider.Error{Kind: provider.RateLimited, Provider: provider.GIPHY}}
	s := New(map[provider.ID]provider.Provider{provider.GIPHY: g}, nil)
	done := make(chan struct{})
	go func() { _, _ = s.Trending(ctx, provider.GIPHY, ""); close(done) }()
	<-g.started
	s.Flush(provider.GIPHY)
	close(g.release)
	<-done
	if s.BlockedErr(provider.GIPHY) == nil {
		t.Error("a 429 answered after Flush did not block the budget")
	}
}
