package settings

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"log"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"

	"gifsmith/internal/provider"

	"github.com/zalando/go-keyring"
)

// countingStore records Get calls so tests can prove keys are read once.
type countingStore struct {
	*MemoryStore
	gets int
}

func (c *countingStore) Get(a string) (string, error) {
	c.gets++
	return c.MemoryStore.Get(a)
}

func TestMemoryStore(t *testing.T) {
	s := NewMemoryStore()
	if _, err := s.Get("giphy"); !errors.Is(err, ErrNoKey) {
		t.Fatalf("missing account: err = %v, want ErrNoKey", err)
	}
	if err := s.Set("giphy", "uat-key-123"); err != nil {
		t.Fatal(err)
	}
	if v, err := s.Get("giphy"); err != nil || v != "uat-key-123" {
		t.Errorf("Get = %q, %v", v, err)
	}
}

func TestKeysLoadOnce(t *testing.T) {
	cs := &countingStore{MemoryStore: NewMemoryStore()}
	_ = cs.Set("klipy", "uat-key-123")
	k := NewKeys(cs)
	k.Load()
	for range 3 {
		k.Get(provider.GIPHY)
		k.Get(provider.Klipy)
	}
	if cs.gets != 2 {
		t.Errorf("store Get called %d times, want 2 (once per account at Load)", cs.gets)
	}
	if v, ok := k.Get(provider.Klipy); !ok || v != "uat-key-123" {
		t.Errorf("klipy = %q, %v", v, ok)
	}
	if _, ok := k.Get(provider.GIPHY); ok {
		t.Error("giphy configured without a stored key")
	}
}

func TestKeysSetAndFunc(t *testing.T) {
	s := NewMemoryStore()
	k := NewKeys(s)
	k.Load()
	f := k.Func(provider.GIPHY)
	if _, ok := f(); ok {
		t.Fatal("Func reports a key before Set")
	}
	if err := k.Set(provider.GIPHY, "uat-key-123"); err != nil {
		t.Fatal(err)
	}
	if v, ok := f(); !ok || v != "uat-key-123" {
		t.Errorf("Func after Set = %q, %v", v, ok)
	}
	if v, _ := s.Get("giphy"); v != "uat-key-123" {
		t.Errorf("store holds %q, want the key under account giphy", v)
	}
}

// failingStore fails every write, and every read with a non-ErrNoKey error.
type failingStore struct{}

func (failingStore) Get(string) (string, error) { return "", errors.New("boom") }
func (failingStore) Set(string, string) error   { return errors.New("boom") }
func (failingStore) Delete(string) error        { return errors.New("boom") }

func TestKeysStoreFailures(t *testing.T) {
	k := NewKeys(failingStore{})
	k.Load() // logged, not fatal
	if err := k.Set(provider.GIPHY, "uat-key-123"); err == nil {
		t.Fatal("Set succeeded on a failing store")
	}
	if _, ok := k.Get(provider.GIPHY); ok {
		t.Error("cache updated although the store write failed")
	}
}

func TestKeyringStoreErrors(t *testing.T) {
	keyring.MockInit() // in-memory provider: never touches the login Keychain
	s := KeyringStore{Service: "gifsmith-test"}
	if _, err := s.Get("giphy"); !errors.Is(err, ErrNoKey) {
		t.Fatalf("missing item: err = %v, want ErrNoKey", err)
	}
	if err := s.Set("giphy", "SECRETKEY123"); err != nil {
		t.Fatal(err)
	}
	if v, err := s.Get("giphy"); err != nil || v != "SECRETKEY123" {
		t.Fatalf("Get = %q, %v", v, err)
	}
	keyring.MockInitWithError(errors.New("security: SECRETKEY123 exit status 45"))
	_, gerr := s.Get("giphy")
	serr := s.Set("giphy", "SECRETKEY123")
	for _, err := range []error{gerr, serr} {
		if err == nil || errors.Is(err, ErrNoKey) || strings.Contains(err.Error(), "SECRETKEY123") || strings.Contains(err.Error(), "security") {
			t.Errorf("err = %v, want a fixed keychain failure text", err)
		}
	}
}

