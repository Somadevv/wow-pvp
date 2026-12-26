// The arenas, as data plus the geometry questions everyone asks of them: where you can stand, what
// you can see, and how to walk there. Used by the rules, bots, camera and renderer. No DOM.
export const ARENA_R = 27.5;
// Each team starts in a room at its own end, shut in until the gates open.
export const ROOM = { halfWidth: 6, gate: 19, back: 26 };
export const EYE = 2;        // sight runs between points this far above each pair of feet
export const STEP = 0.8;     // the highest lip you can walk up or down
const WALL = 0.5;            // how close you can stand to the side of a ramp
const DECK = 4.4, SLAB = 0.6;

const stone = (x, z, r, top = 8.4) => ({ x, z, r, top });
const both = (list, f) => list.flatMap(s => f(s));

export const MAPS = {
  emberpit: {
    name: 'Emberpit', note: 'four pillars', floor: [0, 0, 0, 0],
    pillars: [stone(-10, -8, 2.5), stone(10, -8, 2.5), stone(-10, 9, 2.5), stone(10, 9, 2.5)],
    decks: [], ramps: [], nav: [],
  },
  cinderspan: {
    name: 'Cinderspan', note: 'bridge and low ground', floor: [0.16, 0.22, 0.3, 0.16],
    // Four piers under the bridge, and cover out on the low ground.
    pillars: [...both([-8.2, 8.2], x => [stone(x, -2.8, 0.7, DECK - SLAB), stone(x, 2.8, 0.7, DECK - SLAB)]),
      stone(0, -12, 2.2), stone(0, 12, 2.2), stone(-16, -11, 1.8), stone(16, -11, 1.8), stone(-16, 11, 1.8), stone(16, 11, 1.8)],
    decks: [{ x0: -9, x1: 9, z0: -3.5, z1: 3.5, h: DECK }],
    // `foot` is the x where the ramp meets the ground, `head` where it meets the deck.
    ramps: [{ x0: -19, x1: -9, z0: -3.5, z1: 3.5, foot: -19, head: -9, h: DECK }, { x0: 9, x1: 19, z0: -3.5, z1: 3.5, foot: 19, head: 9, h: DECK }],
    nav: both([-1, 1], x => [
      { x: x * 5, z: -6, h: 0 }, { x: x * 5, z: 6, h: 0 }, { x: x * 21.5, z: -5.5, h: 0 }, { x: x * 21.5, z: 5.5, h: 0 },
      { x: x * 20.5, z: 0, h: 0 }, { x: x * 7, z: 0, h: DECK },
    ]),
  },
  cairnwheel: {
    name: 'Cairnwheel', note: 'circle the great cairn', floor: [0.14, 0.26, 0.14, 0.15],
    pillars: [stone(0, 0, 8, 9), stone(-19, -4, 1.6), stone(19, 4, 1.6)],
    decks: [], ramps: [], nav: [],
  },
};
for (const [id, m] of Object.entries(MAPS)) m.id = id;
export const MAP_IDS = Object.keys(MAPS);
export const pickMap = (choice, r = Math.random) => MAPS[choice] ? choice : MAP_IDS[Math.floor(r() * MAP_IDS.length)];

const inside = (b, x, z) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1;
export const slope = (r, x) => r.h * Math.max(0, Math.min(1, (x - r.foot) / (r.head - r.foot)));

// The highest floor at (x, z) that someone standing at height h can get onto, or null.
export function ground(map, x, z, h = 0) {
  let best = null, solid = false;
  const take = s => { if (s <= h + STEP && (best === null || s > best)) best = s; };
  for (const r of map.ramps) if (inside(r, x, z)) { solid = true; take(slope(r, x)); }
  for (const d of map.decks) if (inside(d, x, z)) take(d.h);
  if (!solid) take(0);
  return best;
}

// Push someone out of the side of a ramp that stands above them.
function offRamps(map, u) {
  for (const r of map.ramps) {
    const cx = Math.max(r.x0, Math.min(r.x1, u.x)), cz = Math.max(r.z0, Math.min(r.z1, u.z));
    if (slope(r, cx) <= u.h + STEP) continue;
    const dx = u.x - cx, dz = u.z - cz, d = Math.hypot(dx, dz);
    if (d >= WALL) continue;
    if (d > 1e-6) { u.x = cx + dx / d * WALL; u.z = cz + dz / d * WALL; continue; }
    const out = [[u.x - r.x0, r.x0 - WALL, null], [r.x1 - u.x, r.x1 + WALL, null], [u.z - r.z0, null, r.z0 - WALL], [r.z1 - u.z, null, r.z1 + WALL]]
      .sort((a, b) => a[0] - b[0])[0];
    u.x = out[1] ?? u.x; u.z = out[2] ?? u.z;
  }
}

function offStones(map, u) {
  for (const p of map.pillars) {
    if (u.h >= p.top - 0.5) continue;
    const dx = u.x - p.x, dz = u.z - p.z, d = Math.hypot(dx, dz), min = p.r + 0.6;
    if (d < min) { u.x = p.x + (dx / (d || 1)) * min; u.z = p.z + (dz / (d || 1)) * min; }
  }
  const d = Math.hypot(u.x, u.z);
  if (d > ARENA_R) { u.x *= ARENA_R / d; u.z *= ARENA_R / d; }
}

