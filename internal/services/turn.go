package services

import (
	"context"
	"sync"
)

// turn decides who acts: one panel action at a time, and the menu bar copy only while no panel action
// runs. It also numbers the clipboard requests: each panel copy or paste and each menu bar click takes
// a number, and a menu copy whose number is no longer the latest writes nothing. Requests are counted,
// not finished writes: the order in which the user asked decides, not the order in which downloads end.
type turn struct {
	mu     sync.Mutex // guards the fields below; never taken on the main thread
	latest uint64
	panel  bool          // a panel action has the turn; a copy or paste has it from the moment it asks
	menu   bool          // the menu copy has it, to write or to report its failure
	stop   func()        // ends the newest menu click: cancels it, takes Copying… down; nil once it ended
	freed  chan struct{} // closed when panel or menu turns false; nil while nobody waits
}

// wait lets go of mu until a turn is given back; false means ctx ended first. mu is held again either way.
func (t *turn) wait(ctx context.Context) bool {
	if t.freed == nil {
		t.freed = make(chan struct{})
	}
	freed := t.freed
	t.mu.Unlock()
	defer t.mu.Lock()
	select {
	case <-freed:
		return true
	case <-ctx.Done():
		return false
	}
}

// release gives back the turn that held stands for and wakes whoever waits. mu is not held.
func (t *turn) release(held *bool) {
	t.mu.Lock()
	defer t.mu.Unlock()
	*held = false
	if t.freed != nil {
		close(t.freed)
		t.freed = nil
	}
}

// write is the turn of a panel copy or paste. A second panel action is refused; a menu copy is no
// reason to refuse: this request is newer, so the click is stopped, and a write it is already in is
// waited for.
func (t *turn) write(ctx context.Context) (done func(), err error) {
	t.mu.Lock()
	if t.panel {
		t.mu.Unlock()
		return nil, ErrBusy
	}
	t.panel = true
	t.latest++
	if t.stop != nil {
		t.stop()
		t.stop = nil
	}
	for t.menu {
		if !t.wait(ctx) {
			t.mu.Unlock()
			t.release(&t.panel)
			return nil, ctx.Err()
		}
	}
	t.mu.Unlock()
	return func() { t.release(&t.panel) }, nil
}

// use is the turn of a panel action that leaves the clipboard alone (download, open): it stops no
// menu copy, it waits for it. It holds nothing while it waits, so a copy or paste asked for meanwhile
// is not refused and goes first.
func (t *turn) use(ctx context.Context) (done func(), err error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.panel {
		return nil, ErrBusy
	}
	for t.menu || t.panel {
		if !t.wait(ctx) {
			return nil, ctx.Err()
		}
	}
	t.panel = true
	return func() { t.release(&t.panel) }, nil
}

// click numbers a menu bar click and ends the one before; start runs in the same step, so nothing
// that stops this click can come between the two.
func (t *turn) click(stop, start func()) uint64 {
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.stop != nil {
		t.stop()
	}
	t.latest++
	t.stop = stop
	start()
	return t.latest
}

// clicked reports a menu click that has not ended.
func (t *turn) clicked() bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.stop != nil
}

// menuTurn waits for the panel action and for the menu copy before, and is then the menu's turn. nil:
// request n was overtaken, or ctx ended while it waited.
func (t *turn) menuTurn(ctx context.Context, n uint64) (done func()) {
	t.mu.Lock()
	defer t.mu.Unlock()
	for t.latest == n && (t.panel || t.menu) {
		if !t.wait(ctx) {
			return nil
		}
	}
	if t.latest != n {
		return nil
	}
	t.menu = true
	return func() { t.release(&t.menu) }
}

// ifLatest runs f if n is still the newest request; no other request arrives while f runs.
func (t *turn) ifLatest(n uint64, f func()) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.latest == n {
		f()
	}
}