func readPrefsFile(t *testing.T, dir string) map[string]any {
	t.Helper()
	b, err := os.ReadFile(filepath.Join(dir, "settings.json"))
	if err != nil {
		t.Fatal(err)
	}
	var m map[string]any
	if err := json.Unmarshal(b, &m); err != nil {
		t.Fatalf("settings.json = %q: %v", b, err)
	}
	return m
}

func TestStoreFirstRunAndWrite(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "com.kenscott.gifsmith")
	s := OpenStore(dir)
	if got := s.Get(); got != (Prefs{}) {
		t.Fatalf("first run Get = %+v, want zero Prefs", got)
	}
	if _, err := os.Stat(dir); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("OpenStore created %s (err %v); first run writes nothing", dir, err)
	}
	p, err := s.Update(func(p *Prefs) error { p.Theme = "dark"; return nil })
	if err != nil || p.Theme != "dark" || s.Get().Theme != "dark" {
		t.Fatalf("Update = %+v, %v; Get = %+v", p, err, s.Get())
	}
	m := readPrefsFile(t, dir)
	if m["theme"] != "dark" {
		t.Errorf("settings.json theme = %v, want dark", m["theme"])
	}
	if _, ok := m["lastProvider"]; !ok {
		t.Errorf("settings.json lacks lastProvider: %v", m)
	}
	fi, err := os.Stat(filepath.Join(dir, "settings.json"))
	if err != nil {
		t.Fatal(err)
	}
	if fi.Mode().Perm() != 0o600 {
		t.Errorf("settings.json mode %v, want 0600", fi.Mode().Perm())
	}
	entries, _ := os.ReadDir(dir)
	if len(entries) != 1 {
		t.Errorf("dir holds %d entries, want only settings.json (no temp files)", len(entries))
	}
	if got := OpenStore(dir).Get(); got.Theme != "dark" {
		t.Errorf("reopened Get = %+v, want theme dark", got)
	}
}

// Each Update changes only what its mutator touches: the old SavePrefs(Prefs{...}) erased the rest.
func TestStoreUpdateKeepsOtherFields(t *testing.T) {
	dir := t.TempDir()
	s := OpenStore(dir)
	if _, err := s.Update(func(p *Prefs) error { p.LastProvider = "klipy"; return nil }); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Update(func(p *Prefs) error { p.Theme = "light"; return nil }); err != nil {
		t.Fatal(err)
	}
	m := readPrefsFile(t, dir)
	if m["lastProvider"] != "klipy" || m["theme"] != "light" {
		t.Errorf("settings.json = %v, want lastProvider klipy and theme light", m)
	}
}

func TestStoreUnknownEnumResets(t *testing.T) {
	var buf bytes.Buffer
	log.SetOutput(&buf)
	t.Cleanup(func() { log.SetOutput(os.Stderr) })
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "settings.json"), []byte(`{"lastProvider":"giphy","theme":"neon"}`), 0o600); err != nil {
		t.Fatal(err)
	}
	got := OpenStore(dir).Get()
	if got.Theme != "" || got.LastProvider != "giphy" {
		t.Errorf("Get = %+v, want theme reset to \"\" and lastProvider giphy kept", got)
	}
	if !strings.Contains(buf.String(), "theme") {
		t.Errorf("log %q does not name the reset field", buf.String())
	}
}

func TestStoreUnreadableIsFirstRun(t *testing.T) {
	var buf bytes.Buffer
	log.SetOutput(&buf)
	t.Cleanup(func() { log.SetOutput(os.Stderr) })
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "settings.json"), []byte("{nope"), 0o600); err != nil {
		t.Fatal(err)
	}
	if got := OpenStore(dir).Get(); got != (Prefs{}) {
		t.Errorf("unreadable file: Get = %+v, want zero Prefs", got)
	}
	if buf.Len() == 0 {
		t.Error("unreadable settings file was not logged")
	}
}

