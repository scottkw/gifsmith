// Package budget estimates how many provider requests a key has left this hour, by counting the
// ones this app sent. No vendor reports the number. The estimate is shown, never consulted: no
// request is refused because of it. Domain code only: no Wails imports.
package budget

import (
	"encoding/json"
	"errors"
	"io/fs"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"sync"
	"time"

	"gifsmith/internal/provider"
	"gifsmith/internal/search"
	"gifsmith/internal/settings"
)

const (
	Limit  = 100 // both vendors' free keys
	Window = time.Hour
)

const file = "budget.json"

// Left is the requests left this hour per key; -1 = no estimate.
type Left struct {
	Giphy int `json:"giphy"`
	Klipy int `json:"klipy"`
}

// call and keyState hold times and flags only: never a key, a query or a URL.
type call struct {
	At int64 `json:"at"` // unix ms
	OK bool  `json:"ok"` // a 2xx answer, with no 429 since
}

type keyState struct {
	Calls     []call `json:"calls"`
	LimitedAt int64  `json:"limitedAt"`
	Higher    bool   `json:"higher"`
}

type state struct {
	Version int                       `json:"version"`
	Keys    map[provider.ID]*keyState `json:"keys"`
}

// Counter holds the calls of the last hour, per key, and keeps them in dir/budget.json.
type Counter struct {
	OnChange func(Left) // set before any request; called after every Record and Reset

	dir    string
	now    func() time.Time
	mu     sync.Mutex // the state and its file
	keys   map[provider.ID]*keyState
	emitMu sync.Mutex // orders OnChange, so the last value told is never an older one
}

// Open reads dir/budget.json; nil now = time.Now. An unreadable file starts at Limit.
func Open(dir string, now func() time.Time) *Counter {
	if now == nil {
		now = time.Now
	}
	c := &Counter{dir: dir, now: now, keys: map[provider.ID]*keyState{provider.GIPHY: {}, provider.Klipy: {}}}
	b, err := os.ReadFile(filepath.Join(dir, file))
	var s state
	if err == nil {
		if err = json.Unmarshal(b, &s); err == nil && s.Version != 1 {
			err = errors.New("unknown version")
		}
	}
	if err != nil {
		if !errors.Is(err, fs.ErrNotExist) {
			log.Printf("%s: unreadable, the request count starts again", file)
		}
		return c
	}
	for id, k := range c.keys {
		if stored := s.Keys[id]; stored != nil {
			*k = *stored
			c.prune(k)
		}
	}
	return c
}

// keyOf is the count p draws from: GIPHY Clips use the GIPHY key, Finer Gifs has none (nil).
func (c *Counter) keyOf(p provider.ID) *keyState {
	if p == provider.Clips {
		p = provider.GIPHY
	}
	return c.keys[p]
}

// prune drops calls older than the window, or stamped in the future (the clock moved back).
func (c *Counter) prune(k *keyState) {
	now := c.now()
	k.Calls = slices.DeleteFunc(k.Calls, func(x call) bool { return !within(x.At, now) })
}

func within(ms int64, now time.Time) bool {
	age := now.Sub(time.UnixMilli(ms))
	return age >= 0 && age < Window
}

// Record counts one request on p's key: status is the HTTP status, or 0 when it was sent but
// not answered.
func (c *Counter) Record(p provider.ID, status int) {
	c.change(p, func(k *keyState) {
		now, ok := c.now().UnixMilli(), status >= 200 && status <= 299
		k.Calls = append(k.Calls, call{At: now, OK: ok})
		switch {
		case status == http.StatusTooManyRequests:
			k.LimitedAt = now
			k.Higher = false
			// The limit was reached, so the successes so far are no evidence of a higher one.
			for i := range k.Calls {
				k.Calls[i].OK = false
			}
		// Only a request sent after the 429 lifts it. For a block's length Go sends none (and one already
		// out answers within the client's 15 s), so a success sooner than that was sent before.
		case ok && now-k.LimitedAt >= search.MinBlock.Milliseconds():
			k.LimitedAt = 0
		}
		successes := 0
		for _, x := range k.Calls {
			if x.OK {
				successes++
			}
		}
		// More than Limit successes in one window are evidence of a higher limit, not proof: a
		// vendor counting by the clock hour allows up to 200 in a rolling one. A 429 corrects it.
		if successes > Limit {
			k.Higher = true
		}
	})
}

// Reset starts p's count again because its key changed; spent calls were already made with the
// new one.
func (c *Counter) Reset(p provider.ID, spent int) {
	c.change(p, func(k *keyState) {
		*k = keyState{}
		for range spent {
			k.Calls = append(k.Calls, call{At: c.now().UnixMilli(), OK: true})
		}
	})
}

func (c *Counter) change(p provider.ID, f func(*keyState)) {
	c.mu.Lock()
	k := c.keyOf(p)
	if k == nil {
		c.mu.Unlock()
		return
	}
	c.prune(k)
	f(k)
	// shortcut: writes the file on every request, about 10 ms; batch it if a request ever waits visibly
	if err := settings.WriteJSONAtomic(c.dir, file, state{Version: 1, Keys: c.keys}); err != nil {
		log.Printf("%s: not saved", file)
	}
	c.mu.Unlock()

	c.emitMu.Lock()
	defer c.emitMu.Unlock()
	if c.OnChange != nil {
		c.OnChange(c.Left())
	}
}

// Left is the estimate as of now.
func (c *Counter) Left() Left {
	c.mu.Lock()
	defer c.mu.Unlock()
	now := c.now()
	left := func(k *keyState) int {
		switch {
		case k.Higher:
			return -1
		case k.LimitedAt != 0 && within(k.LimitedAt, now): // the vendor said 429
			return 0
		}
		n := 0
		for _, x := range k.Calls {
			if within(x.At, now) {
				n++
			}
		}
		return max(0, Limit-n)
	}
	return Left{Giphy: left(c.keys[provider.GIPHY]), Klipy: left(c.keys[provider.Klipy])}
}
