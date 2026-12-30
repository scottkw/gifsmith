package services

import (
	"cmp"
	"context"
	"errors"
	"log"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"sync"
	"unicode"
	"unicode/utf8"

	"gifsmith/internal/budget"
	"gifsmith/internal/platform"
	"gifsmith/internal/provider"
	"gifsmith/internal/provider/giphy"
	"gifsmith/internal/provider/klipy"
	"gifsmith/internal/search"
	"gifsmith/internal/settings"
)

var errNoKeyProvider = errors.New("this provider does not use a key")

// SettingsService saves verified keys and the last provider. No bound method
// returns a key; errors and log lines name the provider and kind only.
type SettingsService struct {
	Keys         *settings.Keys
	Store        *settings.Store // the only owner of settings.json
	Platform     platform.Platform
	Svc          *search.Service
	NewClient    func(p provider.ID, key string) provider.Provider // a client using exactly this candidate key
	Emit         func(name string, data ...any)
	Clips        *search.Clips
	ApplyTheme   func(theme string) // native appearance + window backgrounds; nil in tests
	Budget       *budget.Counter    // the request count of each key
	Autostart    Autostarter
	Executable   func() (string, error) // os.Executable; injectable for the not-in-Applications check
	Hotkeys      *Hotkeys
	OnOpenHotkey func(accel string) // tray key equivalent for Open Gifsmith; nil in tests
	// PickFolder shows the native folder picker starting in start; "" and nil is a cancel.
	// The only source of a download folder: no bound method takes a path from the webview.
	PickFolder       func(start string) (string, error)
	DefaultDownloads string // ~/Downloads (bin/uat-downloads in the UAT build)

	mu     sync.Mutex // serializes SaveKey, TestKey and RemoveKey end to end: the Keychain ends in the last call's state
	hkMu   sync.Mutex // serializes SetHotkey, Suspend and Resume: the Store ends with what is registered
	emitMu sync.Mutex // orders settings:changed events (changed)
	// loginMu serializes login item changes and status reads, so a read never sees a half-done change.
	loginMu sync.Mutex
}

// validKey bounds what a key may contain: Klipy puts it in a URL path, GIPHY in a query.
func validKey(k string) bool {
	if n := utf8.RuneCountInString(k); n < 8 || n > 128 {
		return false
	}
	return !strings.ContainsAny(k, "/?#%") && !strings.ContainsFunc(k, func(r rune) bool { return unicode.IsSpace(r) || unicode.IsControl(r) })
}

func kindOf(err error) string {
	var pe *provider.Error
	if errors.As(err, &pe) {
		return string(pe.Kind)
	}
	return "error"
}

// SaveKey verifies key with a real first-page trending call and stores it only if that succeeds.
// Klipy's verified page seeds its trending cache, so verification costs no extra request. GIPHY's is
// dropped (its API rules forbid caching), so the panel asks again.
func (s *SettingsService) SaveKey(ctx context.Context, p, key string) error {
	id, err := keyProvider(p)
	if err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()

	key = strings.TrimSpace(key)
	if !validKey(key) {
		log.Printf("key rejected for %s: %s", id, provider.KeyRejected)
		return &provider.Error{Kind: provider.KeyRejected, Provider: id}
	}
	page, err := s.NewClient(id, key).Trending(ctx, "")
	if err != nil {
		log.Printf("key rejected for %s: %s", id, kindOf(err))
		return err
	}
	old, had := s.Keys.Get(id)
	if err := s.Keys.Set(id, key); err != nil {
		log.Printf("key not saved for %s: keychain write failed", id)
		return errors.New("couldn't save the key to the macOS Keychain")
	}
	if had && old != key {
		s.Budget.Reset(id, 1) // the call that checked the new key was counted on the old one
	}
	s.Svc.Invalidate(id)
	s.Svc.Seed(id, "", page)
	log.Printf("key saved for %s", id)
	if id == provider.GIPHY {
		// The new key just passed a GIFs call, so its Clips probe is meaningful now.
		s.Clips.Reset()
		s.Clips.Trigger()
	}
	if s.Emit != nil {
		s.Emit("providers:changed")
	}
	return nil
}

