package services

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"

	"gifsmith/internal/provider"
)

// The events of the order matrix, one letter each:
//
//	M second menu click   C panel copy   P panel paste   S panel square copy   T panel text copy
//	D download            R the running panel action ends                      Q the app quits
//
// The first click is in one of four states when the events begin: looking up, downloading, or waiting
// behind a panel action that is still running (a download, or a paste asked for before the click).
func TestRecentCopyEveryOrderOfEvents(t *testing.T) {
	for _, state := range []string{"lookup", "downloading", "behind a download", "behind a paste"} {
		alphabet := "MCPSTD"
		if strings.HasPrefix(state, "behind") {
			alphabet += "R"
		}
		for _, events := range orders(alphabet) {
			t.Run(state+" "+events, func(t *testing.T) {
				t.Parallel()
				runOrder(t, state, events)
			})
		}
	}
}

// orders is every sequence of up to three different events, and every one of up to two followed by Q.
func orders(alphabet string) []string {
	out := []string{""}
	for i := 0; i < len(out); i++ {
		if len(out[i]) == 3 {
			continue
		}
		for _, e := range alphabet {
			if !strings.ContainsRune(out[i], e) {
				out = append(out, out[i]+string(e))
			}
		}
	}
	for _, o := range slices.Clone(out) {
		if len(o) < 3 {
			out = append(out, o+"Q")
		}
	}
	return out
}

