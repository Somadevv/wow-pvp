import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, use, jump, stopCast, setMove, step, run, lineOfSight, PILLARS } from '../public/js/sim.js';

function duel(a = 'rimecaller', b = 'ironsworn', gap = 20) {
  const m = createMatch({ classes: [a, b], prep: 0, seed: 1 });
  const [x, y] = m.units;
  Object.assign(x, { x: 0, z: 0, facing: 0 });
  Object.assign(y, { x: 0, z: gap, facing: Math.PI });
  return m;
}
const has = (u, key) => u.auras.some(a => a.key === key);

test('a cast deals damage only when it finishes, and slows', () => {
  const m = duel(), [a, b] = m.units;
  assert.ok(use(m, 0, 'rimeLance').ok);
  run(m, 1.4);
  assert.equal(b.hp, b.maxHp);
  run(m, 1.2);
  assert.ok(b.hp < b.maxHp);
  assert.ok(has(b, 'chilled'));
  assert.equal(a.cast, null);
});

test('moving cancels a cast', () => {
  const m = duel();
  use(m, 0, 'rimeLance');
  run(m, 0.5);
  setMove(m, 0, 1, 0);
  step(m, 1 / 60);
  assert.equal(m.units[0].cast, null);
});

test('stopping a cast frees the global cooldown', () => {
  const m = duel();
  use(m, 0, 'rimeLance');
  run(m, 0.3);
  stopCast(m, 0);
  assert.ok(use(m, 0, 'rimeLance').ok);
});

test('an interrupt stops the cast and locks that school', () => {
  const m = duel('rimecaller', 'rimecaller');
  use(m, 0, 'rimeLance');
  run(m, 0.5);
  assert.ok(use(m, 1, 'spellbreak').ok);
  assert.equal(m.units[0].cast, null);
  assert.equal(use(m, 0, 'rimeLance').reason, 'That school is locked');
  run(m, 1.1);
  assert.ok(use(m, 0, 'cinderSnap').ok, 'other schools still work');
});

test('an interrupt pressed on a fake is wasted', () => {
  const m = duel('rimecaller', 'rimecaller');
  use(m, 0, 'rimeLance');
  run(m, 0.5);
  stopCast(m, 0);
  assert.ok(use(m, 1, 'spellbreak').ok);
  assert.equal(use(m, 1, 'spellbreak').reason, 'Not ready yet');
  assert.ok(use(m, 0, 'rimeLance').ok);
});

test('crowd control diminishes: full, half, quarter, immune', () => {
  const m = duel(), [a, b] = m.units;
  const lengths = [];
  for (let i = 0; i < 4; i++) {
    a.cooldowns = {}; a.gcd = 0; b.auras = [];
    use(m, 0, 'glacialRing', { force: true });
    b.x = 0; b.z = 5;
    a.cooldowns = {}; a.gcd = 0;
    use(m, 0, 'glacialRing');
    const root = b.auras.find(q => q.kind === 'root');
    lengths.push(root ? Math.round(root.left) : 0);
    b.auras = [];
    b.z = 20;
  }
  assert.deepEqual(lengths, [8, 4, 2, 0]);
});

test('the incapacitate breaks on damage', () => {
  const m = duel(), [a, b] = m.units;
  use(m, 0, 'mooncalf');
  run(m, 1.6);
  assert.ok(has(b, 'mooncalf'));
  a.gcd = 0;
  use(m, 0, 'cinderSnap');
  assert.ok(!has(b, 'mooncalf'));
});

test('trinket breaks a stun', () => {
  const m = duel(), [a] = m.units;
  a.auras.push({ key: 'x', name: 'x', kind: 'stun', left: 5, duration: 5 });
  assert.equal(use(m, 0, 'flicker', { dry: true }).ok, true);
  assert.equal(use(m, 0, 'rimeLance').reason, "Can't do that while stunned");
  assert.ok(use(m, 0, 'trinket').ok);
  assert.ok(use(m, 0, 'rimeLance').ok);
});

test('the barrier absorbs damage first', () => {
  const m = duel('rimecaller', 'rimecaller'), [a] = m.units;
  use(m, 0, 'frostAegis');
  use(m, 1, 'cinderSnap');
  assert.equal(a.hp, a.maxHp);
});

test('pillars block line of sight', () => {
  const p = PILLARS[0];
  assert.equal(lineOfSight({ x: p.x - 8, z: p.z }, { x: p.x + 8, z: p.z }), false);
  assert.equal(lineOfSight({ x: p.x - 8, z: p.z + 8 }, { x: p.x + 8, z: p.z + 8 }), true);
});