func TestStoreNeverOverwritesUnreadable(t *testing.T) {
	log.SetOutput(io.Discard)
	t.Cleanup(func() { log.SetOutput(os.Stderr) })
	dir := t.TempDir()
	file := filepath.Join(dir, "settings.json")
	bad := []byte(`{"theme":"dark","pageSize":"36"}`) // one wrong-typed field fails the whole decode
	if err := os.WriteFile(file, bad, 0o600); err != nil {
		t.Fatal(err)
	}
	s := OpenStore(dir)
	if _, err := s.Update(func(p *Prefs) error { p.LastProvider = "klipy"; return nil }); !errors.Is(err, ErrUnreadable) {
		t.Fatalf("Update over an unreadable file: err = %v, want ErrUnreadable", err)
	}
	if b, _ := os.ReadFile(file); !bytes.Equal(b, bad) {
		t.Fatalf("settings.json = %s, want it left as is", b)
	}
	// Fixed by hand: the next write re-reads it and keeps its fields.
	if err := os.WriteFile(file, []byte(`{"theme":"dark","pageSize":36}`), 0o600); err != nil {
		t.Fatal(err)
	}
	p, err := s.Update(func(p *Prefs) error { p.LastProvider = "klipy"; return nil })
	if err != nil || p.Theme != "dark" || p.PageSize != 36 || p.LastProvider != "klipy" {
		t.Errorf("Update after the fix = %+v, %v; want the file's prefs plus lastProvider", p, err)
	}
}

// A file that reads again mid-session is not applied live, so the log says to relaunch.
func TestStoreLogsRecovery(t *testing.T) {
	var buf bytes.Buffer
	log.SetOutput(&buf)
	t.Cleanup(func() { log.SetOutput(os.Stderr) })
	const line = "settings: settings.json reads again; relaunch Gifsmith to apply all of it\n"
	for name, c := range map[string]struct {
		repair  func(file string) error
		recover func(*Store)
		want    int
	}{
		"fixed, then a write": {
			repair:  func(f string) error { return os.WriteFile(f, []byte(`{"theme":"dark"}`), 0o600) },
			recover: func(s *Store) { _, _ = s.Update(func(*Prefs) error { return nil }) },
			want:    1,
		},
		"fixed, then Reset": {
			repair:  func(f string) error { return os.WriteFile(f, []byte(`{"theme":"dark"}`), 0o600) },
			recover: func(s *Store) { _, _ = s.Reset() },
			want:    1,
		},
		"removed": { // nothing to apply: the session already runs on defaults
			repair:  os.Remove,
			recover: func(s *Store) { _, _ = s.Update(func(*Prefs) error { return nil }) },
			want:    0,
		},
	} {
		t.Run(name, func(t *testing.T) {
			dir := t.TempDir()
			file := filepath.Join(dir, "settings.json")
			if err := os.WriteFile(file, []byte("{nope"), 0o600); err != nil {
				t.Fatal(err)
			}
			s := OpenStore(dir)
			if err := c.repair(file); err != nil {
				t.Fatal(err)
			}
			buf.Reset()
			c.recover(s)
			c.recover(s) // a readable store logs nothing more
			if n := strings.Count(buf.String(), line); n != c.want || strings.Contains(buf.String(), dir) {
				t.Errorf("log %q: %d recovery lines, want %d and no path", buf.String(), n, c.want)
			}
		})
	}
}

