package services

import (
	"context"
	"errors"
	"log"
	"slices"
	"strings"
	"sync"
	"time"

	"gifsmith/internal/library"
	"gifsmith/internal/provider"
	"gifsmith/internal/search"
)

// RecentCopyError is the data of the event panel:copy-error: which recent could not be copied and
// why. Kind is an ActionError kind, a provider error kind, or not_returned. Never text or a URL.
type RecentCopyError struct {
	Provider      provider.ID `json:"provider"`
	ID            string      `json:"id"`
	Kind          string      `json:"kind"`
	Status        int         `json:"status,omitempty"`
	RetryAfterSec int         `json:"retryAfterSec,omitempty"`
}

// RecentCopier copies the recent whose menu bar row was clicked, without the panel. It is not a
// bound service: the webview has no use for it. A GIPHY or Clips entry is looked up by ID on every
// click, because their details are not kept (GPHY-02).
type RecentCopier struct {
	Snapshot func() library.Snapshot
	Details  func(ctx context.Context, p string, ids []string) (search.Found, error)
	Actions  *ActionService
	Status   func(text string, clearAfter time.Duration) // the text beside the menu bar icon
	Fail     func(RecentCopyError)

	mu     sync.Mutex         // guards cancel: a click takes its number and replaces cancel in one step
	cancel context.CancelFunc // ends the click before
	one    sync.Mutex         // one menu copy at a time
}

// Copy puts the recent with this key ("provider:id") on the clipboard, unless a later click or a
// panel copy or paste overtakes it: then it writes nothing and says nothing more.
func (c *RecentCopier) Copy(ctx context.Context, key string) {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	c.mu.Lock()
	n := c.Actions.latest.Add(1)
	if c.cancel != nil {
		c.cancel()
	}
	c.cancel = cancel
	c.mu.Unlock()

	c.one.Lock()
	defer c.one.Unlock()
	if c.Actions.latest.Load() != n {
		return
	}
	c.Status("Copying…", 0)
	p, id, _ := strings.Cut(key, ":")
	err := c.copy(ctx, key, n)
	switch {
	case c.Actions.latest.Load() != n: // overtaken: whatever happened here no longer matters
		c.Status("", 0)
	case err == nil:
		c.Status("Copied", 1500*time.Millisecond)
	default:
		c.Status("", 0)
		e := RecentCopyError{Provider: provider.ID(p), ID: id, Kind: "invalid_item"}
		var pe *provider.Error
		var ae *ActionError
		switch {
		case errors.As(err, &pe):
			e.Kind, e.Status, e.RetryAfterSec = string(pe.Kind), pe.Status, pe.RetryAfterSec
		case errors.As(err, &ae):
			e.Kind = ae.Kind
		}
		log.Printf("menu copy %s: %s", e.Provider, e.Kind) // never the title, search, ID or URL
		c.Fail(e)
	}
}

// copy finds the recent, looks it up if only its ID is kept, and copies it as request n.
func (c *RecentCopier) copy(ctx context.Context, key string, n uint64) error {
	recents := c.Snapshot().Recents
	i := slices.IndexFunc(recents, func(e library.Entry) bool { return recentKey(e.Gif) == key })
	if i < 0 {
		return actionErr("invalid_item")
	}
	g, query := recents[i].Gif, recents[i].Query
	if g.Provider == provider.GIPHY || g.Provider == provider.Clips {
		found, err := c.Details(ctx, string(g.Provider), []string{g.ID})
		if err != nil {
			return err
		}
		j := slices.IndexFunc(found.Items, func(x provider.Gif) bool { return x.ID == g.ID })
		if j < 0 {
			if slices.Contains(found.Unchecked, g.ID) { // the request for it got no answer
				return &provider.Error{Kind: provider.HTTP, Provider: g.Provider}
			}
			return actionErr("not_returned")
		}
		g = found.Items[j]
		g.Query = query // kept even if the entry left Recents during the lookup
	}
	return c.Actions.copyLatest(ctx, g, n)
}