// Keep a unit that has just moved from `from` somewhere it can be. A ledge holds you unless you `leap`.
export function collide(map, u, from, leap = false) {
  u.h ??= 0;
  offStones(map, u);
  if (!map.ramps.length && !map.decks.length) return;
  offRamps(map, u);
  const lands = (x, z) => { const g = ground(map, x, z, u.h); return g !== null && (leap || !from || g >= u.h - STEP) ? g : null; };
  let g = lands(u.x, u.z);
  if (g === null && from) {
    // Slide along the ledge rather than stick to it.
    const tries = [[u.x, from.z], [from.x, u.z], [from.x, from.z]];
    for (const [x, z] of tries) if ((g = lands(x, z)) !== null) { u.x = x; u.z = z; break; }
  }
  if (g === null) return;
  if (g < u.h - STEP) u.fall = (u.fall ?? 0) + u.h - g;   // a drop is shown as a fall
  u.h = g;
}

// Whether a straight walk from one place reaches another, on its level. Pillars are steered round separately.
export function walkable(map, from, to) {
  if (!map.ramps.length && !map.decks.length) return true;
  const dx = to.x - from.x, dz = to.z - from.z, n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.4));
  let h = from.h ?? 0;
  for (let i = 1; i <= n; i++) {
    const x = from.x + dx * i / n, z = from.z + dz * i / n;
    for (const r of map.ramps) {
      const cx = Math.max(r.x0, Math.min(r.x1, x)), cz = Math.max(r.z0, Math.min(r.z1, z));
      if (Math.hypot(x - cx, z - cz) < WALL - 0.05 && slope(r, cx) > h + STEP) return false;
    }
    const g = ground(map, x, z, h);
    if (g === null || g < h - STEP) return false;
    h = g;
  }
  return Math.abs(h - (to.h ?? 0)) <= STEP;
}

// Where to head first on the way to `to`: there itself, or the next corner of the shortest route.
const graphs = new WeakMap();
const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export function nextPoint(map, from, to) {
  if (walkable(map, from, to)) return to;
  let links = graphs.get(map);
  if (!links) graphs.set(map, links = map.nav.map(a => map.nav.map(b => a !== b && walkable(map, a, b))));
  // Shortest distance from each corner to the goal, worked back from the goal.
  const left = map.nav.map(n => walkable(map, n, to) ? gap(n, to) : Infinity), done = new Set();
  for (;;) {
    let best = -1;
    for (let i = 0; i < left.length; i++) if (!done.has(i) && left[i] < (left[best] ?? Infinity)) best = i;
    if (best < 0) break;
    done.add(best);
    for (let i = 0; i < left.length; i++) if (links[i][best]) left[i] = Math.min(left[i], left[best] + gap(map.nav[i], map.nav[best]));
  }
  let pick = null, cost = Infinity;
  map.nav.forEach((n, i) => {
    const c = gap(from, n) + left[i];
    if (c < cost && gap(from, n) > 1 && walkable(map, from, n)) { cost = c; pick = n; }
  });
  return pick ?? to;
}

/* ---------- sight ---------- */
// Solid boxes: the deck slab, and each ramp as a short staircase.
const boxes = new WeakMap();
export function solids(map) {
  let list = boxes.get(map);
  if (list) return list;
  list = map.decks.map(d => ({ ...d, y0: d.h - SLAB, y1: d.h }));
  for (const r of map.ramps) for (let i = 0; i < 8; i++) {
    const x0 = r.x0 + (r.x1 - r.x0) * i / 8, x1 = r.x0 + (r.x1 - r.x0) * (i + 1) / 8;
    list.push({ x0, x1, z0: r.z0, z1: r.z1, y0: 0, y1: slope(r, (x0 + x1) / 2) - 0.05 });
  }
  boxes.set(map, list);
  return list;
}
function throughBox(b, ax, ay, az, dx, dy, dz) {
  let t0 = 0, t1 = 1;
  for (const [o, d, lo, hi] of [[ax, dx, b.x0, b.x1], [ay, dy, b.y0, b.y1], [az, dz, b.z0, b.z1]]) {
    if (Math.abs(d) < 1e-9) { if (o <= lo || o >= hi) return false; continue; }
    const u = (lo - o) / d, v = (hi - o) / d;
    t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
    if (t0 >= t1) return false;
  }
  return true;
}
export function throughStone(p, ax, ay, az, bx, by, bz) {
  const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz || 1;
  const k = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.z - az) * dz) / len2));
  return Math.hypot(ax + dx * k - p.x, az + dz * k - p.z) < p.r && ay + (by - ay) * k < p.top;
}
// Nothing solid between two points in space.
export function lineClear(map, ax, ay, az, bx, by, bz, list = solids(map)) {
  for (const p of map.pillars) if (throughStone(p, ax, ay, az, bx, by, bz)) return false;
  for (const b of list) if (throughBox(b, ax, ay, az, bx - ax, by - ay, bz - az)) return false;
  return true;
}
export const hitsBoxes = (list, ax, ay, az, bx, by, bz) => list.some(b => throughBox(b, ax, ay, az, bx - ax, by - ay, bz - az));
