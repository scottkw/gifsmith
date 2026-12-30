package services

import (
	"context"
	"errors"
	"log"
	"slices"

	"gifsmith/internal/provider"
	"gifsmith/internal/search"
	"gifsmith/internal/settings"
)

var (
	errUnknownProvider = errors.New("unknown provider")
	errInvalidLookup   = errors.New("a lookup takes 1 to 100 GIPHY or Clips ids")
)

const maxLookupIDs = 100

// GifService exposes search and trending to the webview. All provider HTTP stays
// in Go, behind search.Service (cache, 429 budget, dedupe policy).
type GifService struct {
	Svc   *search.Service
	Keys  *settings.Keys
	Clips *search.Clips
}

// ProviderStatus crosses to the webview: booleans and state strings only, never a key.
type ProviderStatus struct {
	ID         string `json:"id"`
	Configured bool   `json:"configured"`
	Clips      string `json:"clips"`
	// ClipsSpent: the Clips result is unknown and its one re-check is used up (the same in every row).
	ClipsSpent bool `json:"clipsSpent"`
}

// Providers reports the four fixed slots; clips is the Clips probe state
// (no_key, checking, enabled, disabled or unknown) and clipsSpent says it cannot be re-checked.
func (s *GifService) Providers(ctx context.Context) []ProviderStatus {
	_, giphy := s.Keys.Get(provider.GIPHY)
	_, klipy := s.Keys.Get(provider.Klipy)
	clips, spent := string(s.Clips.State()), s.Clips.Spent()
	return []ProviderStatus{
		{ID: string(provider.GIPHY), Configured: giphy, Clips: clips, ClipsSpent: spent},
		{ID: string(provider.Clips), Configured: giphy, Clips: clips, ClipsSpent: spent},
		{ID: string(provider.Klipy), Configured: klipy, Clips: clips, ClipsSpent: spent},
		{ID: string(provider.FinerGifs), Configured: true, Clips: clips, ClipsSpent: spent},
	}
}

func parse(p string) (provider.ID, error) {
	id, ok := provider.ParseID(p)
	if !ok {
		return "", errUnknownProvider
	}
	return id, nil
}

func (s *GifService) Search(ctx context.Context, p, q, cursor string) (provider.Page, error) {
	return s.call(ctx, "search", p, func(id provider.ID) (provider.Page, error) { return s.Svc.Search(ctx, id, q, cursor) })
}

func (s *GifService) Trending(ctx context.Context, p, cursor string) (provider.Page, error) {
	return s.call(ctx, "trending", p, func(id provider.ID) (provider.Page, error) { return s.Svc.Trending(ctx, id, cursor) })
}

// call refuses Clips until its probe passed, and lets the first GIPHY GIFs
// success start the launch's Clips probe (the key is now proven on GIFs). Go keeps no GIPHY page, so
// that success is always the vendor's answer to this key, never a cached one (02 IN-10).
func (s *GifService) call(ctx context.Context, op, p string, get func(provider.ID) (provider.Page, error)) (provider.Page, error) {
	id, err := parse(p)
	if err != nil {
		return provider.Page{}, err
	}
	if id == provider.Clips && s.Clips.State() != search.ClipsEnabled {
		return provider.Page{}, &provider.Error{Kind: provider.ClipsDisabled, Provider: provider.Clips}
	}
	used := s.key(id)
	page, err := get(id)
	logProviderErr(op, p, err)
	s.markRejected(err, used)
	if err != nil && ctx.Err() != nil {
		return provider.Page{}, nil // the webview cancelled: an error now would surface as an unhandled rejection
	}
	if err == nil && id == provider.GIPHY {
		s.Clips.Trigger()
	}
	return page, err
}

// key is the stored key p's requests use ("" = none): Clips use the GIPHY key.
func (s *GifService) key(p provider.ID) string {
	if p == provider.Clips {
		p = provider.GIPHY
	}
	k, _ := s.Keys.Get(p)
	return k
}

// markRejected makes the Keys pane show Rejected, as the panel does, when err says the vendor refused
// used, the key the request was made with, and that is still the stored one. A refused GIPHY key no
// longer counts as proven for the Clips probe.
func (s *GifService) markRejected(err error, used string) {
	var pe *provider.Error
	if !errors.As(err, &pe) || pe.Kind != provider.KeyRejected || s.key(pe.Provider) != used {
		return
	}
	kp := pe.Provider
	if kp == provider.Clips {
		kp = provider.GIPHY // Clips use the GIPHY key
	}
	s.Keys.MarkRejected(kp)
	if kp == provider.GIPHY {
		s.Clips.Unprove()
	}
}

// Details looks up 1 to 100 saved GIPHY or Clips IDs (search.Found). Go code may call it too. It needs
// no passed Clips probe, since an entry saved earlier may still work, and it starts none. A cancelled
// call is an error here: an empty answer would read as "all removed".
func (s *GifService) Details(ctx context.Context, p string, ids []string) (search.Found, error) {
	id, err := parse(p)
	if err != nil {
		return search.Found{}, err
	}
	if (id != provider.GIPHY && id != provider.Clips) || len(ids) < 1 || len(ids) > maxLookupIDs ||
		slices.ContainsFunc(ids, func(v string) bool { return v == "" || len(v) > provider.MaxIDBytes }) {
		return search.Found{}, errInvalidLookup
	}
	used := s.key(id)
	found, err := s.Svc.Lookup(ctx, id, ids)
	// For a Clips lookup these mean the key is not approved for Clips: the GIPHY key itself is not marked.
	var pe *provider.Error
	if id == provider.Clips && errors.As(err, &pe) && (pe.Kind == provider.KeyRejected || pe.Status == 404) {
		err = &provider.Error{Kind: provider.ClipsDisabled, Provider: provider.Clips, Status: pe.Status}
	}
	logProviderErr("details", p, err)
	s.markRejected(err, used)
	return found, err
}

// CheckClips re-probes once when the Clips result is unknown (the user chose
// Clips). It returns the state, and the probe's error while still unknown.
func (s *GifService) CheckClips(ctx context.Context) (string, error) {
	st, err := s.Clips.Recheck(ctx)
	logProviderErr("clips probe", string(provider.Clips), err)
	return string(st), err
}

// logProviderErr logs only typed provider errors (URL-free by construction); cancellations are routine.
func logProviderErr(op, p string, err error) {
	var pe *provider.Error
	if errors.As(err, &pe) {
		log.Printf("%s %s: %v", op, p, pe)
	}
}
