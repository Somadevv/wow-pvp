import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, use, run, CLASSES, ABILITIES } from '../public/js/sim.js';
import { ICONS } from '../public/js/icons.js';
import { hint } from '../public/js/hint.js';

const names = cls => CLASSES[cls].bar.map(k => ABILITIES[k].name);

test('each class has a short bar with familiar names', () => {
  assert.deepEqual(names('rimecaller'), ['Frostbolt', 'Ice Lance', 'Fire Blast', 'Frost Nova', 'Deep Freeze', 'Cone of Cold', 'Polymorph', 'Counterspell', 'Blink', 'Ice Barrier', 'Ice Block', 'Trinket', 'Icy Veins']);
  assert.deepEqual(names('ironsworn'), ['Mortal Strike', 'Heroic Strike', 'Whirlwind', 'Execute', 'Charge', 'Intercept', 'Hamstring', 'Pummel', 'Intimidating Shout', 'Spell Reflection', 'Berserker Rage', 'Trinket']);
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
  assert.equal(hint(m, 0).key, 'deepFreeze');
  m.units[0].cooldowns.deepFreeze = 20;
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

function sneak(gap = 3) {
  const m = createMatch({ classes: ['rogue', 'rimecaller'], prep: 0, seed: 2 });
  Object.assign(m.units[0], { x: 0, z: 0, facing: 0 });
  Object.assign(m.units[1], { x: 0, z: gap, facing: Math.PI });
  return m;
}

test('rogue prompts: open from stealth, kick casts, spend combo points', () => {
  const m = sneak();
  use(m, 0, 'stealth');
  assert.equal(hint(m, 0).key, 'cheapShot');
  const k = sneak();
  use(k, 1, 'rimeLance'); run(k, 0.3);
  assert.equal(hint(k, 0).key, 'kick');
  const f = sneak();
  Object.assign(f.units[0], { combo: 5, combat: 5 });
  assert.equal(hint(f, 0).key, 'eviscerate');
});

test('prompts never give away a stealthed enemy', () => {
  const m = createMatch({ classes: ['rimecaller', 'rogue'], prep: 0, seed: 2 });
  use(m, 1, 'stealth');
  const h = hint(m, 0);
  assert.equal(h.key, null);
  assert.match(h.text, /stealth/i);
});

test('every ability, class and aura kind has original art that loads', async () => {
  const { ABILITIES } = await import('../public/js/sim.js');
  const all = [...Object.keys(ABILITIES), 'stun', 'incap', 'fear', 'root', 'slow', 'dot', 'lock', 'buff', 'debuff'];
  for (const k of all) assert.match(ICONS[k] ?? '', /^<img [^>]*src="data:image\/svg\+xml,/, k);
  assert.equal(new Set(all.map(k => ICONS[k])).size, all.length, 'two pictures are identical');
  const { PORTRAITS } = await import('../public/js/art.js');
  for (const cls of Object.keys(CLASSES)) assert.ok(PORTRAITS[cls], cls);
});

test('match stats count damage, healing and landed or wasted interrupts', async () => {
  const { createStats, track, wasted, clock } = await import('../public/js/stats.js');
  const s = createStats();
  track(s, { type: 'damage', src: 0, tgt: 1, amount: 900, absorbed: 100, name: 'Frostbolt' });
  track(s, { type: 'heal', tgt: 1, amount: 50 });
  track(s, { type: 'ability', src: 0, key: 'spellbreak' });
  track(s, { type: 'interrupt', src: 0, tgt: 1 });
  track(s, { type: 'ability', src: 0, key: 'spellbreak' });
  assert.deepEqual([s[0].damage, s[1].absorbed, s[1].healing, s[0].landed, wasted(s[0])], [900, 100, 50, 1, 1]);
  assert.equal(clock(75.4), '1:15');
});