// WR-03: Reset keeps the unreadable file as a .bak, runs on defaults, and writes work again.
func TestStoreResetMovesUnreadableAside(t *testing.T) {
	log.SetOutput(io.Discard)
	t.Cleanup(func() { log.SetOutput(os.Stderr) })
	dir := t.TempDir()
	file := filepath.Join(dir, "settings.json")
	bad := []byte(`{"theme":"dark","pageSize":"36"}`)
	if err := os.WriteFile(file, bad, 0o600); err != nil {
		t.Fatal(err)
	}
	s := OpenStore(dir)
	if !s.Unreadable() {
		t.Fatal("Unreadable() = false for a wrong-typed file")
	}
	if p, err := s.Reset(); err != nil || p != (Prefs{}) || s.Unreadable() {
		t.Fatalf("Reset = %+v, %v, unreadable %v; want defaults, nil, false", p, err, s.Unreadable())
	}
	baks, _ := filepath.Glob(file + ".*.bak")
	if len(baks) != 1 {
		t.Fatalf("backups = %v, want one", baks)
	}
	if b, _ := os.ReadFile(baks[0]); !bytes.Equal(b, bad) {
		t.Errorf("backup = %s, want the original bytes", b)
	}
	if p, err := s.Update(func(p *Prefs) error { p.Theme = "light"; return nil }); err != nil || p.Theme != "light" {
		t.Errorf("Update after Reset = %+v, %v", p, err)
	}
	// A readable store: Reset changes nothing.
	if p, err := s.Reset(); err != nil || p.Theme != "light" {
		t.Errorf("Reset of a readable store = %+v, %v; want it kept", p, err)
	}
	if baks, _ := filepath.Glob(file + ".*.bak"); len(baks) != 1 {
		t.Errorf("backups = %v after a no-op Reset, want still one", baks)
	}
}

