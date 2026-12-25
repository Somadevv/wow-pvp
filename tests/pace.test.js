import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, use, run, CLASSES, ABILITIES } from '../public/js/sim.js';

const duel = (a, gap = 3) => {
  const m = createMatch({ classes: [a, 'rimecaller'], prep: 0, seed: 1 });
  Object.assign(m.units[0], { x: 0, z: 0, facing: 0 });
  Object.assign(m.units[1], { x: 0, z: gap, facing: Math.PI });
  return m;
};

test('global cooldown: 1 sec for rogues, 1.5 sec for others', () => {
  for (const [cls, key, gcd] of [['rogue', 'sinisterStrike', 1], ['rimecaller', 'cinderSnap', 1.5], ['ironsworn', 'severTendon', 1.5]]) {
    const m = duel(cls);
    m.units[0].res = m.units[0].maxRes;
    assert.ok(use(m, 0, key).ok, key);
    assert.equal(m.units[0].gcd, gcd, cls);
    assert.equal(m.units[0].gcdMax, gcd, cls);
  }
});

test('no ability has a cooldown over one minute', () => {
  for (const [k, a] of Object.entries(ABILITIES)) assert.ok((a.cd ?? 0) <= 60, `${k} ${a.cd}`);
});

test('every class has an attack with no cooldown that can be spammed', () => {
  for (const [cls, key] of [['rimecaller', 'rimeLance'], ['ironsworn', 'heroicStrike'], ['rogue', 'sinisterStrike']]) {
    assert.ok(CLASSES[cls].bar.includes(key), key);
    assert.ok(!ABILITIES[key].cd, key);
  }
});

test('the warrior can keep using heroic strike', () => {
  const m = duel('ironsworn'), [a] = m.units;
  a.res = 100;
  for (let i = 0; i < 3; i++) { const r = use(m, 0, 'heroicStrike'); assert.ok(r.ok, r.reason); run(m, 1.55); }
});

test('every crowd control effect is on diminishing returns', () => {
  const src = Object.values(ABILITIES).map(a => String(a.hit)).join('\n');
  for (const spec of src.match(/\{[^{}]*kind: '(stun|incap|fear|root)'[^{}]*\}/g)) assert.match(spec, /dr: '/, spec);
});
