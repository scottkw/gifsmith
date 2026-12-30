# Phase 7: GIPHY Compliance & Request Budget - Research

**Researched:** 2026-12-29
**Domain:** GIPHY API rules and by-ID lookup, client-side request counting, on-disk library migration (Go + Svelte, no new dependencies)
**Confidence:** HIGH for the codebase inventory and conversion design; LOW to MEDIUM for live vendor behaviour (no key was available)
**Code read at:** commits `18a5436`..`f198a05`. Phase 5 is still being built (05-04 to 05-07 remain), so re-check line numbers. 05-04/05-05 delete the Klipy gate; 05-06 adds `Ad bool` to `provider.Gif`.

**Tags:** `[VERIFIED: file:lines]` read in this repo this session. `[CITED: url]` vendor's own page, fetched this session. `[PROBE]` unauthenticated request made this session. `[INFERRED]` my reasoning from the above. `[ASSUMED]` not checked.

<user_constraints>
## User Constraints (no CONTEXT.md yet)

### Locked Decisions
- Comply with GIPHY's no-caching rule (user; also in PROJECT.md Key Decisions) [VERIFIED: .planning/PROJECT.md]

### Claude's Discretion
Not yet set. See "Decisions for the user".

### Deferred Ideas (OUT OF SCOPE)
None recorded.

### Project constraints (both CLAUDE.md files)
Go: `gofmt`, `golangci-lint`, `ctx context.Context`; TS `camelCase`; pnpm; 80%+ coverage in critical components; let failures surface (no silent `or {}` fallbacks); never `kill node`; no Wails import outside `shell`/`services` wiring; keys never in webview, prefs or logs; dev-browser for UI UAT; no direct repo edits outside a GSD workflow.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description (short) | Research support |
|----|---------------------|------------------|
| BUDG-01 | "about N left" at 25 or fewer, warning at 10 or fewer | Pattern 1 |
| BUDG-02 | Estimate per key in Settings | Pattern 1 (`KeyStatus` field) |
| BUDG-03 | Survives relaunch, GIPHY+Clips together, hides for higher limit, never blocks | Pattern 1, Rate limits |
| GPHY-01 | No caching beyond results shown | Inventory of kept data |
| GPHY-02 | IDs + own data only; fetch up to 100 | Patterns 2 and 3 |
| GPHY-03 | Convert with no loss, order kept | Pattern 2 |
| GPHY-04 | Placeholder with reason, retry, remove, no auto-delete | Pattern 3, Pitfalls |
</phase_requirements>

## Decisions for the user

| # | Question | Recommendation | Alternative and cost |
|---|----------|----------------|----------------------|
| D1 | GIPHY's rule names no exception for "results you already loaded". May switching back to a GIPHY/Clips tab, reopening the panel, or returning to Favorites show what was already loaded? | **Yes, for up to 10 minutes.** Keep what the tab holds in memory; on the next show after 10 min, fetch again. A new or retyped search always fetches. | Strict (drop on every tab switch and panel hide): each return costs 1 of 100 requests. Today's behaviour (keep for the whole process life) is the loosest reading and can show week-old content. |
| D2 | GIPHY titles can no longer be saved, so typing in Favorites/Recents cannot match GIPHY entries that were never loaded. | **On the first filter keystroke, fetch details for all GIPHY/Clips entries of that tab** (1 request per 100; Recents max 50 = 1). | Match only loaded entries (free, but silently misses favorites). Note: the roadmap says "fetch only what is on screen"; this is a deliberate exception. |
| D3 | An automatic backup of the old files contains GIPHY data, which conflicts with success criterion 3. Keep one? | **Yes: `favorites.json.v1.bak` / `recents.json.v1.bak`, deleted automatically after 30 days.** This is a public app updating itself, so most users will not back up by hand. | No app backup (only your manual copy; meets criterion 3 at once) or keep forever (never meets it). |
| D4 | The file you copy or paste stays in the app's cache folder until the next copy or quit. It is a copy of GIPHY media. | **Leave as is.** A file must exist for the paste to work; it is never reused (every copy downloads again). | Delete 30 s after paste, as for Klipy: extra code, and breaks a second manual ⌘V. |

Noticed, not in scope, your call whether to act: GIPHY's same list also says not to modify returned URLs and not to filter results; the app strips the query string from copied GIPHY links (`actions.go` `linkFor`) and removes duplicate IDs within a page (`search.go` `dedupe`) [CITED + VERIFIED]. Recommendation: leave for now, record it.