// RequestsLeft is the estimate of requests left this hour, per key.
func (s *SettingsService) RequestsLeft(ctx context.Context) budget.Left { return s.Budget.Left() }

// KeyStatus is one provider's key state for the Keys pane: never more than the last 4 characters.
type KeyStatus struct {
	Provider string `json:"provider"`
	Status   string `json:"status"` // saved | not_set | rejected
	Last4    string `json:"last4,omitempty"`
}

// KeyStatus reports GIPHY then Klipy.
func (s *SettingsService) KeyStatus(ctx context.Context) []KeyStatus {
	out := make([]KeyStatus, 0, 2)
	for _, id := range []provider.ID{provider.GIPHY, provider.Klipy} {
		ks := KeyStatus{Provider: string(id), Status: "not_set"}
		if key, ok := s.Keys.Get(id); ok {
			r := []rune(key)
			ks.Status, ks.Last4 = "saved", string(r[max(0, len(r)-4):])
			if s.Keys.Rejected(id) {
				ks.Status = "rejected"
			}
		}
		out = append(out, ks)
	}
	return out
}

// keyProvider accepts only the providers that use a key.
func keyProvider(p string) (provider.ID, error) {
	id, ok := provider.ParseID(p)
	if !ok {
		return "", errUnknownProvider
	}
	if id != provider.GIPHY && id != provider.Klipy {
		return "", errNoKeyProvider
	}
	return id, nil
}

// TestKey makes one uncached first-page trending call with the stored key, inside the 429 budget
// (refused while blocked). Success seeds Klipy's trending cache (GIPHY keeps no page); key_rejected
// marks the key rejected.
func (s *SettingsService) TestKey(ctx context.Context, p string) error {
	id, err := keyProvider(p)
	if err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	key, ok := s.Keys.Get(id)
	if !ok {
		return &provider.Error{Kind: provider.KeyMissing, Provider: id}
	}
	var page provider.Page
	err = s.Svc.Guard(id, func() error {
		var err error
		page, err = s.NewClient(id, key).Trending(ctx, "")
		return err
	})
	if err != nil {
		log.Printf("key test for %s: %s", id, kindOf(err))
		if kindOf(err) == string(provider.KeyRejected) {
			s.Keys.MarkRejected(id)
			if id == provider.GIPHY {
				s.Clips.Unprove()
			}
			s.emit("providers:changed")
		}
		return err
	}
	s.Svc.Seed(id, "", page)
	log.Printf("key test for %s: ok", id)
	if s.Keys.Rejected(id) {
		s.Keys.ClearRejected(id)
		s.emit("providers:changed")
	}
	return nil
}

// RemoveKey deletes the stored key from the Keychain and drops what was fetched with it. Removing
// a key that is not there succeeds; a Keychain failure keeps the key.
func (s *SettingsService) RemoveKey(ctx context.Context, p string) error {
	id, err := keyProvider(p)
	if err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.Keys.Delete(id); err != nil {
		log.Printf("key not removed for %s: keychain delete failed", id)
		return errKeychainDelete
	}
	s.Svc.Invalidate(id)
	s.Budget.Reset(id, 0)
	if id == provider.GIPHY {
		s.Clips.Reset() // no key, so no probe until a new key passes a GIFs call
	}
	log.Printf("key removed for %s", id)
	s.emit("providers:changed")
	return nil
}

// changed emits settings:changed with the settings as they are now. The snapshot is taken under
// emitMu, so events leave in write order and the last one a webview gets is never older than the
// store: webviews show what this event says, not what their own call returned.
func (s *SettingsService) changed() Snapshot {
	s.emitMu.Lock()
	defer s.emitMu.Unlock()
	snap := s.Snapshot(context.Background())
	s.emit("settings:changed", snap)
	return snap
}

