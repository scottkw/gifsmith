package services

import (
	"context"
	"fmt"
	"reflect"
	"slices"
	"strings"
	"sync"
	"testing"
	"testing/synctest"
	"time"

	"gifsmith/internal/library"
	"gifsmith/internal/provider"
)

func TestMenuRows(t *testing.T) {
	loc := time.FixedZone("x", -6*3600)
	now := time.Date(2026, 12, 29, 15, 0, 0, 0, loc)
	// Stored times are UTC: the rows must show them in now's location.
	at := func(y int, m time.Month, d, h, mi int) time.Time { return time.Date(y, m, d, h, mi, 0, 0, loc).UTC() }
	rows := MenuRows([]MenuEntry{
		{"giphy:a", "cat typing", at(2026, 12, 29, 14, 32), false},
		{"giphy:b", "cat typing", at(2026, 12, 29, 14, 32), false},
		{"giphy:c", "cat typing", at(2026, 12, 29, 14, 32), false},
		{"giphy:d", "", at(2026, 12, 29, 14, 5), false},
		{"clips:e", "good morning", at(2026, 12, 28, 9, 10), false},
		{"clips:f", "late", at(2026, 12, 28, 23, 30), false}, // Dec 29 in UTC
		{"klipy:g", "Monday Mood", at(2026, 12, 29, 11, 47), true},
		{"klipy:h", "Monday Mood", at(2026, 12, 29, 11, 47), true},
		{"klipy:i", "", at(2026, 12, 29, 11, 47), true},
		{"finergifs:j", "That's what she said", at(2025, 12, 31, 23, 59), false},
	}, now)
	want := []MenuRow{
		{"giphy:a", "cat typing · 14:32"},
		{"giphy:b", "cat typing · 14:32 (2)"},
		{"giphy:c", "cat typing · 14:32 (3)"},
		{"giphy:d", "14:05"},
		{"clips:e", "good morning · Dec 28, 09:10"},
		{"clips:f", "late · Dec 28, 23:30"},
		{"klipy:g", "Monday Mood · 11:47 · Ad"},
		{"klipy:h", "Monday Mood · 11:47 · Ad (2)"},
		{"klipy:i", "11:47 · Ad"},
		{"finergifs:j", "That's what she said · Dec 31, 2025, 23:59"},
	}
	if !slices.Equal(rows, want) {
		t.Errorf("rows = %q\nwant %q", rows, want)
	}
}

func TestMenuRowsName(t *testing.T) {
	now := time.Date(2026, 12, 29, 15, 0, 0, 0, time.UTC)
	a := func(n int) string { return strings.Repeat("a", n) }
	for _, c := range []struct{ name, want string }{
		{" good\n\nmorning\tto   you\r\n", "good morning to you · 15:00"},
		{"x\x00y\x1bz\u007fw", "x y z w · 15:00"},
		// Bidirectional controls would reorder the rest of the row, the time and Ad included.
		{"a\u202eb\u2066c\u2069\u200fd\u061ce", "a b c d e · 15:00"},
		{"\xff\xfeok\xc3", "\ufffdok\ufffd · 15:00"},
		{" \n\t ", "15:00"},
		{a(40), a(40) + " · 15:00"},
		{strings.Repeat("é", 41), strings.Repeat("é", 39) + "… · 15:00"},
		{a(38) + " bcd", a(38) + "… · 15:00"},
		{strings.Repeat("😀", 500), strings.Repeat("😀", 39) + "… · 15:00"},
	} {
		got := MenuRows([]MenuEntry{{Key: "klipy:a", Name: c.name, At: now}}, now)
		if want := []MenuRow{{"klipy:a", c.want}}; !slices.Equal(got, want) {
			t.Errorf("name %q: rows = %q, want %q", c.name, got, want)
		}
	}
}

