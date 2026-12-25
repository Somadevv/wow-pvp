import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, use, run, step, CLASSES, ABILITIES } from '../public/js/sim.js';
import { createBot, think } from '../public/js/bot.js';
import { ICONS } from '../public/js/icons.js';

function duel(gap = 3, foe = 'rimecaller') {
  const m = createMatch({ classes: ['rogue', foe], prep: 0, seed: 2 });
  Object.assign(m.units[0], { x: 0, z: 0, facing: 0 });
  Object.assign(m.units[1], { x: 0, z: gap, facing: Math.PI });
  return m;
}
const has = (u, key) => u.auras.some(a => a.key === key);
const ok = (m, id, key) => { const r = use(m, id, key); assert.ok(r.ok, `${key}: ${r.reason}`); };

test('the rogue has a full kit with pictures', () => {
  assert.equal(CLASSES.rogue.bar.length, 21);
  for (const k of CLASSES.rogue.bar) { assert.ok(ABILITIES[k], k); assert.ok(ICONS[k], k); }
});

test('stealth hides from targeting and is needed for openers', () => {
  const m = duel(20);
  assert.equal(use(m, 0, 'cheapShot').reason, 'You must be stealthed');
  ok(m, 0, 'stealth');
  assert.equal(use(m, 1, 'rimeLance').reason, 'You cannot see the target');
});

test('cheap shot stuns, breaks stealth and builds two combo points', () => {
  const m = duel(), [r, t] = m.units;
  ok(m, 0, 'stealth');
  ok(m, 0, 'cheapShot');
  assert.ok(t.auras.some(a => a.kind === 'stun'));
  assert.ok(!has(r, 'stealth'));
  assert.equal(r.combo, 2);
});

test('finishers need combo points and spend them; kidney shot scales', () => {
  const m = duel(), [r, t] = m.units;
  assert.equal(use(m, 0, 'kidneyShot').reason, 'Needs combo points');
  r.combo = 5;
  ok(m, 0, 'kidneyShot');
  assert.equal(r.combo, 0);
  assert.equal(Math.round(t.auras.find(a => a.key === 'kidneyShot').left), 6);
});

test('ambush only works from behind', () => {
  const m = duel();
  ok(m, 0, 'stealth');
  assert.equal(use(m, 0, 'ambush').reason, 'You must be behind the target');
  m.units[1].facing = 0;
  ok(m, 0, 'ambush');
});

test('vanish stealths mid fight and drops an incoming cast', () => {
  const m = duel(10), [r] = m.units;
  ok(m, 1, 'rimeLance');
  ok(m, 0, 'vanish');
  run(m, 3);
  assert.equal(r.hp, r.maxHp);
  assert.ok(has(r, 'stealth'));
});

test('cloak of shadows removes magic and ignores spells', () => {
  const m = duel(8), [r] = m.units;
  ok(m, 1, 'glacialRing');
  ok(m, 0, 'cloakOfShadows');
  run(m, 1.6);
  assert.ok(!r.auras.some(a => a.kind === 'root'));
  const hp = r.hp;
  ok(m, 1, 'cinderSnap');
  assert.equal(r.hp, hp);
});

test('shadowstep arrives behind the target', () => {
  const m = duel(20), [r, t] = m.units;
  ok(m, 0, 'shadowstep');
  run(m, 0.5);
  assert.ok(r.z > t.z, `rogue at ${r.z}, target ${t.z}`);
});

test('preparation resets the escapes', () => {
  const m = duel();
  ok(m, 0, 'sprint');
  ok(m, 0, 'preparation');
  assert.ok(!(m.units[0].cooldowns.sprint > 0));
});

test('rogue bots finish matches against every class', () => {
  for (const foe of ['rogue', 'rimecaller', 'ironsworn']) {
    const m = createMatch({ classes: ['rogue', foe], prep: 0, seed: 4 });
    const bots = [createBot(0, 'normal', 3), createBot(1, 'normal', 8)];
    for (let i = 0; i < 60 * 300 && m.winner === null; i++) { for (const b of bots) think(m, b, 1 / 60); step(m, 1 / 60); }
    assert.notEqual(m.winner, null, foe);
  }
});