func (s *SettingsService) emit(name string, data ...any) {
	if s.Emit != nil {
		s.Emit(name, data...)
	}
}

// writeFailed logs a failed Store.Update and maps it for the webview. An unreadable settings.json
// has its own kind: trying again cannot help until the file is fixed or reset (ResetSettings).
func writeFailed(what string, err error) error {
	log.Printf("settings write failed: %s", what)
	if errors.Is(err, settings.ErrUnreadable) {
		return errPrefsUnreadable
	}
	return errPrefsWriteFailed
}

// ResetSettings moves an unreadable settings.json aside (kept next to it as a .bak) so changes
// save again, starting from the defaults the app has been running on since launch.
func (s *SettingsService) ResetSettings(ctx context.Context) (Snapshot, error) {
	if _, err := s.Store.Reset(); err != nil {
		log.Printf("settings reset failed: %v", err)
		return s.Snapshot(ctx), errPrefsResetFailed
	}
	log.Printf("settings reset to defaults")
	return s.changed(), nil
}

// Autostarter is the login item (*application.AutostartManager in the app, a fake in the UAT build).
type Autostarter interface {
	Enable() error
	Disable() error
	IsEnabled() (bool, error)
}

// Snapshot is the settings the webviews render. Never a key.
type Snapshot struct {
	Theme         string           `json:"theme"`
	LaunchAtLogin bool             `json:"launchAtLogin"`
	GiphyRating   string           `json:"giphyRating"`   // resolved: never ""
	PageSize      int              `json:"pageSize"`      // resolved: never 0
	GiphyLang     string           `json:"giphyLang"`     // "" = Match System
	KlipyCountry  string           `json:"klipyCountry"`  // "" = Match System
	Hotkeys       settings.Hotkeys `json:"hotkeys"`       // canonical; what is registered ("" = none)
	HotkeysFailed settings.Hotkeys `json:"hotkeysFailed"` // stored combos macOS refused to register
	// The download folder: full path for display and title only, its name, whether it is the
	// default Downloads folder, and whether it is missing now.
	DownloadDir        string `json:"downloadDir"`
	DownloadDirName    string `json:"downloadDirName"`
	DownloadDirDefault bool   `json:"downloadDirDefault"`
	DownloadDirMissing bool   `json:"downloadDirMissing"`
	HideFilenames      bool   `json:"hideFilenames"`
	PrimaryAction      string `json:"primaryAction"`   // resolved: never ""
	SecondaryAction    string `json:"secondaryAction"` // resolved: never ""
	GridSearch         string `json:"gridSearch"`      // resolved: never ""
	GridTrending       string `json:"gridTrending"`    // resolved: never ""
	UpdateCheck        bool   `json:"updateCheck"`     // automatic update checks on (= !UpdateCheckOff)
	Version            string `json:"version"`         // services.Version, shown in About
	// settings.json exists but could not be read: running on defaults, no change is saved (General
	// offers ResetSettings).
	SettingsUnreadable bool `json:"settingsUnreadable"`
}

// Choices are the allowed Search-pane values, with what Match System resolves to now.
type Choices struct {
	Ratings        []string `json:"ratings"`
	PageSizes      []int    `json:"pageSizes"`
	Languages      []string `json:"languages"`
	Countries      []string `json:"countries"`
	SystemLanguage string   `json:"systemLanguage"`
	SystemCountry  string   `json:"systemCountry"`
}

// Choices lists the Search-pane options; the webview names them.
func (s *SettingsService) Choices(ctx context.Context) Choices {
	lang, country := s.systemParams()
	return Choices{Ratings: provider.Ratings, PageSizes: provider.PageSizes, Languages: giphy.Languages, Countries: klipy.Countries,
		SystemLanguage: lang, SystemCountry: country}
}

