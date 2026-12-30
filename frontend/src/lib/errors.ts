// Provider error -> UI-SPEC copy rows (E1–E5f, E2, E6). No Svelte or DOM imports so node --test can
// load it. Copy is built only from the provider name and the HTTP status: never a URL, body or key.
import type { Gif, ProviderErr } from './api';
import { needsLookup, type Detail } from './details.ts';
import { glyphs } from './hotkeys.ts';

export type ErrorState = { id: 'E1' | 'E3' | 'E4' | 'E5' | 'E5f'; heading: string; body: string; tryAgain: boolean; retryAt?: number };

const NAMES: Record<string, string> = {
  giphy: 'GIPHY',
  clips: 'GIPHY Clips',
  klipy: 'Klipy',
  finergifs: 'The Finer Gifs Club',
};
const SWITCH = 'Other providers still work: ⌘1–⌘4.';
const LIMIT = 'Free keys allow 100 requests per hour.';

export function providerName(id: string): string {
  return NAMES[id] ?? 'The provider';
}

// Seconds left in a known Retry-After window, measured from when the error arrived; null = unknown.
function remaining(e: ProviderErr, now: number, receivedAt: number): number | null {
  const sec = e.retryAfterSec ?? 0;
  return sec > 0 ? sec - (now - receivedAt) / 1000 : null;
}

const clock = (t: number) => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

// `receivedAt` is when the error came back; re-render with a later `now` to count the retry down.
export function errorState(e: ProviderErr, now: number, receivedAt = now): ErrorState | null {
  const name = providerName(e.provider);
  switch (e.kind) {
    case 'key_missing':
    case 'key_rejected':
      return null; // setup card territory (plan 02-05)
    case 'rate_limited': {
      const heading = `${name} request limit reached`;
      const left = remaining(e, now, receivedAt);
      if (left === null) return { id: 'E1', heading, body: `${LIMIT} Try again later this hour. ${SWITCH}`, tryAgain: true };
      const retryAt = receivedAt + (e.retryAfterSec ?? 0) * 1000;
      // Once the window has passed the button says it; the countdown sentence goes.
      if (left <= 0) return { id: 'E1', heading, body: `${LIMIT} ${SWITCH}`, tryAgain: true, retryAt };
      const n = Math.ceil(left / 60);
      const when = left < 60 ? 'in less than a minute' : `in ${n} ${n === 1 ? 'minute' : 'minutes'} (at ${clock(retryAt)})`;
      return { id: 'E1', heading, body: `${LIMIT} Try again ${when}. ${SWITCH}`, tryAgain: false, retryAt };
    }
  }
  const status = e.status ?? 0;
  if (e.provider === 'finergifs' && (e.kind === 'network' || (status >= 500 && status < 600))) {
    return {
      id: 'E5f',
      heading: 'The Finer Gifs Club seems to be down',
      body: "Its server isn't responding right now. This happens from time to time. Try again later, or switch providers with ⌘1–⌘4.",
      tryAgain: true,
    };
  }
  if (e.kind === 'network') {
    return { id: 'E3', heading: `Can't reach ${name}`, body: 'Check your connection, VPN, proxy, or firewall, then try again.', tryAgain: true };
  }
  if (e.kind === 'timeout') {
    return {
      id: 'E4',
      heading: `${name} is taking too long`,
      body: 'The server may be slow right now. Try again, or switch providers with ⌘1–⌘4.',
      tryAgain: true,
    };
  }
  // http, or anything unrecognised. A 2xx status means an empty or invalid body (D-23): no "(HTTP 200)".
  const code = status && (status < 200 || status >= 300) ? ` (HTTP ${status})` : '';
  return { id: 'E5', heading: `${name} isn't responding`, body: `${name} returned an error${code}. ${SWITCH}`, tryAgain: true };
}

// A GIPHY or Clips library entry without its details (07-UI-SPEC section 3): the tile's label lines
// and the footer and Details sentence. Phase 8 repeats these sentences word for word.
export type Placeholder = {
  loading: boolean;
  label: string[];
  sentence: string;
  tryAgain: boolean;
  retryAt?: number; // only while a known wait is still running
};

export const clipsSpentText = 'Reopen Gifsmith to check Clips again.';

const held = (label: string[], sentence: string, tryAgain = true, retryAt?: number): Placeholder => ({
  loading: false,
  label,
  sentence,
  tryAgain,
  retryAt,
});

