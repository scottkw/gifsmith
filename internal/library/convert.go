package library

// Release 1.0.x wrote version 1 lists, with every field of every item. load has convert rewrite
// one as version 2. The old bytes are on disk as <name>.json.v1.bak before the list is replaced.
// 1.0.1 cannot read version 2.

import (
	"bytes"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"

	"gifsmith/internal/settings"
)

// The steps of the backup, as variables so that tests can make each one fail.
var (
	backupWrite = (*os.File).Write
	backupSync  = (*os.File).Sync
	backupClose = (*os.File).Close
	backupLink  = os.Link
)

// convert replaces name.json, whose bytes are old, with a version 2 file of items. It writes the
// list directly, not through write: converting never drops an entry, whatever the cap says.
func (s *Store) convert(name string, old []byte, items []Entry) error {
	file := name + ".json"
	if err := s.backup(file, old); err != nil {
		return fmt.Errorf("backup: %w", err)
	}
	if d, err := os.Open(s.Dir); err == nil { // best effort: the backup's name is on disk before the replace
		_ = d.Sync()
		_ = d.Close()
	}
	return settings.WriteJSONAtomic(s.Dir, file, onDisk(items))
}

// backup leaves a synced copy of b beside file, without ever replacing one that is there.
func (s *Store) backup(file string, b []byte) error {
	now := s.clock()
	// An identical backup is used again. It counts as new: its age is its modification time.
	for _, name := range s.files(file + ".v1*.bak") {
		path := filepath.Join(s.Dir, name)
		if have, err := os.ReadFile(path); err == nil && bytes.Equal(have, b) {
			return os.Chtimes(path, now, now)
		}
	}
	f, err := os.CreateTemp(s.Dir, file+".*.tmp")
	if err != nil {
		return err
	}
	tmp := f.Name()
	defer func() { _ = os.Remove(tmp) }()
	_, err = backupWrite(f, b)
	if err == nil {
		err = f.Chmod(0o600)
	}
	if err == nil {
		err = backupSync(f)
	}
	if cerr := backupClose(f); err == nil {
		err = cerr
	}
	if err != nil {
		return err
	}
	// Link, not Rename: it never replaces a file. Other content under the first name (the user went
	// back to 1.0.1 and forward again, or a damaged copy) gets a dated name beside it.
	for _, name := range []string{file + ".v1.bak", fmt.Sprintf("%s.v1.%d.bak", file, now.Unix())} {
		path := filepath.Join(s.Dir, name)
		if err = backupLink(tmp, path); err == nil {
			return os.Chtimes(path, now, now)
		}
		if !errors.Is(err, fs.ErrExist) {
			break
		}
	}
	return err
}

// files are the names of the regular files in Dir that match one of the patterns.
func (s *Store) files(patterns ...string) []string {
	entries, _ := os.ReadDir(s.Dir)
	var out []string
	for _, e := range entries {
		match := func(p string) bool { ok, _ := filepath.Match(p, e.Name()); return ok }
		if e.Type().IsRegular() && slices.ContainsFunc(patterns, match) {
			out = append(out, e.Name())
		}
	}
	return out
}
