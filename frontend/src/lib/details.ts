// What is held about each GIPHY and Clips entry of Favorites and Recents: what to ask GIPHY for, what
// to retry and what to forget. Pure functions, no Svelte or DOM imports, so node --test can load them.
// Nothing here runs on a timer: App calls onShow when a library tab is shown.
import type { Gif, ProviderErr } from './api';

export const FRESH_MS = 600_000;
export const BLOCK = 100; // IDs per request

export type Detail =
  | { state: 'loading' }
  | { state: 'loaded'; gif: Gif; at: number }
  | { state: 'gone'; at: number }
  | { state: 'failed'; err: ProviderErr; at: number };
// Keyed provider:id; an absent key means not asked yet.
export type Details = Record<string, Detail>;

type Lookup = 'giphy' | 'clips'; // asked for separately, never in one request
type Request = { provider: Lookup; ids: string[] };

const keyOf = (provider: string, id: string) => `${provider}:${id}`;

export const needsLookup = (provider: string): boolean => provider === 'giphy' || provider === 'clips';

export const isOld = (at: number, now: number): boolean => now - at > FRESH_MS;

export function resolve(g: Gif, d: Details): Gif {
  const held = d[keyOf(g.provider, g.id)];
  return held?.state === 'loaded' ? held.gif : g;
}

// all is the whole list in order; want is what is on screen, or 'all' of it. A wanted entry brings its
// block of 100, counted by place among its provider's entries, so scrolling on costs nothing.
export function toAsk(all: Gif[], d: Details, want: Gif[] | 'all'): Request[] {
  const out: Request[] = [];
  for (const provider of ['giphy', 'clips'] as const) {
    const ids = all.filter((g) => g.provider === provider).map((g) => g.id);
    const absent = (id: string) => !d[keyOf(provider, id)];
    let groups: string[][];
    if (want === 'all') {
      const rest = ids.filter(absent);
      groups = Array.from({ length: Math.ceil(rest.length / BLOCK) }, (_, i) => rest.slice(i * BLOCK, (i + 1) * BLOCK));
    } else {
      const blocks = new Set(
        want.filter((g) => g.provider === provider && absent(g.id)).map((g) => Math.floor(ids.indexOf(g.id) / BLOCK)),
      );
      groups = [...blocks].map((b) => ids.slice(b * BLOCK, (b + 1) * BLOCK).filter(absent));
    }
    for (const group of groups) if (group.length) out.push({ provider, ids: group });
  }
  return out;
}

// Try Again: the picked entry and the other failed or unavailable ones of its provider, one request.
export function toRetry(all: Gif[], d: Details, picked: Gif): Request {
  const provider = picked.provider as Lookup;
  const ids = [picked, ...all.filter((g) => g.provider === provider && g.id !== picked.id)]
    .filter((g) => {
      const state = d[keyOf(provider, g.id)]?.state;
      return state === 'failed' || state === 'gone';
    })
    .slice(0, BLOCK)
    .map((g) => g.id);
  return { provider, ids };
}

// begin, land and fail return a new map: App keeps it in raw state.
function set(d: Details, provider: string, ids: string[], to: (id: string) => Detail): Details {
  const next = { ...d };
  for (const id of ids) next[keyOf(provider, id)] = to(id);
  return next;
}

export const begin = (d: Details, provider: string, ids: string[]): Details => set(d, provider, ids, () => ({ state: 'loading' }));

// Matched by ID among the asked ones. In neither list = GIPHY answered without it; unchecked = no answer.
export function land(
  d: Details,
  provider: string,
  ids: string[],
  answer: { items: Gif[] | null; unchecked: string[] | null; limited?: ProviderErr | null },
  at: number,
): Details {
  const items = new Map((answer.items ?? []).map((g) => [g.id, g]));
  const unchecked = new Set(answer.unchecked ?? []);
  return set(d, provider, ids, (id) => {
    const gif = items.get(id);
    if (gif) return { state: 'loaded', gif, at };
    return unchecked.has(id) ? { state: 'failed', err: answer.limited ?? { kind: 'http', provider }, at } : { state: 'gone', at };
  });
}

export const fail = (d: Details, provider: string, ids: string[], err: ProviderErr, at: number): Details =>
  set(d, provider, ids, () => ({ state: 'failed', err, at }));

const without = (d: Details, drop: (x: Detail) => boolean): Details =>
  Object.fromEntries(Object.entries(d).filter(([, x]) => !drop(x)));

// Drops failures of these kinds, or every failure; answers and lookups in flight stay.
export const forget = (d: Details, kinds: string[] | 'all'): Details =>
  without(d, (x) => x.state === 'failed' && (kinds === 'all' || kinds.includes(x.err.kind)));

// A library tab is shown again: failures are asked once more, answers over 10 minutes are dropped.
export const onShow = (d: Details, now: number): Details =>
  without(forget(d, 'all'), (x) => (x.state === 'loaded' || x.state === 'gone') && isOld(x.at, now));
