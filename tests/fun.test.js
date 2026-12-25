import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, use, run, ABILITIES } from '../public/js/sim.js';
import { hint } from '../public/js/hint.js';

const duel = (a, gap) => {
  const m = createMatch({ classes: [a, 'rimecaller'], prep: 0, seed: 1 });
  Object.assign(m.units[0], { x: 0, z: 0, facing: 0 });
  Object.assign(m.units[1], { x: 0, z: gap, facing: Math.PI });
  return m;
};
const proc = key => ({ key, name: key, kind: 'buff', left: 6, duration: 6 });

test('frostbolt is quick to cast and hits hard', () => {
  assert.ok(ABILITIES.rimeLance.cast <= 1.8);
  const m = duel('rimecaller', 20), [, b] = m.units;
  use(m, 0, 'rimeLance'); run(m, 2.3);
  assert.ok(b.maxHp - b.hp >= 2200, `${b.maxHp - b.hp}`);
});

test('a shatter proc makes Ice Lance hit like a frozen target, once, and lights the button', () => {
  const m = duel('rimecaller', 20), [a, b] = m.units;
  a.auras.push(proc('shatterReady'));
  assert.equal(hint(m, 0).key, 'shard');
  use(m, 0, 'shard');
  assert.ok(b.maxHp - b.hp >= 2000);
  assert.ok(!a.auras.some(q => q.key === 'shatterReady'));
});

test('frostbolts sometimes grant the shatter proc', () => {
  let procs = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const m = duel('rimecaller', 20); m.seed = seed * 977;
    use(m, 0, 'rimeLance'); run(m, 2.3);
    if (m.units[0].auras.some(q => q.key === 'shatterReady')) procs++;
  }
  assert.ok(procs > 5 && procs < 30, `${procs}`);
});

test('a sudden death proc lets the warrior execute at full health', () => {
  const m = duel('ironsworn', 3), [a, b] = m.units;
  a.res = 100;
  assert.equal(use(m, 0, 'headsman').reason, 'Target has too much health');
  a.auras.push(proc('suddenDeath'));
  assert.equal(hint(m, 0).key, 'headsman');
  assert.ok(use(m, 0, 'headsman').ok);
  assert.ok(b.hp < b.maxHp);
});
