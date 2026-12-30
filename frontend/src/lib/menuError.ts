// The footer sentence for a copy from the menu bar that failed (08-UI-SPEC section 3). These strings are
// for menu failures only: the panel's own copy errors are unchanged. No Svelte or DOM imports, so
// node --test can load it.
import type { Gif } from './api';
import { actionErrorText, placeholderFor } from './errors.ts';

// The data of Go's panel:copy-error event.
export type MenuCopyError = { provider: string; id: string; kind: string; status?: number; retryAfterSec?: number };

// The kinds of a failed GIPHY or Clips lookup; not_returned is GIPHY answering without the ID.
const LOOKUP = ['network', 'timeout', 'rate_limited', 'key_missing', 'key_rejected', 'clips_disabled', 'http'];

export function menuErrorText({ provider, id, kind, status, retryAfterSec }: MenuCopyError, now: number): string {
  const g = { provider, id, isClip: provider === 'clips' } as Gif;
  // A failed lookup reads as the entry's placeholder does, so the footer stays the same once the
  // message clears. null = a provider that is never looked up.
  if (kind === 'not_returned' || LOOKUP.includes(kind)) {
    const err = { kind, provider, status, retryAfterSec };
    const held = placeholderFor(g, kind === 'not_returned' ? { state: 'gone', at: now } : { state: 'failed', err, at: now }, now);
    if (held) return held.sentence;
  }
  switch (kind) {
    case 'not_media':
      return `Not ${g.isClip ? 'an MP4' : 'a GIF'}, nothing saved. Try another.`;
    case 'invalid_item':
      return 'GIF details incomplete. Pick another.';
    case 'not_in_recents': // it left the list between the menu's row and the copy
      return 'No longer in Recents. Pick another.';
    case 'busy':
      return 'Another copy is still running. Try again.';
    // The UI-SPEC has no menu text for the next three: the panel's short ones are used, the download's
    // for a file that is refused and the text copy's for a clipboard that refuses.
    case 'too_large':
    case 'not_allowed':
      return actionErrorText(kind, g, 'download');
    case 'copy_failed':
      return actionErrorText(kind, g, 'text');
  }
  return 'Download failed. Press ↵ to try again.';
}
