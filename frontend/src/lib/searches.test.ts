import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chipsVisible, shouldSave, suggestions, matchOf, CHIP_MAX } from './searches.ts';

const base = { tab: 'provider' as const, card: false, searches: ['cats'] };

test('chipsVisible: provider tab, no card, at least one saved search, whatever the query', () => {
  assert.equal(chipsVisible(base), true);
});

test('chipsVisible is false on library tabs, behind a card or with no searches', () => {
  assert.equal(chipsVisible({ ...base, tab: 'recents' }), false);
  assert.equal(chipsVisible({ ...base, tab: 'favorites' }), false);
  assert.equal(chipsVisible({ ...base, card: true }), false);
  assert.equal(chipsVisible({ ...base, searches: [] }), false);
  assert.equal(chipsVisible({ ...base, searches: undefined }), false);
});

test('shouldSave needs 1.5 s idle, a non-empty first page and a 2+ code point query', () => {
  assert.equal(shouldSave({ sinceKeyMs: 1500, firstPageItems: 1, query: 'cats' }), true);
  assert.equal(shouldSave({ sinceKeyMs: 1499, firstPageItems: 5, query: 'cats' }), false);
  assert.equal(shouldSave({ sinceKeyMs: 2000, firstPageItems: 0, query: 'cats' }), false);
  assert.equal(shouldSave({ sinceKeyMs: 2000, firstPageItems: 3, query: 'c' }), false);
  assert.equal(shouldSave({ sinceKeyMs: 2000, firstPageItems: 3, query: ' 😀😀 ' }), true);
  assert.equal(CHIP_MAX, 8);
});

test('suggestions with an empty box are the newest, in order', () => {
  const saved = Array.from({ length: 12 }, (_, i) => `s${i}`);
  assert.deepEqual(suggestions('', saved), saved.slice(0, CHIP_MAX));
  assert.deepEqual(suggestions('  ', saved), saved.slice(0, CHIP_MAX));
});

test('suggestions: substring ignoring case, prefix matches first, the equal one left out', () => {
  const saved = ['my cat', 'dogs', 'cats', 'cat typing', 'cat'];
  assert.deepEqual(suggestions('CAT', saved), ['cats', 'cat typing', 'my cat']);
  assert.deepEqual(suggestions(' ca ', saved), ['cats', 'cat typing', 'cat', 'my cat']);
  assert.deepEqual(suggestions('g', saved), ['dogs', 'cat typing']);
  assert.deepEqual(suggestions('CATS', ['Cats']), []);
  assert.deepEqual(suggestions('zzz', saved), []);
});

test('suggestions: at most 8, and the order is settled before the cap', () => {
  const saved = [...Array.from({ length: 9 }, (_, i) => `a cat ${i}`), 'cat flap'];
  const got = suggestions('cat', saved);
  assert.equal(got.length, CHIP_MAX);
  assert.deepEqual(got, ['cat flap', ...saved.slice(0, 7)]);
});

test('matchOf cuts the label at the first occurrence, ignoring case', () => {
  assert.deepEqual(matchOf('My Cat', 'cat'), ['My ', 'Cat', '']);
  assert.deepEqual(matchOf('cat cat', ' CAT '), ['', 'cat', ' cat']);
  assert.deepEqual(matchOf('cats', ''), ['cats', '', '']);
  assert.deepEqual(matchOf('cats', '   '), ['cats', '', '']);
  assert.deepEqual(matchOf('cats', 'dog'), ['cats', '', '']);
});

test('matchOf returns the label whole when lower-casing changes its length', () => {
  assert.equal('İx'.toLowerCase().length, 3);
  assert.deepEqual(matchOf('İx', 'x'), ['İx', '', '']);
});
