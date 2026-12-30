// Action menu table (UI-SPEC "Action list"). No Svelte or DOM imports so node --test can load it.
import type { Gif } from './api';

export type ActionId =
  | 'copy'
  | 'paste'
  | 'copyLink'
  | 'pasteLink'
  | 'copyMarkdown'
  | 'pasteMarkdown'
  | 'copyPage'
  | 'open'
  | 'download'
  | 'copySquare'
  | 'pasteSquare'
  | 'favorite'
  | 'preview'
  | 'details'
  | 'removeRecent'
  | 'clearRecents'
  | 'retry';
// primary/secondary: the actions ↵ and ⌘↵ run.
export type ActionCtx = {
  gif: Gif;
  tab: 'provider' | 'favorites' | 'recents';
  inDetails: boolean;
  inPreview?: boolean;
  favorited: boolean;
  primary: ActionId;
  secondary: ActionId;
  // Set for a library entry without details: only Try Again and the library rows apply. filtered = the
  // filter box has text, where ⌘⌫ edits it.
  placeholder?: { tryAgain: boolean; filtered: boolean } | null;
};
export type ActionRow = { id: ActionId; label: string; hint: string; keys: string; group: number; destructive: boolean };

type Row = Omit<ActionRow, 'label' | 'destructive'> & {
  label: string | ((ctx: ActionCtx) => string);
  applies?: (ctx: ActionCtx) => boolean;
  destructive?: boolean | ((ctx: ActionCtx) => boolean);
};

const media = (verb: string) => (c: ActionCtx) => `${verb} ${c.gif.isClip ? 'MP4' : 'GIF'}`;
const hasPage = (c: ActionCtx) => !!c.gif.pageUrl;
// A Clip's link and Markdown use its GIF rendition; without one there is nothing to link.
const linkable = (c: ActionCtx) => !c.gif.isClip || !!c.gif.gifUrl;
// Every item on the Favorites tab is a favorite.
const fav = (c: ActionCtx) => c.favorited || c.tab === 'favorites';
const onRecents = (c: ActionCtx) => c.tab === 'recents';

// Locked order (D-02). Later plans add rows here once their handlers exist; the menu never changes.
const ROWS: Row[] = [
  { id: 'retry', label: 'Try Again', hint: '↵', keys: 'Enter', group: 1, applies: (c) => !!c.placeholder?.tryAgain },
  { id: 'copy', label: media('Copy'), hint: '', keys: '', group: 1 },
  { id: 'paste', label: media('Paste'), hint: '', keys: '', group: 1 },
  { id: 'copyLink', label: 'Copy Link', hint: '⌘⇧C', keys: 'Meta+Shift+C', group: 2, applies: linkable },
  { id: 'pasteLink', label: 'Paste Link', hint: '', keys: '', group: 2, applies: linkable },
  { id: 'copyMarkdown', label: 'Copy Markdown', hint: '⌘⇧M', keys: 'Meta+Shift+M', group: 2, applies: linkable },
  { id: 'pasteMarkdown', label: 'Paste Markdown', hint: '', keys: '', group: 2, applies: linkable },
  { id: 'copyPage', label: 'Copy Page Link', hint: '', keys: '', group: 2, applies: hasPage },
  { id: 'open', label: 'Open in Browser', hint: '⌘O', keys: 'Meta+O', group: 3, applies: hasPage },
  { id: 'download', label: media('Download'), hint: '⌘S', keys: 'Meta+S', group: 3 },
  // A Clip is an MP4: no square crop (D-15).
  { id: 'copySquare', label: 'Copy Square GIF', hint: '', keys: '', group: 4, applies: (c) => !c.gif.isClip },
  { id: 'pasteSquare', label: 'Paste Square GIF', hint: '', keys: '', group: 4, applies: (c) => !c.gif.isClip },
  { id: 'favorite', label: (c) => (fav(c) ? 'Remove from Favorites' : 'Add to Favorites'), destructive: fav, hint: '⌘⇧F', keys: 'Meta+Shift+F', group: 5 },
  { id: 'preview', label: 'Preview', hint: '⌘Y', keys: 'Meta+Y', group: 5, applies: (c) => !c.inPreview },
  { id: 'details', label: 'Show Details', hint: '⌘I', keys: 'Meta+I', group: 5, applies: (c) => !c.inDetails },
  { id: 'removeRecent', label: 'Remove from Recents', destructive: true, hint: '⌘⌫', keys: 'Meta+Backspace', group: 6, applies: onRecents },
  { id: 'clearRecents', label: 'Clear Recents', destructive: true, hint: '', keys: '', group: 6, applies: onRecents },
];

// Everything else needs the details a placeholder does not have.
export const ON_PLACEHOLDER: ActionId[] = ['retry', 'favorite', 'removeRecent', 'clearRecents'];

// Rows that do not apply are omitted, never greyed (D-03).
export function buildActions(ctx: ActionCtx): ActionRow[] {
  const held = ctx.placeholder;
  return ROWS.filter((r) => (!held || ON_PLACEHOLDER.includes(r.id)) && (r.applies?.(ctx) ?? true)).map((r) => {
    let { hint, keys } = r;
    // ↵ and ⌘↵ go on the rows they run; every other row keeps its own shortcut. On a placeholder the
    // chosen actions run nothing.
    if (!held && r.id === ctx.primary) [hint, keys] = ['↵', 'Enter'];
    else if (!held && r.id === ctx.secondary) [hint, keys] = ['⌘↵', 'Meta+Enter'];
    else if (held?.filtered && r.id === 'removeRecent') [hint, keys] = ['', ''];
    return {
      id: r.id,
      label: typeof r.label === 'string' ? r.label : r.label(ctx),
      hint,
      keys,
      group: r.group,
      destructive: typeof r.destructive === 'function' ? r.destructive(ctx) : (r.destructive ?? false),
    };
  });
}

export function filterActions(rows: ActionRow[], text: string): ActionRow[] {
  const t = text.trim().toLowerCase();
  return t ? rows.filter((r) => r.label.toLowerCase().includes(t)) : rows;
}
