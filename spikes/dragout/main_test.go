//go:build dragspike && darwin

package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestDeletesOnlyItsOwnFiles(t *testing.T) {
	dir, outside := t.TempDir(), t.TempDir()
	keep := []string{
		filepath.Join(dir, "notes.gif"), filepath.Join(dir, "spike-1.gif.txt"), filepath.Join(dir, "spike-x.mp4"),
		filepath.Join(outside, "spike-1.gif"),
	}
	own := filepath.Join(dir, "spike-7.gif")
	for _, p := range append(keep, own) {
		if err := os.WriteFile(p, []byte("x"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Mkdir(filepath.Join(dir, "spike-2.gif"), 0o700); err != nil {
		t.Fatal(err)
	}
	for _, p := range append(keep, filepath.Join(dir, "..", filepath.Base(outside), "spike-1.gif")) {
		if deleteDragFile(p, dir) == nil {
			t.Errorf("deleted %s", p)
		}
	}
	if err := copyNew(keep[0], own); err == nil {
		t.Error("copyNew overwrote a file")
	}
	if err := clearDragFiles(dir); err != nil {
		t.Fatal(err)
	}
	for _, p := range append(keep, filepath.Join(dir, "spike-2.gif")) {
		if _, err := os.Stat(p); err != nil {
			t.Errorf("gone: %s", p)
		}
	}
	if _, err := os.Stat(own); err == nil {
		t.Error("spike-7.gif was not cleared")
	}
}

func TestPageMessages(t *testing.T) {
	for _, m := range []string{"ready", "hide", "drag:slow", "page: click tile=gif buttons=0"} {
		if !pageMessage.MatchString(m) {
			t.Errorf("refused %q", m)
		}
	}
	for _, m := range []string{"drag:/etc/passwd", "drag:gif\nx", "page: \n", "quit", ""} {
		if pageMessage.MatchString(m) {
			t.Errorf("accepted %q", m)
		}
	}
}
