import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, step, CLASSES } from '../public/js/sim.js';
import { createBot, think } from '../public/js/bot.js';
import { bindPress } from '../public/js/binds.js';
import { travel } from '../public/js/travel.js';

test('S can be given to Blink', () => {
  const r = bindPress(['1', 'r'], 1, 's');
  assert.deepEqual(r.keys, ['1', 's']);
});

test('bots never run backwards', () => {
  for (const cls of Object.keys(CLASSES)) {
    const m = createMatch({ classes: ['ironsworn', cls], prep: 0, seed: 3 });
    const bots = [createBot(0, 'normal', 3), createBot(1, 'normal', 9)];
    let moving = 0, backwards = 0;
    for (let i = 0; i < 120 * 40 && m.winner === null; i++) {
      for (const b of bots) think(m, b, 1 / 120);
      const u = m.units[1];
      if (u.move && !u.auras.some(a => ['stun', 'incap', 'fear', 'root'].includes(a.kind))) {
        moving++;
        if (u.move.x * Math.sin(u.facing) + u.move.z * Math.cos(u.facing) < -0.4) backwards++;
      }
      step(m, 1 / 120);
    }
    assert.ok(moving > 100, `${cls} moved`);
    assert.ok(backwards <= moving * 0.005, `${cls}: ${backwards} of ${moving} ticks`);
  }
});

test('a hit is shown when its projectile arrives, others at once', () => {
  assert.equal(travel('Frostbolt', 22.5), 0.5);
  assert.equal(travel('Frostbolt', 9), 0.2);
  assert.equal(travel('Mortal Strike', 4), 0);
});
