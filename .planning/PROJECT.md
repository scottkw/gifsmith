# Gifsmith

## What This Is

Gifsmith is a standalone macOS menu bar app for finding and sharing animated GIFs: press a global hotkey, search GIPHY, GIPHY Clips, Klipy or The Finer Gifs Club, and copy or paste the GIF into whatever app you were using. It is a port of the Raycast "GIF Search" extension for people who don't use Raycast — starting with the author, who has replaced every other piece of Raycast with Vorssaint (which has no plugin system). Free, public release.

## Core Value

Hotkey → type → Enter puts the right GIF on the clipboard (or into the frontmost app) in seconds, without Raycast.

## Current Milestone: v1.1 Drag & Discover

**Goal:** Get a GIF into any app by dragging it, find the right one faster, and clear the v1.0 leftovers.

**Target features:**
- Drag a GIF out of the panel into another app
- Search suggestions and a quick full-size preview
- Per-provider request-budget indicator and Recents in the menu bar
- Cleanup: the three known v1.0 bugs, the dead `panel:status` listener, and all 30 Info findings in 04-REVIEW
- Klipy file actions switched on, working the same as GIPHY
- GIPHY no-caching compliance, and the upgrade to Wails v3.2.0

## Requirements

### Validated

Shipped in v1.0 (Phases 1–3 entries below were validated by phase; all 49 v1 requirements satisfied per the milestone audit):

- ✓ Global hotkey (⌃⌥⌘G) opens a non-activating floating panel that takes typing while the previous app keeps focus, shows over full-screen apps, hides on Esc/click-away; menu bar only, no Dock icon — Phase 1
- ✓ Copy GIF as a file (no Accessibility needed) and ⌘Enter auto-paste into the previous app (Accessibility-gated, copy fallback) — Phase 1 (TextEdit, Notes, Mail, Messages; other apps untested)
- ✓ Developer ID–signed dev build with a stable identity; Accessibility grant survives rebuilds — Phase 1 (notarization delivered in Phase 4)
- ✓ Search and trending for GIPHY, Klipy and The Finer Gifs Club with a provider switcher (⌘1–⌘4/pills), last provider remembered; GIPHY Clips offered only when the user's key passes a Clips probe, otherwise an explanation card (SRCH-01..03) — Phase 2
- ✓ Animated, row-virtualized grid that pages as you scroll or arrow near the end; full keyboard navigation (SRCH-04, SRCH-05) — Phase 2
- ✓ Debounced search, in-memory trending/search caches, local 429 budget with a retry countdown; per-provider network/timeout/provider errors that never block other providers (SRCH-06, SRCH-07) — Phase 2
- ✓ First-run GIPHY setup card with "Try Finer Gifs (no key)"; keys verified with a real call, stored in the macOS Keychain, never shown to the webview or logs; provider attribution; providers never blended or reordered (ONBD-01..05) — Phase 2
- ✓ Action pipeline: copy/paste GIF link and Markdown, copy page link and open in browser (GIPHY/Clips only), download to Downloads (validated, never overwrites), copy/paste square-cropped GIF (not for Clips), ⌘K action menu; Clips handled as 720p MP4; temp files deleted promptly, Klipy staged files 30 s after paste/next copy/quit (ACTN-03..07, ACTN-09..11) — Phase 3
- ✓ Favorites and Recents per provider (never blended), rendered from saved metadata offline, removable; GIF details view (title, size, dimensions, tags, source links); recent searches shown when the box is empty (LIBR-01..05, SRCH-08) — Phase 3

- ✓ Settings window: theme (Light/Dark/System), launch at login, Accessibility status/onboarding, key management with sign-up links, content rating, page size, GIPHY language/Klipy country, rebindable Open/Favorites/Recents hotkeys, default ↵/⌘↵ actions, download folder picker + hidden file names, grid size, Reduce Motion honoured (SETT-01..06, SHEL-05/06, SRCH-09, ACTN-08) — v1.0 (Phase 4)
- ✓ Developer ID–signed, notarized and stapled DMG installs on a clean Mac with only the standard Gatekeeper prompt; in-app update check verifies digest, signature, Team ID and notarization; CI tests every push and a vX.Y.Z tag drafts a notarized release (RELS-01..07) — v1.0 (Phase 4), shipped as v1.0.0 2026-10-20

### Active