<architectural_responsibility_map>
## Architectural Responsibility Map

| Capability | Primary tier | Secondary | Rationale |
|------------|-------------|-----------|-----------|
| Request counting and persistence | Go (`httpx` + small `budget` package) | - | Only place every vendor call passes |
| Higher-limit detection | Go | - | Needs status and headers |
| By-ID lookup | Go (`provider/giphy`, through `search.Service.Guard`) | - | Keys never reach the webview; Phase 8 menu needs it from Go |
| Stripping entries, conversion, backup | Go (`internal/library`) | - | Owns the files |
| Which entries are on screen, placeholders, retry | Webview | - | Only it knows the viewport |
| Age-based refetch (D1) | Webview | - | Results live in `states[p]` |
</architectural_responsibility_map>

<research_summary>
## Summary

GIPHY's current docs still say: "Do not cache API responses or media URLs or cache or store copies of GIPHY's media assets." [CITED: developers.giphy.com/docs/api/] The app breaks this in three places: the Go TTL cache, the trending "seed" after a key save/test, and the full `Gif` saved in `favorites.json` and `recents.json`. Storing only IDs matches GIPHY's own SDK pattern of keeping a media `id` and fetching the object with `gifByID` later [CITED: github.com/Giphy/giphy-ios-sdk Docs.md, "Media IDs"]; the Web API docs do not say either way, and the API Terms page refused automated access (HTTP 403), so it is **unread**.

Removing the cache raises request use against a 100/hour key, so the order matters: counter first, then the request wasters (IN-F04 and `bootClips`), then cache removal, then the library change. Three traps would turn a working favorite into a false "removed by GIPHY": sending `rating` on the lookup, treating GIPHY's "synthetic" empty 200 as a real answer, and reusing the search mapper, which fails the whole page on one incomplete item.

**Primary recommendation:** count in `httpx`, delete GIPHY caching in `search`, bump library files to version 2 with `{provider,id,at}` only for GIPHY/Clips (converted eagerly at launch with a backup), and look up by ID with no `rating`, matching strictly by ID.
</research_summary>

## Vendor facts and the roadmap's open questions

### 1. Clips by ID with an ordinary key: NOT ANSWERABLE from docs
- The Clips page documents `GET /v1/content/:id` and `GET /v1/content?ids=` ("GIFs or Clips"). The approval sentence appears under Clips **search** and **trending** only, not under these two. [CITED: developers.giphy.com/docs/clips/endpoint/]
- This corrects `.claude/CLAUDE.md`, which says `/v1/content` requires approval: the page does not say so. It does not say the opposite either.
- A clip object is "a variation" of the gif object with an extra `video` property. [CITED: developers.giphy.com/docs/clips/schema/] Whether `/v1/gifs?ids=` returns a Clip ID, with or without `video`, is undocumented.
- Plan: Clips entries use `/v1/content?ids=`, GIPHY entries use `/v1/gifs?ids=`. Treat 401/403/404 from `/v1/content` as "GIPHY hasn't approved this key for Clips", and **never** `Keys.MarkRejected` from it.
- Practical impact is small: the author's key is not approved for Clips, so only other users can have Clips entries. [VERIFIED: PROJECT.md Key Decisions]

### 2. Removed GIFs in a lookup by ID: UNDOCUMENTED
- Documented: `ids` up to 100, comma separated; response `data: GIF Object[]`. Nothing about missing IDs, nulls or order. [CITED: developers.giphy.com/docs/api/endpoint/ (Get GIFs by ID)]
- A single-ID lookup of a nonexistent ID is a 404. [CITED: docs/api response codes]
- **Synthetic response:** `meta.status=200`, `meta.response_id=""`, rest empty, on GIPHY-side trouble; "should be treated as an error state". [CITED: docs/api, "Synthetic Response"] A by-ID call has been seen to return exactly that shape for valid IDs [CITED: github.com/Giphy/GiphyAPI/issues/226, fixed by GIPHY in 2020].
- Design that survives every variant: build a map by returned ID; skip null/incomplete elements; anything requested and absent is "unavailable"; a non-2xx, an empty `response_id`, or a decode error is a **batch error**, never "removed".

### 3. Showing loaded results again: NO STATEMENT found
The docs have the no-caching sentence and no exception for on-screen state. [CITED] This is decision D1. Writing to developers@giphy.com is the only way to get a real answer.

