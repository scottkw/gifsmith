package search

import (
	"context"
	"errors"
	"slices"
	"strconv"
	"strings"
	"testing"

	"gifsmith/internal/provider"
)

// lookupProv answers ByID with every asked ID except "gone" ones ("bad" ones are unusable), and records each batch. A batch
// with a "dead" ID gets status404 (the whole batch); fail overrides the answer of request n (from 1).
type lookupProv struct {
	fakeProv
	status404 int
	fail      func(n int) error
	batches   [][]string
}

func (f *lookupProv) ByID(ctx context.Context, ids []string) ([]provider.Gif, []string, error) {
	f.batches = append(f.batches, slices.Clone(ids))
	if f.fail != nil {
		if err := f.fail(len(f.batches)); err != nil {
			return nil, nil, err
		}
	}
	if err := ctx.Err(); err != nil {
		return nil, nil, err
	}
	items, unusable := []provider.Gif{}, []string(nil)
	for _, id := range ids {
		if strings.HasPrefix(id, "dead") {
			status := f.status404
			if status == 0 {
				status = 404
			}
			return nil, nil, &provider.Error{Kind: provider.HTTP, Provider: provider.GIPHY, Status: status}
		}
		switch {
		case strings.HasPrefix(id, "bad"):
			unusable = append(unusable, id)
		case !strings.HasPrefix(id, "gone"):
			items = append(items, provider.Gif{ID: id})
		}
	}
	return items, unusable, nil
}

func lookupSetup(p provider.ID) (*Service, *lookupProv) {
	f := &lookupProv{}
	return New(map[provider.ID]provider.Provider{p: f}, nil), f
}

// numbered is g0..g(n-1) with the IDs at dead replaced by dead ones.
func numbered(n int, dead ...int) []string {
	ids := make([]string, n)
	for i := range n {
		ids[i] = "g" + strconv.Itoa(i)
	}
	for _, i := range dead {
		ids[i] = "dead" + strconv.Itoa(i)
	}
	return ids
}

// sorted splits a Found's asked IDs into those found and unchecked, and checks neither is nil.
func sorted(t *testing.T, got Found) (found, unchecked []string) {
	t.Helper()
	if got.Items == nil || got.Unchecked == nil {
		t.Fatalf("Found has a nil list: %#v", got)
	}
	found = []string{}
	for _, g := range got.Items {
		found = append(found, g.ID)
	}
	slices.Sort(found)
	unchecked = slices.Sorted(slices.Values(got.Unchecked))
	return found, unchecked
}

// good is the sorted ids that are neither dead nor gone.
func good(ids []string) []string {
	out := []string{}
	for _, id := range ids {
		if !strings.HasPrefix(id, "dead") && !strings.HasPrefix(id, "gone") {
			out = append(out, id)
		}
	}
	slices.Sort(out)
	return out
}

func TestLookupUncached(t *testing.T) {
	for _, p := range []provider.ID{provider.GIPHY, provider.Clips} {
		s, f := lookupSetup(p)
		for range 2 {
			got, err := s.Lookup(ctx, p, []string{"a", "gone-1", "b"})
			found, unchecked := sorted(t, got)
			if err != nil || !slices.Equal(found, []string{"a", "b"}) || len(unchecked) != 0 {
				t.Fatalf("%s: found %v, unchecked %v, %v", p, found, unchecked, err)
			}
		}
		if len(f.batches) != 2 || len(s.cache) != 0 {
			t.Errorf("%s: %d requests, %d cached pages; want 2 and 0", p, len(f.batches), len(s.cache))
		}
	}
}

// One dead ID that makes GIPHY refuse the whole batch does not hide the other 99.
func TestLookupSplitsAroundADeadID(t *testing.T) {
	for _, status := range []int{404, 400} {
		for _, at := range []int{0, 37, 50, 99} {
			s, f := lookupSetup(provider.GIPHY)
			f.status404 = status
			ids := numbered(100, at)
			got, err := s.Lookup(ctx, provider.GIPHY, ids)
			found, unchecked := sorted(t, got)
			if err != nil || !slices.Equal(found, good(ids)) || len(unchecked) != 0 || len(f.batches) > 16 {
				t.Errorf("%d at %d: %d found, unchecked %v, %d requests, %v; want 99, none, at most 16", status, at, len(found), unchecked, len(f.batches), err)
			}
		}
	}
}

