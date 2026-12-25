import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, use, stopCast, step, lineOfSight } from '../public/js/sim.js';
import { createBot, think } from '../public/js/bot.js';

function setup(seed, gap = 4) {
  const m = createMatch({ classes: ['rimecaller', 'ironsworn'], prep: 0, seed });
  Object.assign(m.units[0], { x: 0, z: 0, facing: 0 });
  Object.assign(m.units[1], { x: 0, z: gap, facing: Math.PI, res: 60 });
  return { m, bot: createBot(1, 'normal', seed) };
}
function play(m, bot, seconds) {
  for (let t = 0; t < seconds; t += 1 / 60) { think(m, bot, 1 / 60); step(m, 1 / 60); }
}

test('the bot interrupts after a human delay, never instantly', () => {
  const delays = [];
  for (let seed = 1; seed <= 30; seed++) {
    const { m, bot } = setup(seed);
    use(m, 0, 'rimeLance');
    play(m, bot, 2.5);
    const kick = m.events.find(e => e.type === 'interrupt');
    if (kick) delays.push(kick.t);
  }
  assert.ok(delays.length >= 18, `kicks often: ${delays.length}/30`);
  assert.ok(Math.min(...delays) > 0.25, `fastest ${Math.min(...delays)}`);
  assert.ok(Math.max(...delays) - Math.min(...delays) > 0.5, 'timing varies');
});

test('the bot can be faked: stopping just before its kick wastes it', () => {
  let wasted = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const { m, bot } = setup(seed);
    use(m, 0, 'rimeLance');
    play(m, bot, 0.1);
    while (m.units[0].cast && (bot.kickAt === null || m.time < bot.kickAt - 0.08)) play(m, bot, 1 / 60);
    stopCast(m, 0);
    play(m, bot, 0.3);
    if (m.units[1].cooldowns.gagStrike > 0) wasted++;
  }
  assert.ok(wasted >= 15, `wasted ${wasted}/30`);
});

test('the bot does not use its interrupt on a cast it saw stop long ago', () => {
  const { m, bot } = setup(3);
  use(m, 0, 'rimeLance');
  play(m, bot, 0.05);
  stopCast(m, 0);
  play(m, bot, 2);
  assert.ok(!(m.units[1].cooldowns.gagStrike > 0));
});

test('a full bot match reaches a winner', () => {
  const m = createMatch({ classes: ['rimecaller', 'ironsworn'], prep: 0, seed: 5 });
  const bots = [createBot(0, 'normal', 11), createBot(1, 'normal', 12)];
  for (let i = 0; i < 60 * 240 && m.winner === null; i++) {
    for (const b of bots) think(m, b, 1 / 60);
    step(m, 1 / 60);
  }
  assert.notEqual(m.winner, null);
});

// ---------- moving and looking like a person ----------
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

// Run a bot against an unkillable target and record every tick.
function watch(cls, { foe = 'rimecaller', gap = 3, seconds = 20, seed = 4, level = 'normal', hp = 1, prep = 0 } = {}) {
  const m = createMatch({ classes: [foe, cls], prep, seed });
  const [dummy, me] = m.units;
  if (!prep) {
    Object.assign(dummy, { x: 0, z: 0, facing: 0 });
    Object.assign(me, { x: 0, z: gap, facing: Math.PI, res: me.maxRes });
  }
  const bot = createBot(1, level, seed), ticks = [], jumps = [];
  bot.jump = () => jumps.push(m.time);
  for (let i = 0; i < seconds * 60; i++) {
    dummy.hp = dummy.maxHp; me.hp = me.maxHp * hp;
    think(m, bot, 1 / 60);
    const was = { x: me.x, z: me.z, facing: me.facing };
    step(m, 1 / 60);
    const to = Math.atan2(dummy.x - was.x, dummy.z - was.z), dx = me.x - was.x, dz = me.z - was.z;
    ticks.push({ t: m.time, d: Math.hypot(me.x - dummy.x, me.z - dummy.z), moved: Math.hypot(dx, dz),
      seen: lineOfSight(me, dummy), side: -dx * Math.cos(to) + dz * Math.sin(to),
      turn: Math.abs(wrap(me.facing - was.facing)), off: Math.abs(wrap(me.facing - to)) });
  }
  return { m, bot, me, ticks, jumps };
}
function reversals(ticks) {
  let last = 0, n = 0;
  for (const k of ticks) if (Math.abs(k.side) > 0.03) { const s = Math.sign(k.side); if (last && s !== last) n++; last = s; }
  return n;
}

for (const cls of ['ironsworn', 'rogue']) {
  test(`${cls}: strafes back and forth while attacking, and stays in reach`, () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const late = watch(cls, { seed }).ticks.slice(120);
      assert.ok(reversals(late) >= 10, `seed ${seed}: ${reversals(late)} reversals`);
      assert.ok(late.filter(k => k.moved > 0.03).length > late.length * 0.7, 'keeps moving');
      assert.ok(late.filter(k => k.d < 5).length > late.length * 0.85, 'stays in melee');
    }
  });
}

test('a mage jukes side to side between casts and still gets its casts off', () => {
  const { m, ticks } = watch('rimecaller', { foe: 'ironsworn', gap: 20 });
  assert.ok(reversals(ticks) >= 5, `${reversals(ticks)} reversals`);
  const done = m.events.filter(e => e.type === 'ability' && e.key === 'rimeLance').length;
  assert.ok(done >= 3, `${done} frostbolts`);
});

test('never perfectly facing, and never turning faster than a mouse flick', () => {
  for (const cls of ['ironsworn', 'rogue', 'rimecaller']) {
    const { ticks } = watch(cls);
    assert.ok(ticks.filter(k => k.off < 0.03).length < ticks.length * 0.3, `${cls} locks on`);
    const fast = ticks.filter(k => k.turn > 16 / 60).length;
    assert.ok(fast <= 3, `${cls} snapped ${fast} times`); // Charge and Shadowstep turn it in the rules
  }
});

test('the bot jumps now and then, at uneven intervals, and hops at the gates', () => {
  const { jumps } = watch('ironsworn', { seconds: 30 });
  assert.ok(jumps.length >= 5 && jumps.length <= 40, `${jumps.length} jumps`);
  const gaps = jumps.slice(1).map((t, i) => t - jumps[i]);
  assert.ok(Math.max(...gaps) - Math.min(...gaps) > 1.5, 'uneven');
  const waiting = watch('rogue', { prep: 10, seconds: 9 });
  assert.ok(waiting.jumps.length >= 2);
  assert.ok(waiting.ticks.filter(k => k.moved > 0.03).length > 100, 'fidgets before the gates');
});

test('a hurt mage ducks behind a pillar but does not hide forever', () => {
  const { ticks } = watch('rimecaller', { foe: 'ironsworn', gap: 14, hp: 0.2, seconds: 30 });
  const unseen = ticks.filter(k => !k.seen).length / ticks.length;
  assert.ok(unseen > 0.1 && unseen < 0.8, `${unseen}`);
});

test('harder bots kick more often, and none kicks instantly', () => {
  const kicks = level => {
    let n = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const { m } = setup(seed), bot = createBot(1, level, seed);
      use(m, 0, 'rimeLance');
      play(m, bot, 2.5);
      const k = m.events.find(e => e.type === 'interrupt');
      if (k) { n++; assert.ok(k.t > 0.25, `${level} ${k.t}`); }
    }
    return n;
  };
  const easy = kicks('easy'), hard = kicks('hard');
  assert.ok(hard > easy + 8, `${easy} ${hard}`);
});