### By-ID request parameters
- `rating`: **do not send.** It filters the batch (and errors the single lookup) for higher-rated items; omitted means all ratings. [CITED: docs/api/endpoint] A favorite saved at PG-13 would otherwise show as removed after switching to G.
- `bundle`: not listed for by-ID; omit. `limit`: not listed; send `limit=len(ids)` in case the default of 25 applies [ASSUMED; checked by the script below].

### One-minute check the user can run (their key, their terminal, 3 requests)
```bash
cat > /tmp/giphy-check.sh <<'EOF'
read -rs -p "GIPHY key: " K; echo
read -r -p "A Clip ID (end of a giphy.com/clips/... address, or Enter to skip): " C
A=https://api.giphy.com/v1
IDS=$(curl -s "$A/gifs/trending?api_key=$K&limit=30" | python3 -I -c 'import json,sys;i=[g["id"] for g in json.load(sys.stdin)["data"]];i.insert(3,"zzzzNotARealGif0000");print(",".join(i))')
show() { python3 -I -c '
import json,sys
asked=sys.argv[1].split(","); r=json.load(sys.stdin); d=r.get("data")
got=[g.get("id") if g else None for g in d] if isinstance(d,list) else d
print("meta:",r.get("meta",{}).get("status"),"response_id set:",bool(r.get("meta",{}).get("response_id")))
print("asked",len(asked),"got",len(got),"nulls",got.count(None),"same order:",[g for g in got if g]==[a for a in asked if a in got])
print("missing:",[a for a in asked if a not in got][:5])
if isinstance(d,list): print("types:",sorted({g.get("type") for g in d if g}),"with video:",sum(1 for g in d if g and g.get("video")))
' "$1"; }
echo "== gifs?ids"; curl -s -D /tmp/h.txt "$A/gifs?api_key=$K&ids=$IDS" | show "$IDS"
echo "== limit headers:"; grep -i -E 'limit|remaining|reset|retry' /tmp/h.txt || echo none
[ -n "$C" ] && { echo "== content?ids (clip)"; curl -s "$A/content?api_key=$K&ids=$C" | show "$C"; }
rm -f /tmp/h.txt
EOF
bash /tmp/giphy-check.sh; rm /tmp/giphy-check.sh
```
It answers: missing/null/order for an unknown ID, whether more than 25 come back without `limit`, rate headers on a 200, and Clips by ID on an ordinary key. It does **not** prove what a *removed* GIF looks like (only an unknown one) [INFERRED].

## Rate limits

| Question | GIPHY | Klipy |
|----------|-------|-------|
| Free limit | "100 searches/API calls per hour" for beta keys [CITED: docs/api] | 100 requests/hour in Testing mode; production "unlimited" [CITED: docs.klipy.com/llms-full.txt] |
| Headers for limit/remaining | None documented. A third-party guide claims `X-RateLimit-*` (rollout.com, LOW). None on a 401; `retry-after: 0` on 401 [PROBE] | None documented; none on a 404 [PROBE] |
| Rolling or fixed window | Not documented. Third party says fixed, clock-hour (LOW) | Not documented |
| Failed calls / 429 count? | Not documented | Not documented |
| Higher limit | Production key, by application [CITED]. No signal documented | Same, via Partner Panel [CITED] |

Klipy header check: `curl -s -D - -o /dev/null "https://api.klipy.com/api/v1/$KEY/gifs/trending?per_page=8" | grep -i -E 'limit|remaining|retry'`.
Window type and counting of failures cannot be checked without burning 100 calls; do not try. Design so it does not matter.

<standard_stack>
## Standard Stack

No new packages, so no package legitimacy audit. Use what is there.

| Need | Use | Source |
|------|-----|--------|
| Atomic JSON write (temp, fsync, rename, 0600) | `settings.WriteJSONAtomic(dir, name, v)` | [VERIFIED: internal/settings/settings.go:465-497] |
| Uncached call inside the 429 block | `search.Service.Guard(p, func() error)` | [VERIFIED: internal/search/search.go:109-121] |
| Error type to the webview | `provider.Error` kinds `key_missing, key_rejected, rate_limited, network, timeout, http, clips_disabled` | [VERIFIED: internal/provider/provider.go:117-126] |
| By-ID fetch | existing `httpx.GetJSON` + the `giphy` mapper | |
| Visible rows | existing `@tanstack/svelte-virtual` `getVirtualItems()` in `LibraryGrid.svelte` | |

