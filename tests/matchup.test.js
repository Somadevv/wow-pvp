import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLASSES } from '../public/js/sim.js';
import { rollTeams } from '../public/js/matchup.js';
import { rng } from '../public/js/names.js';

const healers = list => list.filter(c => CLASSES[c].healer).length;

test('random matchups draw from every class, at most one healer a side', () => {
  const r = rng(7), seen = new Set();
  for (let i = 0; i < 500; i++) {
    const size = 1 + i % 2, me = Object.keys(CLASSES)[i % 4];
    const all = rollTeams(size, me, r);
    assert.equal(all.length, size * 2);
    assert.equal(all[0], me);
    all.forEach(c => { assert.ok(CLASSES[c]); seen.add(c); });
    assert.ok(healers(all.slice(0, size)) <= 1 && healers(all.slice(size)) <= 1, String(all));
    if (size === 1 && CLASSES[me].healer) assert.equal(healers(all.slice(1)), 0, 'no healer mirror duel');
  }
  assert.deepEqual([...seen].sort(), Object.keys(CLASSES).sort());
});

test('chosen classes are kept as chosen', () => {
  assert.deepEqual(rollTeams(2, 'rogue', Math.random, { mate: 'druid', foe: 'druid', foe2: 'druid' }), ['rogue', 'druid', 'druid', 'druid']);
});
