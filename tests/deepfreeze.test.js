import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, use, CLASSES, ABILITIES } from '../public/js/sim.js';
import { createCamera, zoom } from '../public/js/controls.js';
import { hint } from '../public/js/hint.js';

function duel() {
  const m = createMatch({ classes: ['rimecaller', 'ironsworn'], prep: 0, seed: 1 });
  Object.assign(m.units[0], { x: 0, z: 0, facing: 0 });
  Object.assign(m.units[1], { x: 0, z: 18 });
  return m;
}
const root = { key: 'glacialRing', name: 'Frozen', kind: 'root', school: 'frost', left: 8, duration: 8 };

test('deep freeze stuns a frozen enemy for 5 sec', () => {
  assert.ok(CLASSES.rimecaller.bar.includes('deepFreeze'));
  assert.equal(ABILITIES.deepFreeze.name, 'Deep Freeze');
  const m = duel(), [a, b] = m.units;
  assert.equal(use(m, 0, 'deepFreeze').reason, 'Target is not frozen');
  b.auras.push({ ...root });
  assert.equal(hint(m, 0).key, 'deepFreeze');
  assert.ok(use(m, 0, 'deepFreeze').ok);
  assert.equal(b.auras.find(q => q.key === 'deepFreeze').left, 5);
  assert.ok(b.hp < b.maxHp);
  assert.equal(a.cooldowns.deepFreeze, 30);
});

test('a shatter proc also allows it', () => {
  const m = duel();
  m.units[0].auras.push({ key: 'shatterReady', kind: 'buff', left: 6, duration: 6 });
  assert.ok(use(m, 0, 'deepFreeze').ok);
});

test('the camera zooms well out', () => {
  const cam = createCamera(0, 'follow');
  assert.ok(cam.distGoal >= 23);
  zoom(cam, 100); assert.ok(cam.distGoal >= 40);
  zoom(cam, -100); assert.ok(cam.distGoal <= 8);
});