// systemParams is what Match System means now: the macOS language mapped to a GIPHY code
// (else English) and the macOS region if it is a known country (else the United States).
func (s *SettingsService) systemParams() (lang, country string) {
	l, r := s.Platform.SystemLocale()
	lang, country = giphyLang(l), strings.ToLower(r)
	if !slices.Contains(klipy.Countries, country) {
		country = provider.DefaultParams().Country
	}
	return lang, country
}

// giphyLang maps a BCP 47 tag ("pt-BR", "zh-Hant-TW") to a GIPHY lang code, or "en".
func giphyLang(tag string) string {
	parts := strings.Split(strings.ReplaceAll(tag, "_", "-"), "-")
	code := strings.ToLower(parts[0])
	switch code {
	case "zh":
		for _, p := range parts[1:] {
			if p == "Hant" || p == "TW" || p == "HK" || p == "MO" {
				return "zh-TW"
			}
		}
		return "zh-CN"
	case "nb", "nn":
		code = "no"
	case "fil":
		code = "tl"
	case "iw":
		code = "he"
	}
	if slices.Contains(giphy.Languages, code) {
		return code
	}
	return provider.DefaultParams().Lang
}

// Params are the provider parameters for the next request: the defaults overlaid with the
// stored choices. Clients call it on every request.
func (s *SettingsService) Params() provider.Params { return s.paramsOf(s.Store.Get()) }

func (s *SettingsService) paramsOf(p settings.Prefs) provider.Params {
	prm := provider.DefaultParams()
	if p.GiphyRating != "" {
		prm.Rating = p.GiphyRating
	}
	if p.PageSize != 0 {
		prm.PageSize = p.PageSize
	}
	prm.Lang, prm.Country = p.GiphyLang, p.KlipyCountry
	if prm.Lang == "" || prm.Country == "" { // Match System, resolved per request
		lang, country := s.systemParams()
		prm.Lang, prm.Country = cmp.Or(prm.Lang, lang), cmp.Or(prm.Country, country)
	}
	return prm
}

func (s *SettingsService) Snapshot(ctx context.Context) Snapshot { return s.snapshotOf(s.Store.Get()) }

// snapshotOf reports launchAtLogin from the OS, not the pref: the checkbox shows what will happen.
func (s *SettingsService) snapshotOf(p settings.Prefs) Snapshot {
	on, err := s.Autostart.IsEnabled()
	if err != nil {
		log.Printf("autostart: status failed")
	}
	prm := s.paramsOf(p)
	dir, _ := filepath.Abs(cmp.Or(p.DownloadDir, s.DefaultDownloads))
	fi, statErr := os.Stat(dir)
	hk, failed := s.Hotkeys.State()
	return Snapshot{Theme: p.Theme, LaunchAtLogin: on && err == nil, GiphyRating: prm.Rating, PageSize: prm.PageSize,
		GiphyLang: p.GiphyLang, KlipyCountry: p.KlipyCountry, Hotkeys: hk, HotkeysFailed: failed,
		DownloadDir: dir, DownloadDirName: filepath.Base(dir), DownloadDirDefault: p.DownloadDir == "",
		DownloadDirMissing: statErr != nil || !fi.IsDir(), HideFilenames: p.HideFilenames,
		PrimaryAction: cmp.Or(p.PrimaryAction, settings.DefaultPrimary), SecondaryAction: cmp.Or(p.SecondaryAction, settings.DefaultSecondary),
		GridSearch: cmp.Or(p.GridSearch, "medium"), GridTrending: cmp.Or(p.GridTrending, "medium"),
		UpdateCheck: !p.UpdateCheckOff, Version: Version, SettingsUnreadable: s.Store.Unreadable()}
}

var errUnchanged = errors.New("unchanged")

