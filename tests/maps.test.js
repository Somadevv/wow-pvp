import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAPS, MAP_IDS, ROOM, ARENA_R, pickMap, walkable, nextPoint, lineClear } from '../public/js/maps.js';
import { createMatch, use, run, step, setMove, jump, lineOfSight, dist } from '../public/js/sim.js';
import { createBot, think } from '../public/js/bot.js';
import { createCamera, updateCamera } from '../public/js/controls.js';

const duel = (map, a = 'rimecaller', b = 'ironsworn') => createMatch({ classes: [a, b], prep: 0, seed: 3, map });
const put = (u, x, z, h = 0) => Object.assign(u, { x, z, h, y: h });
const walk = (m, id, x, z, secs) => { setMove(m, id, x, z); run(m, secs); setMove(m, id, 0, 0); };

test('three arenas with their own names, and random picks one of them', () => {
  assert.deepEqual(MAP_IDS, ['emberpit', 'cinderspan', 'cairnwheel']);
  assert.equal(new Set(MAP_IDS.map(id => MAPS[id].name)).size, 3);
  assert.equal(pickMap('cairnwheel'), 'cairnwheel');
  assert.deepEqual([0, 0.5, 0.99].map(r => pickMap('random', () => r)), MAP_IDS);
});

test('start rooms are clear of obstacles on every arena', () => {
  for (const id of MAP_IDS) for (const p of MAPS[id].pillars) assert.ok(Math.abs(p.z) + p.r < ROOM.gate || Math.abs(p.x) - p.r > ROOM.halfWidth, id);
  for (const id of MAP_IDS) for (const p of MAPS[id].pillars) assert.ok(Math.hypot(p.x, p.z) + p.r < ARENA_R, id);
});

test('a ramp walks you up onto the bridge', () => {
  const m = duel('cinderspan'), [u] = m.units;
  put(u, 23, 0);
  walk(m, 0, -1, 0, 2);
  assert.ok(u.x < 9 && u.x > 0, `${u.x}`);
  assert.equal(u.h, 4.4);
  assert.equal(u.y, 4.4);
});

test('you can pass under the bridge, but not through the side of a ramp', () => {
  const m = duel('cinderspan'), [u] = m.units;
  put(u, 4, 9);
  walk(m, 0, 0, -1, 2.4);
  assert.ok(u.z < -5 && u.h === 0, `${u.z} ${u.h}`);
  put(u, 12, 9);
  walk(m, 0, 0, -1, 2);
  assert.ok(u.z >= 3.9 && u.h === 0, `${u.z} ${u.h}`);
});

test('the kerb stops you walking off the bridge; a jump takes you over it', () => {
  const m = duel('cinderspan'), [u] = m.units;
  put(u, 0, 0, 4.4);
  walk(m, 0, 0, 1, 1);
  assert.ok(u.z <= 3.5 && u.h === 4.4, `${u.z}`);
  setMove(m, 0, 0, 1); jump(m, 0); run(m, 0.8); setMove(m, 0, 0, 0);
  assert.ok(u.z > 3.5 && u.h === 0, `${u.z} ${u.h}`);
  run(m, 0.5);
  assert.equal(u.y, 0);
});

test('the bridge deck blocks sight between above and below, not along the top', () => {
  const map = MAPS.cinderspan;
  assert.equal(lineOfSight({ x: 0, z: 0, h: 4.4 }, { x: 0, z: 2, h: 0 }, map), false);
  assert.equal(lineOfSight({ x: -6, z: 0, h: 4.4 }, { x: 6, z: 0, h: 4.4 }, map), true);
  assert.equal(lineOfSight({ x: 4, z: 14, h: 0 }, { x: 4, z: -14, h: 0 }, map), true);
  assert.equal(lineOfSight({ x: 11, z: 9, h: 0 }, { x: 11, z: -9, h: 0 }, map), false, 'the ramp is solid');
});

test('melee cannot reach up through the deck, and Charge needs a path', () => {
  const m = duel('cinderspan', 'ironsworn', 'rimecaller'), [w, t] = m.units;
  put(w, 0, 0); put(t, 0, 1, 4.4);
  w.res = 100;
  assert.notEqual(use(m, 0, 'cripplingStrike').ok, true);
  put(t, -6, 0, 4.4); put(w, -6, 12);
  assert.equal(use(m, 0, 'rush', { dry: true }).ok, false);
});

