package services

import (
	"slices"
	"strings"
	"testing"
	"time"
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
	var got []MenuRow
	got = append(got, rows...)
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
	if !slices.Equal(got, want) {
		t.Errorf("rows = %q\nwant %q", got, want)
	}
}

func TestMenuRowsName(t *testing.T) {
	now := time.Date(2026, 12, 29, 15, 0, 0, 0, time.UTC)
	a := func(n int) string { return strings.Repeat("a", n) }
	for _, c := range []struct{ name, want string }{
		{" good\n\nmorning\tto   you\r\n", "good morning to you · 15:00"},
		{"x\x00y\x1bz\u007fw", "x y z w · 15:00"},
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