// null = nothing to hold back: loaded, or a provider that needs no lookup. An entry nobody has asked
// for yet is Loading: the tile shows and is asked for in the same moment.
export function placeholderFor(g: Gif, d: Detail | undefined, now: number): Placeholder | null {
  if (!needsLookup(g.provider) || d?.state === 'loaded') return null;
  const what = g.provider === 'clips' ? 'clip' : 'GIF';
  if (!d || d.state === 'loading') return { loading: true, label: [], sentence: `Loading this ${what}…`, tryAgain: false };
  if (d.state === 'gone') return held(['Not available from GIPHY'], `GIPHY didn't return this ${what}. It may be gone.`);
  const { err, at } = d;
  switch (err.kind) {
    case 'network':
      return held(["Can't reach GIPHY"], "Can't reach GIPHY. Check your connection.");
    case 'timeout':
      return held(['GIPHY is taking too long'], 'GIPHY is taking too long.');
    case 'rate_limited': {
      const left = remaining(err, now, at);
      if (left === null) return held(['Limit reached', 'Try again later'], 'GIPHY limit reached. Try again later.');
      if (left <= 0) return held(['Limit reached'], 'GIPHY limit reached.');
      const retryAt = at + (err.retryAfterSec ?? 0) * 1000;
      const time = clock(retryAt);
      return held(['Limit reached', `until ${time}`], `GIPHY limit reached. Try again at ${time}.`, false, retryAt);
    }
    case 'key_missing':
      return held(['Add a GIPHY key'], 'Add your GIPHY key on the GIPHY tab (⌘1).');
    case 'key_rejected':
      return held(['GIPHY rejected your key'], 'GIPHY rejected your key. Change it in Settings.');
    case 'clips_disabled': // Go's name for 401, 403 and 404 on the Clips lookup
      return held(['Key not approved for Clips'], "Your GIPHY key isn't approved for Clips.");
  }
  const status = err.status ?? 0;
  const code = status && (status < 200 || status >= 300) ? ` (HTTP ${status})` : '';
  return held(["GIPHY isn't responding"], `GIPHY isn't responding${code}.`);
}

// Row shown in place of the next page (S9a E2 / S12a E6).
export function pagingMessage(e: ProviderErr, now: number, receivedAt = now): string {
  if (e.kind !== 'rate_limited') return "Couldn't load more.";
  const left = remaining(e, now, receivedAt);
  if (left === null) return 'Request limit reached. Try again later this hour.';
  if (left <= 0) return "Couldn't load more.";
  return `Request limit reached. More results in ${Math.ceil(left / 60)} min.`;
}

// Setup card inline message (K2–K4); null = not a provider error, i.e. the Keychain write failed.
// The message is built when the error arrives, so `now` is also the time it was received.
export function keyMessage(e: ProviderErr | null, providerLabel: string, now: number): string {
  if (!e) return "Couldn't save the key to the macOS Keychain. Try again.";
  if (e.kind === 'key_rejected') return `${providerLabel} rejected that key. Check that you copied the whole key, then try again.`;
  if (e.kind === 'rate_limited') return `${providerLabel}'s request limit was hit while checking the key. Try again ${retryWhen(e, now)}.`;
  return `Couldn't reach ${providerLabel} to check the key. Check your connection, then try again.`;
}

// K3's {when}: the error arrived at `now`.
function retryWhen(e: ProviderErr, now: number): string {
  const left = remaining(e, now, now);
  const n = Math.ceil((left ?? 0) / 60);
  return left === null ? 'later this hour' : left < 60 ? 'in less than a minute' : `in ${n} ${n === 1 ? 'minute' : 'minutes'}`;
}

// K6: a stored key rejected during search or trending (S13).
export function revokedMessage(providerLabel: string): string {
  return `${providerLabel} rejected your saved key. It may have been revoked. Paste a new key to continue.`;
}

// Copy/paste/open/download/crop failures (UI-SPEC F1–F4, F6–F8, F11, F12), keyed by Go's ActionError
// kind; '' = no typed cause. A Clip's file is its MP4, so F1–F3 name the MP4 for Clips. `folder` is the
// download folder's display name, never a path. 'text' = a link/Markdown/page-link copy or paste.
export function actionErrorText(kind: string, g: Gif, action: 'copy' | 'download' | 'text' = 'copy', folder = 'Downloads'): string {
  if (kind === 'invalid_item') return "This GIF's details are incomplete. Pick another GIF.";
  if (kind === 'drag_failed') return "Couldn't start the drag. Try again.";
  if (action === 'text') return "Couldn't copy to the clipboard. Try again.";
  const what = g.isClip ? 'an MP4' : 'a GIF';
  const [file, another] = g.isClip ? ['MP4', 'clip'] : ['GIF', 'GIF'];
  if (kind === 'not_media') return `${providerName(g.provider)} sent something that isn't ${what}. Nothing was saved. Try another ${another}.`;
  if (action === 'download') {
    if (kind === 'folder_unwritable') return `Couldn't save to ${folder}. Check that the folder exists and that Gifsmith can write to it.`;
    // Neither is fixed by retrying. Both fit the panel footer (about 285 px at 12 px).
    if (kind === 'too_large') return `Too large to download. Try another ${another}.`;
    if (kind === 'not_allowed') return `This ${file} can't be downloaded. Try another.`;
    return `Couldn't download this ${file}. Check your connection, then try again.`;
  }
  if (kind === 'no_page' || kind === 'open_failed') return "Couldn't open the page in your browser.";
  if (kind === 'crop_failed') return "Couldn't crop this GIF. Press ↵ to copy it as is, or pick another GIF.";
  if (kind === 'crop_too_large') return 'This GIF is too large to crop (over 15 MB). Press ↵ to copy it as is.';
  if (g.isClip) return "Couldn't copy this MP4. The download failed. Try again or pick another clip.";
  return "Couldn't copy this GIF. The download failed. Try again or pick another GIF.";
}