// A single ID GIPHY answers 404 or 400 for is missing: in neither list.
func TestLookupOneDeadID(t *testing.T) {
	s, f := lookupSetup(provider.GIPHY)
	got, err := s.Lookup(ctx, provider.GIPHY, []string{"dead-1"})
	found, unchecked := sorted(t, got)
	if err != nil || len(found)+len(unchecked) != 0 || len(f.batches) != 1 {
		t.Errorf("found %v, unchecked %v, %d requests, %v; want neither, 1 request", found, unchecked, len(f.batches), err)
	}
}

// The split stops at 16 requests; what it did not get to is unchecked, never missing.
func TestLookupStopsAt16Requests(t *testing.T) {
	s, f := lookupSetup(provider.GIPHY)
	ids := numbered(100, 0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48) // every fourth of the first half dead
	got, err := s.Lookup(ctx, provider.GIPHY, ids)
	found, unchecked := sorted(t, got)
	if err != nil || len(f.batches) != 16 {
		t.Fatalf("%d requests, %v; want 16", len(f.batches), err)
	}
	for _, id := range good(ids) {
		if !slices.Contains(found, id) && !slices.Contains(unchecked, id) {
			t.Errorf("good %s is in neither list, so it reads as removed", id)
		}
	}
}

// With no request of a lookup answered, a 400 or 404 may be about the request and not an ID (a moved
// endpoint, a refused parameter): the error, never "removed". So too for a small batch truly dead.
func TestLookupNothingAnswered(t *testing.T) {
	all := make([]int, 100)
	for i := range all {
		all[i] = i
	}
	for _, status := range []int{404, 400} {
		for name, tc := range map[string]struct {
			ids      []string
			requests int
		}{
			"five":      {numbered(5, 0, 1, 2, 3, 4), 9},
			"two":       {numbered(2, 0, 1), 3},
			"a hundred": {numbered(100, all...), 16},
		} {
			s, f := lookupSetup(provider.GIPHY)
			f.status404 = status
			got, err := s.Lookup(ctx, provider.GIPHY, tc.ids)
			var pe *provider.Error
			if !errors.As(err, &pe) || pe.Status != status || len(got.Items) != 0 || len(f.batches) != tc.requests {
				t.Errorf("%s, all %d: %d requests, %+v, %v; want %d requests and the error", name, status, len(f.batches), got, err, tc.requests)
			}
		}
	}
	// One of the singles fails another way: still nothing answered, so the one dropped before it is not "removed".
	s, f := lookupSetup(provider.GIPHY)
	f.fail = func(n int) error {
		if n == 3 {
			return &provider.Error{Kind: provider.HTTP, Provider: provider.GIPHY, Status: 500}
		}
		return nil
	}
	_, err := s.Lookup(ctx, provider.GIPHY, []string{"dead-1", "dead-2"})
	var pe *provider.Error
	if !errors.As(err, &pe) || pe.Status != 500 {
		t.Errorf("404, 404, 500: %v, want the 500", err)
	}
}

// One dead ID of two: the other answers, so the dead one is missing.
func TestLookupOneDeadOfTwo(t *testing.T) {
	for _, ids := range [][]string{{"dead-1", "g1"}, {"g1", "dead-1"}} {
		s, f := lookupSetup(provider.GIPHY)
		got, err := s.Lookup(ctx, provider.GIPHY, ids)
		found, unchecked := sorted(t, got)
		if err != nil || !slices.Equal(found, []string{"g1"}) || len(unchecked) != 0 || len(f.batches) != 3 {
			t.Errorf("%v: found %v, unchecked %v, %d requests, %v; want g1, none, 3", ids, found, unchecked, len(f.batches), err)
		}
	}
}

