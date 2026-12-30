# Roadmap: Gifsmith

## Milestones

- ✅ **v1.0 Gifsmith MVP**: Phases 1–4, shipped 2026-10-20 as [v1.0.0](https://github.com/scottkw/gifsmith/releases/tag/v1.0.0). Full details are in [milestones/v1.0-ROADMAP.md](milestones/v1.0-ROADMAP.md).
- 🚧 **v1.1 Drag & Discover**: Phases 5–9, in progress. Requirements are in [REQUIREMENTS.md](REQUIREMENTS.md).

## Phases

<details>
<summary>✅ v1.0 Gifsmith MVP (Phases 1–4): SHIPPED 2026-10-20</summary>

- [x] Phase 1: Native Spike & Signed Dev Loop (4/4 plans), completed 2026-10-17
- [x] Phase 2: Providers, Search UI & First Run (6/6 plans), completed 2026-10-17
- [x] Phase 3: Action Pipeline & Library (8/8 plans), completed 2026-10-18
- [x] Phase 4: Settings, Shell Polish & Release (8/8 plans), completed 2026-10-20

</details>

### 🚧 v1.1 Drag & Discover (In Progress)

**Milestone Goal:** Get a GIF into any app by dragging it, find the right one faster, and clear the v1.0 leftovers.

- [x] **Phase 5: Stable Base & Klipy File Actions** - Wails v3.2.0, the three known v1.0 bugs fixed, and Klipy GIFs copied, pasted, cropped and downloaded like GIPHY ones (completed 2026-12-30)
- [x] **Phase 6: Drag-Out** - Drag a GIF from the panel into another app, starting with a user-run go/no-go spike
- [x] **Phase 7: GIPHY Compliance & Request Budget** - GIPHY data is no longer cached or saved, existing favorites and recents are converted, and the user can see requests running low
- [x] **Phase 8: Preview, Suggestions & Menu Bar Recents** - Large preview on ⌘Y, past searches while typing, and recent GIFs one click away in the menu bar
- [x] **Phase 9: Cleanup & Release 1.1.0** - Every open v1.0 review finding closed, then a notarized 1.1.0 that 1.0.1 users can update to

**Why this order:**
- The Wails upgrade and the cancelled-search fix come first, so the drag spike runs on the final framework version and the UAT scripts can be trusted.
- Klipy file actions are switched on before drag is built, so drag never needs a Klipy exception.
- The request counter comes before GIPHY re-fetching, which adds requests. The GIPHY storage change comes before menu bar Recents, which reads that storage.
- Phase 7 does not need drag. If the spike ends in no-go, Phase 7 goes ahead while the user decides what happens to the DRAG requirements.
- Cleanup and release come last, so new code does not reopen closed findings.

## Phase Details

### Phase 5: Stable Base & Klipy File Actions

**Goal**: Gifsmith runs on Wails v3.2.0 with everything from v1.0 still working, the three known bugs are gone, and Klipy GIFs can be used as files just like GIPHY ones.
**Depends on**: Nothing
**Requirements**: RELS-08, FIXS-01, FIXS-02, FIXS-03, KLPY-01, KLPY-03
**Success Criteria** (what must be TRUE):
  1. On Wails v3.2.0, the user repeats the v1.0 native checks and they pass: hotkey and typing with the previous app still focused, showing over a full-screen app, click-away and Esc, copy, ⌘Enter paste, tray menu, hotkey rebind and launch at login.
  2. The user can switch tabs or keep typing while a search is running and never sees a cancelled-search error (`scripts/uat/18-backstops.js` passes 20 runs in a row).
  3. With Settings open, turning Gifsmith's login item on or off in System Settings updates the launch-at-login checkbox. After rebinding the Open hotkey, the setup card shows the new one.
  4. The user can copy, paste, square-crop and download a Klipy GIF as a file with the same keys and menu rows as GIPHY. No message or setting says Klipy files are unavailable, and staged Klipy files are deleted when GIPHY's are: on the next copy, at launch or at quit (changed 2026-12-29 from "still deleted promptly", so a second paste works as with GIPHY).
  5. Klipy items marked as ads show an "Ad" label and stay where Klipy put them.
**Plans:** 7/7 plans complete
Plans:
**Wave 1**
- [x] 05-01-PLAN.md — Wails v3.2.0 in one commit with the tray crash fix, then the UAT harness fixes

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 05-02-PLAN.md — No cancelled-search error (FIXS-01) and the live hotkey on the setup card (FIXS-03)

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 05-03-PLAN.md — Launch-at-login checkbox follows macOS (FIXS-02)

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 05-04-PLAN.md — Klipy GIFs copy, paste, crop and download like GIPHY (KLPY-01)

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 05-05-PLAN.md — The Klipy flag is deleted from the panel and Go (KLPY-01)

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 05-06-PLAN.md — "Ad" label on Klipy ads (KLPY-03)

**Wave 7** *(blocked on Wave 6 completion)*
- [x] 05-07-PLAN.md — Full regression, then the user's native session on the signed dev build
**UI hint**: yes

**Native checks by the user**: Yes. Criterion 1, the login-item half of criterion 3, and a real Klipy copy and paste. One session on the signed dev build covers them.
**Notes**:
- Upgrade first, in its own commit. The Go module, `wails3` CLI, `@wailsio/runtime`, CI and README pins all move together. Wails 3.2.0 needs Go 1.26 or later, so the `go 1.25.0` line in `go.mod` changes.
- If 3.2.0 breaks something that is not quickly fixable, go back to beta.30. RELS-08 could then not be met as written, so bring it to the user.
- Remove the `KlipyFileActionsCleared` gate and everything that depends on it (Settings notes, link fallback, tests, the README limitation). Do not add a clearance check or checkpoint. Klipy results are never reordered or filtered.
- Fix 04-REVIEW IN-F03 here (ordering race in `18-backstops.js`), or criterion 2 can fail for the wrong reason. Fix IN-01 with the checkbox. Count both toward FIXS-04.
**Research flag**: Light. Read the 3.2.0 release notes and do a test build; it has not been built yet.

### Phase 6: Drag-Out

**Goal**: The user can drag any GIF from the panel straight into another app, and the panel, the clipboard and normal clicking behave as if the drag were built in from the start.
**Depends on**: Phase 5
**Requirements**: DRAG-01, DRAG-02, DRAG-03, DRAG-04, DRAG-05
**Success Criteria** (what must be TRUE):
  1. With Accessibility permission off, the user drags a GIF from a provider grid (Klipy included), Favorites or Recents into another app, and it lands as the full animated file (MP4 for Clips). Finder, Messages and TextEdit are checked; any other app is recorded as tested or untested (Apple's Mail and Notes: untested, user's decision of 2026-12-30).
  2. The panel gets out of the way during the drag, including over a full-screen app, and stays hidden after an accepted drop. If the drag is cancelled or refused, it returns with the same query and selection.
  3. Click, double-click, right-click and scrolling work as before, and dropping a GIF back on the panel does nothing.
  4. The user sees progress while the file downloads and an error if it fails. If they let go too early they are told to drag again, and that next drag starts at once.
  5. A GIF copied before a drag still pastes afterwards. An accepted drop appears in Recents, and the dropped file's name follows "hide file names".
**Plans**: 4 plans

- [x] 06-01-PLAN.md — One drag end to end, spike removed (wave 1)
- [x] 06-02-PLAN.md — Takeover, stale presses and panel guards in Go (wave 2)
- [x] 06-03-PLAN.md — Progress, texts and gesture rules in the page (wave 2)
- [x] 06-04-PLAN.md — Full checks and the user's session (wave 3)

**UI hint**: yes

**Native checks by the user**: Yes, for every criterion. Agents never send synthetic input; browser UAT covers only the gesture, progress and error states.
**Notes**:
- **Plan 1 is the go/no-go spike.** A throwaway build drags one local GIF and one local MP4 out of the panel, and the user drops them into the target apps. No other drag code is written until the user records a go.
- Fallbacks, in order: read the original mouse event (Wails' stored one or our own monitor), make the panel transparent instead of hiding it, drag from the Details pane only, drop the feature. The last two do not meet DRAG-01 as written, so they need the user's decision.
- `HideOnFocusLost` stays on. A `RegisterHook` on `WindowLostFocus` that cancels only during a drag holds it back. This was checked in the beta.30 source; check it again on 3.2.0. Ignore the places in the research that turn the option off.
- Drags use their own staging folder, so they never delete the clipboard's file. Klipy drag files follow the same rule as GIPHY ones (changed 2026-12-29), and must last long enough for the target app to read them and for the quick second drag in criterion 4.
- The user's GIPHY key is not approved for Clips, so Clips drag can only be checked natively with a local MP4.
**Research flag**: Highest care. Starting an AppKit drag from a panel that never takes focus is unproven.

### Phase 7: GIPHY Compliance & Request Budget

**Goal**: Gifsmith follows GIPHY's no-caching rule without losing a single favorite or recent, and the user can see when requests are running low.
**Depends on**: Phase 5
**Requirements**: BUDG-01, BUDG-02, BUDG-03, GPHY-01, GPHY-02, GPHY-03, GPHY-04
**Success Criteria** (what must be TRUE):
  1. A small "about N left" note appears for the active provider only at 25 or fewer requests left, in a warning colour at 10 or fewer. Settings shows the estimate for each key.
  2. The estimate survives a relaunch, counts GIPHY and Clips together, disappears for a key shown to have a higher limit, and never blocks a search by itself.
  3. After updating from 1.0.1, the user finds every favorite and recent still there, in the same order. For GIPHY and Clips, the files on disk hold only IDs and Gifsmith's own data.
  4. Favorites and Recents fetch GIPHY details when needed, up to 100 GIFs per request, and every action then works as before. GIPHY and Clips responses are never written to disk, and loaded results are reused for at most 10 minutes (user decision, 2026-12-29). Klipy and Finer Gifs entries still show without any requests.
  5. When details can't be fetched (offline, rate limited or removed by GIPHY), the user sees a placeholder with the reason and can retry or remove the entry. Nothing is deleted automatically.
**Plans:** 6 plans
Plans:
**Wave 1**

- [x] 07-01-PLAN.md — Request counter, the panel note and the Settings estimate, and the wasted requests removed
- [x] 07-02-PLAN.md — Placeholder building blocks and the user's GIPHY check script

**Wave 2** *(blocked on Wave 1 completion)*

- [x] 07-03-PLAN.md — No GIPHY caching in Go, lookup by ID, Clips re-check state

**Wave 3** *(blocked on Wave 2 completion; merge 07-04 before 07-05)*

- [x] 07-04-PLAN.md — Favorites and Recents load from GIPHY, placeholders, filter, 10-minute refetch
- [x] 07-05-PLAN.md — Library files with IDs only, conversion with a 30-day backup, search text on recents

**Wave 4** *(blocked on Wave 3 completion)*

- [x] 07-06-PLAN.md — Full regression, then the user's backup, copy test and native session
**UI hint**: yes

**Native checks by the user**: Some. The user runs the conversion on their own library and checks GIPHY favorites with their real key. The rest can be verified in the browser.
**Notes**:
- Build the request counter first, at the single place where provider calls are made. Fix 04-REVIEW IN-F04 with it, because it wastes requests; it counts toward FIXS-04.
- The conversion rewrites the user's files. Test it on copies, and have the user back up their library folder before the first real run. Gifsmith 1.0.1 refuses files with a version it does not know, so going back to 1.0.1 needs that backup.
- Favorites can hold 1,000 entries and a request covers 100, so fetch only what is on screen.
- If drag has shipped, re-check it from Favorites and Recents after the storage change.
- Update the README line that says trending results are cached.
**Research flag**: Needs `/gsd-plan-phase --research-phase 7`; the milestone research does not cover this. Open questions: can an ordinary key look up Clips by ID (unverified; the Clips endpoints need approval), how removed GIFs appear in a lookup by ID, and whether returning to a GIPHY tab may show the results already loaded.

### Phase 8: Preview, Suggestions & Menu Bar Recents

**Goal**: The user finds and reuses the right GIF faster: a large preview before choosing, past searches while typing, and recent GIFs without opening the panel.
**Depends on**: Phase 6, Phase 7
**Requirements**: PREV-01, PREV-02, PREV-03, SRCH-10, SRCH-11, MENU-01, MENU-02, MENU-03, KLPY-02
**Success Criteria** (what must be TRUE):
  1. ⌘Y shows the selected GIF as large as the panel allows, and ⌘Y or Esc closes it before Esc clears the query or hides the panel. While previewing, the arrow keys step through results, and copy, paste, favorite and ⌘K act on the GIF shown.
  2. With Reduce Motion on, the preview shows a still with a play control. Clips play muted and looped.
  3. While typing on any provider, the user sees matching past searches as chips, and the requests-left estimate does not change because of them. Tab runs the first one, Enter still acts on the selected GIF, and no chip is ever selected automatically.
  4. The menu bar icon has a Recents submenu, newest first and grouped by provider, that includes a GIF used moments ago. Clicking one copies it without opening the panel or pasting, and confirms it. If the copy fails, the panel opens and shows the error.
  5. Klipy GIFs can be dragged out and copied from the Recents submenu exactly like GIPHY ones.
**Plans**: 7 plans
Plans:
**Wave 1** *(needs neither Phase 6 nor 7)*

- [x] 08-01-PLAN.md — Past searches as chips while typing, Tab runs the first one
- [x] 08-02-PLAN.md — Recents submenu and menu bar text, from injected data

**Wave 2** *(after 08-01; needs neither Phase 6 nor 7)*

- [x] 08-03-PLAN.md — ⌘Y preview: stepping, actions, position

**Wave 3** *(after 08-03; needs neither Phase 6 nor 7)*

- [x] 08-04-PLAN.md — Preview loading and failure, Clips video, Reduce Motion with Play

**Wave 4** *(needs Phase 7 merged: 07-01 to 07-05)*

- [x] 08-05-PLAN.md — Real recents in the menu, copy with one click
- [x] 08-06-PLAN.md — Failed menu copy in the panel, preview of entries without details

**Wave 5** *(after 07-06; Phase 6 for the drag step)*

- [x] 08-07-PLAN.md — Full regression, then the user's session, about 10 minutes

**UI hint**: yes

**Native checks by the user**: Some. The Recents submenu (criterion 4) and Klipy drag and menu copy (criterion 5). Preview and suggestions can be verified in the browser.
**Notes**:
- Suggestions come only from saved past searches. No provider suggestion endpoint is called.
- GIPHY titles can't be saved, so decide in the discuss step what a GIPHY entry in the menu is called, and whether filling in its title is worth a request.
- "Exactly like GIPHY" is final for Klipy. Ignore the "copies the link instead" design in the research.
- KLPY-02 is placed here because menu copy is its last missing half. Phase 6 already proves Klipy drag.
**Research flag**: Light. Check how menus update on Wails 3.2.0. Preview and suggestions follow patterns already in the app.

### Phase 9: Cleanup & Release 1.1.0

**Goal**: Nothing from the v1.0 review is left open, and people on 1.0.1 get 1.1.0 through the app.
**Depends on**: Phase 8
**Requirements**: FIXS-04, FIXS-05, RELS-09
**Success Criteria** (what must be TRUE):
  1. All 30 Info findings in 04-REVIEW, and the Info findings still open from the Phase 2 and 3 reviews (up to 16), have a recorded outcome (fixed, already fixed, or accepted where the finding asks for no change), and the dead `panel:status` listener is gone.
  2. The visible findings are gone from the app. For example, the action menu no longer covers its tile in the Small grid, and the footer never offers a Clip an action it can't run.
  3. The user runs the v1.0 and v1.1 hands-on checklist on the release build and it passes.
  4. A Mac on 1.0.1 is offered 1.1.0, then downloads, verifies and opens the signed, notarized DMG. After the user installs it, keys, settings, favorites and recents are all still there.
**Plans**: TBD
**UI hint**: no

**Native checks by the user**: Yes. Criteria 3 and 4. The user also approves the `release` environment on GitHub and publishes the release.
**Notes**:
- The full text of the 30 findings is spread over three files in `milestones/v1.0-phases/04-settings-shell-polish-release/`: IN-B01 to IN-B09 and IN-F01 to IN-F11 in `04-REVIEW.iter1.md`, IN-01 and IN-03 to IN-07 in `04-REVIEW.iter2.md`, and IN-09 to IN-12 in `04-REVIEW.md`.
- The older findings (FIXS-05) are listed in `02-REVIEW-DISPOSITION.md` (IN-01 to IN-11, without IN-04, which v1.0 fixed, and IN-09, now KLPY-03) and `03-REVIEW-DISPOSITION.md` (IN-01 to IN-07). Their IDs repeat across phases, so always name the phase with the ID. Later v1.0 work may have fixed some.
- Two 04-REVIEW findings were already fixed in v1.0 (IN-B04, IN-12), and two ask for no change (IN-B05, IN-B08). Check each finding against the current code, and use one commit per fix.
- Test the update from a real 1.0.1 install, because that also runs the library conversion on 1.0.1 data.
- Publish with `--latest`, or the in-app update check will not see the release.
- The release notes cover drag, Klipy files being on, and GIPHY favorites now needing a connection.
**Research flag**: None. The findings are listed, and the release pipeline already shipped 1.0.1.

## Progress

**Execution Order:** 5 → 6 → 7 → 8 → 9

| Phase | Milestone | Plans Complete | Status | Completed |
|-------|-----------|----------------|--------|-----------|
| 1. Native Spike & Signed Dev Loop | v1.0 | 4/4 | Complete | 2026-10-17 |
| 2. Providers, Search UI & First Run | v1.0 | 6/6 | Complete | 2026-10-17 |
| 3. Action Pipeline & Library | v1.0 | 8/8 | Complete | 2026-10-18 |
| 4. Settings, Shell Polish & Release | v1.0 | 8/8 | Complete | 2026-10-20 |
| 5. Stable Base & Klipy File Actions | v1.1 | 7/7 | Complete    | 2026-12-30 |
| 6. Drag-Out | v1.1 | 4/4 | Complete | 2026-12-30 |
| 7. GIPHY Compliance & Request Budget | v1.1 | 6/6 | Complete | 2026-12-30 |
| 8. Preview, Suggestions & Menu Bar Recents | v1.1 | 7/7 | Complete | 2026-12-30 |
| 9. Cleanup & Release 1.1.0 | v1.1 | 1/1 | Complete | 2026-12-30 |
