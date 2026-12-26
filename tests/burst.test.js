import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, use } from '../public/js/sim.js';

const duel = a => { const m = createMatch({ classes: [a, 'ironsworn'], prep: 0, seed: 1 });
  Object.assign(m.units[0], { x: 0, z: 0, facing: 0 }); Object.assign(m.units[1], { x: 0, z: 3 }); return m; };

test('icy veins speeds up casting', () => {
  const m = duel('rimecaller'); use(m, 0, 'icyVeins'); use(m, 0, 'rimeLance');
  assert.ok(m.units[0].cast.total < 1.3);
});
test('shadow dance allows openers out of stealth', () => {
  const m = duel('rogue');
  assert.equal(use(m, 0, 'cheapShot').reason, 'You must be stealthed');
  use(m, 0, 'shadowDance');
  assert.ok(use(m, 0, 'cheapShot').ok);
});
