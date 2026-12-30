import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MENU_W, placeInDetails, placeMenu } from './popover.ts';

const tile = (x: number, y: number, width = 166, height = 144) => ({ x, y, width, height });

test('opens right of the tile when tile.right + 8 + 320 <= 712, else left of it', () => {
  assert.deepEqual(placeMenu(tile(16, 100), 280), { left: 190, top: 100, width: 320 });
  assert.deepEqual(placeMenu(tile(538, 100), 280), { left: 210, top: 100, width: 320 });
  assert.equal(placeMenu(tile(190, 100), 280).left, 364);
  assert.equal(placeMenu(tile(364, 100), 280).left, 36);
  // The boundary: right edge 384 fits exactly (384 + 8 + 320 = 712).
  assert.equal(placeMenu(tile(218, 100), 280).left, 392);
});

// The grid's columns: 16px padding, 8px gaps in the 720px panel.
const columns = (cols: number) => {
  const w = (720 - 32 - 8 * (cols - 1)) / cols;
  return Array.from({ length: cols }, (_, i) => tile(16 + i * (w + 8), 100, w, 112));
};
const covers = (t: { x: number; width: number }, m: { left: number; width: number }) => m.left < t.x + t.width && m.left + m.width > t.x;

test('Small: the middle column narrows the menu to 278px beside the tile; no column is covered', () => {
  const small = columns(5);
  const middle = placeMenu(small[2], 280);
  assert.equal(middle.width, 278);
  assert.ok(Math.abs(middle.left - (small[2].x + small[2].width + 8)) < 0.001, `left ${middle.left}`);
  for (const [i, t] of small.entries()) {
    const m = placeMenu(t, 280);
    assert.ok(!covers(t, m), `column ${i} is covered`);
    assert.ok(m.left >= 8 && m.left + m.width <= 712, `column ${i} leaves the window`);
    assert.equal(m.width, i === 2 ? 278 : 320);
  }
});

test('narrows down to 272px on the side with room, else keeps 320px and overlaps (Large middle)', () => {
  // Room right of the tile is 712 - (x + 166 + 8); here the left side has none.
  assert.deepEqual(placeMenu(tile(266, 100), 280), { left: 440, top: 100, width: 272 });
  assert.equal(placeMenu(tile(267, 100), 280).width, 320);
  // Room on the left only: x - 16.
  assert.deepEqual(placeMenu(tile(316, 100, 390), 280), { left: 8, top: 100, width: 300 });
  const large = columns(3)[1];
  const m = placeMenu(large, 280);
  assert.equal(m.width, 320);
  assert.ok(covers(large, m));
});

test('3 columns: a tile whose right edge is 600 opens left at tile.left − 328, clamped >= 8', () => {
  assert.equal(placeMenu(tile(376, 100, 224, 192), 280).left, 48);
  assert.equal(placeMenu(tile(16, 100, 224, 192), 280).left, 248);
  assert.equal(placeMenu(tile(240, 100, 224, 192), 280).left, 8); // 240 − 328 clamped
});

test('the bottom stays at or above 440 so the footer attribution shows (P19)', () => {
  assert.equal(placeMenu(tile(16, 400), 280).top, 160);
  assert.equal(placeMenu(tile(16, 300), 100).top, 300);
  assert.equal(placeMenu(tile(16, 360), 100).top, 340);
  assert.equal(placeMenu(tile(16, 0), 280).top, 8);
  assert.equal(placeMenu(tile(16, -60), 100).top, 8);
});

test('left never leaves the 8px inset', () => {
  for (const x of [16, 190, 364, 538, -100, 700]) {
    const { left, width } = placeMenu(tile(x, 100), 280);
    assert.ok(left >= 8, `left ${left} for x ${x}`);
    assert.ok(left + width <= 712, `right ${left + width} for x ${x}`);
  }
});

test('window size can be passed; the footer clamp follows the window height', () => {
  assert.equal(placeMenu(tile(16, 700), 280, { w: 1000, h: 800 }).top, 480);
});

test('placeInDetails sits 16px inside the content area top-right, bottom clamped to 440', () => {
  assert.deepEqual(placeInDetails(280), { left: 720 - 16 - MENU_W, top: 84 + 16, width: MENU_W });
  assert.deepEqual(placeInDetails(380), { left: 384, top: 60, width: 320 });
});
