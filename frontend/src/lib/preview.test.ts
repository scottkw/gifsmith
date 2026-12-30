import { test } from 'node:test';
import assert from 'node:assert/strict';
import { positionText } from './preview.ts';

test('positionText: position first, + while more pages exist, the title only when there is one', () => {
  assert.equal(positionText(2, 24, true, 'Dancing Cat'), '3 of 24+ · Dancing Cat');
  assert.equal(positionText(47, 48, false, 'x'), '48 of 48 · x');
  assert.equal(positionText(2, 24, true, ''), '3 of 24+');
  assert.equal(positionText(0, 1, false, ''), '1 of 1');
});
