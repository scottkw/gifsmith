// Package search sits in front of every provider: the 429 budget, the dedupe
// policy and a TTL cache for Klipy and Finer Gifs pages. GIPHY's answers (GIFs
// and Clips) are never kept: its API rules forbid caching them. Domain code
// only: no Wails imports, nothing on disk.
package search

import (
	"cmp"
	"context"
	"errors"
	"math"
	"slices"
	"strings"
	"sync"
	"time"

	"gifsmith/internal/provider"
)

const (
	TrendingTTL = 10 * time.Minute
	SearchTTL   = 5 * time.Minute
	MinBlock    = 60 * time.Second
)

var ErrUnknownProvider = errors.New("unknown provider")

type entry struct {
	page    provider.Page
	expires time.Time
}

type block struct {
	until time.Time
	known bool // the vendor sent a Retry-After
}

// Service keeps Klipy and Finer Gifs pages in memory only, keeps nothing of GIPHY's (see kept), and
// never retries into a 429.
type Service struct {
	providers map[provider.ID]provider.Provider
	now       func() time.Time

	mu      sync.Mutex // never held across a provider call
	cache   map[string]entry
	blocked map[provider.ID]block
	gen     map[provider.ID]int // per budget, bumped by Invalidate and Flush: a late answer is never cached
	keyGen  map[provider.ID]int // per budget, bumped by Invalidate only: a 429 counts unless the key changed
}

func New(providers map[provider.ID]provider.Provider, now func() time.Time) *Service {
	if now == nil {
		now = time.Now
	}
	return &Service{providers: providers, now: now, cache: map[string]entry{}, blocked: map[provider.ID]block{}, gen: map[provider.ID]int{}, keyGen: map[provider.ID]int{}}
}

func (s *Service) Search(ctx context.Context, p provider.ID, q, cursor string) (provider.Page, error) {
	q = strings.TrimSpace(q)
	return s.get(p, "search|"+q+"|"+cursor, SearchTTL, func(pr provider.Provider) (provider.Page, error) {
		return pr.Search(ctx, q, cursor)
	})
}

func (s *Service) Trending(ctx context.Context, p provider.ID, cursor string) (provider.Page, error) {
	return s.get(p, "trending||"+cursor, TrendingTTL, func(pr provider.Provider) (provider.Page, error) {
		return pr.Trending(ctx, cursor)
	})
}

// kept reports whether p's pages may be cached. GIPHY's API rules forbid it for GIFs and Clips.
func kept(p provider.ID) bool { return budget(p) != provider.GIPHY }

// Seed stores a trending page fetched elsewhere (Klipy's key verification doubles as the first
// trending fetch). A GIPHY page is dropped.
func (s *Service) Seed(p provider.ID, cursor string, pg provider.Page) {
	if !kept(p) {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.cache[string(p)+"|trending||"+cursor] = entry{dedupe(p, pg), s.now().Add(TrendingTTL)}
}

// budget is the key and 429 budget p draws from: GIPHY Clips use the GIPHY key.
func budget(p provider.ID) provider.ID {
	if p == provider.Clips {
		return provider.GIPHY
	}
	return p
}

// Invalidate drops the cached pages and the 429 block of every provider on p's key (the key changed).
func (s *Service) Invalidate(p provider.ID) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.flush(p)
	delete(s.blocked, budget(p))
	s.keyGen[budget(p)]++
}

// flush drops p's budget's cached pages and bumps its generation, so a late answer fetched with
// the old key or parameters is never cached. Caller holds mu.
func (s *Service) flush(p provider.ID) {
	for k := range s.cache {
		if id, _, _ := strings.Cut(k, "|"); budget(provider.ID(id)) == budget(p) {
			delete(s.cache, k)
		}
	}
	s.gen[budget(p)]++
}

// Flush drops the cached pages of every provider on p's budget because a provider parameter
// changed (rating, page size, language, country). The 429 block stays: the key did not change.
func (s *Service) Flush(p provider.ID) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.flush(p)
}

// Guard runs an uncached call (the Clips probe) inside p's 429 budget: refused
// while blocked, and a 429 it returns blocks the budget like any other request.
func (s *Service) Guard(p provider.ID, call func() error) error {
	s.mu.Lock()
	err, gen := s.blockedErr(p), s.keyGen[budget(p)]
	s.mu.Unlock()
	if err != nil {
		return err
	}
	err = call()
	s.noteRateLimit(p, gen, err)
	return err
}

// blockedErr is the rate_limited error while p's budget is blocked, else nil. Caller holds mu.
func (s *Service) blockedErr(p provider.ID) error {
	now := s.now()
	b, ok := s.blocked[budget(p)]
	if !ok || !now.Before(b.until) {
		return nil
	}
	retry := 0
	if b.known {
		retry = int(math.Ceil(b.until.Sub(now).Seconds()))
	}
	return &provider.Error{Kind: provider.RateLimited, Provider: p, RetryAfterSec: retry}
}

// noteRateLimit blocks p's budget when err is a 429 for the key generation kgen.
func (s *Service) noteRateLimit(p provider.ID, kgen int, err error) {
	var pe *provider.Error
	if !errors.As(err, &pe) || pe.Kind != provider.RateLimited {
		return
	}
	wait := max(time.Duration(pe.RetryAfterSec)*time.Second, MinBlock)
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.keyGen[budget(p)] == kgen {
		s.blocked[budget(p)] = block{until: s.now().Add(wait), known: pe.RetryAfterSec > 0}
	}
}

