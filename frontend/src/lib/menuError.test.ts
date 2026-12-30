import { test } from 'node:test';
import assert from 'node:assert/strict';
import { menuErrorText, type MenuCopyError } from './menuError.ts';

const NOW = new Date(2026, 0, 1, 12, 40).getTime();
const text = (kind: string, o: Partial<MenuCopyError> = {}) => menuErrorText({ provider: 'giphy', id: 'x', kind, ...o }, NOW);
const clips = { provider: 'clips' };

test('menuErrorText: the causes with a text of their own', () => {
  assert.equal(text('download_failed'), 'Download failed. Press ↵ to try again.');
  assert.equal(text('download_failed', { provider: 'klipy' }), 'Download failed. Press ↵ to try again.');
  assert.equal(text('not_media'), 'Not a GIF, nothing saved. Try another.');
  assert.equal(text('not_media', clips), 'Not an MP4, nothing saved. Try another.');
  assert.equal(text('invalid_item'), 'GIF details incomplete. Pick another.');
  assert.equal(text('not_in_recents'), 'No longer in Recents. Pick another.');
  assert.equal(text('busy'), 'Another copy is still running. Try again.');
});

test('menuErrorText: a failed lookup reads as the placeholder of the same cause', () => {
  assert.equal(text('network'), "Can't reach GIPHY. Check your connection.");
  assert.equal(text('timeout'), 'GIPHY is taking too long.');
  const at = new Date(NOW + 120_000).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  assert.equal(text('rate_limited', { retryAfterSec: 120 }), `GIPHY limit reached. Try again at ${at}.`);
  assert.equal(text('rate_limited'), 'GIPHY limit reached. Try again later.');
  assert.equal(text('not_returned'), "GIPHY didn't return this GIF. It may be gone.");
  assert.equal(text('not_returned', clips), "GIPHY didn't return this clip. It may be gone.");
  assert.equal(text('key_missing'), 'Add your GIPHY key on the GIPHY tab (⌘1).');
  assert.equal(text('key_rejected'), 'GIPHY rejected your key. Change it in Settings.');
  assert.equal(text('clips_disabled', clips), "Your GIPHY key isn't approved for Clips.");
  assert.equal(text('http', { status: 500 }), "GIPHY isn't responding (HTTP 500).");
  assert.equal(text('http', { status: 200 }), "GIPHY isn't responding.");
  assert.equal(text('http'), "GIPHY isn't responding.");
});

test("menuErrorText: too_large, not_allowed and copy_failed use the panel's texts; anything else is a failed download", () => {
  assert.equal(text('too_large'), 'Too large to download. Try another GIF.');
  assert.equal(text('too_large', clips), 'Too large to download. Try another clip.');
  assert.equal(text('not_allowed'), "This GIF can't be downloaded. Try another.");
  assert.equal(text('not_allowed', clips), "This MP4 can't be downloaded. Try another.");
  assert.equal(text('copy_failed'), "Couldn't copy to the clipboard. Try again.");
  for (const kind of ['', 'folder_unwritable', 'something_new']) assert.equal(text(kind), 'Download failed. Press ↵ to try again.');
  // Only GIPHY and Clips are looked up: the kind means nothing for the others.
  assert.equal(text('network', { provider: 'klipy' }), 'Download failed. Press ↵ to try again.');
});
