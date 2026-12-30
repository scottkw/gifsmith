<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { Events } from '@wailsio/runtime';
  import {
    actionError,
    cancel,
    checkClips,
    clearRecents,
    copy,
    copySquare,
    copyText,
    details as lookupDetails,
    download,
    dragOut,
    openPage,
    openSettings,
    openSource,
    hide,
    latest,
    lastProvider,
    loadLibrary,
    openExternal,
    paste,
    pasteSquare,
    pasteText,
    providerError,
    providers,
    removeRecent,
    removeSearch,
    requestAccessibility,
    requestsLeft,
    revealUpdates,
    saveSearch,
    search,
    setFavorite,
    setLastProvider,
    showDownload,
    snapshot,
    trending,
    undoLibrary,
    type Gif,
    type Library,
    type Page,
    type ProviderErr,
    type ProviderStatus,
    type RequestsLeft,
    type Result,
    type SettingsSnapshot,
    type TextKind,
    type UpdateStatus,
  } from './lib/api';
  import { updateToastText } from './lib/update';
  import { panelNote, type BudgetKey } from './lib/budget';
  import { actionErrorText, clipsSpentText, downloadedText, errorState, libraryErrorText, pagingMessage, placeholderFor, providerName, revokedMessage, type Placeholder } from './lib/errors';
  import { buildActions, ON_PLACEHOLDER, type ActionId, type ActionRow } from './lib/actions';
  import { begin, fail, forget, isOld, land, needsLookup, onShow, resolve, toAsk, toRetry, type Details } from './lib/details';
  import { move, nearEnd, routeKey } from './lib/grid';
  import { menuErrorText } from './lib/menuError';
  import { positionText } from './lib/preview';
  import { flatItems, moveSectioned, sections } from './lib/library';
  import { placeInDetails, placeMenu } from './lib/popover';
  import { actionFor, colsFor, shortLabel, skeletonCount, tileHeight } from './lib/prefs';
  import { SAVE_IDLE_MS, chipsVisible, shouldSave, suggestions } from './lib/searches';
  import { applyTheme } from './lib/theme';
  import { CLIPS_ACCESS_MAILTO, LIBRARY_TABS, SLOTS, libraryTab, slotById, type LibraryId, type SlotId } from './lib/providers';
  import ActionMenu from './components/ActionMenu.svelte';
  import DetailsPane from './components/DetailsPane.svelte';
  import LibraryGrid from './components/LibraryGrid.svelte';
  import Footer from './components/Footer.svelte';
  import Preview from './components/Preview.svelte';
  import ProviderTabs from './components/ProviderTabs.svelte';
  import RecentSearches from './components/RecentSearches.svelte';
  import ResultGrid from './components/ResultGrid.svelte';
  import SetupCard from './components/SetupCard.svelte';
  import StateMessage from './components/StateMessage.svelte';

  const DEBOUNCE_MS = 450;
  const HIDE_AFTER_COPY_MS = 400;
  const KEY_SAVED_MS = 2000;
  const DOWNLOAD_TOAST_MS = 5000;
  const CROP_BUSY_MS = 300; // a square crop or a drag shows its busy state only if it is still running then (D-16)
  const DRAG_PX = 4; // a press that moves further than this is a drag
  const LIBRARY_SKELETON_MS = 300; // a library read slower than this shows the S2 skeleton
  const FAVORITE_TOAST_MS = 2000;
  // Reduce Motion follows macOS live (WebKit tracks it); no separate toggle (D-12).
  const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
  let reducedMotion = $state(motionQuery.matches);
  const FAVORITES_MAX = 1000; // library.FavoritesMax
  const UNDO_TOAST_MS = 5000;
  const AX_FAILED = "Couldn't ask macOS for Accessibility access. Try again.";

  type Status = 'idle' | 'loading' | 'refreshing' | 'ready' | 'empty' | 'error';
  type Paging = 'idle' | 'loading' | 'end' | 'error';
  // UI state is held per provider id, so one provider's failure never touches another's.
  type PState = {
    status: Status;
    q: string; // query of the last first-page request; '' = trending (S7 copy, Try Again)
    itemsQ: string; // query the items answer, older than q while the next first page loads
    items: Gif[];
    next: string; // provider cursor; "" = no more pages
    seq: number; // bumped on every result-set replacement, so a late page is dropped, not appended
    more: ((cursor: string) => Promise<Page | undefined>) | null;
    paging: Paging;
    err: ProviderErr | null; // first-page error (S9–S12)
    errAt: number;
    pageErr: ProviderErr | null; // page 2+ error (S9a/S12a)
    pageErrAt: number;
    stale: boolean; // fetched with old provider parameters: refetch the first page when next shown
    at: number; // when the first page arrived
  };
  const fresh = (): PState => ({
    status: 'idle',
    q: '',
    itemsQ: '',
    items: [],
    next: '',
    seq: 0,
    more: null,
    paging: 'idle',
    err: null,
    errAt: 0,
    pageErr: null,
    pageErrAt: 0,
    stale: false,
    at: 0,
  });
  const states = $state<Record<SlotId, PState>>({ giphy: fresh(), clips: fresh(), klipy: fresh(), finergifs: fresh() });
  let { initial }: { initial: SettingsSnapshot } = $props();
  // Provider parameters of the last snapshot; a change marks every provider tab stale.
  const paramsOf = (s: SettingsSnapshot) => [s.giphyRating, s.pageSize, s.giphyLang, s.klipyCountry].join('|');
  let params = untrack(() => paramsOf(initial));
  // The latest settings, with the ↵/⌘↵ choices.
  let prefs = $state(untrack(() => initial));
  let settingsEvents = 0; // settings:changed count, so a slower snapshot read never overwrites a newer one
  function onSettings(s: SettingsSnapshot) {
    prefs = s;
    applyTheme(s.theme);
    downloadFolder = s.downloadDirName;
    if (paramsOf(s) === params) return;
    params = paramsOf(s);
    for (const st of Object.values(states)) st.stale = st.status !== 'idle'; // results on screen stay until then
  }
  let active = $state<SlotId>('giphy');
  // Key state comes only from GifService.Providers() (booleans); null until the first answer.
  let statuses = $state<Record<string, ProviderStatus> | null>(null);
  const cur = $derived(states[active]);
  const slot = $derived(slotById(active));
  // Clips probe state from Go: no_key | checking | enabled | disabled | unknown.
  const clipsState = $derived(statuses?.clips?.clips ?? 'no_key');
  const clipsEnabled = $derived(clipsState === 'enabled');
  const giphyKey = $derived(!!statuses?.giphy?.configured);

  let input: HTMLInputElement;
  let query = $state('');
  let selected = $state(-1);
  let status = $state(''); // footer center status line
  let tone = $state<'' | 'success' | 'error'>('');
  // A toast may offer one action (link + shortcut hint); it goes whenever the status changes.
  type ToastAction = { label: string; hint: string; run: () => void };
  let toastAction = $state<ToastAction | null>(null);
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  let announcedUpdate = ''; // the release the T12 toast already announced this launch
  let copying = $state(false); // one Copy/Paste in flight; a second Enter would paste twice
  let overlay = $state(false); // the selected tile's busy overlay; for a crop it waits CROP_BUSY_MS
  // Drag-out: press is a left press on a tile, not yet a drag. drag is the newest one, from recognition to
  // Go's answer. held: its press still holds. out: the drag image is there. busy: its progress shows.
  let press: { gif: Gif; i: number; x: number; y: number } | undefined;
  let drag = $state<{ n: number; gif: Gif; held: boolean; out: boolean; busy: boolean } | null>(null);
  let drags = 0;
  const dragging = $derived(!!drag && (drag.held || drag.out)); // locks like a running copy
  let needsAccessibility = $state(false);
  let downloadFolder = untrack(() => initial.downloadDirName); // the download folder's display name, for F4
  // Paste hides the panel before ⌘V; a copied-only fallback message must survive to the next show.
  let keepStatus = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let hideTimer: ReturnType<typeof setTimeout> | undefined; // pending hide after a copy
  let now = $state(Date.now()); // clock for retry countdowns; set whenever an error arrives
  let menuOpen = $state(false); // ⌘K action menu
  let menuRows = $state<ActionRow[]>([]);
  let menuAt = $state({ left: 0, top: 0 });
  let menu = $state<ActionMenu>();
  // ⌘I Details or ⌘Y preview: one layer at a time, showing the selected item of the current grid (D-10).
  let view = $state<'' | 'details' | 'preview'>('');

  // Favorites / Recents (⌘5 / ⌘6) replace the provider grid while libTab is set; not persisted (D-22).
  let libTab = $state<LibraryId | null>(null);
  // Grid size (D-09): Trending's size for a provider's trending list, Search results' for searches
  // and the library tabs. A change remounts the grid (keys below); the selection index is kept.
  const gridSize = $derived(libTab || cur.q ? prefs.gridSearch : prefs.gridTrending);
  const cols = $derived(colsFor(gridSize));
  const tile = $derived(tileHeight(gridSize));
  let library = $state<Library | null>(null); // null until the first load answers
  let libSlow = $state(false); // the load has not answered within LIBRARY_SKELETON_MS
  let libSeq = 0;
  let reading = $state(false); // a library read is in flight
  const keyOf = (g: Gif) => `${g.provider}:${g.id}`;
  const noop = () => {};
  // GIPHY and Clips entries are saved as IDs: their details come from GIPHY when shown (GPHY-02) and are
  // held here, for both library tabs, never on disk. An entry without them is a placeholder (GPHY-04).
  let details = $state.raw<Details>({});
  let visible = $state.raw<Gif[]>([]); // the library grid's rendered tiles
  const saved = $derived(libTab && library ? library[libTab].map((e) => e.gif) : []);
  const libGifs = $derived(saved.map((g) => resolve(g, details)));
  const placeholders = $derived(
    new Map(
      saved.flatMap((g): [string, Placeholder][] => {
        const p = placeholderFor(g, details[keyOf(g)], now);
        return p ? [[keyOf(g), p]] : [];
      }),
    ),
  );
  const positions = $derived(new Map(flatItems(sections(libGifs, '')).map((g, i) => [keyOf(g), i + 1])));
  // The query filters library titles locally: no request, no debounce (D-06). A placeholder has no
  // title to judge, so it stays.
  const libSections = $derived(libTab && library ? sections(libGifs, query, (g) => placeholders.has(keyOf(g))) : []);
  const libItems = $derived(flatItems(libSections));
  // Sections still being looked up for a filter; their header says Searching….
  const pending = $derived(new Set<string>(query.trim() ? libItems.filter((g) => placeholders.get(keyOf(g))?.loading).map((g) => g.provider) : []));
  const favKeys = $derived(new Set(library?.favorites.map((e) => keyOf(e.gif)) ?? []));
  // What the selection indexes: the library's flat item list, or the provider grid.
  const items = $derived(libTab ? libItems : cur.items);
  // What ↵ and ⌘↵ run on the selected item.
  const primary = $derived(actionFor(prefs.primaryAction as ActionId, 'copy', items[selected]));
  const secondary = $derived(actionFor(prefs.secondaryAction as ActionId, 'paste', items[selected]));
  const libName = $derived(libTab ? libraryTab(libTab).label : '');
  // What the grids and the preview get: the copy lock's overlay, or the dragged GIF's while it is selected.
  const tileBusy = $derived(overlay || (!!drag?.busy && !!items[selected] && keyOf(items[selected]) === keyOf(drag.gif)));
  let previewLayer = $state<Preview>(); // for ⌘P
  const shown = $derived(view ? items[selected] : undefined); // the item of the open layer, either one
  const detail = $derived(view === 'details' ? shown : undefined);
  const previewing = $derived(view === 'preview' && !!shown);
  // Set when the selected item has no details: nothing to copy, open or save.
  const unloaded = $derived(libTab && items[selected] ? placeholders.get(keyOf(items[selected])) : undefined);
  const busy = $derived(!libTab && (cur.status === 'loading' || cur.status === 'refreshing'));
  // Library attribution follows the selected item's provider; nothing selected, nothing shown.
  const attribution = $derived(
    !libTab ? slot.attribution : items[selected] ? slotById(items[selected].provider).attribution : '',
  );
  // The request estimate (BUDG-01). Only shown: nothing reads it before a request.
  let requests = $state<RequestsLeft | null>(null);
  let budgetEvents = 0; // budget:changed count, so a slower read never overwrites a newer one
  function readRequests() {
    const seen = budgetEvents;
    requestsLeft().then((l) => seen === budgetEvents && (requests = l), () => {});
  }
  // The key the view spends requests on (07-UI-SPEC section 1); null = none, no note.
  const noteKey = $derived.by((): BudgetKey | null => {
    if (libTab) {
      if (!library || library.unreadable.includes(libTab)) return null;
      return library[libTab].some((e) => e.gif.provider === 'giphy' || e.gif.provider === 'clips') ? 'giphy' : null;
    }
    if (statuses === null || card || active === 'finergifs') return null;
    if (active !== 'clips') return active;
    return giphyKey && cur.err?.kind !== 'key_rejected' && cur.err?.kind !== 'key_missing' ? 'giphy' : null;
  });
  const note = $derived(panelNote(noteKey ? requests?.[noteKey] : undefined, noteKey));
  // S8: Finer Gifs has no trending list, so a short query shows a prompt and makes no request.
  const finerIdle = $derived(active === 'finergifs' && [...query.trim()].length < 2);
  // S1: a key slot without a key; S13: its stored key was rejected (key_missing: Go lost it meanwhile).
  const card = $derived(
    !libTab &&
      !!slot.keyProvider &&
      statuses !== null &&
      (!statuses[active]?.configured || cur.err?.kind === 'key_rejected' || cur.err?.kind === 'key_missing'),
  );
  // Recent-search chips (D-12, SRCH-10): provider tab, no setup or Clips card, the past searches
  // matching the box. chip = keyboard selection.
  const chips = $derived(
    chipsVisible({
      tab: libTab ?? 'provider',
      card: card || (active === 'clips' && !clipsEnabled),
      searches: library?.searches[active],
    })
      ? suggestions(query, library!.searches[active])
      : [],
  );
  let chip = $state(-1);
  const gridShown = $derived(!finerIdle && cur.items.length > 0);
  // D-13/D-20 idle save: the time of the last keystroke and the last provider:query saved by it.
  let lastKeyAt = 0;
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  let savedKey = '';
  const cardMessage = $derived(cur.err?.kind === 'key_rejected' ? revokedMessage(slot.keyLabel!) : '');
  let setup = $state<SetupCard>();
  // Error copy comes only from errors.ts rows, never from the caught error's text.
  // 02 IN-08: with the one Clips re-check used up, its error offers nothing that cannot work. The GIPHY
  // request before the check keeps its own error (provider giphy), and a rate limit uses nothing up.
  const clipsSpent = $derived(!!statuses?.clips?.clipsSpent);
  const errView = $derived.by(() => {
    const view = cur.status === 'error' && cur.err ? errorState(cur.err, now, cur.errAt) : null;
    const spent = active === 'clips' && clipsSpent && cur.err?.provider === 'clips' && cur.err.kind !== 'rate_limited';
    return view && spent ? { ...view, body: clipsSpentText, tryAgain: false } : view;
  });
  const pageView = $derived(
    cur.paging === 'error' && cur.pageErr
      ? { note: pagingMessage(cur.pageErr, now, cur.pageErrAt), state: errorState(cur.pageErr, now, cur.pageErrAt) }
      : null,
  );
  // The end of the soonest wait among what is shown.
  const retryAt = $derived.by(() => {
    if (!libTab) return errView?.retryAt ?? pageView?.state?.retryAt;
    const waits = [...placeholders.values()].flatMap((p) => p.retryAt ?? []);
    return waits.length ? Math.min(...waits) : undefined;
  });
  // An entry without details says why. Otherwise the preview's footer counts; at the last loaded item
  // a failed next page says so instead.
  const footerCenter = $derived(
    status ||
      (drag?.held && drag.busy && 'Downloading…') || // again after a message that took its place
      unloaded?.sentence ||
      (!previewing
        ? items[selected]?.title || ''
        : (!libTab && selected === items.length - 1 && pageView?.note) ||
          positionText(selected, items.length, !libTab && !!cur.next, items[selected].title)),
  );

  // Rate-limit countdown: refresh the copy once a minute and exactly when the window ends.
  $effect(() => {
    const at = retryAt;
    if (!at) return;
    const tick = () => (now = Date.now());
    const iv = setInterval(tick, 60_000);
    const end = setTimeout(tick, Math.max(0, at - Date.now()) + 50);
    return () => {
      clearInterval(iv);
      clearTimeout(end);
    };
  });

  // What is visible, or all of it under filter text, and not asked yet. A lookup in flight or failed
  // counts as asked, so this settles. Not while the list is being read: each request counts, and the
  // list on screen may be an older one.
  $effect(() => {
    const want = query.trim() ? 'all' : visible;
    const d = details;
    if (reading || !libTab || !library || library.unreadable.includes(libTab)) return;
    const asks = toAsk(saved, d, want);
    untrack(() => asks.forEach((r) => lookup(r.provider, r.ids)));
  });

  async function lookup(provider: 'giphy' | 'clips', ids: string[]) {
    details = begin(details, provider, ids);
    try {
      const answer = await lookupDetails(provider, ids);
      applyDetails(land(details, provider, ids, answer, Date.now()));
    } catch (e) {
      now = Date.now();
      applyDetails(fail(details, provider, ids, providerError(e) ?? { kind: 'http', provider }, now));
    }
  }

  // An answer can change which entries are shown: the selected one stays selected while it is.
  function applyDetails(next: Details) {
    const g = libTab ? items[selected] : undefined;
    details = next;
    if (!g) return;
    reselect(keyOf(g));
    if (menuOpen && (!items[selected] || keyOf(items[selected]) !== keyOf(g))) closeMenu(); // its item left
  }

  // A filter's first title match, else the first entry.
  function firstPick() {
    const i = query.trim() ? libItems.findIndex((g) => !placeholders.has(keyOf(g))) : -1;
    return i >= 0 ? i : libItems.length ? 0 : -1;
  }

  // Selects k in the library list; if it is gone, the selection clamps.
  function reselect(k: string) {
    const i = libItems.findIndex((g) => keyOf(g) === k);
    selected = i >= 0 ? i : Math.min(Math.max(selected, 0), libItems.length - 1);
    if (!libItems[selected]) view = '';
  }

  // Showing a library tab asks for failed lookups once more and drops answers over 10 minutes old.
  function reshow() {
    now = Date.now();
    applyDetails(onShow(details, now));
  }

  // Try Again: the selected entry and the other failed ones of its provider, one request.
  function tryAgain() {
    const g = items[selected];
    if (!g || !unloaded?.tryAgain) return;
    clearTransient(); // ↵ is the next keystroke after a menu copy error: the tile's state shows again
    const r = toRetry(saved, details, g);
    if (r.ids.length) lookup(r.provider, r.ids);
  }

  const byId = (list: ProviderStatus[]) => Object.fromEntries(list.map((p) => [p.id, p]));
  // One retry: without statuses the panel stays blank (02 IN-06).
  // shortcut: a bridge that fails twice still leaves it blank; add a message with Try Again if that is ever seen.
  const fetchProviders = () => providers().catch(providers);
  async function refreshProviders() {
    const before = clipsState;
    const hadKey = statuses?.giphy?.configured;
    const list = await fetchProviders().catch(() => null);
    if (!list) return; // keep what is shown; the next providers:changed reads again
    statuses = byId(list);
    // A first key: what failed without one is asked again. Only then: a lookup itself can reject a key.
    if (hadKey === false && giphyKey) applyDetails(forget(details, 'all'));
    // A setup card that goes away takes its focused field with it: keys would reach nothing.
    tick().then(() => !card && document.activeElement === document.body && input.focus());
    // IN-04: Clips just became enabled, so an error stored before (e.g. GIPHY offline at boot) is stale.
    // Only on enabled: clearing on 'unknown' would re-probe after every failed probe.
    if (clipsEnabled && clipsState !== before && states.clips.status === 'error') setResults('clips', null, null);
    if (libTab) return; // the box holds the library's filter; switchTo starts Clips when it is shown
    // The Clips probe settled while Clips is on screen: its grid, or a new start for an unknown result.
    if (active === 'clips' && clipsEnabled) show('clips');
    else if (active === 'clips' && clipsState === 'unknown' && states.clips.status !== 'error') bootClips();
  }

  // Choosing Clips while its result is unknown re-probes once (S2 skeleton meanwhile);
  // a repeat failure shows that error for "GIPHY Clips". Enabled loads via refreshProviders.
  // 02 IN-04: a saved key replaces the result set (seq), so an older call's answer is for the old key:
  // it is dropped and does not hold up the new key's re-check.
  let rechecking = -1; // the seq of the re-check in flight
  async function recheckClips() {
    const s = states.clips;
    const mine = s.seq;
    if (rechecking === mine) return;
    rechecking = mine;
    s.status = 'idle';
    s.err = null;
    try {
      if ((await checkClips()) === 'enabled') await refreshProviders();
    } catch (e) {
      if (mine !== s.seq) return;
      // Read first, so the error knows whether the re-check is used up; a new key may land meanwhile.
      const list = await fetchProviders().catch(() => null);
      if (mine !== s.seq) return;
      if (list) statuses = byId(list);
      s.status = 'error';
      s.err = providerError(e) ?? { kind: 'http', provider: 'clips' };
      now = s.errAt = Date.now();
    } finally {
      if (rechecking === mine) rechecking = -1;
    }
  }

  onMount(async () => {
    input.focus();
    // A click elsewhere only orders the panel out: this is how the page learns that it was hidden,
    // and a playing Clip must stop then.
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) return;
      if (view === 'preview') view = '';
      endDrag();
    });
    Events.On('drag:started', () => {
      if (!drag) return;
      if (menuOpen) closeMenu(); // it would come back without the keys after a cancel
      drag = { ...drag, out: true, busy: false };
      clearProgress();
    });
    motionQuery.addEventListener('change', (e) => (reducedMotion = e.matches));
    Events.On('budget:changed', (e) => {
      budgetEvents++;
      requests = e.data as RequestsLeft;
    });
    readRequests();
    // Old calls drop out of the hour without any new one: read again each minute while visible.
    setInterval(() => document.hidden || readRequests(), 60_000);
    Events.On('panel:show', (e) => {
      readRequests();
      endDrag();
      clearTimeout(hideTimer); // a copy just before this show must not hide the panel again (02 IN-07)
      menuOpen = false; // never reopen on their own
      view = '';
      endChip();
      now = Date.now();
      // A toast with an action (the download toast) outlives a hide inside its 5 s: a TCC prompt can hide the panel.
      if (!keepStatus && !toastAction) setStatus('');
      keepStatus = false;
      needsAccessibility = false;
      // Not for a library tab the next event leaves: its expired lookups would cost requests.
      if (libTab && (!e.data || e.data === libTab)) reshow();
      refreshLibrary(); // a copy or paste while hidden may have changed Recents
      // Registering the hotkey at launch emits no settings:changed, so the first snapshot can be too old.
      const seen = settingsEvents;
      snapshot().then((s) => seen === settingsEvents && onSettings(s), () => {});
      // e.data names a library tab that panel:open-tab switches to next: nothing is fetched behind it.
      if (!libTab && !e.data && (dropOld(active) || states[active].stale)) show(active);
      if (card) setup?.focus();
      else {
        input.focus();
        input.select();
      }
    });
    Events.On('providers:changed', refreshProviders);
    Events.On('settings:changed', (e) => {
      settingsEvents++;
      onSettings(e.data as SettingsSnapshot);
    });
    // T12: once per version per launch; an action toast survives panel:show, so one set while the
    // panel is hidden is seen at the next open and clears on the next keystroke (D-29).
    Events.On('update:status', (e) => {
      const st = e.data as UpdateStatus;
      if (st.state !== 'available' || st.latest === announcedUpdate) return;
      announcedUpdate = st.latest;
      setStatus(updateToastText(st.latest), '', { label: 'View', hint: '', run: () => revealUpdates().catch(() => {}) }, 0);
    });
    // Open Favorites / Open Recents hotkeys: show that tab, or hide when it was already showing.
    Events.On('panel:open-tab', (e) => {
      const { tab, wasVisible } = e.data as { tab: LibraryId; wasVisible: boolean };
      if (wasVisible && libTab === tab) hide();
      else switchLib(tab);
    });
    // A copy from the menu bar failed (MENU-03): Go shows the panel, then sends why. Recents, that
    // entry, the reason. The data only picks an entry and a fixed text.
    Events.On('panel:copy-error', (e) => {
      const d = (e.data ?? {}) as Record<string, unknown>;
      const text = (v: unknown) => (typeof v === 'string' ? v : '');
      const num = (v: unknown) => (typeof v === 'number' ? v : undefined);
      const failed = { provider: text(d.provider), id: text(d.id), kind: text(d.kind), status: num(d.status), retryAfterSec: num(d.retryAfterSec) };
      if (!failed.provider || !failed.id) return;
      query = '';
      switchLib('recents', `${failed.provider}:${failed.id}`);
      setStatus(menuErrorText(failed, Date.now()), 'error');
    });
    const [list, last] = await Promise.all([fetchProviders(), lastProvider().catch(() => '')]); // '' = GIPHY
    const st = byId(list);
    // Persisted slot; first run (or Clips without a GIPHY key) opens on GIPHY. Set with statuses in one step.
    active = SLOTS.some((s) => s.id === last) && !(last === 'clips' && !st.giphy?.configured) ? (last as SlotId) : 'giphy';
    statuses = st;
    if (active === 'clips' && !clipsEnabled) bootClips();
    else load(active);
    refreshLibrary();
  });

  // Reads the saved lists (local files only). The selected item stays selected when it is still there.
  async function refreshLibrary(want?: string) {
    const seq = ++libSeq;
    const from = selected;
    reading = true;
    const slow = setTimeout(() => (libSlow = true), LIBRARY_SKELETON_MS);
    try {
      const snap = await loadLibrary();
      if (seq === libSeq) applyLibrary(snap, selected === from ? want : undefined); // moved meanwhile: stay there
    } catch {
      // Go never fails Load (unreadable files are named in the snapshot); a dead bridge shows the load error.
      if (seq === libSeq && !library) library = { favorites: [], recents: [], searches: {}, unreadable: ['favorites', 'recents'], canUndo: false };
    } finally {
      clearTimeout(slow);
      if (seq === libSeq) reading = libSlow = false;
    }
  }

  // A change Go has answered is newer than any read still in flight: that one is dropped (03 IN-01).
  function supersedeReads() {
    libSeq++;
    reading = libSlow = false;
  }

  // Applies a snapshot and reselects `want` (default: the selected item; '' = the first one). A selected
  // item that is gone clamps, which lands on the next item in flat order, else the previous one.
  function applyLibrary(snap: Library, want?: string) {
    const prev = want ?? (libTab && items[selected] ? keyOf(items[selected]) : '');
    const held = chips[chip];
    library = snap;
    if (chips[chip] !== held) endChip(); // the chosen search moved or went
    if (!libTab) return;
    if (want === '' && libItems.length) selected = firstPick();
    // A wanted entry that is gone selects nothing: ↵ must not act on another GIF as if it were that one.
    else if (want && !libItems.some((g) => keyOf(g) === want)) selected = -1;
    else reselect(prev);
  }

  // The Clips probe only means something after a GIPHY GIFs success with the key, so a start goes
  // GIPHY first: its trending page, fetched into the GIPHY tab unless that holds current results,
  // then one re-probe if that did not start a probe; refreshProviders shows Clips when it lands.
  // Guarded as recheckClips is: a start for a replaced key ends silently and holds up no other.
  let starting = -1; // the seq of the start in flight
  async function bootClips() {
    const s = states.clips;
    const mine = s.seq;
    if (starting === mine) return;
    starting = mine;
    s.status = 'idle';
    s.err = null;
    const g = states.giphy;
    // With the re-check used up Go only repeats its stored answer: no GIPHY request before it.
    const spent = clipsSpent;
    if (!spent && (g.stale || !g.items.length)) await runFirst('giphy', ''); // never rejects: it holds its error
    if (starting === mine) starting = -1;
    if (mine !== s.seq || active !== 'clips' || clipsEnabled) return;
    if (spent || g.status !== 'error') return recheckClips();
    // No probe will run: show GIPHY's error here (a rejected key gets the Go to GIPHY message).
    s.status = 'error';
    s.err = g.err;
    now = s.errAt = g.errAt;
  }

  // A later status replaces an earlier one, its action and its expiry; ms > 0 clears it after ms.
  // Whoever speaks takes over from a drag that was let go: its download then ends in silence.
  function setStatus(text: string, t: typeof tone = '', action: ToastAction | null = null, ms = 0) {
    if (!dragging) drag = null;
    status = text;
    tone = t;
    toastAction = action;
    clearTimeout(toastTimer);
    if (ms) toastTimer = setTimeout(() => setStatus(''), ms);
  }

  // Running a toast's action (click or its shortcut) clears the toast.
  function runToastAction() {
    const a = toastAction;
    setStatus('');
    a?.run();
  }

  // A transient status (copy result, error) clears on the next keystroke or selection change.
  // An Undo toast stays for its 5 s: the removal itself moved the selection (D-08).
  function clearTransient() {
    if (!copying && !dragging && !undoVisible()) setStatus('');
  }

  // Takes a drag's progress text away, and nothing else: an Undo toast survives.
  function clearProgress() {
    if (status === 'Downloading…') setStatus('');
  }

  const undoVisible = () => toastAction?.label === 'Undo';

  function select(i: number) {
    if (i !== selected) clearTransient();
    selected = i;
  }

  // The query a provider should show: 2+ code points search, anything shorter is trending ('').
  function wanted(): string {
    const q = query.trim();
    return [...q].length >= 2 ? q : '';
  }

  // Ends a chip selection: ↵ acts on a GIF again (with no grid, nothing is selected).
  function endChip() {
    if (chip < 0) return;
    chip = -1;
    if (gridShown) selected = 0;
  }

  // A click or right-click on a tile: the chip selection ends and that tile is selected.
  function pick(i: number) {
    chip = -1;
    select(i);
  }

  // No search while an IME composition is open; compositionend calls this again.
  function onInput(e?: Event) {
    endChip(); // any edit, composition updates included
    if (view === 'preview') view = ''; // typing, paste, Backspace, undo and IME all come through here
    if ((e as InputEvent | undefined)?.isComposing) return;
    clearTransient();
    clearTimeout(timer);
    lastKeyAt = Date.now();
    savedKey = '';
    clearTimeout(saveTimer);
    if (libTab) {
      selected = firstPick();
      return;
    }
    if (!wanted()) show(active); // trending or S8 at once, no debounce
    else {
      timer = setTimeout(() => load(active), DEBOUNCE_MS);
      saveTimer = setTimeout(() => maybeSave(active), SAVE_IDLE_MS + 10);
    }
  }

  // Saves the current query for p once 1.5 s have passed since the last keystroke and its first page
  // has landed with a result, whichever comes last (D-13, D-20). Library filters are never saved.
  function maybeSave(p: SlotId) {
    const s = states[p];
    const q = wanted();
    if (libTab || p !== active || !q || s.q !== q || s.status !== 'ready' || savedKey === `${p}:${q}`) return;
    if (!shouldSave({ sinceKeyMs: Date.now() - lastKeyAt, firstPageItems: s.items.length, query: q })) return;
    savedKey = `${p}:${q}`;
    // Go applies the list rules (dedupe, cap); a failed save only means no chip.
    saveSearch(p, q).then(() => refreshLibrary(), noop);
  }

  // ↵ on a chip: the query becomes the chip text and the search fires at once (no debounce).
  function runChip(q: string) {
    chip = -1;
    query = q;
    clearTransient();
    load(active);
    input.focus();
  }

  // ⌘⌫ on a chip: removed silently (no toast, no Undo, D-22); the selection stays in the row.
  async function removeChip() {
    const q = chips[chip];
    try {
      const lib = await removeSearch(active, q);
      supersedeReads();
      library = lib;
    } catch {
      return;
    }
    chip = Math.min(chip, chips.length - 1); // the chips that are shown, not every saved search
    if (chip < 0 && gridShown && !libTab) selected = 0;
  }

  // Fetches p's first page for the current query: search, trending, or (Finer Gifs) nothing.
  function load(p: SlotId) {
    clearTimeout(timer);
    if (p === 'clips' ? !clipsEnabled : !!slotById(p).keyProvider && !statuses?.[p]?.configured) return;
    const q = wanted();
    cancel(`first:${p}`);
    if (!q && p === 'finergifs') setResults(p, null, null);
    else runFirst(p, q);
  }

  // GIPHY and Clips answers are shown for 10 minutes ([Reload]): older ones are cleared before the next
  // fetch and when their tab or the panel is shown, never while they stay on screen. True = cleared.
  function dropOld(p: SlotId): boolean {
    const s = states[p];
    if (!needsLookup(p) || (s.status !== 'ready' && s.status !== 'empty') || !isOld(s.at, Date.now())) return false;
    setResults(p, null, null);
    return true;
  }

  // Shows p's own state, fetching only when what it holds belongs to another query or is stale.
  function show(p: SlotId) {
    const s = states[p];
    if (s.err?.kind === 'key_rejected') return; // S13: the card stays until a new key is saved
    const stale = s.stale;
    s.stale = false;
    if (!stale && s.status !== 'idle' && s.q === wanted()) return;
    load(p);
  }

  function switchTo(p: SlotId) {
    menuOpen = false;
    view = '';
    chip = -1;
    if (p !== active || libTab) {
      if (p !== active) setLastProvider(p).catch(() => {}); // prefs_unreadable is reported in Settings › General
      active = p;
      libTab = null;
      clearTransient();
      dropOld(p);
      selected = states[p].items.length ? 0 : -1;
      if (p === 'clips' && clipsState === 'unknown') bootClips();
      else show(p);
    }
    tick().then(() => card || input.focus()); // a setup card focuses its own key field
  }

  // ⌘5 / ⌘6: the library renders from the saved snapshot; reloaded on every switch (D-09). `want`
  // (provider:id) is the entry to select; with '', the first one; if it is gone, none.
  function switchLib(id: LibraryId, want = '') {
    menuOpen = false;
    view = '';
    chip = -1;
    clearTimeout(timer); // a pending provider search must not fire for the filter text
    if (libTab !== id) {
      libTab = id;
      visible = []; // the other grid's tiles
      clearTransient();
      selected = firstPick();
    }
    reshow();
    if (want) selected = libItems.findIndex((g) => keyOf(g) === want);
    refreshLibrary(want);
    tick().then(() => input.focus());
  }

  // S1c: the card gives way at once to that provider's trending page (seeded by verification).
  async function keySaved(p: 'giphy' | 'klipy') {
    if (p === 'giphy') setResults('clips', null, null); // Clips use this key: drop the old key's results and errors, before Clips can load again
    await refreshProviders();
    if (p === active && !libTab) query = ''; // on a library tab the box is its filter
    setResults(p, null, null);
    runFirst(p, '');
    const text = `${slotById(p).keyLabel} key saved`;
    setStatus(text, 'success');
    setTimeout(() => status === text && setStatus(''), KEY_SAVED_MS);
    await tick();
    if (!card) input.focus();
  }

  // "Try Finer Gifs (no key)": the keyless provider with an empty query (S8), remembered.
  function tryFiner() {
    query = '';
    switchTo('finergifs');
  }

  // S2 (nothing shown yet) or S4 (previous results stay, spinner only) until the latest call lands.
  async function runFirst(p: SlotId, q: string) {
    const s = states[p];
    const call = (cursor: string) => (q ? search(p, q, cursor) : trending(p, cursor));
    s.stale = false; // fetching with the current settings now (04 IN-F04)
    dropOld(p); // over old results the skeleton shows, not the old grid
    s.q = q;
    s.status = s.items.length ? 'refreshing' : 'loading';
    try {
      const page = await latest(`first:${p}`, call(''));
      if (!page) return; // cancelled or superseded: the newer call owns the state
      setResults(p, page, (cursor) => latest(`page:${p}`, call(cursor)));
      maybeSave(p);
    } catch (e) {
      setResults(p, null, null);
      s.status = 'error';
      s.err = providerError(e) ?? { kind: 'http', provider: p };
      now = s.errAt = Date.now();
    }
  }

  // A new result set (or none): first tile selected, paging restarts.
  function setResults(p: SlotId, page: Page | null, more: PState['more']) {
    const s = states[p];
    cancel(`page:${p}`);
    s.seq++;
    s.items = page?.items ?? [];
    if (page) [s.at, s.itemsQ] = [Date.now(), s.q];
    s.next = page?.next ?? '';
    s.more = more;
    s.paging = page && !s.next ? 'end' : 'idle';
    s.pageErr = null;
    s.err = null;
    s.status = !page ? 'idle' : s.items.length ? 'ready' : 'empty';
    if (p === active && !libTab) { // a library tab keeps its selection; switchTo picks the first tile later
      endChip();
      selected = s.items.length ? 0 : -1;
      menuOpen = false;
      view = ''; // its item is gone
    }
  }

  function retry() {
    if (active === 'clips' && !clipsEnabled) bootClips(); // GIPHY first: it may be what failed
    else runFirst(active, cur.q);
  }

  // One page request at a time; a failed page keeps loaded results until Try Again.
  async function loadMore() {
    const s = states[active];
    if (s.paging !== 'idle' || !s.next || !s.more) return;
    const mine = s.seq;
    s.paging = 'loading';
    try {
      const page = await s.more(s.next);
      if (!page || mine !== s.seq) return;
      s.items.push(...(page.items ?? []));
      s.next = page.next;
      s.paging = s.next ? 'idle' : 'end';
    } catch (e) {
      if (mine !== s.seq) return;
      s.paging = 'error';
      s.pageErr = providerError(e);
      now = s.pageErrAt = Date.now();
    }
  }

  function retryPage() {
    cur.paging = 'idle';
    loadMore();
  }

  // Every routed key is preventDefault-ed: arrows must not move the caret, and an Esc the page
  // lets through would reach the native panel's cancelOperation.
  // ⌘⌫ and ⌘Z are the exception: they are captured only when they act (a library item is selected
  // and nothing is left of the caret; an Undo toast is visible), so otherwise they stay native editing
  // and undo in the input (Pitfall 10).
  function onKeydown(e: KeyboardEvent) {
    const a = routeKey(e);
    // A printable key closes Details and goes on to the input as usual.
    if (detail && a === 'none' && e.key.length === 1 && !e.metaKey && !e.ctrlKey) view = '';
    if (a === 'none') return;
    if (chip >= 0 && chipKey(a)) return e.preventDefault();
    // 03 IN-02: ⌘⌫ acts only with the caret at the start of the focused field (the search input or the
    // menu filter), and ⌘Z from the menu filter only while it is empty; otherwise both edit the text.
    const field = e.target as HTMLInputElement;
    if (a === 'remove' && !(libTab && items[selected] && field.selectionStart === 0 && field.selectionEnd === 0)) return;
    if (a === 'undo' && !(undoVisible() && (field === input || !field.value))) return;
    e.preventDefault();
    switch (a) {
      case 'left':
      case 'right':
      case 'up':
      case 'down':
        // Under Details or the preview ← → step through the grid's items (clamped); ↑ ↓ do nothing.
        if (shown && (a === 'up' || a === 'down')) return;
        // ↑ from the grid's first row, or ↓ with no grid, selects the first chip.
        if (chips.length && !shown && ((a === 'up' && gridShown && selected < cols) || (a === 'down' && !gridShown))) {
          chip = 0;
          select(-1);
          return;
        }
        if (!items.length) return;
        if (libTab) {
          // With nothing selected, any arrow starts at the first entry.
          select(selected < 0 ? 0 : moveSectioned(selected, a, libSections.map((s) => s.items.length), cols));
          return;
        }
        select(move(selected, a, items.length, cols));
        if (nearEnd(selected, items.length, cols)) loadMore();
        return;
      case 'favorite':
      case 'details':
      case 'preview':
        runAction(a);
        return;
      case 'play':
        if (!e.repeat) previewLayer?.togglePlay(); // no preview: captured and ignored
        return;
      case 'remove':
        runAction('removeRecent'); // on the Favorites tab this unfavorites
        return;
      case 'undo':
        runToastAction();
        return;
      case 'copy':
      case 'paste':
        // ↵ with nothing selected runs a visible Try Again.
        if (selected < 0) {
          if (a === 'copy' && libTab && library?.unreadable.includes(libTab)) refreshLibrary();
          else if (a === 'copy' && !libTab && errView?.tryAgain) retry();
          return;
        }
        // On a placeholder ↵ is Try Again and ⌘↵ is nothing.
        if (unloaded) {
          if (a === 'copy') runAction('retry');
          return;
        }
        runAction(a === 'copy' ? primary : secondary);
        return;
      case 'copyLink':
      case 'copyMarkdown':
      case 'open':
      case 'download':
        runAction(a);
        return;
      case 'actions':
        toggleMenu();
        return;
      case 'escape':
        if (shown) view = ''; // selection kept
        else if (query) {
          query = '';
          onInput();
        } else hide(); // no-op in the server build; nothing here depends on it
        return;
      case 'reveal':
        // Show in Finder: the toast's action, or the last download once the toast is gone (nothing yet: Go refuses).
        if (toastAction?.hint === '⌘R') runToastAction();
        else showDownload().catch(noop);
        return;
      case 'tab':
        // SRCH-11: runs the chosen chip, else the first. Never on a held key: each run is a request.
        if (!e.repeat && !e.shiftKey && !shown && query.trim() && chips.length) runChip(chips[Math.max(chip, 0)]);
        return;
      // slot1–slot4: onMainKeydown.
    }
  }

  // Keys while a chip is selected; false = not a chip key (normal handling, e.g. Esc, ⌘1–⌘6).
  function chipKey(a: string): boolean {
    switch (a) {
      case 'left':
      case 'right':
        chip = Math.max(0, Math.min(chips.length - 1, chip + (a === 'left' ? -1 : 1)));
        return true;
      case 'down':
        // Back to the first tile; with no grid (S8 or a message state) nothing happens.
        if (gridShown) {
          chip = -1;
          select(0);
        }
        return true;
      case 'up':
      case 'paste':
      case 'actions':
        return true;
      case 'copy':
        runChip(chips[chip]);
        return true;
      case 'remove':
        removeChip();
        return true;
    }
    return false;
  }

  // ⌘1–⌘6 from any field in the panel (search input or key field) switch provider or library tab.
  function onMainKeydown(e: KeyboardEvent) {
    const a = routeKey(e);
    // ⌘, from any panel context (search, setup card key field, action menu): Go hides the panel first.
    if (a === 'settings') {
      e.preventDefault();
      if (view === 'preview') view = '';
      openSettings().catch(() => {}); // nothing to show: the tray's Settings… still works
    } else if (a.startsWith('slot')) {
      e.preventDefault();
      const n = Number(a.slice(4));
      if (n <= SLOTS.length) switchTo(SLOTS[n - 1].id);
      else switchLib(n === 5 ? 'favorites' : 'recents');
      // The menu's filter has focus while it is open: its ⌘ shortcuts (⌘K, ⌘↵, ⌘⇧C, …) arrive here.
    } else if (menuOpen && e.metaKey && e.target !== input) onKeydown(e);
  }

  // ⌘K: open beside the selected tile, or close. No tile on screen (empty, loading, message, setup card): nothing.
  async function toggleMenu() {
    if (menuOpen) return closeMenu();
    const g = items[selected];
    const tile = document.getElementById(`tile-${selected}`);
    if (!g || !(tile || shown)) return;
    const inDetails = !!detail;
    menuRows = buildActions({
      gif: g,
      tab: libTab ?? 'provider',
      inDetails,
      inPreview: previewing,
      favorited: favKeys.has(keyOf(g)),
      primary,
      secondary,
      placeholder: unloaded ? { tryAgain: unloaded.tryAgain, filtered: !!query } : null,
    });
    menuOpen = true;
    await tick(); // measure the rendered menu, then place it before the browser paints
    if (shown || !tile) {
      menuAt = placeInDetails(menu!.height());
      menu!.focus();
      return;
    }
    menuAt = placeMenu(tile.getBoundingClientRect(), menu!.height(), { w: innerWidth, h: innerHeight });
    menu!.focus();
  }

  // P15: right-click on a tile selects it and opens the menu beside it (Details: in its Details spot).
  async function contextMenu(i: number) {
    if (menuOpen) closeMenu();
    if (i >= 0) pick(i);
    await tick();
    toggleMenu();
  }

  function closeMenu() {
    menuOpen = false;
    input.focus();
  }

  // The one dispatcher for the menu and every shortcut. The menu closes before anything runs.
  function runAction(id: ActionId) {
    if (menuOpen) closeMenu();
    const g = items[selected];
    // Every other action needs details a placeholder does not have. Closing the preview needs none.
    if (unloaded && !ON_PLACEHOLDER.includes(id) && !(id === 'preview' && previewing)) return;
    switch (id) {
      case 'retry':
        tryAgain();
        return;
      case 'copy':
      case 'paste':
        run(id);
        return;
      case 'copyLink':
        textAction('link');
        return;
      case 'pasteLink':
        textAction('link', true);
        return;
      case 'copyMarkdown':
        textAction('markdown');
        return;
      case 'pasteMarkdown':
        textAction('markdown', true);
        return;
      case 'copyPage':
        textAction('page');
        return;
      case 'open':
        // Only GIPHY and Clips items carry a page URL; for the rest ⌘O does nothing.
        if (g?.pageUrl) openItem(g, openPage);
        return;
      case 'details':
      case 'preview':
        if (g) view = view === id ? '' : id; // each key replaces the other layer; the panel stays open
        return;
      case 'download':
        downloadItem();
        return;
      case 'copySquare':
        act(copySquare, false, true);
        return;
      case 'pasteSquare':
        act(pasteSquare, true, true);
        return;
      case 'favorite':
        toggleFavorite();
        return;
      case 'removeRecent':
        removeSelected();
        return;
      case 'clearRecents':
        clearAll();
        return;
    }
  }

  // ⌘⇧F / the menu row, on any grid: add (2 s toast) or remove (5 s Undo toast). The panel stays open.
  async function toggleFavorite() {
    const g = items[selected];
    if (!g || !library) return;
    const k = keyOf(g);
    const on = !favKeys.has(k) && libTab !== 'favorites';
    const full = library.favorites.length >= FAVORITES_MAX; // Go drops the oldest to make room (P23)
    const lib = await mutate(() => setFavorite(g, on), 'favorites', on ? k : undefined);
    if (on && lib) setStatus(full ? 'Added to Favorites. Oldest favorite removed (limit 1,000).' : 'Added to Favorites', 'success', null, FAVORITE_TOAST_MS);
    else removed(lib, 'Removed from Favorites', 'favorites', k);
  }

  // A removal offers Undo; one that changed nothing (canUndo false: Go held no such item, WR-03) has
  // cleared Go's Undo slot, so an earlier Undo toast would restore nothing: clear it (P24, IN-06).
  function removed(lib: Library | null, text: string, list: LibraryId, k: string) {
    if (!lib) return;
    if (lib.canUndo) undoToast(text, list, k);
    else if (toastAction?.label === 'Undo') setStatus('');
  }

  // ⌘⌫ on a library tab: Remove from Recents, or unfavorite on the Favorites tab. No confirmation.
  async function removeSelected() {
    const g = items[selected];
    if (!g || !libTab) return;
    if (libTab === 'favorites') return toggleFavorite();
    removed(await mutate(() => removeRecent(g), 'recents'), 'Removed from Recents', 'recents', keyOf(g));
  }

  async function clearAll() {
    removed(await mutate(clearRecents, 'recents'), 'Cleared Recents', 'recents', '');
  }

  // T8–T10: Undo restores the latest removal and reselects it ('' = the first item, after Clear Recents).
  function undoToast(text: string, list: LibraryId, k: string) {
    const run = () => void mutate(undoLibrary, list, k);
    setStatus(text, '', { label: 'Undo', hint: '⌘Z', run }, UNDO_TOAST_MS);
  }

  // Runs one library change, applies its fresh lists and returns them; on failure F5 shows, the
  // lists stay as they were and it returns null.
  async function mutate(call: () => Promise<Library>, list: LibraryId, want?: string): Promise<Library | null> {
    try {
      const lib = await call();
      supersedeReads();
      // ⌘Z on the other library tab: the restored entry is not in the list on screen.
      applyLibrary(lib, want && list !== libTab ? undefined : want);
      return lib;
    } catch {
      setStatus(libraryErrorText(list), 'error');
      return null;
    }
  }

  function run(action: 'copy' | 'paste') {
    act(action === 'copy' ? copy : paste, action === 'paste');
  }

  // Go builds the text from the selected item; the webview only names the kind.
  function textAction(kind: TextKind, pasteIt = false) {
    if (pasteIt && kind !== 'page') act((g) => pasteText(g, kind), true, false, 'text');
    else act((g) => copyText(g, kind), false, false, 'text'); // there is no Paste Page Link
  }

  // One copy or paste of the selected item at a time. A copy confirms in the footer and hides the
  // panel; a paste has hidden it already, unless it fell back to copying.
  // A square crop shows the overlay and `Cropping…` only if it is still running after 300 ms.
  async function act(call: (g: Gif) => Promise<Result>, pasteIt: boolean, crop = false, failAs: 'copy' | 'text' = 'copy') {
    const g = items[selected];
    if (copying || dragging || !g) return;
    drag = null; // before the crop's own delay
    copying = true;
    // Copying from a searched provider grid saves that search (D-13); trending and library filters never do.
    const p = active;
    const searched = libTab ? '' : states[p].itemsQ;
    const busy = () => {
      overlay = true;
      setStatus(crop ? 'Cropping…' : 'Copying…');
    };
    const busyTimer = crop ? setTimeout(busy, CROP_BUSY_MS) : undefined;
    if (!crop) busy();
    try {
      const r = await call({ ...g, query: searched }); // Go keeps it with a recent (07-05)
      if (searched) saveSearch(p, searched).then(() => refreshLibrary(), noop);
      if (!pasteIt) {
        setStatus(r.message, 'success');
        scheduleHide();
      } else {
        setStatus(r.message, r.pasted ? 'success' : '');
        needsAccessibility = r.needsAccessibility;
        keepStatus = r.copied && !r.pasted && !r.needsAccessibility;
      }
    } catch (err) {
      actionFailed(err, g, failAs);
    } finally {
      clearTimeout(busyTimer);
      copying = overlay = false;
    }
  }

  // Copy actions confirm in the footer, then hide the panel; panel:show cancels a pending hide.
  function scheduleHide() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hide, HIDE_AFTER_COPY_MS);
  }

  // Fixed copy keyed by Go's error kind, never the error's text. A busy refusal is silently ignored.
  function actionFailed(err: unknown, g: Gif, action: 'copy' | 'download' | 'text' = 'copy') {
    const kind = actionError(err)?.kind ?? '';
    if (kind === 'busy') setStatus('');
    else setStatus(actionErrorText(kind, g, action, downloadFolder), 'error');
  }

  // Saves the selected item into the download folder; the panel stays open (D-04). Shares the
  // copy lock and busy overlay: one file action at a time.
  async function downloadItem() {
    const g = items[selected];
    if (copying || dragging || !g) return;
    copying = overlay = true;
    setStatus('Downloading…');
    try {
      const r = await download(g);
      // A Finder failure is logged in Go; the toast simply clears (UI-SPEC has no copy for it).
      const reveal = () => void showDownload().catch(() => {});
      setStatus(downloadedText(r.folder), 'success', { label: 'Show in Finder', hint: '⌘R', run: reveal }, DOWNLOAD_TOAST_MS);
    } catch (err) {
      actionFailed(err, g, 'download');
    } finally {
      copying = overlay = false;
    }
  }

  // A left press on a tile may become a drag. Control-click is a right click; a placeholder has no file.
  function arm(e: MouseEvent) {
    if (e.button !== 0 && e.buttons & 1) return; // a second button while the left one still holds
    letGo(); // the page may never have seen the last release: macOS had the mouse
    const tile = e.button === 0 && !e.ctrlKey && (e.target as Element).closest('.tile');
    const i = tile ? Number(tile.id.slice('tile-'.length)) : -1;
    const gif = items[i];
    if (gif && !placeholders.has(keyOf(gif))) press = { gif, i, x: e.clientX, y: e.clientY };
  }

  // The button is up. A drag whose image is out ends with Go's answer instead.
  function letGo() {
    press = undefined;
    if (drag) drag.held = false;
  }

  // The panel went away or came back: a drag without its image yet ends in silence.
  function endDrag() {
    press = undefined;
    if (!drag || drag.out) return;
    drag = null;
    clearProgress(); // hidden can arrive before drag:started: the text must not return with the panel
  }

  function onMouseMove(e: MouseEvent) {
    if (!(e.buttons & 1)) letGo();
    else if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > DRAG_PX) dragItem();
  }

  // Go downloads the file and starts the drag if the same press still holds; the answer comes when it is over.
  async function dragItem() {
    const { gif: g, i } = press!;
    press = undefined;
    if (copying || dragging) return;
    clearTimeout(hideTimer);
    // The same GIF again while it still loads: its progress stays and belongs to the new press.
    const again = !!drag?.busy && keyOf(drag.gif) === keyOf(g);
    if (!again) clearTransient();
    const n = ++drags;
    drag = { n, gif: g, held: true, out: false, busy: again };
    if (items[i] && keyOf(items[i]) === keyOf(g)) pick(i);
    const p = active;
    const searched = libTab ? '' : states[p].itemsQ;
    const busyTimer = setTimeout(() => {
      if (drag?.n !== n || drag.out) return;
      const d = drag;
      setStatus('Downloading…'); // forgets a record that was let go: put it back
      drag = { ...d, busy: true };
    }, CROP_BUSY_MS);
    // Only the newest drag, not taken over and not hidden away, may still speak.
    const mine = () => {
      if (drag?.n !== n) return false;
      drag = null;
      return true;
    };
    try {
      const end = await dragOut({ ...g, query: searched });
      if (end === 'dropped' && searched) saveSearch(p, searched).then(() => refreshLibrary(), noop);
      if (!mine()) return;
      if (end === 'released') setStatus('Ready. Drag it again.');
      else clearProgress();
    } catch (err) {
      if (mine()) actionFailed(err, g, 'download');
    } finally {
      clearTimeout(busyTimer);
    }
  }

  // Success shows no toast: the browser takes focus and HideOnFocusLost hides the panel.
  async function openItem(g: Gif, call: (g: Gif) => Promise<void>) {
    try {
      await call(g);
    } catch (err) {
      actionFailed(err, g);
    }
  }

  async function enableAutoPaste() {
    try {
      await requestAccessibility();
      setStatus(
        'After turning Gifsmith on, press ⌘Enter again. If it still says it is not allowed, quit Gifsmith from the menu bar and open it again.',
      );
      needsAccessibility = false;
    } catch {
      setStatus(AX_FAILED, 'error');
    }
    input.focus();
  }
