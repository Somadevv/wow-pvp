import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, step, dist, lineOfSight, PILLARS } from '../public/js/sim.js';
import { createBot, think } from '../public/js/bot.js';

// You stand still behind a pillar; the bot has to come and find you.
for (const cls of ['ironsworn', 'rogue', 'rimecaller']) test(`a ${cls} bot comes round the pillar to find you`, () => {
  const failed = [];
  for (const p of PILLARS) for (let a = 0; a < 6.28; a += Math.PI / 8) {
    const m = createMatch({ classes: ['rimecaller', cls], prep: 0, seed: 1 }), [me, foe] = m.units;
    const spot = { x: p.x + Math.sin(a) * 3.3, z: p.z + Math.cos(a) * 3.3 };
    Object.assign(foe, { x: p.x - Math.sin(a) * 12, z: p.z - Math.cos(a) * 12 });
    Object.assign(me, spot);
    if (Math.hypot(foe.x, foe.z) > 27 || lineOfSight(me, foe)) continue;
    const bot = createBot(1, 'normal', 1);
    let found = false;
    for (let t = 0; t < 6 && !found; t += 1 / 120) {
      think(m, bot, 1 / 120); step(m, 1 / 120);
      Object.assign(me, spot, { hp: me.maxHp, auras: [] });
      found = lineOfSight(foe, me) && (cls === 'rimecaller' || dist(foe, me) < 6);
    }
    if (!found) failed.push(`${p.x},${p.z} angle ${a.toFixed(1)}`);
  }
  assert.deepEqual(failed, []);
});
