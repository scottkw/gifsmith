import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BLOCK, FRESH_MS, begin, fail, forget, isOld, land, needsLookup, onShow, resolve, toAsk, toRetry, type Details } from './details.ts';
import { placeholderFor } from './errors.ts';
import type { Gif, ProviderErr } from './api';

const gif = (provider: string, id: string, title = ''): Gif =>
  ({ provider, id, title, previewUrl: '', downloadUrl: '', isClip: provider === 'clips' }) as Gif;
const many = (provider: string, n: number) => Array.from({ length: n }, (_, i) => gif(provider, `${provider}-${i}`));
const offline: ProviderErr = { kind: 'network', provider: 'giphy' };
const AT = 1_000_000;

test('one run: three saved IDs become a GIF, a removed one and an unanswered one', () => {
  const saved = [gif('giphy', '1'), gif('giphy', '2'), gif('giphy', '3')];
  const [req] = toAsk(saved, {}, 'all');
  assert.deepEqual(req, { provider: 'giphy', ids: ['1', '2', '3'] });
  let d = begin({}, req.provider, req.ids);
  assert.equal(placeholderFor(saved[0], d['giphy:1'], AT)?.loading, true);
  d = land(d, req.provider, req.ids, { items: [gif('giphy', '1', 'Party')], unchecked: ['3'] }, AT);
  assert.equal(placeholderFor(saved[0], d['giphy:1'], AT), null);
  assert.equal(resolve(saved[0], d).title, 'Party');
  assert.equal(resolve(saved[1], d), saved[1]);
  assert.deepEqual(placeholderFor(saved[1], d['giphy:2'], AT)?.label, ['Not available from GIPHY']);
  assert.deepEqual(placeholderFor(saved[2], d['giphy:3'], AT)?.label, ["GIPHY isn't responding"]);
  assert.deepEqual(d['giphy:3'], { state: 'failed', err: { kind: 'http', provider: 'giphy' }, at: AT });
});

test('constants and which providers need a lookup', () => {
  assert.equal(FRESH_MS, 600_000);
  assert.equal(BLOCK, 100);
  assert.deepEqual(['giphy', 'clips', 'klipy', 'finergifs'].map(needsLookup), [true, true, false, false]);
  assert.equal(isOld(AT, AT + FRESH_MS), false);
  assert.equal(isOld(AT, AT + FRESH_MS + 1), true);
});

test('one visible tile asks for its whole block of 100, counted by place among its provider in the full list', () => {
  // Klipy entries in front must not shift a GIPHY entry's block.
  const all = [...many('klipy', 7), ...many('giphy', 250), ...many('finergifs', 3), ...many('clips', 2)];
  const g = all.filter((x) => x.provider === 'giphy');
  const req = toAsk(all, {}, [g[99]]);
  assert.equal(req.length, 1);
  assert.deepEqual(req[0], { provider: 'giphy', ids: g.slice(0, 100).map((x) => x.id) });
  assert.deepEqual(toAsk(all, {}, [g[100]])[0].ids, g.slice(100, 200).map((x) => x.id));
  // A screen across a block edge asks for both blocks.
  assert.deepEqual(toAsk(all, {}, [g[99], g[100]]).map((r) => r.ids.length), [100, 100]);
});

test('all of 250 favorites are 3 requests; Klipy and Finer Gifs never appear; nothing is asked twice', () => {
  const all = [...many('giphy', 250), ...many('klipy', 5), ...many('clips', 2), ...many('finergifs', 5)];
  const req = toAsk(all, {}, 'all');
  assert.deepEqual(req.map((r) => [r.provider, r.ids.length]), [['giphy', 100], ['giphy', 100], ['giphy', 50], ['clips', 2]]);
  assert.equal(toAsk(many('giphy', 250), {}, 'all').length, 3);
  let d: Details = {};
  for (const r of req) d = begin(d, r.provider, r.ids);
  assert.deepEqual(toAsk(all, d, 'all'), []);
  assert.deepEqual(toAsk(all, d, all), []);
  assert.deepEqual(toAsk([...many('klipy', 2), ...many('finergifs', 2)], {}, 'all'), []);
});

test('held, loading, gone and failed entries are left out; a screen of held tiles asks for nothing', () => {
  const all = many('giphy', 150);
  let d = begin({}, 'giphy', ['giphy-0', 'giphy-1', 'giphy-2', 'giphy-3']);
  d = land(d, 'giphy', ['giphy-0', 'giphy-1'], { items: [all[0]], unchecked: null }, AT);
  d = fail(d, 'giphy', ['giphy-2'], offline, AT);
  assert.deepEqual(['giphy-0', 'giphy-1', 'giphy-2', 'giphy-3'].map((id) => d[`giphy:${id}`].state), ['loaded', 'gone', 'failed', 'loading']);
  assert.deepEqual(toAsk(all, d, [all[5]])[0].ids, all.slice(4, 100).map((g) => g.id));
  // giphy-100.. are absent but off screen: a held screen costs nothing.
  assert.deepEqual(toAsk(all, d, all.slice(0, 4)), []);
});

