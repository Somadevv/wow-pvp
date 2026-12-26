import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, use, run, step, ABILITIES, CLASSES } from '../public/js/sim.js';
import { createBot, think } from '../public/js/bot.js';
import { CC, otherEnemy, otherPress, setFocus } from '../public/js/targets.js';
import { defaultKeys, barRows, pageOf, resolveKey, shiftClash } from '../public/js/controls.js';
import { bindPress } from '../public/js/binds.js';

const rogue = (gap = 3, extra = {}) => {
  const m = createMatch({ classes: ['rogue', 'rimecaller'], prep: 0, seed: 2, ...extra });
  const [me, foe] = m.units;
  Object.assign(me, { x: 0, z: 0, facing: 0 });
  Object.assign(foe, { x: 0, z: gap, facing: Math.PI });
  return m;
};
const three = cls => {
  const m = createMatch({ classes: [cls, 'ironsworn', 'druid', 'rimecaller'], prep: 0, seed: 3 });
  const [me, mate, a, b] = m.units;
  Object.assign(me, { x: 0, z: 0, facing: 0, assist: true, res: me.maxRes });
  Object.assign(mate, { x: 8, z: -8 });
  Object.assign(a, { x: 0, z: 4 });
  Object.assign(b, { x: 2, z: -4 });
  me.target = 2;
  return m;
};

test('Backstab: from behind, heavy for its energy, one combo point, spammable', () => {
  const b = ABILITIES.backstab, s = ABILITIES.sinisterStrike;
  assert.ok(CLASSES.rogue.bar.includes('backstab'));
  assert.ok(!b.cd && b.needBehind && b.cost <= s.cost);
  const m = rogue(), [me, foe] = m.units;
  foe.facing = 0;   // their back to us
  const hp = foe.hp;
  assert.ok(use(m, 0, 'backstab').ok);
  assert.equal(me.combo, 1);
  const stab = hp - foe.hp;
  const n = rogue(); run(n, 0); n.units[1].facing = 0;
  use(n, 0, 'sinisterStrike');
  assert.ok(stab > (n.units[1].maxHp - n.units[1].hp) * 1.3, `${stab}`);
  const f = rogue();
  assert.equal(use(f, 0, 'backstab').reason, 'You must be behind the target');
});

test('the player gets some leeway behind, a bot does not; a stunned target is open', () => {
  const side = assist => { const m = rogue(), [me, foe] = m.units; me.assist = assist; foe.facing = Math.PI / 2 + 0.25; return use(m, 0, 'backstab', { dry: true }).ok; };
  assert.equal(side(true), true);
  assert.equal(side(false), false);
  const m = rogue(), [me, foe] = m.units;
  me.assist = true;
  assert.equal(use(m, 0, 'backstab', { dry: true }).ok, false, 'head on');
  foe.auras.push({ key: 'x', kind: 'stun', left: 3, duration: 3 });
  assert.equal(use(m, 0, 'backstab', { dry: true }).ok, true);
});

test('the player’s energy comes back faster than a bot’s', () => {
  const after = assist => { const m = rogue(20), [me] = m.units; me.assist = assist; me.res = 0; run(m, 2); return me.res; };
  assert.ok(after(true) > after(false) + 4);
});

test('the rogue bot uses Backstab', () => {
  let n = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const m = createMatch({ classes: ['ironsworn', 'rogue'], prep: 0, seed });
    const bots = m.units.map(u => createBot(u.id, 'normal', seed * 5 + u.id));
    for (let i = 0; i < 60 * 60 && m.winner === null; i++) {
      for (const b of bots) think(m, b, 1 / 60);
      step(m, 1 / 60);
      n += m.events.filter(e => e.type === 'ability' && e.key === 'backstab').length; m.events.length = 0;
    }
  }
  assert.ok(n > 3, `${n}`);
});