</script>

<!-- A context menu, a blur or a scroll (it does not bubble) ends a press that is not a drag yet. -->
<!-- While the drag image is out no key reaches anything, an open menu included. -->
<svelte:window
  onmousemove={onMouseMove}
  onmouseup={(e) => e.buttons & 1 || letGo()}
  oncontextmenu={() => (press = undefined)}
  onblur={() => (press = undefined)}
  onscrollcapture={() => (press = undefined)}
  onkeydowncapture={(e) => {
    if (!drag?.out) return;
    e.preventDefault();
    e.stopPropagation();
  }}
/>

<!-- Clicks anywhere except a text field keep focus in the search input (the grid never takes focus). -->
<!-- A mousedown outside the open action menu closes it without running anything. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<main
  onmousedown={(e) => {
    if (menuOpen && !(e.target as Element).closest('[role=dialog]')) closeMenu();
    arm(e);
    if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
  }}
  onkeydown={onMainKeydown}
>
  <header class="search">
    <svg class="icon" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="7" cy="7" r="4.5" />
      <path d="M10.5 10.5 14 14" />
    </svg>
    <input
      bind:this={input}
      bind:value={query}
      oninput={onInput}
      oncompositionend={() => onInput()}
      onkeydown={onKeydown}
      placeholder={libTab ? libraryTab(libTab).placeholder : slot.placeholder}
      disabled={card}
      autocomplete="off"
      spellcheck="false"
      role="combobox"
      aria-expanded={items.length > 0}
      aria-controls="grid"
      aria-activedescendant={chip >= 0 ? `chip-${chip}` : selected >= 0 && !shown ? `tile-${selected}` : undefined}
      aria-describedby={note ? 'request-note' : undefined}
    />
    {#if busy}
      <span class="spinner busy" role="status" aria-label="Loading"></span>
    {/if}
    {#if note}
      <span id="request-note" class="note" class:warn={note.warn} role="note" title={note.label} aria-label={note.label}>
        {#if note.warn}
          <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.25" /><path d="M8 5v3.5" /><circle class="dot" cx="8" cy="11" r="0.4" /></svg>
        {/if}
        {note.text}
      </span>
    {/if}
  </header>

  <ProviderTabs {active} lib={libTab} {clipsEnabled} onswitch={switchTo} onlib={switchLib} />

  <!-- The grid stays mounted and laid out under the preview: ← → move its selection and load pages. -->
  <section class="content" class:under={previewing} aria-busy={statuses === null || (!!libTab && !library)}>
    <!-- Details covers the content area; the grid stays mounted underneath so ← → move its selection. -->
    {#if detail}
      <div class="details-layer">
        <DetailsPane
          gif={detail}
          placeholder={unloaded}
          favorited={favKeys.has(keyOf(detail))}
          onopenpage={() => openItem(detail, openPage)}
          onopensource={() => openItem(detail, openSource)}
          onmenu={() => contextMenu(-1)}
        />
      </div>
    {/if}
    {#if chips.length}
      <RecentSearches searches={chips} {query} selected={chip} onrun={runChip} />
    {/if}
    <div class="view">
      {#if libTab}
        {#if !library}
          {#if libSlow}
            <div class="skeleton" aria-hidden="true" style="--cols: {cols}; --tile: {tile}px">
              {#each Array(skeletonCount(gridSize)), i (i)}
                <div></div>
              {/each}
            </div>
          {/if}
        {:else if library.unreadable.includes(libTab)}
          <StateMessage
            icon
            heading="Couldn't load {libName}"
            body="Gifsmith couldn't read its saved list. Try again, or quit and reopen Gifsmith."
            button="Try Again"
            onbutton={() => refreshLibrary()}
          />
        {:else if !library[libTab].length && libTab === 'favorites'}
          <StateMessage
            heading="No favorites yet"
            body="Press ⌘⇧F on any GIF to save it here. GIPHY and Clips favorites are loaded from GIPHY when you view them."
          />
        {:else if !library[libTab].length}
          <StateMessage heading="No recent GIFs" body="GIFs you copy or paste show up here, newest first." />
        {:else if !libItems.length}
          <StateMessage heading="No matches" body="Nothing in {libName} matches “{query.trim()}”. Press Esc to clear the search." />
        {:else}
          <!-- Remounted when the row layout changes: the virtualizer reads row sizes only on a count change. -->
          {#key `${libTab}:${gridSize}:${libSections.map((s) => s.items.length).join(',')}`}
            <LibraryGrid
              sections={libSections}
              {cols}
              {tile}
              {selected}
              overlay={tileBusy}
              favorites={favKeys}
              badges={libTab !== 'favorites'}
              reduced={reducedMotion}
              covered={previewing}
              {placeholders}
              {positions}
              {pending}
              onvisible={(gifs) => (visible = gifs)}
              onselect={select}
              onmenu={contextMenu}
              oncopy={(i) => {
                select(i);
                runAction(unloaded ? 'retry' : 'copy'); // a double-click on a placeholder is ↵
              }}
            />
          {/key}
        {/if}
      {:else if statuses === null}
        <!-- waiting for Providers() -->
      {:else if card}
        {#key `${active}:${cardMessage}`}
          <SetupCard bind:this={setup} {slot} initialMessage={cardMessage} openHotkey={prefs.hotkeys.open} onsaved={keySaved} ontryfiner={tryFiner} />
        {/key}
      {:else if active === 'clips' && !giphyKey}
        <StateMessage
          heading="Clips use your GIPHY key"
          body="Add a GIPHY key first. Gifsmith checks it for Clips access automatically."
          button="Add GIPHY Key"
          primary
          onbutton={() => switchTo('giphy')}
        />
      {:else if active === 'clips' && (cur.err?.kind === 'key_rejected' || cur.err?.kind === 'key_missing')}
        <!-- Clips have no key card of their own: errorState() has no row for key errors. -->
        <StateMessage
          heading="GIPHY rejected your saved key"
          body="Clips use your GIPHY key. Paste a new key on the GIPHY tab to continue."
          button="Go to GIPHY"
          primary
          onbutton={() => {
            // GIPHY's own grid may still hold cached results for this key: carry the rejection over so its card shows.
            setResults('giphy', null, null);
            Object.assign(states.giphy, { status: 'error', err: { kind: 'key_rejected', provider: 'giphy' }, errAt: Date.now() });
            switchTo('giphy');
          }}
        />
      {:else if active === 'clips' && clipsState === 'disabled'}
        <StateMessage
          heading="Clips aren't enabled for your key"
          body="Your GIPHY key works for GIFs, but GIPHY has to approve it for Clips. Email clips@giphy.com to request access, then reopen Gifsmith."
          link="Email clips@giphy.com ↗"
          href={CLIPS_ACCESS_MAILTO}
          onlink={() => openExternal(CLIPS_ACCESS_MAILTO)}
          button="Back to GIPHY"
          onbutton={() => switchTo('giphy')}
        />
      {:else if active === 'clips' && !clipsEnabled && cur.status !== 'error'}
        <div class="skeleton" aria-hidden="true" style="--cols: {cols}; --tile: {tile}px">
          {#each Array(skeletonCount(gridSize)), i (i)}
            <div></div>
          {/each}
        </div>
      {:else if finerIdle}
        <StateMessage
          heading="Search The Office GIFs"
          body="The Finer Gifs Club has no trending list. Type at least 2 characters to search."
        />
      {:else if cur.items.length}
        {#key `${active}:${cur.seq}:${gridSize}`}
          <ResultGrid
            items={cur.items}
            {cols}
            {tile}
            {selected}
            overlay={tileBusy}
            favorites={favKeys}
            reduced={reducedMotion}
            covered={previewing}
            paging={cur.paging}
            pagingNote={pageView?.note}
            pagingRetry={pageView?.state?.tryAgain ?? true}
            onselect={pick}
            onmenu={contextMenu}
            oncopy={(i) => {
              select(i);
              run('copy');
            }}
            onneedmore={loadMore}
            onretrypage={retryPage}
          />
        {/key}
      {:else if cur.status === 'loading'}
        <div class="skeleton" aria-hidden="true" style="--cols: {cols}; --tile: {tile}px">
          {#each Array(skeletonCount(gridSize)), i (i)}
            <div></div>
          {/each}
        </div>
      {:else if cur.status === 'empty'}
        <StateMessage
          heading="No GIFs found"
          body="Nothing on {providerName(active)} matches “{cur.q}”. Try different words, or switch providers with ⌘1–⌘4."
        />
      {:else if errView}
        <StateMessage
          icon
          heading={errView.heading}
          body={errView.body}
          button={errView.tryAgain ? 'Try Again' : ''}
          onbutton={retry}
        />
      {/if}
    </div>
  </section>

  {#if previewing}
    <Preview
      bind:this={previewLayer}
      reduced={reducedMotion}
      gif={items[selected]}
      favorite={libTab !== 'favorites' && favKeys.has(keyOf(items[selected]))}
      overlay={tileBusy}
      placeholder={unloaded}
      onmenu={() => contextMenu(-1)}
    />
  {/if}

  {#if menuOpen}
    <ActionMenu bind:this={menu} rows={menuRows} {...menuAt} onrun={runAction} onclose={closeMenu} />
  {/if}

  <!-- With filter text ⌘⌫ edits it, so the library's Remove hint is not offered. -->
  <Footer
    {attribution}
    hints={shown ? 'details' : libTab && !items[selected] ? 'none' : libTab && !query ? 'library' : 'provider'}
    primary={shortLabel(primary)}
    secondary={shortLabel(secondary)}
    text={footerCenter}
    placeholder={unloaded ? { tryAgain: unloaded.tryAgain, remove: !query } : null}
    {tone}
    {needsAccessibility}
    onenable={enableAutoPaste}
    actionLabel={toastAction?.label}
    actionHint={toastAction?.hint}
    onaction={runToastAction}
    backLabel={previewing ? 'Close Preview (Esc)' : undefined}
    onback={() => {
      view = ''; // the Esc path: selection kept
      input.focus();
    }}
  />
</main>

<style>
  main {
    position: relative; /* the preview covers it, down to the footer */
    display: flex;
    flex-direction: column;
    height: 100%;
  }
  .search {
    box-sizing: border-box;
    height: 48px;
    flex: none;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 16px;
    border-bottom: 1px solid var(--hairline);
  }
  .icon {
    width: 16px;
    height: 16px;
    flex: none;
    fill: none;
    stroke: var(--text-secondary);
    stroke-width: 1.5;
    stroke-linecap: round;
  }
  input {
    flex: 1;
    min-width: 0;
    border: 0;
    outline: 0;
    padding: 0;
    background: transparent;
    color: var(--text);
    font: var(--display);
    caret-color: var(--accent);
  }
  /* Opts out of the shared focus ring: the combobox always holds focus (P1). */
  input:focus-visible {
    outline: 0;
  }
  /* P7: stale query text behind a setup card reads as inactive. */
  input:disabled {
    color: var(--text-tertiary);
  }
  input::placeholder {
    color: var(--text-secondary);
  }
  .busy {
    flex: none;
    color: var(--text-secondary);
  }
  /* The request estimate: quiet until it warns, never focusable or announced on change. */
  .note {
    flex: none;
    display: flex;
    align-items: center;
    gap: 4px;
    white-space: nowrap;
    font: var(--label);
    color: var(--text-secondary);
  }
  .note.warn {
    color: var(--destructive);
  }
  .note svg {
    width: 12px;
    height: 12px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
  }
  .note .dot {
    fill: currentColor;
  }
  .content {
    position: relative;
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  .content.under {
    visibility: hidden;
  }
  /* The grid or state below the chip row: 364px, or 332px under chips. */
  .view {
    flex: 1;
    min-height: 0;
  }
  .details-layer {
    position: absolute;
    inset: 0;
    z-index: 1;
  }
  /* S2: two rows of skeleton tiles in the current grid geometry. */
  .skeleton {
    display: grid;
    grid-template-columns: repeat(var(--cols), 1fr);
    grid-auto-rows: var(--tile);
    gap: 8px;
    padding: 16px;
  }
  .skeleton div {
    border-radius: 8px;
    background: var(--surface);
    animation: pulse 1.2s ease-in-out infinite;
  }
  @keyframes pulse {
    50% {
      opacity: 0.6;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .skeleton div {
      animation: none;
    }
  }
</style>