Do not add `golang.org/x/time/rate` (nothing should be delayed or refused by the estimate), a database, or `singleflight` (dedupe in the webview with one in-flight set).
</standard_stack>

## Every place GIPHY data is kept today

| Where | What | Verdict / change |
|-------|------|------------------|
| `search.Service.cache` (search.go:39, 163, 178; TTL 10/5 min) | GIPHY and Clips pages | **Violation.** Do not read or write it when `budget(p)==GIPHY`. Klipy and Finer unchanged. |
| `Seed` from `SaveKey`/`TestKey` (settings.go:96, 172) | GIPHY trending page | **Violation.** Make `Seed` a no-op for GIPHY. Cost: 1 extra request per key save. Update `TestSaveKeyVerifiesAndSeeds`. |
| In-flight sharing | **None exists** in Go (`get` has no coalescing) [VERIFIED: search.go:152-180]. Frontend `latest()` holds only unsettled promises | Fine. |
| `states.giphy` / `states.clips` (`items`, `next`, `more`) | Results per tab, kept for process life | Per D1: stamp `at` in `setResults`; treat older than 10 min as stale in `show()` and on `panel:show`. |
| `bootClips` (App.svelte:358-374) | `trending('giphy')` result thrown away | Not retention, but now a wasted request. Run it as `runFirst('giphy','')` so it fills the GIPHY tab, and skip it when that tab already has results. |
| `items`, `detail`, `menuRows` | Views of the above | Fine. |
| `favorites.json`, `recents.json` | Full `Gif`: title, 4 media URLs, page and source URL, size, tags | **Violation** for `giphy`/`clips` entries. Keep `provider`, `id`, `at`. |
| `Store.undo` (memory) | Removed entries | Fixed by the same change. |
| Staging dir (`<cache>/.../staging/<sha1>/<title-slug>.gif`) | The clipboard's file; swept on next copy, cleared at launch and quit [VERIFIED: staging.go:275-303, actions.go stage()] | Keep (D4). Never reused: `Fetch` always downloads. Phase 6 drag staging is the same case. |
| Download folder | File the user asked to save | User's own. Keep. |
| Logs | Provider, kind, status only | Fine. |
| `localStorage` etc. | None used [VERIFIED: grep frontend/src] | - |
| WebKit HTTP cache of `<img>` URLs | Browser-standard caching by server headers | Leave; not something the app stores [INFERRED, unchecked]. |