// SetPref sets one allow-listed pref from the webview, validated here; an equal value is a no-op.
// Each write emits settings:changed with the full Snapshot so the panel and Settings converge.
// A provider parameter also flushes the affected providers' cached pages (never their 429 block).
func (s *SettingsService) SetPref(ctx context.Context, name, value string) (Snapshot, error) {
	var set func(*settings.Prefs)
	var flush []provider.ID
	switch name {
	case "theme":
		set = func(p *settings.Prefs) { p.Theme = value }
	case "hideFilenames":
		if value != "true" && value != "false" {
			return s.Snapshot(ctx), errInvalidValue
		}
		set = func(p *settings.Prefs) { p.HideFilenames = value == "true" }
	case "updateCheck": // stored inverted: the zero value means automatic checks on
		if value != "true" && value != "false" {
			return s.Snapshot(ctx), errInvalidValue
		}
		set = func(p *settings.Prefs) { p.UpdateCheckOff = value == "false" }
	case "primaryAction", "secondaryAction":
		if !slices.Contains(settings.Actions, value) {
			return s.Snapshot(ctx), errInvalidValue
		}
		// Choosing the other key's action swaps the two, so ↵ and ⌘↵ always differ.
		set = func(p *settings.Prefs) {
			pri, sec := cmp.Or(p.PrimaryAction, settings.DefaultPrimary), cmp.Or(p.SecondaryAction, settings.DefaultSecondary)
			if name == "primaryAction" {
				if value == sec {
					sec = pri
				}
				pri = value
			} else {
				if value == pri {
					pri = sec
				}
				sec = value
			}
			p.PrimaryAction, p.SecondaryAction = defaultAsEmpty(pri, settings.DefaultPrimary), defaultAsEmpty(sec, settings.DefaultSecondary)
		}
	case "gridSearch", "gridTrending": // layout only: no cache flush
		if !slices.Contains(settings.GridSizes, value) {
			return s.Snapshot(ctx), errInvalidValue
		}
		v := defaultAsEmpty(value, "medium")
		set = func(p *settings.Prefs) {
			if name == "gridSearch" {
				p.GridSearch = v
			} else {
				p.GridTrending = v
			}
		}
	case "giphyRating":
		if !slices.Contains(provider.Ratings, value) {
			return s.Snapshot(ctx), errInvalidValue
		}
		set = func(p *settings.Prefs) { p.GiphyRating = defaultAsEmpty(value, provider.DefaultParams().Rating) }
		flush = []provider.ID{provider.GIPHY} // Clips share GIPHY's budget, so their pages go too
	case "pageSize":
		n, err := strconv.Atoi(value)
		if err != nil || strconv.Itoa(n) != value || !slices.Contains(provider.PageSizes, n) {
			return s.Snapshot(ctx), errInvalidValue
		}
		if n == provider.DefaultPageSize {
			n = 0
		}
		set = func(p *settings.Prefs) { p.PageSize = n }
		flush = []provider.ID{provider.GIPHY, provider.Klipy, provider.FinerGifs}
	case "giphyLang": // "" = Match System
		if value != "" && !slices.Contains(giphy.Languages, value) {
			return s.Snapshot(ctx), errInvalidValue
		}
		set = func(p *settings.Prefs) { p.GiphyLang = value }
		flush = []provider.ID{provider.GIPHY}
	case "klipyCountry": // "" = Match System
		if value != "" && !slices.Contains(klipy.Countries, value) {
			return s.Snapshot(ctx), errInvalidValue
		}
		set = func(p *settings.Prefs) { p.KlipyCountry = value }
		flush = []provider.ID{provider.Klipy}
	default:
		return s.Snapshot(ctx), errInvalidValue
	}
	p, err := s.Store.Update(func(p *settings.Prefs) error {
		before := *p
		set(p)
		if len(p.Normalize()) > 0 {
			return errInvalidValue
		}
		if *p == before {
			return errUnchanged
		}
		return nil
	})
	switch {
	case errors.Is(err, errUnchanged):
		return s.snapshotOf(p), nil
	case errors.Is(err, errInvalidValue):
		return s.snapshotOf(p), err
	case err != nil:
		return s.snapshotOf(p), writeFailed(name, err)
	}
	if name == "theme" && s.ApplyTheme != nil {
		s.ApplyTheme(p.Theme)
	}
	for _, id := range flush {
		s.Svc.Flush(id)
	}
	return s.changed(), nil
}

