package budget

import (
	"bytes"
	"log"
	"os"
	"path/filepath"
	"testing"
	"time"

	"gifsmith/internal/provider"
)

type clock struct{ t time.Time }

func (c *clock) now() time.Time      { return c.t }
func (c *clock) add(d time.Duration) { c.t = c.t.Add(d) }

func newClock() *clock { return &clock{time.Date(2026, 12, 29, 12, 0, 0, 0, time.UTC)} }

func want(t *testing.T, c *Counter, giphy, klipy int) {
	t.Helper()
	if got := c.Left(); got != (Left{Giphy: giphy, Klipy: klipy}) {
		t.Errorf("Left = %+v, want giphy %d klipy %d", got, giphy, klipy)
	}
}

func captureLog(t *testing.T) *bytes.Buffer {
	t.Helper()
	var buf bytes.Buffer
	log.SetOutput(&buf)
	t.Cleanup(func() { log.SetOutput(os.Stderr) })
	return &buf
}

func TestGiphyAndClipsShareACount(t *testing.T) {
	c := Open(t.TempDir(), newClock().now)
	var told []Left
	c.OnChange = func(l Left) { told = append(told, l) }
	want(t, c, 100, 100)
	for range 3 {
		c.Record(provider.GIPHY, 200)
	}
	c.Record(provider.Clips, 200)
	c.Record(provider.Clips, 0) // sent, no answer: it still counts
	want(t, c, 95, 100)
	c.Record(provider.FinerGifs, 200)
	want(t, c, 95, 100)
	if len(told) != 5 || told[4] != (Left{Giphy: 95, Klipy: 100}) {
		t.Errorf("OnChange got %v, want 5 calls ending at 95/100", told)
	}
}

func TestCallsLeaveAfterAnHour(t *testing.T) {
	clk := newClock()
	c := Open(t.TempDir(), clk.now)
	c.Record(provider.Klipy, 200)
	clk.add(59 * time.Minute)
	want(t, c, 100, 99)
	clk.add(2 * time.Minute)
	want(t, c, 100, 100)
}

func TestCountSurvivesAReopen(t *testing.T) {
	dir := t.TempDir()
	clk := newClock()
	c := Open(dir, clk.now)
	c.Record(provider.GIPHY, 200)
	c.Record(provider.GIPHY, 500)
	c.Record(provider.Klipy, 200)
	want(t, Open(dir, clk.now), 98, 99)
	fi, err := os.Stat(filepath.Join(dir, "budget.json"))
	if err != nil || fi.Mode().Perm() != 0o600 {
		t.Errorf("budget.json: %v, %v; want mode 0600", fi, err)
	}
	clk.add(61 * time.Minute)
	want(t, Open(dir, clk.now), 100, 100)
	// The clock went backwards: stamps in the future are dropped.
	clk.add(-2 * time.Hour)
	want(t, Open(dir, clk.now), 100, 100)
}

func TestUnreadableFileStartsFull(t *testing.T) {
	for name, body := range map[string]string{
		"not json":        "{nope",
		"unknown version": `{"version":2,"keys":{"giphy":{"calls":[{"at":1,"ok":true}]}}}`,
	} {
		t.Run(name, func(t *testing.T) {
			dir := t.TempDir()
			if err := os.WriteFile(filepath.Join(dir, "budget.json"), []byte(body), 0o600); err != nil {
				t.Fatal(err)
			}
			logs := captureLog(t)
			want(t, Open(dir, nil), 100, 100)
			if n := bytes.Count(logs.Bytes(), []byte("\n")); n != 1 {
				t.Errorf("%d log lines, want 1: %q", n, logs)
			}
		})
	}
	t.Run("missing", func(t *testing.T) {
		logs := captureLog(t)
		want(t, Open(t.TempDir(), nil), 100, 100)
		if logs.Len() != 0 {
			t.Errorf("a missing file logged %q", logs)
		}
	})
}

// A failed write is logged by file name and the count still works for this launch.
func TestWriteFailureIsOnlyLogged(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "a-file")
	if err := os.WriteFile(dir, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	c := Open(dir, nil)
	logs := captureLog(t)
	c.Record(provider.GIPHY, 200)
	c.Reset(provider.Klipy, 1)
	want(t, c, 99, 99)
	if !bytes.Contains(logs.Bytes(), []byte("budget.json")) || bytes.Contains(logs.Bytes(), []byte(dir)) {
		t.Errorf("log = %q, want the file name and no path", logs)
	}
}

func TestReset(t *testing.T) {
	c := Open(t.TempDir(), newClock().now)
	for range 30 {
		c.Record(provider.GIPHY, 200)
		c.Record(provider.Klipy, 200)
	}
	c.Reset(provider.GIPHY, 1)
	want(t, c, 99, 70)
	c.Reset(provider.Klipy, 0)
	want(t, c, 99, 100)
}

func record(c *Counter, n, status int) {
	for range n {
		c.Record(provider.GIPHY, status)
	}
}

func Test429IsZeroUntilASuccess(t *testing.T) {
	clk := newClock()
	c := Open(t.TempDir(), clk.now)
	record(c, 3, 200)
	record(c, 1, 429)
	want(t, c, 0, 100)
	record(c, 1, 500) // a failure that is not a 429 does not clear it
	want(t, c, 0, 100)
	clk.add(59 * time.Second)
	record(c, 1, 200) // sent before the 429 and answered after it: the block still refuses requests
	want(t, c, 0, 100)
	clk.add(time.Second)
	record(c, 1, 200)
	want(t, c, 93, 100) // seven calls in the last hour
}

func Test429EndsAfterAnHour(t *testing.T) {
	dir := t.TempDir()
	clk := newClock()
	c := Open(dir, clk.now)
	record(c, 1, 429)
	clk.add(59 * time.Minute)
	want(t, Open(dir, clk.now), 0, 100)
	clk.add(time.Minute)
	want(t, c, 100, 100)
}

func Test101SuccessesMeanNoEstimate(t *testing.T) {
	dir := t.TempDir()
	clk := newClock()
	c := Open(dir, clk.now)
	record(c, 100, 200)
	want(t, c, 0, 100)
	record(c, 1, 200)
	want(t, c, -1, 100)
	want(t, Open(dir, clk.now), -1, 100) // after a relaunch
	clk.add(5 * time.Hour)
	want(t, Open(dir, clk.now), -1, 100) // and later that day
	c.Reset(provider.GIPHY, 1)           // another key is another limit
	want(t, c, 99, 100)
}

func Test101CallsWithFailuresKeepTheEstimate(t *testing.T) {
	c := Open(t.TempDir(), newClock().now)
	record(c, 100, 200)
	record(c, 1, 500)
	want(t, c, 0, 100)
}

func Test429EndsNoEstimate(t *testing.T) {
	clk := newClock()
	c := Open(t.TempDir(), clk.now)
	record(c, 101, 200)
	record(c, 1, 429)
	want(t, c, 0, 100)
	clk.add(time.Minute)
	record(c, 1, 200) // the 101 before the 429 are no evidence any more
	want(t, c, 0, 100)
}