**Files:** *Mixed* (GIPHY ID + user's own `at`, plus Klipy/Finer entries kept whole): `favorites.json`, `recents.json`. *User's own only:* `searches.json` (typed queries), `settings.json`, the new `budget.json`.

<architecture_patterns>
## Architecture Patterns

### Data flow
```
typed query / trending ──> GifService ──> search.Service ──(GIPHY: no cache)──┐
key save/test ─────────────> SettingsService ────────────────────────────────┤
Clips probe ───────────────> search.Clips ───────────────────────────────────┤
Favorites/Recents visible ─> GifService.Details(ids) ─> Guard ──────────────┤
                                                                              v
                                                       httpx.GetJSON ──> vendor API
                                                              │ response status + headers
                                                              v
                                             budget.Record ──> budget.json ──> event ──> footer / Keys pane
(media downloads via staging and the update check do not pass here and are not counted)
```

### Pattern 1: Request budget
- **Single place:** `httpx.GetJSON` (httpx.go:28). All four provider call sites use it; the other `.Do` calls are media (`staging`) and updates [VERIFIED: grep]. Add a package hook `httpx.OnResult func(p provider.ID, status int, h http.Header)`, set in `main.go`.
- **Count** when a response arrives (any status), or the send ended in timeout or caller cancellation (it probably reached the vendor). Do not count DNS/connect failures.
- **Key:** `clips` maps to `giphy` (same rule as `budget()` in search.go:74-80). Finer Gifs ignored.
- **State per key:** `calls []int64` (unix ms), `higher bool`, `exhausted bool`. `left = max(0, 100 - calls in last 60 min)`.
- **Rolling window is the safe choice:** the calls in any current clock-hour window are a subset of the calls in the last 60 minutes, so a rolling count never overstates what is left, whichever the vendor uses (for this key used only here).
- **429:** `exhausted = true` (show 0) until the next 2xx. The existing block and countdown stay the authority.
- **Never blocks:** nothing reads the estimate before a request.
- **Higher limit:** if a documented-or-observed limit header appears (see the script), use it. Otherwise set `higher` once more than 100 2xx calls fall in one rolling hour, and clear it on any 429. Caveat for the plan: with a fixed window a free key could reach up to 200 in a rolling hour, so 101 is evidence, not proof; the 429 rule self-corrects. A threshold of 200 is proof but a real production user would rarely reach it.
- **Persist:** `<ConfigDir>/budget.json` `{version:1, keys:{giphy:{...}, klipy:{...}}}` via `WriteJSONAtomic` after each record. On load drop entries older than 60 min or in the future. Unreadable file: log, start empty (an estimate, not user data).
- **Key change:** reset when the saved key differs from the old one or is removed. In `SaveKey` the verification call happens *before* the reset, so after resetting record 1. Re-saving the same key must not reset. Never persist the key or a hash of it.
- **Surface:** emit `budget:changed {giphy: n|-1, klipy: n|-1}` plus a bound read for startup; re-read on `panel:show` and every minute while the note is visible (the window slides without any request). `KeyStatus` gets the same number for Settings. Library tabs have no active provider: show GIPHY's note there when the tab holds GIPHY/Clips entries [recommendation]. Placement is for the UI-SPEC.

**IN-F04** [VERIFIED: 04-REVIEW.iter1.md, App.svelte:128, 475-481, 534-550]: a settings change marks tabs `stale`; `keySaved`, `retry()` and `onInput → load → runFirst` fetch with the new parameters but do not clear it, so the next show fetches the same page again. Today Go's cache often absorbs that; after GPHY-01 it is always a real request. Fix: `s.stale = false` in `runFirst`.

**Cost to tell the user:** without the cache, clearing the search box fetches trending again every time, and retyping a query fetches again. Today both are free for 5 to 10 minutes. README line 38 ("Gifsmith caches trending results…") must change.

### Pattern 2: Library version 2 and conversion
**Current format** [VERIFIED: internal/library/store.go:39-60, 150-181, 190-199]:
```json
{"version":1,"items":[{"gif":{"provider":"giphy","id":"…","title":"…","previewUrl":"…","downloadUrl":"…","isClip":false, "width":0, "…":"…"},"at":1798500000000}]}
```
Newest first; caps 1000 / 50; `if f.Version != 1 { return fmt.Errorf("version %d", f.Version) }`; any invalid or duplicate entry makes the whole file unreadable, and unreadable files are never written. `searches.json` is also version 1 and **does not change**.

**Version 2:** same `items` array, same order, same `Entry` read struct. GIPHY/Clips entries are written as `{"gif":{"provider":"giphy","id":"…"},"at":…}`; Klipy and Finer entries stay whole (including `ad`). GIPHY and Clips are told apart by `provider` (`"giphy"` vs `"clips"`); `isClip` is derived from it [VERIFIED: giphy.go:88-93, 205].

`provider.Gif` has no `omitempty` on `title/previewUrl/downloadUrl/isClip`, so write a two-field struct for the GIPHY shape; do not change `Gif`'s tags (they shape the TS bindings).

**Rules**
1. Accept version 1 and 2; anything else stays unreadable and untouched.
2. For `giphy`/`clips`, validate **provider and id only** (reject an id containing `,`), in both versions, and drop every other field on read. This also lets Favorite-from-a-placeholder work. `Touch`/`SetFavorite` receive a full `Gif` and strip it.
3. Klipy/Finer: full `Validate`, unchanged.
4. Converting a v1 file: write the backup (`O_CREATE|O_EXCL`; if the name is taken use a timestamped one, never overwrite), then `WriteJSONAtomic` v2. If either fails, return `ErrUnreadable`: the original stays and is retried on the next access.
5. **Convert at launch**, not on first use: call it from `main` before `app.Run`, else a file the user never touches keeps GIPHY data.
6. Both files convert independently. Empty/missing file: nothing to do.
7. Corrupt, unknown-provider, or one bad Klipy entry: as today, untouched (it keeps its old data; say so in the docs). Unknown extra JSON fields are dropped at the next write, as today.

**1.0.1 with a v2 file:** its check is the same `!= 1` (no diff between tag `v1.0.1` and HEAD in `store.go`), so Favorites/Recents show "Couldn't load", writes are refused, the file is not modified. Going back = quit, rename the `.v1.bak` over the `.json`. [VERIFIED: git show v1.0.1:internal/library/store.go]

### Pattern 3: Hydration
- Bound method `GifService.Details(ctx, p, ids []string) ([]provider.Gif, error)`: `p` is `giphy` or `clips`, reject more than 100 ids (trust boundary). Go: key check, `Svc.Guard(p, …)`, no cache, return only complete items.
- Do not call `Clips.Trigger()` from it (that would spend a probe request on opening Favorites).
- Webview: `details` map keyed `provider:id`, each value loaded (with `at`) or failed (with reason), plus an in-flight set so scrolling never asks twice. That is the "sharing".
- **What to ask for:** when a tile without details becomes visible, request its block of 100 in that tab's provider section. Same cost as asking for the 12 visible, and scrolling is then free; 1000 favorites never load at once. (Holding the block is covered by D1.)
- Do not borrow from the search tabs' results to save a request (reuse of a response).
- A library item = the loaded `Gif`, else the stub `{provider,id,isClip}`.

| Placeholder reason | Trigger | Retry |
|---|---|---|
| Offline / timed out | `network`, `timeout` | yes |
| Request limit (with countdown) | `rate_limited` | after the window |
| Not available from GIPHY | absent from a valid answer | yes |
| Add / replace your GIPHY key | `key_missing`, `key_rejected` | after saving |
| Key not approved for Clips | 401/403/404 on `/v1/content` | yes |
| GIPHY isn't responding | other `http`, synthetic response | yes |

Retry re-requests the failed block (one request). Remove uses the existing paths, which need only provider+id. Nothing is ever deleted automatically (the existing 1000/50 caps still trim the oldest).

| Action | Needs details? |
|---|---|
| Favorite/unfavorite, Remove from Recents, Clear, Undo | No |
| Copy, paste, square, download (URL; title names the file) | Yes |
| Link / Markdown / page link / Open / Source / Details pane | Yes |
| ↵ on a placeholder | Retry |

So `buildActions` needs an `unavailable` flag leaving only the library rows, and `Tile` needs a placeholder state with the reason in its `aria-label` (today an empty `previewUrl` would show the broken-image icon).

**Phase 6 (drag):** ships before this phase. Drag already takes a `Gif` from the webview; only hydrated tiles may start one (placeholders not draggable). Re-check drag from Favorites and Recents, including the file name and "appears in Recents after drop".
**Phase 8 (menu bar Recents):** GIPHY names are not on disk, so the menu needs a generic label (e.g. "GIPHY GIF · time"), a lookup per Recents change (spends requests and holds titles), or a user-owned label such as the search words typed when it was used. An optional field on `Entry` can be added later without another version bump if 7 and 8 ship together in 1.1.0. Leave to the Phase 8 discussion. Its click-to-copy needs a by-ID lookup **from Go**, so keep that function callable outside the bound method.

### Anti-patterns
- Positional matching of by-ID results.
- Reusing the search mapper as is: `if d.Images.FixedWidth.URL == "" || dl.URL == ""` fails the whole page (giphy.go:200). A `null` element would do the same. Factor out a per-item mapper; search keeps failing the page, by-ID skips the item.
- Custom `MarshalJSON` on `Entry`: it also shapes what crosses to the webview.
</architecture_patterns>

<dont_hand_roll>
## Don't Hand-Roll

| Problem | Don't build | Use |
|---------|-------------|-----|
| Atomic file replace | new temp/rename code | `settings.WriteJSONAtomic` |
| 429 handling for lookups | a second block timer | `Svc.Guard` |
| Request throttling | token bucket, queue | nothing; count only |
| Visibility tracking | `IntersectionObserver` per tile | the virtualizer's rows |
| Conversion framework | migration registry | one `if f.Version == 1` |
</dont_hand_roll>

## Runtime State Inventory

| Category | Found | Action |
|----------|-------|--------|
| Stored data | `favorites.json`, `recents.json` under `os.UserConfigDir()/com.kenscott.gifsmith` [VERIFIED: wire_desktop.go:38] | Data conversion (Pattern 2) |
| Live service config | None | - |
| OS-registered state | None affected (login item unchanged) | - |
| Secrets | Keychain items unchanged | - |
| Build artifacts | Generated bindings change (new method, `KeyStatus` field) | Regenerate |
| Other | Installed 1.0.1 and dev builds share the same folder | See Pitfall 1 |

<common_pitfalls>
## Common Pitfalls

1. **A dev build converts the real library.** The first launch of any build containing this phase rewrites the files the installed app uses; after that 1.0.1 cannot read them. Order the native check: copy the folder first, then run. Warn again in Phase 8/9 checklists.
2. **False "removed":** `rating` sent, synthetic response accepted, or a short answer because of a default `limit`. Test all three with the fixture.
3. **Good key flagged as rejected:** `httpx.Remap(err, 401, 403)` + `MarkRejected` on the Clips content call.
4. **Favorite on a stub fails** with `invalid_item` if `Validate` still requires URLs for GIPHY.
5. **Cache removed but seed left,** or `flush`/generation logic deleted along with it: Klipy still needs both, and the 429 `keyGen` logic is separate from the cache.
6. **Existing tests assume GIPHY is cached:** `search_test.go` uses `provider.GIPHY` for the TTL/flush/seed tests (move them to Klipy and add "GIPHY is never cached"); `TestUnknownVersionNeverOverwritten` uses `{"version":2}` (use 3); library tests compare full GIPHY gifs; `06-clips.js` and `16-settings-search.js` comments describe the cache.
7. **The smoke script fails a run whose seeded `favorites.json` changed** (`UAT_SEED_FAVORITES` compare). Conversion UAT needs its own seed variable.
8. **Request cost regressions** stay invisible: assert exact request counts in Go tests.
</common_pitfalls>

<code_examples>
## Code Examples (sketches, not compiled)

```go
// internal/library: what write() puts on disk
type giphyRef struct {
	Provider provider.ID `json:"provider"`
	ID       string      `json:"id"`
}

func onDisk(items []Entry) any {
	out := make([]any, len(items))
	for i, e := range items {
		if e.Gif.Provider == provider.GIPHY || e.Gif.Provider == provider.Clips {
			out[i] = struct {
				Gif giphyRef `json:"gif"`
				At  int64    `json:"at"`
			}{giphyRef{e.Gif.Provider, e.Gif.ID}, e.At}
		} else {
			out[i] = e
		}
	}
	return struct {
		Version int `json:"version"`
		Items   any `json:"items"`
	}{2, out}
}
```

```go
// internal/provider/giphy: by-ID essentials
path := "/v1/gifs"
if c.Clips {
	path = "/v1/content"
}
v := url.Values{"api_key": {key}, "ids": {strings.Join(ids, ",")}, "limit": {strconv.Itoa(len(ids))}} // no rating
// response struct gains: Meta struct{ ResponseID string `json:"response_id"` }
if r.Data == nil || r.Meta.ResponseID == "" {
	return nil, c.bad(status) // synthetic or broken: an error, never "removed"
}
// map each complete item; skip the rest; the caller matches by ID
```
</code_examples>

## Testing

(`workflow.nyquist_validation` is false, so no Nyquist section.) Commands: `go test -race ./internal/... -count=1`; `pnpm` frontend unit tests (`node --test` style in `frontend/src/lib`); `bash scripts/smoke-browser-loop.sh --uat <file>`.

**fakeapi additions**
- `GET /giphy/v1/gifs` (no `{kind}`) and `GET /giphy/v1/content`: return known `giphy-N` / `clip-N` ids **in reverse order**, omit `gone-*`, emit a `null` element for `null-*`, always a non-empty `response_id`.
- Scenario words read from the ids: `synthetic` (200, `data:[]`, `response_id:""`), plus the existing `ratelimit`, `boom`, `slow` (= offline/timeout).
- `ClipsDenied` answers 403 on `/content` too. Reject `rating` on by-ID with a marked title or a test failure.

**Go tests**
- Conversion on fixtures in `testdata` (synthetic, never the user's files): count, order and `at` preserved; GIPHY entries contain no `http` or `title`; Klipy/Finer byte-equivalent objects; backup equals the original; second load does nothing; corrupt and v3 untouched; unwritable dir leaves the original.
- A skip-unless-set test (`GIFSMITH_LIBRARY_COPY=<dir>`) so the user can dry-run the conversion on a **copy** of their library before the first real run; it prints counts per file and provider only.
- Budget: rolling window with a fake clock, relaunch from file, Clips counts as GIPHY, 429 gives 0, higher-limit flag, key change, DNS failure not counted.
- `httptest` request counting: GIPHY trending twice = 2 calls; 250 favorites = 3 lookups; Klipy-only library = 0.

**UAT scripts (new)**
- `22-budget.js`: seed `budget.json` with recent timestamps (new `UAT_SEED_BUDGET`, built with `date +%s`); note hidden at 26, shown at 25, warning class at 10; Settings shows both keys; Finer shows none.
- `22-library-convert.js`: seed a v1 file (`UAT_SEED_V1_FAVORITES`, GIPHY entries including `gone-1`); tiles hydrate, placeholder with reason, Remove works, script asserts afterwards the file is version 2 and the backup equals the seed.
- `22-hydrate-fail.js`: `synthetic`, `ratelimit`, `slow` ids show the right reason and Retry.
- Update `12-library.js`: Recents "works while GIPHY is rate-limited" now holds only for Klipy/Finer.

**Native (user):** backup, dry run on a copy, launch dev build, check counts and order, GIPHY favorites with the real key, one drag from Favorites.

## Security Domain

| ASVS | Applies | Control |
|------|---------|---------|
| V5 Input validation | yes | ids length/charset on disk and from the webview; 100 cap; `url.Values` encoding; fetched URLs still pass the staging allowlist at action time |
| V8 Data protection | yes | files 0600/dirs 0700 via `WriteJSONAtomic`; backup same mode; no key or key hash in `budget.json`; errors and logs stay URL-free |
| V2/V3/V4/V6 | no | no accounts, sessions or new crypto |

Threats: tampered library file feeding a URL to copy/open (smaller after this change: GIPHY entries carry none); oversized response (existing 8 MB cap; 100 full objects should fit, unverified).

<sota_updates>
## State of the Art
| Old (in this repo's notes) | Current | Impact |
|---|---|---|
| `.claude/CLAUDE.md`: "cache trending" as a budget tactic; `/v1/content` needs approval | No-caching rule; approval stated only for Clips search/trending | Update the README and, if wanted, CLAUDE.md |
| research/SUMMARY: hide the note after >100 successes | Unsound as proof under a fixed window | Add the 429 reset (Pattern 1) |
</sota_updates>

<open_questions>
## Open Questions (riskiest first)

1. **Missing/removed IDs** in a batch (missing, null, placeholder image, or a 404 for the whole batch). If the whole batch 404s, one dead favorite would hide up to 99 others behind "GIPHY isn't responding"; the script shows this. Fallback then: split the block and retry, or per-ID lookups.
2. **Clips by ID on an ordinary key**, and whether `/v1/content` returns `video.assets`. Only matters to users with Clips entries.
3. **Whether storing IDs and re-showing loaded results is acceptable to GIPHY.** API Terms unread (403). User can read https://support.giphy.com/hc/en-us/articles/360028134111 in a browser.
4. **Window type, counting of failures, headers.** Design is conservative either way.
5. **Default `limit` on by-ID.** Covered by sending it and by the script.
</open_questions>

## Assumptions Log

| # | Claim | Risk if wrong |
|---|-------|---------------|
| A1 | One `ids` request counts as one call | Estimate too high |
| A2 | `limit` is accepted (or ignored) on by-ID | Batch error or truncation; the script shows it |
| A3 | A giphy.com/clips address ends in the Clip's ID | Only the check script's Clips line fails |
| A4 | Timeouts and cancellations count against the quota | Estimate slightly low (safe direction) |
| A5 | WebKit's HTTP cache of media is acceptable | Compliance question for GIPHY |

<sources>
## Sources
**Primary (vendor, fetched 2026-12-29):** developers.giphy.com/docs/api/ (limits, prohibited practices, synthetic response, codes); /docs/api/endpoint/ (by-ID, rating); /docs/clips/endpoint/ and /docs/clips/schema/; github.com/Giphy/giphy-ios-sdk Docs.md (Media IDs); docs.klipy.com/llms-full.txt (100/hour, no copies of media). Header probes against api.giphy.com and api.klipy.com with a deliberately invalid key.
**Secondary:** github.com/Giphy/GiphyAPI/issues/226 (empty 200 from by-ID), /issues/191 (429 on limit).
**Tertiary (LOW):** rollout.com Giphy guide (header names, clock-hour reset).
**Not obtained:** GIPHY API Terms of Service (403).
**Codebase:** internal/{provider,search,library,services,settings,staging}, main.go, wire_*.go, frontend/src, scripts, 04-REVIEW.iter1.md IN-F04.
</sources>

<metadata>
## Metadata
**Confidence:** inventory and conversion HIGH (files read); budget design MEDIUM (vendor window unknown); by-ID behaviour and Clips LOW (docs silent, no key); placeholders/UI MEDIUM (needs UI-SPEC).
**Valid until:** 30 days; re-check line numbers after Phases 5 and 6 land.
</metadata>

*Phase: 07-giphy-compliance-request-budget. Ready for planning: yes, after D1 to D4.*
