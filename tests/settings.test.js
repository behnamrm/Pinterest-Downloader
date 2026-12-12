// Run with: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../extension/lib/settings.js');

test('sanitizeFolder keeps folders inside Downloads', () => {
  assert.equal(S.sanitizeFolder('Pinterest'), 'Pinterest');
  assert.equal(S.sanitizeFolder('Videos/Pinterest'), 'Videos/Pinterest');
  assert.equal(S.sanitizeFolder('  /Videos\\Pins/ '), 'Videos/Pins');
  assert.equal(S.sanitizeFolder('../../etc'), 'etc');
  assert.equal(S.sanitizeFolder('C:\\Users\\me'), 'C/Users/me');
  assert.equal(S.sanitizeFolder('my:folder*?'), 'my folder');
  assert.equal(S.sanitizeFolder('.hidden.'), 'hidden');
  assert.equal(S.sanitizeFolder('CON'), '_CON');
  assert.equal(S.sanitizeFolder(''), '');
  assert.equal(S.sanitizeFolder(null), '');
  assert.equal(S.sanitizeFolder('a/b/c/d/e/f/g').split('/').length, 5);
});

test('normalize fills defaults and migrates v1.0 settings', () => {
  assert.deepEqual(S.normalize({}), { folder: 'Pinterest', saveAs: false, theme: 'system', hoverPopup: true, hoverPhotos: false, keepHistory: true });
  assert.equal(S.normalize({ subfolder: false }).folder, '');
  assert.equal(S.normalize({ subfolder: true }).folder, 'Pinterest');
  assert.equal(S.normalize({ subfolder: false, folder: 'X' }).folder, 'X');
  assert.equal(S.normalize({ theme: 'purple' }).theme, 'system');
  assert.ok(!('subfolder' in S.normalize({ subfolder: true })));
});

test('formatting helpers', () => {
  assert.equal(S.formatBytes(14134527), '13 MB');
  assert.equal(S.formatBytes(2.5 * 1024 * 1024), '2.5 MB');
  assert.equal(S.formatBytes(2048), '2 KB');
  assert.equal(S.formatBytes(0), '');
  assert.equal(S.formatDuration(75133), '1:15');
  const now = 1_000_000_000;
  assert.equal(S.timeAgo(now - 10_000, now), 'just now');
  assert.equal(S.timeAgo(now - 5 * 60_000, now), '5 min ago');
  assert.equal(S.timeAgo(now - 3 * 3600_000, now), '3 h ago');
  assert.equal(S.timeAgo(now - 86400_000, now), 'yesterday');
});

test('photo hover is off unless turned on', () => {
  assert.strictEqual(S.normalize({}).hoverPhotos, false);
  assert.strictEqual(S.normalize({ hoverPhotos: true }).hoverPhotos, true);
  assert.strictEqual(S.normalize({ hoverPhotos: 'yes' }).hoverPhotos, false);
});
