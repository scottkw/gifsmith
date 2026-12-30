import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardNote, panelNote } from './budget.ts';

test('the panel note shows from 25 down and warns from 10', () => {
  assert.equal(panelNote(26, 'giphy'), null);
  assert.deepEqual(panelNote(25, 'giphy'), {
    text: 'about 25 left',
    label: 'About 25 of 100 GIPHY and Clips requests left this hour (estimate)',
    warn: false,
  });
  assert.equal(panelNote(11, 'giphy')?.warn, false);
  assert.equal(panelNote(10, 'giphy')?.warn, true);
  assert.deepEqual(panelNote(9, 'klipy'), {
    text: 'about 9 left',
    label: 'About 9 of 100 Klipy requests left this hour (estimate)',
    warn: true,
  });
  assert.equal(panelNote(1, 'giphy')?.text, 'about 1 left');
  assert.equal(panelNote(0, 'giphy')?.text, 'about 0 left');
});

test('no note without an estimate or a key', () => {
  assert.equal(panelNote(-1, 'giphy'), null);
  assert.equal(panelNote(undefined, 'giphy'), null);
  assert.equal(panelNote(5, null), null);
});

test('a key card shows any count and warns from 10', () => {
  assert.deepEqual(cardNote(100), { text: 'About 100 of 100 requests left this hour.', warn: false });
  assert.equal(cardNote(11)?.warn, false);
  assert.equal(cardNote(10)?.warn, true);
  assert.equal(cardNote(0)?.text, 'About 0 of 100 requests left this hour.');
  assert.equal(cardNote(-1), null);
  assert.equal(cardNote(undefined), null);
});