// recentAt is a saved recent as Store.Snapshot hands it out: GIPHY and Clips have no title.
func recentAt(p provider.ID, id, name string, at time.Time) library.Entry {
	e := library.Entry{Gif: provider.Gif{Provider: p, ID: id}, At: at.UnixMilli()}
	if p == provider.GIPHY || p == provider.Clips {
		e.Query = name
	} else {
		e.Gif.Title = name
	}
	return e
}

func TestMenuRecents(t *testing.T) {
	now := time.Date(2026, 12, 29, 15, 0, 0, 0, time.UTC)
	at := func(min int) time.Time { return now.Add(time.Duration(min-60) * time.Minute) } // 14:00 + min
	ad := recentAt(provider.Klipy, "k2", "Sponsored", at(3))
	ad.Gif.Ad = true
	snap := library.Snapshot{Recents: []library.Entry{
		recentAt(provider.FinerGifs, "f1", "That's what she said", at(30)),
		recentAt(provider.GIPHY, "g1", "cat typing", at(29)),
		recentAt(provider.Klipy, "k1", "Monday Mood", at(28)),
		recentAt(provider.GIPHY, "g2", "", at(27)),
		recentAt(provider.Clips, "c1", "good morning", at(26)),
		recentAt(provider.GIPHY, "g3", "three", at(25)),
		recentAt(provider.GIPHY, "g4", "four", at(24)),
		recentAt(provider.GIPHY, "g5", "five", at(23)),
		recentAt(provider.GIPHY, "g6", "six", at(22)),
		recentAt(provider.GIPHY, "g7", "seven", at(21)),
		ad,
	}}
	want := []MenuGroup{
		{"GIPHY", []MenuRow{
			{"giphy:g1", "cat typing · 14:29"}, {"giphy:g2", "14:27"}, {"giphy:g3", "three · 14:25"},
			{"giphy:g4", "four · 14:24"}, {"giphy:g5", "five · 14:23"},
		}},
		{"Clips", []MenuRow{{"clips:c1", "good morning · 14:26"}}},
		{"Klipy", []MenuRow{{"klipy:k1", "Monday Mood · 14:28"}, {"klipy:k2", "Sponsored · 14:03 · Ad"}}},
		{"Finer Gifs", []MenuRow{{"finergifs:f1", "That's what she said · 14:30"}}},
	}
	check := func(step string, snap library.Snapshot, want []MenuGroup, wantNote string) {
		t.Helper()
		groups, note := menuRecents(snap, now)
		if note != wantNote || !reflect.DeepEqual(groups, want) {
			t.Errorf("%s: note %q, groups %q\nwant note %q, groups %q", step, note, groups, wantNote, want)
		}
	}
	check("all providers", snap, want, "")
	snap.Unreadable = []string{"favorites", "searches"}
	check("other files unreadable", snap, want, "")
	snap.Unreadable = []string{"recents"}
	check("unreadable", snap, nil, "Couldn't load Recents. Reopen Gifsmith.")
	check("empty", library.Snapshot{}, nil, "No recent GIFs")

	groups, _ := menuRecents(library.Snapshot{Recents: []library.Entry{recentAt(provider.Klipy, "k1", "x", now)}}, now)
	for _, g := range groups {
		if (len(g.Rows) > 0) != (g.Header == "Klipy") {
			t.Errorf("only Klipy has a recent: %s has %d rows", g.Header, len(g.Rows))
		}
	}
}

// menuLog is what RunMenuRecents handed to the menu.
type menuLog struct {
	mu     sync.Mutex
	labels [][]string // one per call: the note, then every row label
}