v1.1 scope (REQ-IDs are defined in REQUIREMENTS.md):

- [ ] Drag a GIF out of the panel into another app
- [ ] Search suggestions
- [ ] Quick full-size preview
- [ ] Request-budget indicator per provider
- [ ] Recents in the menu bar
- [ ] Klipy copy, paste, square, download, drag and menu copy work the same as GIPHY, without waiting for written clearance; ad items are labelled
- [ ] GIPHY responses are not cached; GIPHY/Clips favorites and recents store IDs only
- [ ] Upgrade to Wails v3.2.0 before the drag spike
- [ ] Fix the CancelledRejectionError on cancelled searches (18-backstops flake), the stale login-item checkbox while Settings is open, and the SetupCard hotkey text after a rebind
- [ ] Close all 30 Info findings in 04-REVIEW and those still open from the Phase 2 and 3 reviews (up to 16), and remove the dead `panel:status` listener

Deferred: the rest of the paste matrix (Slack, Discord, Telegram, Safari and Chrome composers; 21 PENDING cells).

### Out of Scope

- Hosted key proxy — users bring their own keys; avoids running servers and needing GIPHY production approval. Revisit if adoption makes key setup a real barrier.
- Raycast's proxy (gif-search.raycast.com) — not ours; must never be called.
- Mac App Store — sandbox forbids synthesizing ⌘V into other apps, which "paste into frontmost app" requires.
- Windows build — dropped by the user at v1.1 scoping (2026-12-29); Gifsmith is macOS only.
- Offline media cache for favorites — dropped for good at v1.1 scoping; vendor terms restrict storing media. Favorites keep loading from the provider.
- AI tool / MCP server (the extension's `search-gifs` tool) — not part of the core workflow.
- "MVP mode" thin-slice planning for Phases 2–4 — dropped; phases are planned as full feature sets.

## Context

- Source being ported: `raycast/extensions/extensions/gif-search` (MIT, ~2k lines TypeScript). Local copy: `/private/tmp/claude-501/-Users-ken-dev-gif-search/9f53d405-1914-4df1-8002-37e6a551a349/scratchpad/rc/extensions/gif-search` (scratchpad; re-clone with sparse checkout if gone).
- Portable from the extension: provider clients and response mapping (`models/*`), fetch-with-timeout errors (`lib/fetchProviderJson.ts`), dedupe, slugify, file cache naming, favorites/recents semantics (IDs unique only within a provider; recents prepend, favorites append).
- Raycast-provided pieces that must be rebuilt: grid UI, search bar + dropdown, action menu, toasts, details view, preferences UI, LocalStorage, frecency sorting, window/hotkey handling, `Clipboard.copy({file})`, `Clipboard.paste`.
- The extension's square crop shells out to `/usr/bin/swift`; Gifsmith should do it natively (Go `image/gif` or cgo ImageIO).
- GIPHY free (beta) keys have a low hourly request cap — search must be debounced and trending cached.
- 1.0.1 (2026-10-20) was a version bump only, to exercise the CI release and updater; no v1.0 leftovers were fixed in it.
- Current state (v1.0.0 shipped 2026-10-20, https://github.com/scottkw/gifsmith/releases/tag/v1.0.0): every v1 feature above, notarized arm64 DMG, in-app update checks against GitHub Releases, CI on macos-15 with tag-driven notarized draft releases (from v1.0.1; tag ruleset maintainer-only, `release` environment needs reviewer approval). Clean-VM install and full hands-on UAT passed. Klipy file actions ship disabled pending Klipy clearance.
- Claude Code does the implementation. Frontend can be exercised with dev-browser against the `wails dev` server; native behaviors (paste, focus restore, Accessibility prompt, panel over full-screen apps) need manual testing by the user.

## Constraints

- **Tech stack**: Go + Wails (prefer v3 if stable at build time, else v2) with a web frontend — author's existing toolchain.
- **Platform**: macOS only for v1; native glue via cgo/Objective-C (NSPasteboard file URLs, CGEvent ⌘V, NSWorkspace frontmost app, NSPanel-style window behavior).
- **Permissions**: Paste requires Accessibility permission; copy must work without it.
- **Distribution**: Developer ID signing + notarization; no App Store.
- **API keys**: Never embedded in the binary; stored locally per user (Keychain preferred).
- **License**: Port of MIT code — retain attribution to the original extension authors.

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Go + Wails over native Swift / Electron | Author's existing stack; web view animates GIF grids well; Claude can verify UI via dev-browser | ✓ Good (v1.0): shipped on Wails v3 beta.30 with no framework blockers |
| User-entered API keys, no proxy | No infra, no GIPHY production approval; Finer Gifs works keyless out of the box | ✓ Good (Phase 2): first-run key setup works with real GIPHY and Klipy keys; Clips still needs GIPHY approval per key |
| Mirror all four extension providers + switcher | Feature parity with the extension being replaced | ✓ Built (Phase 2); Clips depends on the user's key being approved |
| Menu bar + hotkey, no Dock icon | Launcher-style utility | ✓ Good (v1.0): verified on a clean VM |
| Copy GIF is default action; paste is opt-in | Copy needs no Accessibility permission | ✓ Good (v1.0): ↵/⌘↵ configurable in Settings |
| macOS only | Native glue is per-platform; ship one well | ✓ Good (v1.0); made permanent at v1.1 scoping, Windows dropped |
| Spike first: hotkey panel → copy GIF file → paste into TextEdit | De-risk the native parts before building UI | ✓ Good (GO WITH FALLBACKS, 2026-10-17): native architecture holds on the Developer ID–signed dev build; limits recorded in 01-PASTE-MATRIX.md §4 |
| Wails v3 pinned at v3.0.0-beta.30 (no stable 3.0 yet) | v2 can't deliver tray, NSPanel, global hotkey or accessory policy without shims; v3 betas are nightly snapshots, so pin the exact version for Go module, `wails3` CLI and `@wailsio/runtime` (STACK.md) | ✓ Good: the Phase 1 spike ran on beta.30 with no framework blockers |
| Pasteboard payload: single file URL | D-12: file URL only unless the matrix proves otherwise | ✓ Sufficient for TextEdit, Notes, Mail, Messages (copy and ⌘Enter, animated); Slack, Discord, Telegram, Safari/Chrome composers unverified (Phase 3 design note) |
| Notarization deferred to Phase 4 (Apple agreement 403) | `notarytool store-credentials` returns 403 "A required agreement is missing or has expired"; the user chose to go on the signed dev build | ✓ Resolved: the 403 cleared ~2 days after the agreement was accepted; v1.0.0 notarized locally and on Actions |
| Phase 2 compliance posture (GIPHY, Klipy, Finer Gifs) | No persistent media cache: only the most recent staged copy file, removed on the next successful copy. API responses are cached in memory only (trending 10 min, search 5 min, no media bytes). Providers are never blended, and results are never reordered or filtered, except same-page duplicate removal for non-Klipy providers and the logged skip of Klipy items that have no GIF rendition (items with GIF renditions, ads included, stay in place — WR-04). Media loads directly from provider URLs. Attribution: the official GIPHY mark on GIPHY/Clips, "Search KLIPY" + "Powered by KLIPY" on Klipy, a courtesy credit on Finer Gifs. User-owned keys are used only from the user's machine. No analytics or pingbacks. Defaults: GIPHY rating pg-13, Klipy content_filter medium. Clips is probed at most once per key, only after the key worked on GIPHY GIFs (D-20) | ✓ Recorded (Phase 2). ⚠ Klipy written clearance for temp-file copies still pending (Phase 4 gate) |
| API keys in the macOS Keychain via zalando/go-keyring v0.2.8; webview sees configured booleans only | Pure Go, survives ad-hoc dev rebuilds without prompts; no bound method returns a key and errors/logs never contain one | ✓ Built (Phase 2); real Keychain save and relaunch verified natively at the 02-06 Task 3 checkpoint |
| Klipy items with GIF renditions stay in place, ads included (WR-04) | Klipy rules forbid reordering or filtering; only items with no GIF rendition are skipped (logged) | ✓ Accepted override (Phase 2 verification). ⚠ Ad labelling question (IN-09) goes to developers@klipy.com with the clearance request |
| Persisted Clips tab is restored at launch when a GIPHY key exists (WR-02) | Remembering the last provider must not silently drop users who last used Clips | ✓ Accepted override (Phase 2 verification) |
| GIPHY and Clips share one 429 budget; Clips probed at most once per key after a GIPHY GIFs success; a rate-limited re-check does not spend the re-probe | Same key, same 100 calls/hour cap; the probe must not burn the budget or lock out a key on a transient 429 | ✓ Built (Phase 2). The user's real key is not approved for Clips (C2 shown); approval via clips@giphy.com is a user action |
| Staging downloads re-check the vendor allowlist on every redirect | A redirect must not turn the copy path into a fetch of an arbitrary host | ✓ Built (Phase 2 review fix) |
| Designed icons via a layered Icon Composer app icon plus template menu bar icon; light back frame in Dark/Tinted styles | Keeps the back frame visible in every macOS icon style | ✓ Shipped (quick 261017-npc) |
| MVP mode dropped for Phases 2–4 | Thin vertical slices added overhead without reducing risk once the Phase 1 spike passed | ✓ Applied from Phase 2 |
| Public repo github.com/scottkw/gifsmith (MIT) | Free public release, with the Raycast GIF Search authors' MIT notice in LICENSE | ✓ main is pushed after each phase merge |
| Clips link/Markdown use the GIF rendition (D-18); Clips copy/paste stage the 720p MP4 | Text targets expect an animated image URL; the file action keeps Clips' video | ✓ Built (Phase 3); Clips MP4 paste fixture-proven only (key not Clips-approved) |
| Klipy staged files deleted 30 s after paste, on the next copy, or at quit | Klipy forbids retaining copies; the grace period lets the target app read the file | Replaced 2026-12-29 at the user's request: Klipy works like GIPHY. A pasted Klipy file stays until the next copy, launch or quit |
| Copy Page Link / Open in Browser offered only for GIPHY and Clips; URLs open only through the Go platform layer | Only GIPHY pages pass the https giphy.com page allowlist; the webview never opens URLs itself | ✓ Built (Phase 3) |
| Downloads: content validated (real GIF/MP4), names claimed atomically with os.Link, never overwrite or create the folder; DownloadsDir is an injected seam | No error pages saved as GIFs, no collisions; the Phase 4 folder picker replaces the seam | ✓ Built (Phase 3); picker + hide-filename deferred to Phase 4 (SETT-04) |
| Library JSON files (favorites, recents, searches) written atomically with mode 0600; a corrupt file is refused, not overwritten | Never silently destroy user data | ✓ Built (Phase 3); persisted mode 600 verified natively. Favorites cap 1000 drops the oldest silently (noted for Phase 4) |
| v1.0.0 built locally; CI releases from v1.0.1 (App Store Connect API key, split build/sign jobs, reviewer-gated `release` environment, stapler retries) | Ship 1.0.0 without waiting on CI; keep signing secrets away from build steps | ✓ Good: dry run on main green (run 39473181660) |
| Recent-search chip recorded only when the search returned ≥1 result | Empty or failed searches are noise | ✓ Built (Phase 3) |
| Single instance via Wails SingleInstance; long titles/ids clamped | A second launch must not start a second hotkey owner; untrusted vendor strings must not blow up the UI or files | ✓ Built (Phase 3) |
| Square crop decode budget counts frame area plus a fixed per-frame overhead; >15 MB or >4096 px canvases refused before decoding | CR-01: three budget bypasses (many tiny frames) closed | ✓ Fixed (Phase 3 review) |
| The -tags server UAT build wires platform.Fake | Browser UAT must never touch the real pasteboard, Accessibility or URL opening | ✓ Built (Phase 3) |
| Turn on Klipy file actions without written clearance (v1.1) | User decision 2026-12-29: do not wait for Klipy; Klipy must work the same as GIPHY. Klipy's integration rules forbid retaining copies without written approval, and the 2026-10-20 email is unanswered. Staged Klipy files are deleted when GIPHY's are; the 30 s delete after a paste was removed 2026-12-29 | — Pending. Known risk: Klipy could object or restrict keys |
| Comply with GIPHY's no-caching rule (v1.1) | GIPHY docs: "Do not cache API responses or media URLs". Costs more requests and offline GIPHY favorites | — Pending |
| Upgrade Wails beta.30 → v3.2.0 before the drag spike (v1.1) | Fixes GHSA-vfcr-9mmf-hc6m and GHSA-r7hq-45w4-mfcx; better tray menu updates. Return to beta.30 if it breaks something not quickly fixable | — Pending |
| Suggestions come from recent searches only (v1.1) | Provider suggestions probably count toward 100 requests/hour; beta-key access unverified | — Pending |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd-complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-12-29 after starting milestone v1.1*