// defaultAsEmpty stores the default as "", so choosing it when nothing is stored is a no-op.
func defaultAsEmpty(v, def string) string {
	if v == def {
		return ""
	}
	return v
}

// LastProvider is the persisted provider id, or "" on first run or an unreadable file.
func (s *SettingsService) LastProvider(ctx context.Context) string {
	lp := s.Store.Get().LastProvider
	if _, ok := provider.ParseID(lp); !ok {
		return ""
	}
	return lp
}

// SetLastProvider persists the provider tab to reopen on next launch (no event: a tab switch).
func (s *SettingsService) SetLastProvider(ctx context.Context, p string) error {
	id, err := parse(p)
	if err != nil {
		return err
	}
	if _, err := s.Store.Update(func(p *settings.Prefs) error { p.LastProvider = string(id); return nil }); err != nil {
		return writeFailed("lastProvider", err)
	}
	return nil
}

// SetLaunchAtLogin registers or removes the login item now and persists the choice for ApplyStartup.
func (s *SettingsService) SetLaunchAtLogin(ctx context.Context, on bool) (Snapshot, error) {
	s.loginMu.Lock()
	defer s.loginMu.Unlock()
	if on {
		// A copy run from the DMG or a translocated path would register a login item that goes away.
		exe, err := s.Executable()
		if err == nil && (strings.Contains(exe, "/AppTranslocation/") || strings.HasPrefix(exe, "/Volumes/")) {
			log.Printf("autostart: not enabled, the app is not in Applications")
			return s.Snapshot(ctx), errNotInApplications
		}
	}
	// A no-op write first: with settings.json unreadable the login item is not touched, and a file
	// repaired since launch is picked up here.
	if _, err := s.Store.Update(func(*settings.Prefs) error { return errUnchanged }); !errors.Is(err, errUnchanged) {
		return s.Snapshot(ctx), writeFailed("launchAtLogin", err)
	}
	op, apply, undo := "disable", s.Autostart.Disable, s.Autostart.Enable
	if on {
		op, apply, undo = "enable", s.Autostart.Enable, s.Autostart.Disable
	}
	was, wasErr := s.Autostart.IsEnabled()
	applyErr := apply()
	// An item the user switched off in System Settings stays off, whether register fails or not.
	// Not disabled here: that would remove the entry the user has to turn on.
	if on {
		off := s.Platform.LoginItemNeedsApproval()
		if !off && applyErr == nil {
			enabled, err := s.Autostart.IsEnabled()
			off = err == nil && !enabled
		}
		if off {
			log.Printf("autostart: the login item is switched off in System Settings")
			// The user asked for it: keep that, for a launch after the item is allowed again. No
			// settings:changed, the snapshot shows the OS state and an event changes nothing in it.
			if _, err := s.Store.Update(func(p *settings.Prefs) error { p.LaunchAtLogin = true; return nil }); err != nil {
				_ = writeFailed("launchAtLogin", err) // logs; the switched-off message is the one to show
			}
			return s.Snapshot(ctx), errLoginItemOff
		}
	}
	if applyErr != nil {
		log.Printf("autostart: %s failed", op)
		return s.Snapshot(ctx), errAutostartFailed
	}
	p, err := s.Store.Update(func(p *settings.Prefs) error { p.LaunchAtLogin = on; return nil })
	if err != nil {
		werr := writeFailed("launchAtLogin", err)
		// Put the login item back, so a reported failure means nothing changed (as SetHotkey).
		if wasErr != nil {
			log.Printf("autostart: not rolled back, the earlier state is unknown")
		} else if was != on {
			if err := undo(); err != nil {
				log.Printf("autostart: rollback after the failed write failed")
			}
		}
		return s.snapshotOf(p), werr
	}
	return s.changed(), nil
}

