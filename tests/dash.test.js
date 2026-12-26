import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, use, run, dashMove, setMove, RUN_SPEED } from '../public/js/sim.js';

function duel() {
  const m = createMatch({ classes: ['rimecaller', 'rimecaller'], prep: 0, seed: 1 });
  Object.assign(m.units[0], { x: 0, z: 0, facing: 0 });
  Object.assign(m.units[1], { x: 0, z: 18, facing: Math.PI });
  return m;
}

test('a dash is a short burst of about 8 yards', () => {
  const m = duel(), [a] = m.units;
  assert.ok(dashMove(m, 0, 1, 0));
  run(m, 0.3);
  assert.ok(a.x > 7.5 && a.x < 9.5, `${a.x}`);
});

test('two charges that come back one at a time', () => {
  const m = duel(), [a] = m.units;
  assert.ok(dashMove(m, 0, 1, 0)); run(m, 0.35);
  assert.ok(dashMove(m, 0, -1, 0)); run(m, 0.35);
  assert.equal(dashMove(m, 0, 1, 0), false);
  run(m, 1.1);
  assert.equal(a.charges, 1);
});

test('an early second press is buffered', () => {
  const m = duel(), [a] = m.units;
  dashMove(m, 0, 1, 0); run(m, 0.22);
  dashMove(m, 0, 1, 0); run(m, 0.45);
  assert.ok(a.x > 15, `${a.x}`);
});

test('standing still dashes the last way you ran', () => {
  const m = duel(), [a] = m.units;
  setMove(m, 0, -1, 0); run(m, 0.1); setMove(m, 0, 0, 0);
  const x = a.x;
  dashMove(m, 0, 0, 0); run(m, 0.3);
  assert.ok(a.x < x - 7);
});

test('you run faster just after a dash', () => {
  const m = duel(), [a] = m.units;
  dashMove(m, 0, 1, 0); run(m, 0.3);
  const x = a.x; setMove(m, 0, 1, 0); run(m, 0.5);
  assert.ok(a.x - x > RUN_SPEED * 0.5 * 1.2);
});

test('dashing through a hit dodges it, refunds the charge and empowers you', () => {
  const m = duel(), [a] = m.units;
  use(m, 1, 'cinderSnap', { dry: true });
  dashMove(m, 0, 1, 0);
  assert.equal(a.charges, 1);
  use(m, 1, 'cinderSnap');
  assert.equal(a.hp, a.maxHp);
  assert.equal(a.charges, 2);
  assert.ok(a.surge > 0);
  assert.ok(m.events.some(e => e.type === 'perfectDodge' && e.src === 0));
});

test('you cannot dash while stunned or rooted', () => {
  const m = duel(), [a] = m.units;
  a.auras.push({ key: 'r', name: 'r', kind: 'root', left: 3, duration: 3 });
  assert.equal(dashMove(m, 0, 1, 0), false);
});