test('stealth puts the openers on the main keys, and leaving it puts them back', () => {
  const m = rogue(20), [me] = m.units;
  assert.equal(pageOf(me), 'normal');
  use(m, 0, 'stealth');
  assert.equal(pageOf(me), 'stealth');
  me.auras = [{ key: 'shadowDance', kind: 'buff', left: 5, duration: 6 }];
  assert.equal(pageOf(me), 'stealth');
  const at = (page, key) => { const r = resolveKey(defaultKeys('rogue', page), CLASSES.rogue.bar, key, false); return r && CLASSES.rogue.bar[r.slot]; };
  assert.deepEqual(['1', '2', '3', '4'].map(k => at('stealth', k)), ['cheapShot', 'ambush', 'garrote', 'sap']);
  assert.deepEqual(['1', '2', '3', 't'].map(k => at('normal', k)), ['sinisterStrike', 'eviscerate', 'kidneyShot', 'backstab']);
  assert.deepEqual([...new Set([...barRows('rogue', 'normal').flat(), ...barRows('rogue', 'stealth').flat()])].sort(), [...CLASSES.rogue.bar].sort());
});

test('no default binding sits on a Shift+CC key, on any class or page', () => {
  for (const cls of Object.keys(CLASSES)) for (const page of ['normal', 'stealth']) {
    const keys = defaultKeys(cls, page), bar = CLASSES[cls].bar;
    assert.equal(shiftClash(keys, bar), null, `${cls} ${page}`);
    const used = keys.filter(Boolean);
    assert.equal(new Set(used).size, used.length, `${cls} ${page} duplicates`);
    for (const k of CC) if (keys[bar.indexOf(k)]) assert.doesNotMatch(keys[bar.indexOf(k)], /shift/, `${cls} ${k} has no Shift version`);
  }
});

test('Shift with a CC key means the other enemy, even after rebinding', () => {
  const bar = CLASSES.rimecaller.bar;
  let keys = defaultKeys('rimecaller');
  const sheep = bar.indexOf('mooncalf');
  assert.deepEqual(resolveKey(keys, bar, 'q', true), { slot: sheep, other: true });
  keys = bindPress(keys, sheep, 'g', bar).keys;
  assert.deepEqual(resolveKey(keys, bar, 'g', true), { slot: sheep, other: true });
  assert.deepEqual(resolveKey(keys, bar, 'g', false), { slot: sheep, other: false });
  assert.deepEqual(resolveKey(keys, bar, '1', true), { slot: 0, other: false }, 'not a CC: Shift changes nothing');
});

test('binding over a Shift+CC key is refused with a message', () => {
  const bar = CLASSES.rimecaller.bar, keys = defaultKeys('rimecaller');
  assert.match(bindPress(keys, 0, 'shift+q', bar).error, /Polymorph/);
  // and moving a CC onto a key whose Shift version is taken
  const moved = bindPress(keys, 0, 'shift+5', bar).keys;
  assert.match(bindPress(moved, bar.indexOf('mooncalf'), '5', bar).error, /⇧/);
});

test('the other enemy is the focus if it is not the target', () => {
  const m = three('rimecaller'), me = m.units[0];
  assert.equal(otherEnemy(m, me).id, 3);
  setFocus(me, 3);
  assert.equal(otherEnemy(m, me).id, 3);
  me.target = 3;
  assert.equal(otherEnemy(m, me).id, 2);
});

test('Shift+CC lands on the other enemy, turns to them and keeps the target', () => {
  const m = three('rimecaller'), me = m.units[0];
  assert.ok(otherPress(m, me, 'mooncalf').ok);
  run(m, 1.6);
  assert.ok(m.units[3].auras.some(a => a.key === 'mooncalf'));
  assert.ok(!m.units[2].auras.some(a => a.key === 'mooncalf'));
  assert.equal(me.target, 2);
  assert.ok(Math.cos(me.facing) < 0, 'facing them');
});

test('with only one enemy it says so', () => {
  const m = createMatch({ classes: ['rimecaller', 'rogue'], prep: 0, seed: 1 });
  assert.match(otherPress(m, m.units[0], 'mooncalf').reason, /no other enemy/i);
});