// runOrder plays one order and checks the clipboard's writes, all of them, against the rule: the
// last thing asked for is written, nothing older after it, and nothing is refused except a second
// panel action while one runs.
func runOrder(t *testing.T, state, events string) {
	r := newMenuRig(t)
	ctx := context.Background()
	item := func(id, title string) provider.Gif { return r.item(provider.FinerGifs, id, title) }

	var (
		want    []string // every clipboard write, in order
		pending string   // the file the newest menu click has still to write ("" = none)
		clicks  []<-chan struct{}
		first   uint64     = 1
		asked   uint64     // menu clicks and panel requests so far
		stopped bool       // a panel request came while the newest click had not finished
		running chan error // the panel action the first click waits behind
		ran     string     // what it writes
		saving  chan error // a download that waits for the menu
		release []func()
	)
	finishRunning := func() {
		if running == nil {
			return
		}
		release[0]()
		if err := result(t, running, "the running panel action"); err != nil {
			t.Fatalf("the running action: %v", err)
		}
		running = nil
		if ran != "" {
			want = append(want, ran)
		}
	}
	written := func() { // the newest click has run to its end
		if pending != "" {
			await(t, clicks[len(clicks)-1], "the click")
			want, pending = append(want, pending), ""
		}
	}

	firstKey := "giphy:giphy-1"
	firstFile := "giphy-moment-1.gif"
	lookup := func() {}
	switch state {
	case "lookup":
		g, _ := r.holdLookup(true, nil)
		lookup = g.release
		clicks = append(clicks, r.click(firstKey))
		await(t, g.reached, "the lookup")
	case "downloading":
		firstKey, firstFile = "klipy:klipy-1", "klipy-pick.gif"
		download := r.hold("klipy-1")
		release = append(release, download.release)
		clicks = append(clicks, r.click(firstKey))
		await(t, download.reached, "the menu's download")
	default:
		download := r.hold("running-1")
		release = append(release, download.release)
		running = make(chan error, 1)
		act := r.s.Paste
		if state == "behind a download" {
			act = func(ctx context.Context, g provider.Gif) (Result, error) {
				_, err := r.s.Download(ctx, g)
				return Result{}, err
			}
		} else {
			ran, first = "running-pick.gif", 2
		}
		out := running
		go func() {
			_, err := act(ctx, item("running-1", "Running pick"))
			out <- err
		}()
		await(t, download.reached, "the panel action's download")
		clicks = append(clicks, r.click(firstKey))
		r.counted(first)
	}
	pending, asked = firstFile, first

	// A panel copy or paste: refused while another panel action runs, else done when it returns.
	panel := func(file string, act func() (Result, error)) {
		_, err := act()
		if running != nil {
			if !errors.Is(err, ErrBusy) {
				t.Fatalf("a second panel action: err = %v, want busy", err)
			}
			return
		}
		if err != nil {
			t.Fatalf("panel request refused: %v", err)
		}
		asked++
		stopped = stopped || pending != ""
		pending = ""
		want = append(want, file)
	}
	quit := false
	for _, e := range events {
		switch e {
		case 'M':
			pending, stopped = "other-pick.gif", false
			clicks = append(clicks, r.click("finergifs:other-1"))
			asked++
			r.counted(asked)
			if running == nil {
				written()
			}
			if saving != nil { // the click before it is stopped: the download that waited runs now
				if err := result(t, saving, "the waiting download"); err != nil {
					t.Fatalf("the waiting download: %v", err)
				}
				saving = nil
			}
		case 'C':
			panel("copy-pick.gif", func() (Result, error) { return r.s.Copy(ctx, item("copy-1", "Copy pick")) })
		case 'P':
			panel("paste-pick.gif", func() (Result, error) { return r.s.Paste(ctx, item("paste-1", "Paste pick")) })
		case 'S':
			panel("wide-pick-square.gif", func() (Result, error) { return r.s.CopySquare(ctx, item("wide-1", "Wide pick")) })
		case 'T':
			panel(r.media+"text-1.gif", func() (Result, error) { return r.s.CopyText(ctx, item("text-1", "Text pick"), "link") })
		case 'D':
			done := make(chan error, 1)
			save := func() {
				_, err := r.s.Download(ctx, item("dl-1", "Download pick"))
				done <- err
			}
			switch {
			case running != nil:
				save()
				if err := result(t, done, "the download"); !errors.Is(err, ErrBusy) {
					t.Fatalf("a second panel action: err = %v, want busy", err)
				}
			case state == "downloading" && pending == firstFile: // waits for the menu copy
				saving = done
				go save()
				r.waiting()
			default:
				save()
				if err := result(t, done, "the download"); err != nil {
					t.Fatalf("download: %v", err)
				}
			}
		case 'R':
			finishRunning()
			written()
		case 'Q':
			quit = true
			r.quit()
			for _, c := range clicks { // before anything is released: no wait outlives the app
				await(t, c, "a click to end at quit")
			}
			pending = ""
		}
	}
	finishRunning()
	lookup()
	for _, f := range release {
		f()
	}
	written()
	for _, c := range clicks {
		await(t, c, "a click")
	}
	if saving != nil {
		if err := result(t, saving, "the waiting download"); err != nil {
			t.Fatalf("the waiting download: %v", err)
		}
	}

	if got := r.writes(); !slices.Equal(got, want) {
		t.Errorf("clipboard writes = %q, want %q", got, want)
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.fails != nil && !quit {
		t.Errorf("reports = %+v", r.fails)
	}
	if last := r.texts[len(r.texts)-1]; !quit {
		if wantLast := map[bool]string{false: copied, true: cleared}[stopped]; last != wantLast {
			t.Errorf("menu bar ends on %q, want %q (%q)", last, wantLast, r.texts)
		}
	}
}

// requests is how many clipboard requests have taken a number.
func requests(s *ActionService) uint64 {
	s.turn.mu.Lock()
	defer s.turn.mu.Unlock()
	return s.turn.latest
}

// someoneWaits reports a caller that waits for a turn.
func someoneWaits(s *ActionService) bool {
	s.turn.mu.Lock()
	defer s.turn.mu.Unlock()
	return s.turn.freed != nil
}

// occupy stands for a panel action that is running.
func occupy(s *ActionService) func() {
	s.turn.mu.Lock()
	defer s.turn.mu.Unlock()
	s.turn.panel = true
	return func() { s.turn.release(&s.turn.panel) }
}
