/**
 * Verification suite for Okey/101 Istaka sorting, mobile non-overlapping HUD/realism, and WebXR Mixed Reality support.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  arrangeHandTilesOnIstaka,
  sortHandTilesByNumber,
  ISTAKA_SLOTS_PER_TIER,
} from './src/engine/okey/tiles.js';
import { OkeyGameEngine } from './src/engine/okey/okeyEngine.js';
import { Okey101GameEngine } from './src/engine/okey/okey101Engine.js';

const ROOT = path.resolve('.');

function assertValidUniqueSlots(hand, label) {
  const seen = new Set();
  for (const t of hand) {
    assert(t._istakaTier === 0 || t._istakaTier === 1, `${label}: invalid tier ${t._istakaTier}`);
    assert(
      Number.isInteger(t._istakaSlot) && t._istakaSlot >= 0 && t._istakaSlot < ISTAKA_SLOTS_PER_TIER,
      `${label}: invalid slot ${t._istakaSlot}`
    );
    const key = `${t._istakaTier}_${t._istakaSlot}`;
    assert(!seen.has(key), `${label}: duplicate slot ${key}`);
    seen.add(key);
  }
}

console.log('1. Verifying Klasik Okey auto-sort on initial deal & 1-13 sort...');
const okey = new OkeyGameEngine('KLASIK', 20);
okey.initPlayers([
  { name: 'Siz', isBot: false },
  { name: 'Bot 1', isBot: true },
  { name: 'Bot 2', isBot: true },
  { name: 'Bot 3', isBot: true },
]);
okey.startNewMatch();
const okeyHand = okey.players[0].hand;
assert.equal(okeyHand.length, 15, 'Starter should have 15 tiles in Klasik Okey');
assertValidUniqueSlots(okeyHand, 'Klasik Okey deal');

sortHandTilesByNumber(okeyHand);
assert.equal(okeyHand.length, 15, '1-13 sort must preserve all 15 tiles');
assertValidUniqueSlots(okeyHand, 'Klasik Okey 1-13 sort');

console.log('2. Verifying 101 Okey auto-sort on initial deal (22 tiles)...');
const o101 = new Okey101GameEngine(3);
o101.initPlayers([
  { name: 'Siz', isBot: false },
  { name: 'Bot 1', isBot: true },
  { name: 'Bot 2', isBot: true },
  { name: 'Bot 3', isBot: true },
]);
o101.startNewMatch();
const o101Hand = o101.players[0].hand;
assert.equal(o101Hand.length, 22, 'Starter should have 22 tiles in 101 Okey');
assertValidUniqueSlots(o101Hand, '101 Okey deal');

arrangeHandTilesOnIstaka(o101Hand, true);
assertValidUniqueSlots(o101Hand, '101 Okey re-sort');

console.log('3. Verifying Mobile HUD non-overlap CSS & realistic components...');
const css = fs.readFileSync(path.join(ROOT, 'src/style.css'), 'utf8');
assert(!css.includes('bottom: 90px;'), 'ai-coach-panel must not be positioned at bottom: 90px on mobile');
assert(!css.includes('bottom: max(58px'), 'log-box.mobile-open must not cover bottom istaka');
assert(css.includes('.m-tile-dimple'), 'Realistic Okey tile dimple class missing');
assert(css.includes('.mobile-info-strip'), 'Mobile non-blocking info strip class missing');

const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
assert(html.includes('id="mobile-info-strip"'), 'mobile-info-strip missing in index.html');
assert(html.includes('id="btn-enter-mr"'), 'Mixed Reality button missing in index.html');
assert(html.includes('id="btn-sort-number"'), '1-13 sort button missing in index.html');
assert(html.includes('id="btn-collapse-ai"'), 'AI collapse button missing in index.html');

const mainJs = fs.readFileSync(path.join(ROOT, 'src/main.js'), 'utf8');
assert(/canAutoSort\(\)\s*\{\s*return true;\s*\}/.test(mainJs), 'canAutoSort() must return true for all players');
assert(mainJs.includes('else if (this.currentUser)'), 'updateVIPState must check this.currentUser instead of canSort');
assert(!/this\.currentUser\.[a-zA-Z]+\b(?!\s*=[^=])/.test(mainJs), 'All this.currentUser property reads in src/main.js must use safe optional chaining ?.');
assert(mainJs.includes('sortHandTilesByNumber'), 'sortHandTilesByNumber missing in src/main.js');
assert(mainJs.includes('if (this.isMobileHandMode())'), 'Mobile action-panel guard missing in src/main.js');

// Verify every DOM element referenced by getElementById in src/main.js exists in index.html
const domIds = [...mainJs.matchAll(/document\.getElementById\('([^']+)'\)/g)].map((m) => m[1]);
for (const id of domIds) {
  assert(html.includes(`id="${id}"`), `DOM id="${id}" referenced in src/main.js is missing in index.html`);
}

console.log('4. Verifying WebXR Mixed Reality (Passthrough) & 3D scene structure...');
const sceneJs = fs.readFileSync(path.join(ROOT, 'src/vr/scene.js'), 'utf8');
assert(sceneJs.includes('alpha: true'), 'WebGLRenderer must have alpha: true for Mixed Reality');
assert(sceneJs.includes('immersive-ar'), 'WebXR immersive-ar support missing');
assert(sceneJs.includes('setMixedRealityMode'), 'setMixedRealityMode missing in scene.js');
assert(sceneJs.includes('roomEnvironmentGroup'), 'roomEnvironmentGroup missing in scene.js');
assert(sceneJs.includes('mrShadowCatcher'), 'mrShadowCatcher missing in scene.js');
assert(sceneJs.includes('adjustMRTableHeight'), 'adjustMRTableHeight missing in scene.js');

console.log('ALL MOBILE, OKEY SORT & MIXED REALITY CHECKS PASSED!');