test('you cannot walk through a pillar', () => {
  const m = duel(), [a] = m.units, p = PILLARS[0];
  a.x = p.x - 5; a.z = p.z;
  setMove(m, 0, 1, 0);
  run(m, 2);
  assert.ok(Math.hypot(a.x - p.x, a.z - p.z) >= p.r - 0.01);
});

test('spell reflect sends the spell back', () => {
  const m = duel(), [a, b] = m.units;
  b.res = 30;
  assert.ok(use(m, 1, 'mirrorGuard').ok);
  use(m, 0, 'rimeLance');
  run(m, 3);
  assert.equal(b.hp, b.maxHp);
  assert.ok(a.hp < a.maxHp);
});

test('the fighter builds rage from melee swings and needs it for strikes', () => {
  const m = duel('ironsworn', 'rimecaller', 3), [a] = m.units;
  assert.equal(use(m, 0, 'cripplingStrike').reason, 'Not enough rage');
  run(m, 4);
  assert.ok(a.res >= 25);
  assert.ok(use(m, 0, 'cripplingStrike').ok);
});

test('no actions before the gates open, and the match ends on death', () => {
  const m = createMatch({ classes: ['rimecaller', 'ironsworn'], prep: 5, seed: 1 });
  assert.equal(use(m, 0, 'rimeLance').reason, 'The gates are still closed');
  run(m, 5.1);
  m.units[1].hp = 1; m.units[1].x = m.units[0].x; m.units[1].z = m.units[0].z + 10;
  m.units[0].facing = 0;
  use(m, 0, 'cinderSnap');
  assert.equal(m.winner, 0);
});

test('jumping arcs for 0.6 sec, and not while stunned or rooted', () => {
  const m = duel(), [a] = m.units;
  assert.ok(jump(m, 0));
  assert.ok(!jump(m, 0), 'no double jump');
  run(m, 0.3);
  assert.ok(a.y > 1.2);
  run(m, 0.35);
  assert.equal(a.y, 0);
  for (const kind of ['stun', 'root', 'incap', 'fear']) {
    a.auras = [{ key: kind, kind, left: 5, duration: 5 }];
    assert.ok(!jump(m, 0), kind);
  }
});

test('an assisted player turns to face whatever hostile spell they press', () => {
  const m = duel(), [a, b] = m.units;
  a.facing = Math.PI;
  assert.equal(use(m, 0, 'cinderSnap').reason, 'You are facing the wrong way');
  a.assist = true;
  assert.ok(use(m, 0, 'cinderSnap').ok);
  assert.ok(Math.abs(a.facing) < 1e-6);
  assert.ok(b.hp < b.maxHp);
});

test('a cast pressed just before stopping is held, not refused', () => {
  const m = duel(), [a] = m.units;
  a.assist = true;
  setMove(m, 0, 1, 0);
  step(m, 1 / 60);
  assert.ok(use(m, 0, 'rimeLance').ok);
  setMove(m, 0, 0, 0);
  run(m, 0.05);
  assert.equal(a.cast?.key, 'rimeLance');
});

test('a held cast gives up, with a reason, if you keep running', () => {
  const m = duel(), [a] = m.units;
  a.assist = true;
  setMove(m, 0, 1, 0);
  step(m, 1 / 60);
  use(m, 0, 'rimeLance');
  run(m, 0.7);
  assert.equal(a.queued, null);
  assert.ok(m.events.some(e => e.type === 'fail' && e.reason === "Can't cast while moving"));
});

test('a press just before a cooldown or the energy is ready fires on time', () => {
  const m = duel(), [a, b] = m.units;
  a.cooldowns.cinderSnap = 0.3;
  assert.ok(use(m, 0, 'cinderSnap').queued);
  run(m, 0.35);
  assert.ok(b.hp < b.maxHp);
  const r = duel('rogue', 'rimecaller', 3);
  Object.assign(r.units[0], { assist: true, res: 37 });
  assert.ok(use(r, 0, 'sinisterStrike').queued);
  run(r, 0.35);
  assert.equal(r.units[0].combo, 1);
});

test('the last moment of a cast survives a step', () => {
  const m = duel(), [a, b] = m.units;
  a.assist = true;
  use(m, 0, 'rimeLance');
  run(m, 2.35);
  setMove(m, 0, 1, 0);
  run(m, 0.2);
  assert.ok(b.hp < b.maxHp);
});

test('melee reaches a little past its listed range', () => {
  const m = duel('rogue', 'rimecaller', 5.8);
  assert.ok(use(m, 0, 'sinisterStrike').ok);
});
