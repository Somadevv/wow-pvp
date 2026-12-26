import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, CLASSES } from '../public/js/sim.js';
import { castTarget, cycleEnemy, focusFoe } from '../public/js/targets.js';
import { hint } from '../public/js/hint.js';
import { defaultKeys, barRows } from '../public/js/controls.js';
import { createStats, track } from '../public/js/stats.js';

const match = () => createMatch({ classes: ['druid', 'ironsworn', 'rimecaller', 'rogue'], prep: 0, seed: 4 });

test('Tab cycles the living, visible enemies', () => {
  const m = match(), me = m.units[0];
  me.target = 2;
  assert.equal(cycleEnemy(m, me), 3);
  me.target = 1;
  assert.equal(cycleEnemy(m, me), 2);
  m.units[3].hp = 0; me.target = 2;
  assert.equal(cycleEnemy(m, me), 2);
});

test('heals go to the pointed or targeted friend, else the most hurt', () => {
  const m = match(), [me, mate] = m.units;
  me.target = 2; mate.hp = 1000;
  assert.equal(castTarget(m, me, 'rejuvenation'), 1);
  assert.equal(castTarget(m, me, 'rejuvenation', 0), 0);
  me.target = 0;
  assert.equal(castTarget(m, me, 'rejuvenation'), 0);
  assert.equal(castTarget(m, me, 'moonfire'), focusFoe(m, me).id);
});

test('a druid is prompted to heal a hurt teammate', () => {
  const m = match();
  m.units[1].hp = m.units[1].maxHp * 0.7;
  assert.equal(hint(m, 0).key, 'rejuvenation');
});

test('the druid has one key per spell, two rows, and stats cover four units', () => {
  assert.equal(defaultKeys('druid').length, CLASSES.druid.bar.length);
  assert.deepEqual(barRows('druid').flat().sort(), [...CLASSES.druid.bar].sort());
  const s = createStats(4);
  track(s, { type: 'damage', src: 3, tgt: 1, amount: 100, absorbed: 0, name: 'Kick' });
  assert.equal(s[1].taken.Kick, 100);
});
