import { test } from 'node:test';
import assert from 'node:assert/strict';
import { panelNote } from './budget.ts';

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