func (m *menuLog) set(groups []MenuGroup, note string) {
	out := []string{}
	if note != "" {
		out = append(out, note)
	}
	for _, g := range groups {
		for _, r := range g.Rows {
			out = append(out, r.Label)
		}
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	m.labels = append(m.labels, out)
}

// take returns the calls since the last take.
func (m *menuLog) take() [][]string {
	m.mu.Lock()
	defer m.mu.Unlock()
	out := m.labels
	m.labels = nil
	return out
}

func TestRunMenuRecents(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		start := time.Date(2026, 12, 29, 23, 50, 30, 0, time.UTC)
		began := time.Now()
		now := func() time.Time { return start.Add(time.Since(began)) }
		sleepUntil := func(at time.Time) { time.Sleep(at.Sub(now())); synctest.Wait() }

		var mu sync.Mutex
		snap := library.Snapshot{Recents: []library.Entry{recentAt(provider.Klipy, "a", "first", start)}}
		reads := 0
		changed := make(chan struct{}, 1)
		var menu menuLog
		check := func(step string, wantReads int, want ...[]string) {
			t.Helper()
			synctest.Wait()
			mu.Lock()
			defer mu.Unlock()
			if got := menu.take(); !reflect.DeepEqual(got, want) || reads != wantReads {
				t.Errorf("%s: set %q with %d reads, want %q with %d", step, got, reads, want, wantReads)
			}
			reads = 0
		}

		ctx, cancel := context.WithCancel(context.Background())
		done := make(chan struct{})
		go func() {
			defer close(done)
			RunMenuRecents(ctx, func() library.Snapshot {
				mu.Lock()
				defer mu.Unlock()
				reads++
				return snap
			}, changed, now, menu.set)
		}()
		check("at once", 1, []string{"first · 23:50"})

		mu.Lock()
		snap.Recents = []library.Entry{recentAt(provider.Klipy, "b", "second", start)}
		mu.Unlock()
		changed <- struct{}{}
		check("after a signal", 1, []string{"second · 23:50"})

		sleepUntil(time.Date(2026, 12, 29, 23, 59, 59, 0, time.UTC))
		check("the same day", 0) // no read either: an unreadable file is not read every minute
		sleepUntil(time.Date(2026, 12, 30, 0, 1, 0, 0, time.UTC))
		check("after midnight", 1, []string{"second · Dec 29, 23:50"})
		sleepUntil(time.Date(2026, 12, 30, 12, 0, 0, 0, time.UTC))
		check("the rest of that day", 0)

		cancel()
		synctest.Wait()
		select {
		case <-done:
		default:
			t.Error("the loop outlived its context")
		}
	})
}

// The wiring main.go uses: a real Store, whose changes reach the menu while copies go on.
func TestRunMenuRecentsFollowsStore(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		lib := &library.Store{Dir: t.TempDir(), Changed: make(chan struct{}, 1)}
		var menu menuLog
		last := func() []string {
			t.Helper()
			synctest.Wait()
			got := menu.take()
			if len(got) == 0 {
				t.Fatal("the menu was not set")
			}
			return got[len(got)-1]
		}
		ctx, cancel := context.WithCancel(context.Background())
		defer cancel()
		go RunMenuRecents(ctx, lib.Snapshot, lib.Changed, time.Now, menu.set)
		if got := last(); !slices.Equal(got, []string{"No recent GIFs"}) {
			t.Errorf("empty library: %q", got)
		}

		var wg sync.WaitGroup
		for i := range 8 {
			wg.Go(func() {
				if err := lib.Touch(provider.Gif{Provider: provider.GIPHY, ID: fmt.Sprint(i), Query: "cats"}); err != nil {
					t.Error(err)
				}
			})
		}
		wg.Wait()
		if got := last(); len(got) != 5 {
			t.Errorf("after 8 copies: %q, want 5 rows", got)
		}
		time.Sleep(time.Second)
		if err := lib.Touch(provider.Gif{Provider: provider.GIPHY, ID: "new", Query: "a moment ago"}); err != nil {
			t.Fatal(err)
		}
		if got := last(); !strings.HasPrefix(got[0], "a moment ago · ") {
			t.Errorf("the GIF just used is not the first row: %q", got)
		}
	})
}