test('the Cairnwheel monolith blocks sight and stops you', () => {
  const m = duel('cairnwheel'), [u] = m.units;
  assert.equal(lineOfSight({ x: 0, z: -14 }, { x: 0, z: 14 }, m.map), false);
  put(u, 0, -14); walk(m, 0, 0, 1, 2);
  assert.ok(Math.hypot(u.x, u.z) >= 8.5);
});

test('paths lead up to the bridge and round it', () => {
  const map = MAPS.cinderspan;
  for (const [from, to] of [[{ x: 0, z: 14, h: 0 }, { x: 0, z: 0, h: 4.4 }], [{ x: 0, z: 0, h: 4.4 }, { x: 0, z: 0, h: 0 }], [{ x: 14, z: 10, h: 0 }, { x: 14, z: -10, h: 0 }], [{ x: 0, z: 0, h: 0 }, { x: -3, z: 0, h: 4.4 }]]) {
    let at = { ...from };
    for (let i = 0; i < 12 && !walkable(map, at, to); i++) {
      const next = nextPoint(map, at, to);
      assert.ok(walkable(map, at, next), `${JSON.stringify(at)} -> ${JSON.stringify(next)}`);
      at = { ...next };
    }
    assert.ok(walkable(map, at, to), JSON.stringify([from, to]));
  }
});

test('the camera pulls in for each arena’s tall stonework', () => {
  for (const id of MAP_IDS) {
    const map = MAPS[id], p = map.pillars.find(q => q.top > 6), cam = createCamera(0, 'follow');
    cam.pitch = cam.pitchGoal = 0.6;
    for (let i = 0; i < 60; i++) updateCamera(cam, { x: p.x, z: p.z + p.r + 3, y: 0, facing: 0 }, 1 / 60, map);
    assert.ok(cam.boom < cam.dist - 5, `${id} ${cam.boom}`);
  }
});

for (const map of ['cinderspan', 'cairnwheel']) test(`a melee bot reaches you anywhere on ${map}`, () => {
  const spots = map === 'cinderspan' ? [[0, 0, 4.4], [0, 0, 0], [14, -10, 0], [-7, 0, 4.4]] : [[0, -11, 0], [11, 0, 0], [-18, -6, 0]];
  for (const [x, z, h] of spots) {
    const m = duel(map, 'rimecaller', 'ironsworn'), [me, foe] = m.units;
    put(me, x, z, h); put(foe, 0, 20);
    const bot = createBot(1, 'normal', 2);
    let found = false;
    for (let t = 0; t < 14 && !found; t += 1 / 120) {
      think(m, bot, 1 / 120); step(m, 1 / 120);
      put(me, x, z, h); Object.assign(me, { hp: me.maxHp, auras: [] });
      found = dist(me, foe) < 5 && Math.abs(me.h - foe.h) < 1.5 && lineOfSight(me, foe, m.map);
    }
    assert.ok(found, `${x},${z},${h} ended ${foe.x.toFixed(1)},${foe.z.toFixed(1)},${foe.h}`);
  }
});

for (const map of MAP_IDS) for (const n of [1, 2, 3]) test(`${n}v${n} bot matches finish on ${map}`, () => {
  const all = ['rimecaller', 'ironsworn', 'druid', 'rogue', 'druid', 'ironsworn'];
  for (let seed = 1; seed <= 2; seed++) {
    const classes = [...all.slice(seed - 1, seed - 1 + n), ...all.slice(seed + 2, seed + 2 + n)];
    const m = createMatch({ classes, prep: 2, seed, map });
    const bots = m.units.map(u => createBot(u.id, 'normal', seed * 10 + u.id));
    for (let i = 0; i < 60 * 300 && m.winner === null; i++) {
      for (const b of bots) think(m, b, 1 / 60);
      step(m, 1 / 60);
      m.events.length = 0;
    }
    assert.notEqual(m.winner, null, `seed ${seed}: ${classes}`);
  }
});