// A file fixed by hand before Reset is kept and read, not moved aside.
func TestStoreResetKeepsAFixedFile(t *testing.T) {
	log.SetOutput(io.Discard)
	t.Cleanup(func() { log.SetOutput(os.Stderr) })
	dir := t.TempDir()
	file := filepath.Join(dir, "settings.json")
	if err := os.WriteFile(file, []byte("{nope"), 0o600); err != nil {
		t.Fatal(err)
	}
	s := OpenStore(dir)
	if err := os.WriteFile(file, []byte(`{"theme":"dark"}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if p, err := s.Reset(); err != nil || p.Theme != "dark" || s.Unreadable() {
		t.Errorf("Reset = %+v, %v; want the fixed file's prefs", p, err)
	}
	if baks, _ := filepath.Glob(file + ".*.bak"); len(baks) != 0 {
		t.Errorf("backups = %v, want none", baks)
	}
}

func TestStoreWriteFailureKeepsPrefs(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "file")
	if err := os.WriteFile(dir, []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
	s := OpenStore(dir) // the "dir" is a file: every write fails
	if _, err := s.Update(func(p *Prefs) error { p.Theme = "dark"; return nil }); err == nil {
		t.Fatal("Update into a file-as-dir succeeded")
	}
	if got := s.Get(); got != (Prefs{}) {
		t.Errorf("Get after a failed write = %+v, want unchanged zero Prefs", got)
	}
	mutErr := errors.New("refused")
	if _, err := OpenStore(t.TempDir()).Update(func(p *Prefs) error { p.Theme = "dark"; return mutErr }); !errors.Is(err, mutErr) {
		t.Errorf("mutator error = %v, want it returned", err)
	}
}

func TestStoreLaunchAtLoginRoundTrip(t *testing.T) {
	dir := t.TempDir()
	if _, err := OpenStore(dir).Update(func(p *Prefs) error { p.LaunchAtLogin = true; return nil }); err != nil {
		t.Fatal(err)
	}
	if m := readPrefsFile(t, dir); m["launchAtLogin"] != true {
		t.Errorf("settings.json = %v, want launchAtLogin true", m)
	}
	if !OpenStore(dir).Get().LaunchAtLogin {
		t.Error("reopened store lost launchAtLogin")
	}
}

func TestStoreConcurrentUpdates(t *testing.T) {
	dir := t.TempDir()
	s := OpenStore(dir)
	var wg sync.WaitGroup
	for i := range 50 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			var err error
			if i%2 == 0 {
				_, err = s.Update(func(p *Prefs) error { p.LastProvider = "klipy"; return nil })
			} else {
				_, err = s.Update(func(p *Prefs) error { p.Theme = "dark"; return nil })
			}
			if err != nil {
				t.Error(err)
			}
			_ = s.Get()
		}()
	}
	wg.Wait()
	m := readPrefsFile(t, dir)
	if m["lastProvider"] != "klipy" || m["theme"] != "dark" {
		t.Errorf("settings.json = %v, want both fields after concurrent updates", m)
	}
}

func TestWriteJSONAtomicModes(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "cfg")
	if err := WriteJSONAtomic(dir, "list.json", map[string]int{"version": 1}); err != nil {
		t.Fatal(err)
	}
	b, err := os.ReadFile(filepath.Join(dir, "list.json"))
	if err != nil || string(b) != `{"version":1}` {
		t.Fatalf("list.json = %q, %v", b, err)
	}
	if fi, _ := os.Stat(filepath.Join(dir, "list.json")); fi.Mode().Perm() != 0o600 {
		t.Errorf("file mode %v, want 0600", fi.Mode().Perm())
	}
	if fi, _ := os.Stat(dir); fi.Mode().Perm() != 0o700 {
		t.Errorf("dir mode %v, want 0700", fi.Mode().Perm())
	}
}

// A failed write keeps the previous file byte for byte and leaves no temp file behind.
func TestWriteJSONAtomicFailureKeepsPrevious(t *testing.T) {
	dir := t.TempDir()
	if err := WriteJSONAtomic(dir, "list.json", []int{1}); err != nil {
		t.Fatal(err)
	}
	// Rename onto a non-empty directory fails after the temp file was written.
	if err := os.MkdirAll(filepath.Join(dir, "busy.json", "x"), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := WriteJSONAtomic(dir, "busy.json", []int{2}); err == nil {
		t.Error("write over a directory succeeded")
	}
	// An unwritable dir fails before anything is created.
	if err := os.Chmod(dir, 0o500); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(dir, 0o700) })
	if err := WriteJSONAtomic(dir, "list.json", []int{3}); err == nil {
		t.Error("write into a read-only dir succeeded")
	}
	if b, _ := os.ReadFile(filepath.Join(dir, "list.json")); string(b) != "[1]" {
		t.Errorf("list.json = %q, want the previous [1]", b)
	}
	ents, _ := os.ReadDir(dir)
	if len(ents) != 2 {
		t.Errorf("dir holds %d entries, want list.json and busy.json only (no temp files)", len(ents))
	}
}

func TestStoreNormalizeSearchPrefs(t *testing.T) {
	var buf bytes.Buffer
	log.SetOutput(&buf)
	t.Cleanup(func() { log.SetOutput(os.Stderr) })
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "settings.json"), []byte(`{"giphyRating":"x","pageSize":30,"giphyLang":"xx","klipyCountry":"zz"}`), 0o600); err != nil {
		t.Fatal(err)
	}
	got := OpenStore(dir).Get()
	if got.GiphyRating != "" || got.PageSize != 0 || got.GiphyLang != "" || got.KlipyCountry != "" {
		t.Errorf("Get = %+v, want every search pref reset", got)
	}
	for _, f := range []string{"giphyRating", "pageSize", "giphyLang", "klipyCountry"} {
		if !strings.Contains(buf.String(), "reset "+f) {
			t.Errorf("log %q does not name %s", buf.String(), f)
		}
	}
	ok := Prefs{GiphyRating: "r", PageSize: 48, GiphyLang: "zh-TW", KlipyCountry: "de"}
	if p := ok; len(p.Normalize()) != 0 || p != ok {
		t.Errorf("valid prefs %+v were reset", ok)
	}
}

func TestMemoryStoreDelete(t *testing.T) {
	s := NewMemoryStore()
	_ = s.Set("giphy", "uat-key-123")
	if err := s.Delete("giphy"); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Get("giphy"); !errors.Is(err, ErrNoKey) {
		t.Errorf("Get after Delete: %v, want ErrNoKey", err)
	}
	if err := s.Delete("giphy"); err != nil {
		t.Errorf("Delete of an absent account = %v, want nil", err)
	}
}

func TestKeyringStoreDelete(t *testing.T) {
	keyring.MockInit() // in-memory provider: never touches the login Keychain
	s := KeyringStore{Service: "gifsmith-test"}
	if err := s.Set("giphy", "SECRETKEY123"); err != nil {
		t.Fatal(err)
	}
	if err := s.Delete("giphy"); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Get("giphy"); !errors.Is(err, ErrNoKey) {
		t.Errorf("Get after Delete: %v, want ErrNoKey", err)
	}
	if err := s.Delete("giphy"); err != nil {
		t.Errorf("Delete of an absent item = %v, want nil (ErrNotFound maps to nil)", err)
	}
	keyring.MockInitWithError(errors.New("security: SECRETKEY123 exit status 45"))
	err := s.Delete("giphy")
	if err == nil || err.Error() != "keychain delete failed" {
		t.Errorf("Delete on a failing Keychain = %v, want the fixed text", err)
	}
}

func TestKeysDeleteAndRejected(t *testing.T) {
	k := NewKeys(NewMemoryStore())
	if err := k.Set(provider.GIPHY, "uat-key-123"); err != nil {
		t.Fatal(err)
	}
	k.MarkRejected(provider.GIPHY)
	if !k.Rejected(provider.GIPHY) || k.Rejected(provider.Klipy) {
		t.Fatal("MarkRejected(giphy) not recorded for GIPHY only")
	}
	_ = k.Set(provider.GIPHY, "uat-key-456")
	if k.Rejected(provider.GIPHY) {
		t.Error("Set did not clear Rejected")
	}
	k.MarkRejected(provider.GIPHY)
	if err := k.Delete(provider.GIPHY); err != nil {
		t.Fatal(err)
	}
	if _, ok := k.Get(provider.GIPHY); ok || k.Rejected(provider.GIPHY) {
		t.Error("Delete left the key or the rejected flag")
	}
	f := NewKeys(failingStore{})
	f.m[provider.GIPHY] = "uat-key-123"
	if err := f.Delete(provider.GIPHY); err == nil {
		t.Fatal("Delete succeeded on a failing store")
	}
	if v, ok := f.Get(provider.GIPHY); !ok || v != "uat-key-123" {
		t.Error("a failed store delete changed the cache")
	}
}

func TestStoreNormalizeHotkeys(t *testing.T) {
	var buf bytes.Buffer
	log.SetOutput(&buf)
	t.Cleanup(func() { log.SetOutput(os.Stderr) })
	dir := t.TempDir()
	stored := `{"hotkeys":{"open":"Cmd+Q","favorites":"Ctrl+Option+Cmd+F","recents":"Cmd+Ctrl+Option+F"}}`
	if err := os.WriteFile(filepath.Join(dir, "settings.json"), []byte(stored), 0o600); err != nil {
		t.Fatal(err)
	}
	if got := OpenStore(dir).Get().Hotkeys; got != (Hotkeys{Favorites: "Cmd+Ctrl+Option+F"}) {
		t.Errorf("Hotkeys = %+v, want Open reset, Favorites canonical, Recents (a duplicate) reset", got)
	}
	for _, f := range []string{"hotkeys.open", "hotkeys.recents"} {
		if !strings.Contains(buf.String(), "reset "+f) {
			t.Errorf("log %q does not name %s", buf.String(), f)
		}
	}
	for _, c := range []struct {
		in, want Hotkeys
		reset    []string
	}{
		{Hotkeys{Open: "garbage"}, Hotkeys{}, []string{"hotkeys.open"}},
		{Hotkeys{Open: "Shift+G"}, Hotkeys{}, []string{"hotkeys.open"}},
		{Hotkeys{Favorites: "Ctrl+Option+Cmd+G"}, Hotkeys{}, []string{"hotkeys.favorites"}}, // equals the default Open
		{Hotkeys{Open: "Cmd+Ctrl+Option+H", Recents: "Cmd+Ctrl+Option+H"}, Hotkeys{Open: "Cmd+Ctrl+Option+H"}, []string{"hotkeys.recents"}},
		{Hotkeys{Open: "Cmd+Ctrl+Option+G"}, Hotkeys{}, nil}, // the default is stored as ""
		{Hotkeys{Open: "Cmd+Ctrl+Option+H", Favorites: "Cmd+Ctrl+Option+G"}, Hotkeys{Open: "Cmd+Ctrl+Option+H", Favorites: "Cmd+Ctrl+Option+G"}, nil},
	} {
		p := Prefs{Hotkeys: c.in}
		reset := p.Normalize()
		if p.Hotkeys != c.want || !slices.Equal(reset, c.reset) {
			t.Errorf("Normalize(%+v) = %+v, reset %v; want %+v, %v", c.in, p.Hotkeys, reset, c.want, c.reset)
		}
	}
}

func TestStoreNormalizeDownloadDir(t *testing.T) {
	var buf bytes.Buffer
	log.SetOutput(&buf)
	t.Cleanup(func() { log.SetOutput(os.Stderr) })
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "settings.json"), []byte(`{"downloadDir":"bin/somewhere"}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if got := OpenStore(dir).Get().DownloadDir; got != "" {
		t.Errorf("relative DownloadDir kept as %q, want reset to \"\"", got)
	}
	if !strings.Contains(buf.String(), "reset downloadDir") {
		t.Errorf("log %q does not name downloadDir", buf.String())
	}
	ok := Prefs{DownloadDir: "/Users/someone/GIFs"}
	if p := ok; len(p.Normalize()) != 0 || p != ok {
		t.Errorf("absolute DownloadDir %+v was reset", ok)
	}
}

func TestNormalizeDefaultActionsAndGrid(t *testing.T) {
	for _, c := range []struct{ in, want Prefs }{
		{Prefs{PrimaryAction: "copySquare", SecondaryAction: "nope"}, Prefs{}},
		{Prefs{PrimaryAction: "copyLink", SecondaryAction: "copyLink"}, Prefs{PrimaryAction: "copyLink"}},
		{Prefs{PrimaryAction: "paste"}, Prefs{}}, // paste collides with the default ⌘↵: primary goes back to copy
		{Prefs{GridSearch: "huge", GridTrending: "small"}, Prefs{GridTrending: "small"}},
	} {
		p := c.in
		if p.Normalize(); p != c.want {
			t.Errorf("Normalize(%+v) = %+v, want %+v", c.in, p, c.want)
		}
	}
	ok := Prefs{PrimaryAction: "download", SecondaryAction: "pasteMarkdown", GridSearch: "large", GridTrending: "small"}
	if p := ok; len(p.Normalize()) != 0 || p != ok {
		t.Errorf("valid prefs %+v were reset", ok)
	}
}

// updateCheckOff's zero value means automatic update checks are on (D-28).
func TestStoreUpdateCheckOff(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "com.kenscott.gifsmith")
	if OpenStore(dir).Get().UpdateCheckOff {
		t.Fatal("a missing file loads with automatic checks off")
	}
	if _, err := OpenStore(dir).Update(func(p *Prefs) error { p.UpdateCheckOff = true; return nil }); err != nil {
		t.Fatal(err)
	}
	if m := readPrefsFile(t, dir); m["updateCheckOff"] != true {
		t.Errorf("settings.json = %v, want updateCheckOff true", m)
	}
	if !OpenStore(dir).Get().UpdateCheckOff {
		t.Error("updateCheckOff not kept")
	}
	if err := os.WriteFile(filepath.Join(dir, "settings.json"), []byte(`{"lastProvider":"giphy"}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if OpenStore(dir).Get().UpdateCheckOff {
		t.Error("a file without the key loads with automatic checks off")
	}
}