// Unusable items stay unchecked, also when a later request fails.
func TestLookupUnusableKept(t *testing.T) {
	s, f := lookupSetup(provider.GIPHY)
	f.fail = func(n int) error {
		if n == 3 {
			return &provider.Error{Kind: provider.RateLimited, Provider: provider.GIPHY}
		}
		return nil
	}
	got, err := s.Lookup(ctx, provider.GIPHY, []string{"bad-1", "g1", "dead-1", "g2"}) // 404, [bad-1 g1] ok, 429
	found, unchecked := sorted(t, got)
	if err != nil || !slices.Equal(found, []string{"g1"}) || !slices.Equal(unchecked, []string{"bad-1", "dead-1", "g2"}) {
		t.Errorf("found %v, unchecked %v, %v", found, unchecked, err)
	}
}

// A 429 after the first request keeps what was found, leaves the rest unchecked and blocks the budget.
func TestLookup429Midway(t *testing.T) {
	s, f := lookupSetup(provider.GIPHY)
	f.fail = func(n int) error {
		if n == 3 {
			return &provider.Error{Kind: provider.RateLimited, Provider: provider.GIPHY, RetryAfterSec: 120}
		}
		return nil
	}
	ids := numbered(100, 99) // [100] 404, [first 50] ok, [last 50] 429
	got, err := s.Lookup(ctx, provider.GIPHY, ids)
	found, unchecked := sorted(t, got)
	if err != nil || len(found) != 50 || len(unchecked) != 50 || len(f.batches) != 3 {
		t.Fatalf("%d found, %d unchecked, %d requests, %v; want 50, 50, 3, nil", len(found), len(unchecked), len(f.batches), err)
	}
	if got.Limited == nil || got.Limited.Kind != provider.RateLimited || got.Limited.RetryAfterSec != 120 {
		t.Errorf("Limited = %+v, want the 429 and its wait", got.Limited)
	}
	got, err = s.Lookup(ctx, provider.GIPHY, ids[:2])
	_ = rateLimited(t, err)
	if found, unchecked := sorted(t, got); len(found)+len(unchecked) != 0 || len(f.batches) != 3 {
		t.Errorf("while blocked: %v %v, %d requests; want no request", found, unchecked, len(f.batches))
	}
}

// Any other error on the first request is returned and not split, so nothing reads as removed.
func TestLookupFirstError(t *testing.T) {
	for _, e := range []*provider.Error{
		{Kind: provider.HTTP, Status: 500}, {Kind: provider.HTTP, Status: 200}, {Kind: provider.Network},
		{Kind: provider.Timeout}, {Kind: provider.KeyRejected, Status: 401}, {Kind: provider.RateLimited},
	} {
		s, f := lookupSetup(provider.GIPHY)
		f.fail = func(int) error { return e }
		_, err := s.Lookup(ctx, provider.GIPHY, []string{"a", "b"})
		if !errors.Is(err, e) || len(f.batches) != 1 {
			t.Errorf("%s %d: %v, %d requests; want the error, 1", e.Kind, e.Status, err, len(f.batches))
		}
	}
}

// One dead Clip does not hide the others: Clips batches split as GIF batches do.
func TestLookupClipsSplit(t *testing.T) {
	for _, status := range []int{404, 400} {
		for _, dead := range [][]int{{0}, {37}, {99}} {
			s, f := lookupSetup(provider.Clips)
			f.status404 = status
			ids := numbered(100, dead...)
			got, err := s.Lookup(ctx, provider.Clips, ids)
			found, unchecked := sorted(t, got)
			if err != nil || !slices.Equal(found, good(ids)) || len(unchecked) != 0 {
				t.Errorf("%d at %v: %d found, unchecked %v, %d requests, %v; want the others, none", status, dead, len(found), unchecked, len(f.batches), err)
			}
		}
	}
	// Three dead, in three quarters: the fourth quarter answers, so the lookup goes on past 7 requests.
	s, f := lookupSetup(provider.Clips)
	ids := numbered(100, 0, 30, 60)
	got, err := s.Lookup(ctx, provider.Clips, ids)
	found, unchecked := sorted(t, got)
	if err != nil || len(f.batches) != 16 {
		t.Fatalf("three dead: %d requests, %v; want 16", len(f.batches), err)
	}
	for _, id := range good(ids) {
		if !slices.Contains(found, id) && !slices.Contains(unchecked, id) {
			t.Errorf("three dead: good %s reads as removed", id)
		}
	}
}