test('unchecked entries of a lookup a rate limit cut short say so, until its end', () => {
  const limited = { kind: 'rate_limited', provider: 'giphy', retryAfterSec: 120 };
  const d = land({}, 'giphy', ['a', 'b'], { items: [gif('giphy', 'a')], unchecked: ['b'], limited }, AT);
  assert.deepEqual(d['giphy:b'], { state: 'failed', err: limited, at: AT });
  assert.equal(placeholderFor(gif('giphy', 'b'), d['giphy:b'], AT)?.tryAgain, false);
});

test('land takes only asked IDs and matches by ID, not by place', () => {
  const asked = ['a', 'b', 'c'];
  const d = land({}, 'giphy', asked, { items: [gif('giphy', 'c', 'C'), gif('giphy', 'x', 'X'), gif('giphy', 'a', 'A')], unchecked: ['z'] }, AT);
  assert.deepEqual(Object.keys(d).sort(), ['giphy:a', 'giphy:b', 'giphy:c']);
  assert.equal(resolve(gif('giphy', 'a'), d).title, 'A');
  assert.equal(resolve(gif('giphy', 'c'), d).title, 'C');
  assert.equal(d['giphy:b'].state, 'gone');
  assert.deepEqual(land({}, 'clips', ['a'], { items: null, unchecked: null }, AT), { 'clips:a': { state: 'gone', at: AT } });
});

test('begin, land and fail leave the map they were given alone', () => {
  const d: Details = Object.freeze({});
  const b = begin(d, 'giphy', ['1']);
  Object.freeze(b);
  land(b, 'giphy', ['1'], { items: [], unchecked: [] }, AT);
  fail(b, 'giphy', ['1'], offline, AT);
  assert.deepEqual(d, {});
  assert.deepEqual(b, { 'giphy:1': { state: 'loading' } });
});

test('retry starts with the picked entry and adds the other failed and gone ones of its provider', () => {
  const all = [gif('giphy', 'loaded'), gif('giphy', 'loading'), gif('giphy', 'gone'), gif('clips', 'c'), gif('giphy', 'new'), gif('giphy', 'picked')];
  let d = land({}, 'giphy', ['loaded', 'gone'], { items: [all[0]], unchecked: [] }, AT);
  d = begin(d, 'giphy', ['loading']);
  d = fail(d, 'giphy', ['picked'], offline, AT);
  d = fail(d, 'clips', ['c'], { kind: 'clips_disabled', provider: 'clips' }, AT);
  assert.deepEqual(toRetry(all, d, all[5]), { provider: 'giphy', ids: ['picked', 'gone'] });
  assert.deepEqual(toRetry(all, d, all[3]), { provider: 'clips', ids: ['c'] });

  const big = many('giphy', 130);
  const failed = fail({}, 'giphy', big.map((g) => g.id), offline, AT);
  const { ids } = toRetry(big, failed, big[120]);
  assert.equal(ids.length, 100);
  assert.equal(ids[0], 'giphy-120');
  assert.equal(new Set(ids).size, 100);
});

test('a show drops old answers and every failure, keeps young and loading ones', () => {
  const MIN = 60_000;
  let d = land({}, 'giphy', ['old', 'oldgone'], { items: [gif('giphy', 'old')], unchecked: [] }, AT);
  d = land(d, 'giphy', ['young', 'younggone'], { items: [gif('giphy', 'young')], unchecked: [] }, AT + 2 * MIN);
  d = fail(d, 'giphy', ['failed'], offline, AT + 11 * MIN);
  d = begin(d, 'giphy', ['loading']);
  assert.deepEqual(Object.keys(onShow(d, AT + 11 * MIN)).sort(), ['giphy:loading', 'giphy:young', 'giphy:younggone']);
  assert.equal(Object.keys(d).length, 6);
});

test('forget drops only failures, of the named kinds or all of them', () => {
  let d = land({}, 'giphy', ['ok', 'gone'], { items: [gif('giphy', 'ok')], unchecked: [] }, AT);
  d = begin(d, 'giphy', ['loading']);
  d = fail(d, 'giphy', ['nokey'], { kind: 'key_missing', provider: 'giphy' }, AT);
  d = fail(d, 'giphy', ['badkey'], { kind: 'key_rejected', provider: 'giphy' }, AT);
  d = fail(d, 'giphy', ['net'], offline, AT);
  const kept = ['giphy:gone', 'giphy:loading', 'giphy:ok'];
  assert.deepEqual(Object.keys(forget(d, ['key_missing', 'key_rejected'])).sort(), [...kept, 'giphy:net'].sort());
  assert.deepEqual(Object.keys(forget(d, 'all')).sort(), kept);
});
