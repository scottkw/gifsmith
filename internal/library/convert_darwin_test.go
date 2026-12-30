package library

// Real failures of the writes, with no hook in the code: a file size limit stands in for a full
// disk, and chflags uchg makes the rename over a list fail.

import (
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"reflect"
	"syscall"
	"testing"
)

// ownProcess runs the calling test again in a child process and reports true in the parent, which
// then returns: fileLimit holds for the whole process and would also stop go test's own log.
func ownProcess(t *testing.T) bool {
	t.Helper()
	const mark = "LIBRARY_TEST_CHILD"
	if os.Getenv(mark) != "" {
		return false
	}
	cmd := exec.Command(os.Args[0], "-test.run=^"+t.Name()+"$")
	cmd.Env = append(os.Environ(), mark+"=1")
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Errorf("%v\n%s", err, out)
	}
	return true
}

// fileLimit stops every file of this process at n bytes until the returned func runs.
func fileLimit(t *testing.T, n uint64) (restore func()) {
	t.Helper()
	var old syscall.Rlimit
	if err := syscall.Getrlimit(syscall.RLIMIT_FSIZE, &old); err != nil {
		t.Fatal(err)
	}
	signal.Ignore(syscall.SIGXFSZ) // the write then fails with EFBIG
	restore = func() {
		_ = syscall.Setrlimit(syscall.RLIMIT_FSIZE, &old)
		signal.Reset(syscall.SIGXFSZ)
	}
	t.Cleanup(restore)
	if err := syscall.Setrlimit(syscall.RLIMIT_FSIZE, &syscall.Rlimit{Cur: n, Max: old.Max}); err != nil {
		t.Fatal(err)
	}
	return restore
}

func TestBackupFullDisk(t *testing.T) {
	if ownProcess(t) {
		return
	}
	s := newStore(t)
	fav, rec := pair(t, s)
	before := state(t, s.Dir)
	restore := fileLimit(t, 1000)
	refused(t, s, "full disk")
	restore()
	if got := state(t, s.Dir); !reflect.DeepEqual(got, before) {
		t.Errorf("files %v, want the two old ones, byte for byte", names(t, s.Dir))
	}
	converted(t, s, fav, rec)
}

func TestConvertMainWriteFails(t *testing.T) {
	if ownProcess(t) {
		return
	}
	s := newStore(t)
	fav, rec := pair(t, s)
	put(t, s.Dir, "favorites.json.v1.bak", oldFile(t, fav))
	put(t, s.Dir, "recents.json.v1.bak", oldFile(t, rec))
	before := state(t, s.Dir)
	restore := fileLimit(t, 100) // the backups are there already: only the version 2 write is left
	refused(t, s, "main write")
	restore()
	if got := state(t, s.Dir); !reflect.DeepEqual(got, before) {
		t.Errorf("files %v, want the lists and backups unchanged", names(t, s.Dir))
	}
	converted(t, s, fav, rec)
}

func TestConvertRenameFails(t *testing.T) {
	s := newStore(t)
	fav, rec := pair(t, s)
	lock := func(flags int) {
		for _, n := range []string{"favorites.json", "recents.json"} {
			if err := syscall.Chflags(filepath.Join(s.Dir, n), flags); err != nil && !os.IsNotExist(err) {
				t.Error(err)
			}
		}
	}
	t.Cleanup(func() { lock(0) })
	lock(0x2) // UF_IMMUTABLE: readable, but nothing can be renamed over it
	refused(t, s, "rename")
	want := map[string]string{
		"favorites.json": string(oldFile(t, fav)), "favorites.json.v1.bak": string(oldFile(t, fav)),
		"recents.json": string(oldFile(t, rec)), "recents.json.v1.bak": string(oldFile(t, rec)),
	}
	if got := state(t, s.Dir); !reflect.DeepEqual(got, want) {
		t.Errorf("files %v, want both lists unchanged, their backups and no temp file", names(t, s.Dir))
	}
	lock(0)
	converted(t, s, fav, rec)
}
