package services

import (
	"context"
	"errors"
	"log"
	"slices"
	"strings"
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
	Show     func(tab string)                            // the panel, on the library tab the report goes to
	Fail     func(RecentCopyError)                       // told after Show
}

// Copy puts the recent with this key ("provider:id") on the clipboard, unless a later click or a
// panel copy or paste overtakes it: then it writes nothing and says nothing more.
func (c *RecentCopier) Copy(ctx context.Context, key string) {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	t := &c.Actions.turn
	n := t.click(func() { cancel(); c.Status("", 0) }, func() { c.Status("Copying…", 0) })
	// The lookup takes no turn, so neither the panel nor a newer click waits for it.
	g, err := c.find(ctx, key)
	// A failure needs the turn too: its panel must not open in the middle of a paste.
	done := t.menuTurn(ctx, n)
	if done == nil {
		return // overtaken, and the text went then; or the app is quitting
	}
	defer done()
	if err == nil {
		err = c.Actions.copyFile(ctx, g)
	}
	var failed *RecentCopyError
	t.ifLatest(n, func() { // otherwise whatever happened here no longer matters
		t.stop = nil // over: a later panel request leaves "Copied" alone
		if ctx.Err() != nil {
			return // still the newest request, so it is the app that is quitting: no failure, no panel
		}
		if err == nil {
			c.Status("Copied", 1500*time.Millisecond)
			return
		}
		c.Status("", 0)
		p, id, _ := strings.Cut(key, ":")
		failed = &RecentCopyError{Provider: provider.ID(p), ID: id, Kind: "invalid_item"}
		var pe *provider.Error
		var ae *ActionError
		switch {
		case errors.As(err, &pe):
			failed.Kind, failed.Status, failed.RetryAfterSec = string(pe.Kind), pe.Status, pe.RetryAfterSec
		case errors.As(err, &ae):
			failed.Kind = ae.Kind
		}
	})
	if failed != nil {
		log.Printf("menu copy %s: %s", failed.Provider, failed.Kind) // never the title, search, ID or URL
		c.Show("recents")
		c.Fail(*failed)
	}
}

// find is the recent with this key, looked up if only its ID is kept.
func (c *RecentCopier) find(ctx context.Context, key string) (provider.Gif, error) {
	recents := c.Snapshot().Recents
	i := slices.IndexFunc(recents, func(e library.Entry) bool { return recentKey(e.Gif) == key })
	if i < 0 {
		return provider.Gif{}, actionErr("not_in_recents")
	}
	g, query := recents[i].Gif, recents[i].Query
	if g.Provider == provider.GIPHY || g.Provider == provider.Clips {
		found, err := c.Details(ctx, string(g.Provider), []string{g.ID})
		if err != nil {
			return g, err
		}
		j := slices.IndexFunc(found.Items, func(x provider.Gif) bool { return x.ID == g.ID })
		if j < 0 {
			if slices.Contains(found.Unchecked, g.ID) { // the request for it got no answer
				return g, &provider.Error{Kind: provider.HTTP, Provider: g.Provider}
			}
			return g, actionErr("not_returned")
		}
		g = found.Items[j]
		g.Query = query // kept even if the entry left Recents during the lookup
	}
	return g, nil
}
