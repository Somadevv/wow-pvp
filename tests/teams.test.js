import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, use, run, step, setMove, CLASSES, ABILITIES } from '../public/js/sim.js';
import { createBot, think } from '../public/js/bot.js';

const ok = (m, id, key, opts) => { const r = use(m, id, key, opts); assert.ok(r.ok, `${key}: ${r.reason}`); };
// units 0,1 are one team; 2,3 the other.
function team(classes = ['druid', 'ironsworn', 'rimecaller', 'rogue']) {
  const m = createMatch({ classes, prep: 0, seed: 4 });
  m.units.forEach((u, i) => Object.assign(u, { x: (i % 2) * 4, z: i < 2 ? 0 : 8, facing: i < 2 ? 0 : Math.PI }));
  return m;
}

test('2v2 has two teams and only ends when a whole team is down', () => {
  const m = team();
  assert.deepEqual(m.units.map(u => u.team), [0, 0, 1, 1]);
  m.units[2].hp = 1; ok(m, 0, 'moonfire', { target: 2 });
  assert.equal(m.units[2].hp, 0);
  assert.equal(m.winner, null);
  m.units[3].hp = 1; run(m, 1.6); ok(m, 0, 'moonfire', { target: 3 });
  assert.equal(m.winner, 0);
});

test('the gates keep each team in its own room until they open', () => {
  const m = createMatch({ classes: ['druid', 'ironsworn', 'rimecaller', 'rogue'], prep: 3, seed: 1 });
  setMove(m, 0, 0, 1); setMove(m, 2, 0, -1);
  run(m, 2.9);
  assert.ok(m.units[0].z <= -19 && m.units[2].z >= 19);
  run(m, 2);
  assert.ok(m.units[0].z > -19 && m.units[2].z < 19);
});

test('a heal lands on the chosen teammate', () => {
  const m = team(), ally = m.units[1];
  ally.hp = 5000;
  ok(m, 0, 'regrowth', { target: 1 });
  run(m, 2.2);
  assert.ok(ally.hp > 7000, `${ally.hp}`);
});

test('a heal with an enemy targeted goes on yourself, never the enemy', () => {
  const m = team(), [me, , foe] = m.units;
  me.hp = 5000; foe.hp = 5000; me.target = 2;
  ok(m, 0, 'rejuvenation');
  run(m, 4);
  assert.ok(me.hp > 5000);
  assert.equal(foe.hp, 5000);
});

test('area spells hit every enemy and no teammate', () => {
  const m = team(['rimecaller', 'ironsworn', 'ironsworn', 'rogue']);
  Object.assign(m.units[1], { x: 0, z: 2 });
  ok(m, 0, 'glacialRing');
  assert.deepEqual(m.units.map(u => u.auras.some(a => a.kind === 'root')), [false, false, true, true]);
});

test('cat, bear and travel forms change what the druid can do', () => {
  const m = team(), [d] = m.units;
  Object.assign(m.units[2], { x: 0, z: 3 });
  assert.equal(use(m, 0, 'claw').reason, 'Requires Cat Form');
  ok(m, 0, 'catForm'); assert.equal(d.form, 'cat'); assert.equal(d.resType, 'energy');
  run(m, 1.6); ok(m, 0, 'claw', { target: 2 }); assert.equal(d.combo, 1);
  run(m, 1.6); ok(m, 0, 'bearForm'); assert.equal(d.resType, 'rage');
  run(m, 1.6); ok(m, 0, 'travelForm'); assert.equal(d.form, 'travel'); assert.equal(d.resType, 'mana');
  const z = d.z; setMove(m, 0, 0, -1); run(m, 1);
  assert.ok(z - d.z > 10, 'travel form is fast');
  setMove(m, 0, 0, 0);
  run(m, 0.6); ok(m, 0, 'rejuvenation'); assert.equal(d.form, null, 'casting leaves the form');
});

test('shapeshifting breaks roots and cannot be polymorphed', () => {
  const m = team(), [d] = m.units;
  d.auras.push({ key: 'r', name: 'r', kind: 'root', left: 8, duration: 8 });
  ok(m, 0, 'catForm');
  assert.ok(!d.auras.some(a => a.kind === 'root'));
  ok(m, 2, 'mooncalf', { target: 0 }); run(m, 1.7);
  assert.ok(!d.auras.some(a => a.key === 'mooncalf'));
});

test('cyclone stops the target acting and protects them', () => {
  const m = team(), foe = m.units[2];
  ok(m, 0, 'cyclone', { target: 2 }); run(m, 1.7);
  assert.equal(use(m, 2, 'cinderSnap').ok, false);
  const hp = foe.hp; m.units[1].res = 100; ok(m, 1, 'cycloneCleave'); assert.equal(foe.hp, hp);
});

test('the druid kit is complete', () => {
  for (const k of CLASSES.druid.bar) assert.ok(ABILITIES[k], k);
  for (const k of ['rejuvenation', 'lifebloom', 'regrowth', 'swiftmend', 'cyclone', 'bearForm', 'catForm', 'travelForm']) assert.ok(CLASSES.druid.bar.includes(k), k);
});

test('2v2 bot matches finish, and the druid bot heals', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const m = createMatch({ classes: ['druid', 'ironsworn', 'druid', seed % 2 ? 'rogue' : 'rimecaller'], prep: 0, seed });
    const bots = m.units.map(u => createBot(u.id, 'normal', seed * 10 + u.id));
    let heals = 0;
    for (let i = 0; i < 60 * 300 && m.winner === null; i++) {
      for (const b of bots) think(m, b, 1 / 60);
      step(m, 1 / 60);
      heals += m.events.filter(e => e.type === 'heal').length; m.events.length = 0;
    }
    assert.notEqual(m.winner, null, `seed ${seed}`);
    assert.ok(heals > 3, `heals ${heals}`);
  }
});
