package services

import (
	"cmp"
	"context"
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode"

	"gifsmith/internal/library"
	"gifsmith/internal/provider"
)

// menuNameRunes is the longest name in a menu bar Recents row; AppKit does not shorten menu items.
const menuNameRunes = 40

// MenuEntry is one recent before it is turned into a row. Key is "provider:id".
type MenuEntry struct {
	Key, Name string
	At        time.Time
	Ad        bool
}

// MenuRow is one clickable row of the menu bar Recents submenu.
type MenuRow struct{ Key, Label string }

// MenuGroup is one provider's rows, newest first, under its header.
type MenuGroup struct {
	Header string
	Rows   []MenuRow
}

// MenuRows labels one provider's entries (newest first) as name · time · Ad. Rows that would read
// the same get (2), (3) from the second newest on. Times are shown in now's location.
func MenuRows(entries []MenuEntry, now time.Time) []MenuRow {
	rows := make([]MenuRow, len(entries))
	seen := map[string]int{}
	for i, e := range entries {
		label := menuTime(e.At.In(now.Location()), now)
		if name := menuName(e.Name); name != "" {
			label = name + " · " + label
		}
		if e.Ad {
			label += " · Ad"
		}
		seen[label]++
		if n := seen[label]; n > 1 {
			label = fmt.Sprintf("%s (%d)", label, n)
		}
		rows[i] = MenuRow{e.Key, label}
	}
	return rows
}

// menuName is one line of at most menuNameRunes. Valid UTF-8 and cut by runes: AppKit raises an
// exception on a title that is not valid UTF-8.
func menuName(s string) string {
	s = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || unicode.Is(unicode.Bidi_Control, r) {
			return ' '
		}
		return r
	}, strings.ToValidUTF8(s, "\uFFFD"))
	s = strings.Join(strings.Fields(s), " ")
	if r := []rune(s); len(r) > menuNameRunes {
		return strings.TrimRight(string(r[:menuNameRunes-1]), " ") + "…"
	}
	return s
}

func menuTime(at, now time.Time) string {
	y, m, d := now.Date()
	switch ay, am, ad := at.Date(); {
	case ay == y && am == m && ad == d:
		return at.Format("15:04")
	case ay == y:
		return at.Format("Jan 2, 15:04")
	}
	return at.Format("Jan 2, 2006, 15:04")
}

// menuRecentRows is how many recents of each provider the menu bar shows.
const menuRecentRows = 5

// recentKey is a recent's identity in the menu: "provider:id".
func recentKey(g provider.Gif) string { return string(g.Provider) + ":" + g.ID }

// menuRecents turns the saved lists into the Recents submenu: up to menuRecentRows rows per provider
// in tab order, newest first as the list is, or one line that says why there are none.
func menuRecents(snap library.Snapshot, now time.Time) ([]MenuGroup, string) {
	if slices.Contains(snap.Unreadable, "recents") {
		return nil, "Couldn't load Recents. Reopen Gifsmith."
	}
	if len(snap.Recents) == 0 {
		return nil, "No recent GIFs"
	}
	var groups []MenuGroup
	for _, p := range []struct {
		id     provider.ID
		header string
	}{{provider.GIPHY, "GIPHY"}, {provider.Clips, "Clips"}, {provider.Klipy, "Klipy"}, {provider.FinerGifs, "Finer Gifs"}} {
		var entries []MenuEntry
		for _, e := range snap.Recents {
			if e.Gif.Provider == p.id && len(entries) < menuRecentRows {
				// The Store keeps no title for GIPHY and Clips, and a search text for nothing else.
				entries = append(entries, MenuEntry{recentKey(e.Gif), cmp.Or(e.Query, e.Gif.Title), time.UnixMilli(e.At), e.Gif.Ad})
			}
		}
		groups = append(groups, MenuGroup{p.header, MenuRows(entries, now)})
	}
	return groups, ""
}

// RunMenuRecents keeps the menu bar Recents current until ctx ends: at once, after every signal on
// changed, and when the local date changes, because the labels show times relative to today. The
// lists are read only then, so an unreadable file is not read and logged every minute.
func RunMenuRecents(ctx context.Context, snapshot func() library.Snapshot, changed <-chan struct{}, now func() time.Time, set func([]MenuGroup, string)) {
	tick := time.NewTicker(time.Minute)
	defer tick.Stop()
	for {
		t := now()
		set(menuRecents(snapshot(), t))
		day := t.Format(time.DateOnly)
		for wait := true; wait; {
			select {
			case <-ctx.Done():
				return
			case <-changed:
				wait = false
			case <-tick.C:
				wait = now().Format(time.DateOnly) == day
			}
		}
	}
}