func (s *Service) get(p provider.ID, rest string, ttl time.Duration, call func(provider.Provider) (provider.Page, error)) (provider.Page, error) {
	pr := s.providers[p]
	if pr == nil {
		return provider.Page{}, ErrUnknownProvider
	}
	key := string(p) + "|" + rest

	s.mu.Lock()
	if err := s.blockedErr(p); err != nil {
		s.mu.Unlock()
		return provider.Page{}, err
	}
	if e, ok := s.cache[key]; ok && kept(p) && s.now().Before(e.expires) {
		s.mu.Unlock()
		return e.page, nil
	}
	gen, kgen := s.gen[budget(p)], s.keyGen[budget(p)]
	s.mu.Unlock()

	pg, err := call(pr)
	if err != nil {
		s.noteRateLimit(p, kgen, err)
		return pg, err // errors and cancellations are never cached
	}
	pg = dedupe(p, pg)
	s.mu.Lock()
	if kept(p) && s.gen[budget(p)] == gen { // the key or parameters changed mid-flight: answer the caller, never cache the old page
		s.cache[key] = entry{pg, s.now().Add(ttl)}
	}
	s.mu.Unlock()
	return pg, nil
}

// dedupe drops repeated IDs within one page, keeping the first; Klipy pages
// stay exactly as received (its integration rules forbid altering results).
func dedupe(p provider.ID, pg provider.Page) provider.Page {
	if p == provider.Klipy {
		return pg
	}
	seen := make(map[string]bool, len(pg.Items))
	items := make([]provider.Gif, 0, len(pg.Items))
	for _, g := range pg.Items {
		if !seen[g.ID] {
			seen[g.ID] = true
			items = append(items, g)
		}
	}
	pg.Items = items
	return pg
}

// Found is the answer of a lookup by ID. An asked ID in neither list is one GIPHY answered without:
// it did not return it. Neither list is ever nil.
type Found struct {
	Items     []provider.Gif `json:"items"`     // match by ID, never by place
	Unchecked []string       `json:"unchecked"` // asked, but no usable answer: none, or an incomplete item
	// Limited is the 429 that cut the lookup short, so the unchecked entries can say when to try again.
	Limited *provider.Error `json:"limited,omitempty"`
}

// byID is a client that can look items up (giphy.Client).
type byID interface {
	ByID(ctx context.Context, ids []string) (items []provider.Gif, unusable []string, err error)
}

// shortcut: 16 requests find one dead ID among 100 (GIPHY may refuse the whole batch for it); with
// more dead ones the rest stays unchecked. Find a cheaper way if GIPHY turns out to do that.
const maxLookupRequests = 16

// shortcut: a key not approved for Clips may be answered 404 too, so a Clips lookup with no success yet
// stops after the batch, its halves and its quarters. Four or more dead Clips, one in every quarter,
// would read as "not approved"; raise this if GIPHY turns out to fail a batch for a dead Clip.
const maxBlindClipsRequests = 7

// Lookup asks GIPHY or Clips for ids, uncached and inside the 429 budget. A batch answered 400 or 404
// is split in half and asked again; a single ID answered so is missing. Another error ends the work and
// leaves the rest in Unchecked. While no request has succeeded, nothing may read as removed, so the
// error is returned instead: a single asked ID answered 400 or 404 is still missing, except that a
// Clips 404 then means "not approved".
func (s *Service) Lookup(ctx context.Context, p provider.ID, ids []string) (Found, error) {
	found := Found{Items: []provider.Gif{}, Unchecked: []string{}}
	pr, ok := s.providers[p].(byID)
	if !ok || budget(p) != provider.GIPHY {
		return found, ErrUnknownProvider
	}
	var queue [][]string // batches still to ask for, oldest first: the large halves before the small ones
	// A comma would split one ID into two in the request.
	send := slices.DeleteFunc(slices.Clone(ids), func(id string) bool { return strings.Contains(id, ",") })
	if len(send) > 0 {
		queue = [][]string{send}
	}
	var answered bool           // a request succeeded
	var refused *provider.Error // the first 400 or 404
	for n := 0; len(queue) > 0 && n < maxLookupRequests && (answered || p != provider.Clips || n < maxBlindClipsRequests); n++ {
		batch := queue[0]
		var items []provider.Gif
		var unusable []string
		err := s.Guard(p, func() (err error) {
			items, unusable, err = pr.ByID(ctx, batch)
			return err
		})
		var pe *provider.Error
		switch {
		case err == nil:
			answered = true
			found.Items = append(found.Items, items...)
			found.Unchecked = append(found.Unchecked, unusable...)
		case ctx.Err() != nil:
			return found, ctx.Err() // an empty answer would read as "all removed"
		case errors.As(err, &pe) && (pe.Status == 400 || pe.Status == 404):
			refused = cmp.Or(refused, pe)
			if half := len(batch) / 2; half > 0 {
				queue = append(queue, batch[:half], batch[half:])
			}
		case !answered:
			return found, err
		default:
			if errors.As(err, &pe) && pe.Kind == provider.RateLimited {
				found.Limited = pe
			}
			found.Unchecked = append(found.Unchecked, slices.Concat(queue...)...)
			return found, nil
		}
		queue = queue[1:]
	}
	// Only 400s and 404s: maybe about the request itself (a moved endpoint, a refused parameter).
	if !answered && refused != nil && (len(send) > 1 || p == provider.Clips && refused.Status == 404) {
		return found, refused
	}
	found.Unchecked = append(found.Unchecked, slices.Concat(queue...)...)
	return found, nil
}

// BlockedErr is p's rate_limited error (with the seconds left, when known) while its budget is blocked, else nil.
func (s *Service) BlockedErr(p provider.ID) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.blockedErr(p)
}
