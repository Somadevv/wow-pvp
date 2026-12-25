import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, use, run, CLASSES, ABILITIES } from '../public/js/sim.js';
import { ICONS } from '../public/js/icons.js';
import { hint } from '../public/js/hint.js';

const names = cls => CLASSES[cls].bar.map(k => ABILITIES[k].name);

test('each class has a short bar with familiar names', () => {
  assert.deepEqual(names('rimecaller'), ['Frostbolt', 'Ice Lance', 'Fire Blast', 'Frost Nova', 'Cone of Cold', 'Polymorph', 'Counterspell', 'Blink', 'Ice Barrier', 'Ice Block', 'Trinket']);
  assert.deepEqual(names('ironsworn'), ['Mortal Strike', 'Whirlwind', 'Execute', 'Charge', 'Intercept', 'Hamstring', 'Pummel', 'Intimidating Shout', 'Spell Reflection', 'Berserker Rage', 'Trinket']);
});

test('every spell has its own picture', () => {
  const keys = [...CLASSES.rimecaller.bar, ...CLASSES.ironsworn.bar];
  for (const k of keys) assert.ok(ICONS[k], k);
});

function duel() {
  const m = createMatch({ classes: ['rimecaller', 'ironsworn'], prep: 0, seed: 1 });
  Object.assign(m.units[0], { x: 0, z: 0, facing: 0 });
  Object.assign(m.units[1], { x: 0, z: 6 });
  return m;
}

test('the prompt names the spell to press', () => {
  const m = duel();
  use(m, 0, 'glacialRing');
  assert.equal(hint(m, 0).key, 'shard');
  const s = duel();
  s.units[0].auras.push({ key: 'x', kind: 'stun', left: 3, duration: 3, name: 'Stunned' });
  s.units[0].hp = 3000;
  assert.equal(hint(s, 0).key, 'flicker');
  s.units[0].cooldowns.flicker = 10;
  assert.equal(hint(s, 0).key, 'trinket');
});

test('the prompt says to interrupt an enemy cast', () => {
  const m = createMatch({ classes: ['rimecaller', 'rimecaller'], prep: 0, seed: 1 });
  Object.assign(m.units[0], { x: 0, z: 0, facing: 0 });
  Object.assign(m.units[1], { x: 0, z: 20, facing: Math.PI });
  use(m, 1, 'rimeLance');
  run(m, 0.3);
  assert.equal(hint(m, 0).key, 'spellbreak');
});