// A Clips lookup answered 404 with nothing succeeding is the key's answer ("not approved"), even for
// one ID, and costs at most 7 of the hour's 100 requests. 401 and 403 cost one.
func TestLookupClipsRefused(t *testing.T) {
	for _, tc := range []struct {
		kind             provider.Kind
		status, n, spent int
	}{
		{provider.HTTP, 404, 1, 1},
		{provider.HTTP, 404, 2, 3},
		{provider.HTTP, 404, 100, 7},
		{provider.KeyRejected, 401, 100, 1},
		{provider.KeyRejected, 403, 100, 1},
	} {
		s, f := lookupSetup(provider.Clips)
		e := &provider.Error{Kind: tc.kind, Provider: provider.Clips, Status: tc.status}
		f.fail = func(int) error { return e }
		got, err := s.Lookup(ctx, provider.Clips, numbered(tc.n))
		if !errors.Is(err, e) || len(got.Items) != 0 || len(f.batches) != tc.spent {
			t.Errorf("%d for %d IDs: %+v, %v, %d requests; want the error, %d", tc.status, tc.n, got, err, len(f.batches), tc.spent)
		}
	}
}

// A cancelled caller gets its context's error: an empty Found would read as "all removed".
func TestLookupCancelled(t *testing.T) {
	for _, at := range []int{1, 3} { // before any answer, and after the first half arrived
		s, f := lookupSetup(provider.GIPHY)
		cctx, cancel := context.WithCancel(ctx)
		f.fail = func(n int) error {
			if n == at {
				cancel()
			}
			return nil
		}
		_, err := s.Lookup(cctx, provider.GIPHY, numbered(100, 99))
		cancel()
		if !errors.Is(err, context.Canceled) {
			t.Errorf("cancelled at request %d: %v, want context.Canceled", at, err)
		}
	}
}

// An ID with a comma would become two IDs in the request: it is not sent.
func TestLookupCommaID(t *testing.T) {
	s, f := lookupSetup(provider.GIPHY)
	got, err := s.Lookup(ctx, provider.GIPHY, []string{"a", "b,c", "d"})
	found, unchecked := sorted(t, got)
	if err != nil || !slices.Equal(found, []string{"a", "d"}) || len(unchecked) != 0 || len(f.batches) != 1 || !slices.Equal(f.batches[0], []string{"a", "d"}) {
		t.Errorf("found %v, unchecked %v, batches %v, %v", found, unchecked, f.batches, err)
	}
	got, err = s.Lookup(ctx, provider.GIPHY, []string{"b,c"})
	if found, unchecked := sorted(t, got); err != nil || len(found)+len(unchecked) != 0 || len(f.batches) != 1 {
		t.Errorf("only a comma ID: %v %v, %d requests, %v; want no request", found, unchecked, len(f.batches), err)
	}
}

// Klipy and Finer Gifs have no lookup by ID, even from a client that could answer one.
func TestLookupOnlyGiphyAndClips(t *testing.T) {
	for _, p := range []provider.ID{provider.Klipy, provider.FinerGifs, "nope"} {
		s, f := lookupSetup(p)
		if _, err := s.Lookup(ctx, p, []string{"a"}); !errors.Is(err, ErrUnknownProvider) || len(f.batches) != 0 {
			t.Errorf("%s: %v, %d requests; want ErrUnknownProvider, none", p, err, len(f.batches))
		}
	}
}