// A setting that did not save, keyed by Go's SettingsError kind. prefs_unreadable cannot be retried:
// General's banner says why and offers Reset Settings….
export function saveErrorText(kind = ''): string {
  if (kind === 'prefs_unreadable') return "Couldn't save. Gifsmith can't read its settings file. See General.";
  return "Couldn't save this setting. Try again.";
}

// General's banner while settings.json cannot be read, its reset confirmation, and a failed reset.
export const settingsUnreadableText =
  "Gifsmith couldn't read its settings file, so it's using the defaults and can't save changes.";
export const resetSettingsAskText = 'Reset all settings to their defaults? Gifsmith keeps the old file next to the new one.';
export const resetSettingsFailedText = "Couldn't reset the settings file. Try again.";

// Downloads pane D5–D8 under Save to, keyed by Go's SettingsError kind; `folder` is the display name.
export function folderErrorText(kind: string, folder: string): string {
  switch (kind) {
    case 'folder_fat':
      return `Gifsmith can't save safely to ${folder} (exFAT or FAT drive). Choose a folder on a Mac-formatted drive.`;
    case 'folder_network':
      return `${folder} is on a network drive. Choose a folder on this Mac.`;
    case 'folder_unwritable':
      return `Gifsmith can't write to ${folder}. Choose another folder.`;
    case 'folder_missing':
      return 'This folder no longer exists. Choose another folder or reset to Downloads.';
  }
  return saveErrorText(kind);
}

// T6: a finished download names the folder by display name only.
export const downloadedText = (folder: string) => `Downloaded to ${folder}`;

// F5: a library write failed (favorite, remove, Clear Recents, Undo); the list keeps its pre-change state.
export function libraryErrorText(list: 'favorites' | 'recents'): string {
  return `Couldn't save your ${list === 'favorites' ? 'Favorites' : 'Recents'}. Try again.`;
}

// Keys pane (UI-SPEC K-T1..K-T4): the result of Test; null = the test passed.
export function testKeyMessage(e: ProviderErr | null, providerLabel: string, now: number): string {
  if (!e) return `${providerLabel} accepted the key.`;
  if (e.kind === 'key_rejected') return `${providerLabel} rejected the saved key. It may have been revoked. Change it to continue.`;
  if (e.kind === 'rate_limited') return `${providerLabel}'s request limit was hit while testing the key. Try again ${retryWhen(e, now)}.`;
  return `Couldn't reach ${providerLabel} to test the key. Check your connection, then try again.`;
}

// Keys pane K-A, K-D, K-F.
export const keySavedText = (providerLabel: string) => `Saved. ${providerLabel} is ready.`;
export const keyRemovedText = (providerLabel: string) => `Removed. Add a key to use ${providerLabel} again.`;
export const keyRemoveFailedText = () => "Couldn't remove the key from the macOS Keychain. Try again.";

// Hotkeys pane H1–H4b, H7, keyed by Go's SettingsError kind ('test_failed' = H7, 'test_not_started' = Test
// could not arm, so nothing was tested); the combo shows as glyphs.
export function hotkeyErrorText(kind: string, accel: string, otherSlotLabel: string): string {
  const combo = glyphs(accel);
  switch (kind) {
    case 'hotkey_no_modifier':
      return 'Include ⌘, ⌥ or ⌃ in the shortcut.';
    case 'hotkey_duplicate':
      return `${combo} is already used for ${otherSlotLabel}.`;
    case 'hotkey_system':
      return `${combo} is a macOS shortcut. Choose another one.`;
    case 'hotkey_register_failed':
      return `macOS couldn't register ${combo}. Your previous shortcut still works.`;
    case 'hotkey_register_failed_new':
      return `macOS couldn't register ${combo}. Try a different shortcut.`;
    case 'hotkey_register_failed_lost':
      return `macOS couldn't register ${combo}, and your previous shortcut stopped working. Choose another one.`;
    case 'record_failed':
      return "Couldn't start recording. Try again.";
    case 'test_not_started':
      return "Couldn't test this shortcut. Try again.";
    case 'test_failed':
      return `Nothing happened. Another app may be using ${combo}. Try a different shortcut.`;
  }
  return saveErrorText(kind);
}
