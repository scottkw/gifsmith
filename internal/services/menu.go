package services

import (
	"context"
	"fmt"
	"strings"
	"time"
	"unicode"

	"gifsmith/internal/library"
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
		if unicode.IsControl(r) {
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

func menuRecents(library.Snapshot, time.Time) ([]MenuGroup, string) { return nil, "" }

// RunMenuRecents is a stub.
func RunMenuRecents(context.Context, func() library.Snapshot, <-chan struct{}, func() time.Time, func([]MenuGroup, string)) {
}
