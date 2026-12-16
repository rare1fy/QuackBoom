// Keep the GM distribution separate and catch debug code left behind by either bundler.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const target = process.argv[2];
const file = {
  web: 'dist/index.html',
  gm: 'dist-gm/index.html',
  wx: 'dist-wx/game.bundle.js',
}[target];
assert(file, 'Expected web, gm or wx');
const bundle = readFileSync(file, 'utf8').replace(/\\u([a-f\d]{4})/gi,
  (_, hex) => String.fromCharCode(parseInt(hex, 16)));

for (const marker of ['__dhready', '__worm', '打开调参', '电脑代打观战']) {
  assert.equal(bundle.includes(marker), target === 'gm', file + ' unexpected GM state for ' + marker);
}
if (target !== 'gm') {
  for (const marker of ['__dh', '__PXUI_', '/__pxui/', 'get("stage")', 'has("bot")',
    'has("play")', 'get("seed")', 'get("ws")', 'get("quality")', 'has("tune")', 'worm.px']) {
    assert(!bundle.includes(marker), file + ' contains ' + marker);
  }
}
for (const marker of ['get("room")', 'has("online")']) {
  assert(bundle.includes(marker), file + ' missing invitation handling ' + marker);
}
console.log('[check-build] ' + file + (target === 'gm' ? ' GM' : ' player'));