// LoginItemStatus is whether macOS has the login item on.
func (s *SettingsService) LoginItemStatus(ctx context.Context) (bool, error) {
	s.loginMu.Lock()
	defer s.loginMu.Unlock()
	return s.Autostart.IsEnabled()
}

// ApplyStartup runs once at launch: when the pref is on and the OS reports the login item off,
// register it again, unless the user switched it off in System Settings. It never disables.
func (s *SettingsService) ApplyStartup() {
	if !s.Store.Get().LaunchAtLogin {
		return
	}
	on, err := s.Autostart.IsEnabled()
	switch {
	case err != nil:
		log.Printf("autostart: status failed at startup")
	case on:
		log.Printf("autostart: login item registered")
	case s.Platform.LoginItemNeedsApproval():
		log.Printf("autostart: switched off in System Settings, left alone")
	default:
		if err := s.Autostart.Enable(); err != nil {
			log.Printf("autostart: re-enable at startup failed")
			return
		}
		log.Printf("autostart: re-enabled at startup")
	}
}

// AccessibilityStatus reports the Automatic paste grant without prompting.
func (s *SettingsService) AccessibilityStatus(ctx context.Context) bool {
	return s.Platform.AccessibilityTrusted(false)
}

// SetHotkey binds slot to accel ("" clears favorites/recents) and stores the canonical form.
// Hotkeys resume first, so a recorder never leaves them suspended; the Store changes only after
// the Registrar accepted the new binding.
func (s *SettingsService) SetHotkey(ctx context.Context, slot, accel string) (Snapshot, error) {
	s.hkMu.Lock()
	defer s.hkMu.Unlock()
	s.Hotkeys.Resume()
	was, wasFailed := s.Hotkeys.State()
	if err := s.Hotkeys.Bind(slot, accel); err != nil {
		if s.Hotkeys.Bindings() != was { // the old combo did not come back either: the slot is unbound now
			if slot == "open" && s.OnOpenHotkey != nil {
				s.OnOpenHotkey("")
			}
			return s.changed(), err
		}
		return s.Snapshot(ctx), err
	}
	b := s.Hotkeys.Bindings()
	c := *slotOf(&b, slot)
	p, err := s.Store.Update(func(p *settings.Prefs) error {
		before := p.Hotkeys
		// What is stored is the truth: never save a combo another slot stores (Normalize would
		// silently drop one of them), even one Hotkeys does not have registered.
		for _, other := range hotkeySlots {
			stored := *slotOf(&p.Hotkeys, other)
			if other == "open" {
				stored = cmp.Or(stored, DefaultOpenHotkey)
			}
			if other != slot && c != "" && stored == c {
				return &SettingsError{Kind: "hotkey_duplicate", Slot: other}
			}
		}
		*slotOf(&p.Hotkeys, slot) = c
		if slot == "open" {
			p.Hotkeys.Open = defaultAsEmpty(c, DefaultOpenHotkey)
		}
		if p.Hotkeys == before {
			return errUnchanged
		}
		return nil
	})
	var dup *SettingsError
	switch {
	case errors.Is(err, errUnchanged):
		if b == was {
			return s.snapshotOf(p), nil
		} // the stored combo registered now (it had failed at launch): update the tray and webviews
	case errors.As(err, &dup):
		return s.revertHotkey(ctx, slot, was, wasFailed), dup
	case err != nil:
		werr := writeFailed("hotkeys."+slot, err)
		return s.revertHotkey(ctx, slot, was, wasFailed), werr
	}
	if slot == "open" && s.OnOpenHotkey != nil {
		s.OnOpenHotkey(c)
	}
	return s.changed(), nil
}

