import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, use, stopCast, step, run } from '../public/js/sim.js';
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