// revertHotkey undoes a Bind the Store refused, so registered = stored again. If macOS refuses that,
// they differ and the tray and webviews are told.
func (s *SettingsService) revertHotkey(ctx context.Context, slot string, was, wasFailed settings.Hotkeys) Snapshot {
	if err := s.Hotkeys.Revert(slot, *slotOf(&was, slot), *slotOf(&wasFailed, slot)); err != nil {
		log.Printf("hotkey rollback failed: %s", slot)
		if slot == "open" && s.OnOpenHotkey != nil {
			s.OnOpenHotkey(s.Hotkeys.Bindings().Open)
		}
		return s.changed()
	}
	return s.Snapshot(ctx)
}

// SuspendHotkeys unregisters every Gifsmith hotkey while a recorder is capturing keys.
func (s *SettingsService) SuspendHotkeys(ctx context.Context) {
	s.hkMu.Lock() // never between SetHotkey's Resume and Bind
	defer s.hkMu.Unlock()
	s.Hotkeys.Suspend()
}

// ResumeHotkeys registers them again; also called when the Settings window hides or loses focus.
func (s *SettingsService) ResumeHotkeys(ctx context.Context) {
	s.hkMu.Lock()
	defer s.hkMu.Unlock()
	s.Hotkeys.Resume()
}

// TestHotkey makes slot's next press within 5 s emit hotkey:test {slot}.
func (s *SettingsService) TestHotkey(ctx context.Context, slot string) error {
	return s.Hotkeys.ArmTest(slot)
}

// DownloadDir is where the next download goes: the chosen folder, else DefaultDownloads.
// Download calls it each time, so a change made during a download applies to the next one.
func (s *SettingsService) DownloadDir() string {
	return cmp.Or(s.Store.Get().DownloadDir, s.DefaultDownloads)
}

// HideFilenames reports the Hide original file names choice.
func (s *SettingsService) HideFilenames() bool { return s.Store.Get().HideFilenames }

// ChooseDownloadDir shows the folder picker and saves the picked folder only if
// ValidateDownloadDir accepts it; a cancel changes nothing. It takes no path from the webview.
func (s *SettingsService) ChooseDownloadDir(ctx context.Context) (Snapshot, error) {
	if s.PickFolder == nil {
		return s.Snapshot(ctx), errPickerFailed
	}
	dir, err := s.PickFolder(s.DownloadDir())
	if err != nil {
		log.Printf("folder picker: %v", err)
		return s.Snapshot(ctx), errPickerFailed
	}
	if dir == "" {
		return s.Snapshot(ctx), nil
	}
	if dir, err = filepath.Abs(dir); err != nil {
		return s.Snapshot(ctx), errPickerFailed
	}
	if err := ValidateDownloadDir(dir, Statfs); err != nil {
		log.Printf("download folder refused: %v", err) // fixed text, no path
		return s.Snapshot(ctx), err
	}
	def, _ := filepath.Abs(s.DefaultDownloads)
	return s.setDownloadDir(defaultAsEmpty(dir, def))
}

// ResetDownloadDir goes back to the default Downloads folder.
func (s *SettingsService) ResetDownloadDir(ctx context.Context) (Snapshot, error) {
	return s.setDownloadDir("")
}

func (s *SettingsService) setDownloadDir(dir string) (Snapshot, error) {
	p, err := s.Store.Update(func(p *settings.Prefs) error {
		if p.DownloadDir == dir {
			return errUnchanged
		}
		p.DownloadDir = dir
		return nil
	})
	switch {
	case errors.Is(err, errUnchanged):
		return s.snapshotOf(p), nil
	case err != nil:
		return s.snapshotOf(p), writeFailed("downloadDir", err)
	}
	return s.changed(), nil
}
