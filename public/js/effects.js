// What each ability looks like. All shapes and colours here are our own.
import { ABILITIES } from './sim.js';
import { bill, flat, line, ribbon, screen, spawn, rand, clearParticles, cam, setLift, BILL, VEL, GROUND,
  GLOW, DOT, RING, FLARE, RUNE, SMOKE, STREAK, SHARD, WAVE, HEX, CRACK, FILL, SOLID } from './particles.js';

const TAU = Math.PI * 2;
export const C = {
  white: [1, 1, 1], frost: [.3, .66, 1], ice: [.72, .93, 1], deep: [.1, .28, .85], fire: [1, .42, .07], ember: [1, .72, .2], red: [.9, .07, .06],
  blood: [.55, .01, .02], violet: [.62, .25, 1], pink: [1, .55, .9], gold: [1, .76, .22], steel: [.75, .82, .95], amber: [1, .55, .12],
  dust: [.3, .24, .2], smoke: [.09, .06, .12], shade: [.04, .02, .07], poison: [.45, 1, .2], cyan: [.25, 1, .9], purple: [.42, .08, .68], yellow: [1, .92, .35],
};
const SCHOOL = { frost: C.frost, fire: C.fire, arcane: C.violet, physical: C.amber, none: C.gold, nature: C.poison };
export const schoolColor = s => SCHOOL[s] ?? C.white;

/* ---------- live effects ---------- */
let list = [];
export const view = { shake: 0, flash: 0, flashColor: C.white, lights: [] };
export const shake = k => view.shake = Math.max(view.shake, k);
export const flash = (color, k) => { if (k >= view.flash) { view.flash = k; view.flashColor = color; } };
export function reset() { list = []; view.shake = view.flash = 0; view.lights.length = 0; clearParticles(); }
/* a light lasts `life` seconds and fades */
export function light(x, y, z, color, radius, strength = 1, life = 0) {
  view.lights.push({ x, y: y + floor, z, color, radius, strength, age: 0, life });
}
/* Effects are written for flat ground. `floor` raises them to the floor they happen on,
   and units are seen with their height measured from it. */
let floor = 0;
export function setFloor(h) { floor = h; setLift(h); }
export const relative = (u, h) => u && h ? Object.create(u, { y: { get: () => u.y - h } }) : u;
const fx = (life, render) => list.push({ age: 0, life, render, floor });
export function updateEffects(dt, time) {
  let j = 0;
  // effects may start further effects while running; those are kept
  for (let i = 0; i < list.length; i++) {
    const f = list[i];
    f.age += dt;
    const done = f.age >= f.life;
    // a missile's last frame still runs, so that it always lands
    setFloor(f.floor);
    f.render(Math.min(1, f.age / f.life), dt, time, Math.min(f.age, f.life));
    if (!done) list[j++] = f;
  }
  list.length = j;
  setFloor(0);
}

/* ---------- building blocks ---------- */
function sparks(x, y, z, n, color, speed, size = .09, grav = 9, life = .5) {
  for (let i = 0; i < n; i++) {
    const a = rand(TAU), e = rand(-.3, 1.1), s = rand(.4, 1) * speed;
    spawn(STREAK, x, y, z, Math.sin(a) * Math.cos(e) * s, Math.sin(e) * s + 1, Math.cos(a) * Math.cos(e) * s, rand(.5, 1) * life, size, size * .4, color, 1, grav, 1.5, VEL);
  }
}
function motes(x, y, z, n, color, spread, rise, size = .25, life = .8, shape = GLOW) {
  for (let i = 0; i < n; i++)
    spawn(shape, x + rand(-spread, spread), y + rand(-spread, spread) * .7, z + rand(-spread, spread),
      rand(-.6, .6), rand(.3, 1) * rise, rand(-.6, .6), rand(.5, 1) * life, size * rand(.7, 1.3), size * .2, color, .9, 0, 1);
}
function smoke(x, y, z, n, color, speed, size, life = .9, alpha = .7) {
  alpha *= .75;
  for (let i = 0; i < n; i++) {
    const a = rand(TAU), s = rand(.2, 1) * speed;
    spawn(SMOKE + SOLID, x + Math.sin(a) * .4, y + rand(-.3, .5), z + Math.cos(a) * .4, Math.sin(a) * s, rand(.1, 1.2), Math.cos(a) * s,
      rand(.6, 1) * life, size * .5, size * rand(1.1, 1.6), color, alpha, 0, 2.2, BILL, rand(TAU), rand(-1, 1));
  }
}
function shards(x, y, z, n, color, speed) {
  for (let i = 0; i < n; i++) {
    const a = rand(TAU), s = rand(.4, 1) * speed;
    spawn(SHARD + SOLID, x, y, z, Math.sin(a) * s, rand(1, 6), Math.cos(a) * s, rand(.5, 1.1), rand(.2, .45), .08, color, .95, 16, .5, BILL, rand(TAU), rand(-14, 14));
  }
}
/* a flat ring racing outwards over the floor */
function shockwave(x, z, radius, color, life = .45, y = .1) {
  fx(life, k => {
    const e = 1 - (1 - k) ** 3, a = 1 - k;
    flat(RING, x, y, z, .4 + radius * e * 1.18, color, a);
    flat(WAVE, x, y - .02, z, .4 + radius * e, color, a * .55);
  });
}
function decal(shape, x, z, radius, color, life, alpha = 1, rot = rand(TAU), spin = 0, y = .06) {
  fx(life, (k, _, __, age) => flat(shape, x, y, z, radius * Math.min(1, .5 + age * 6), color, alpha * Math.min(1, (1 - k) * 2), rot + spin * age));
}
export function burst(x, y, z, color, size = 1) {
  fx(.22, k => { bill(GLOW, x, y, z, size * (1.2 + k * 1.6), color, 1 - k); bill(FLARE, x, y, z, size * (1.6 + k), C.white, 1 - k, .4); });
  light(x, y, z, color, 8, 1.4 * size, .3);
}
/* a weapon arc swept around (x,z). Angles are relative to yaw; tilt raises one side and lowers the other. */
export function arc(x, y, z, yaw, { color = C.steel, r = 2.2, width = .8, a0 = -1.6, a1 = 1.6, tilt = 0, life = .32, delay = 0 } = {}) {
  fx(life + delay, (_, __, ___, age) => {
    if (age < delay) return;
    const k = (age - delay) / life, head = Math.min(1, k * 2.2), tail = Math.max(0, k * 1.7 - .7), N = 18;
    let ix, iy, iz, ox, oy, oz, al = 0;
    for (let i = 0; i <= N; i++) {
      const s = tail + (head - tail) * i / N, a = a0 + (a1 - a0) * s, q = yaw + a, f = i / N;
      const lift = tilt * (s - .5) * 2, w = width * 1.35 * (.25 + .75 * f) * (1 - k * .3);
      const jx = x + Math.sin(q) * (r - w), jy = y + lift, jz = z + Math.cos(q) * (r - w);
      const px = x + Math.sin(q) * (r + w * .35), py = y + lift * 1.15, pz = z + Math.cos(q) * (r + w * .35);
      const bl = f * f * Math.min(1, (1 - k) * 2);
      if (i) ribbon(ix, iy, iz, ox, oy, oz, al, jx, jy, jz, px, py, pz, bl, color);
      ix = jx; iy = jy; iz = jz; ox = px; oy = py; oz = pz; al = bl;
    }
  });
}
/* crossed cut marks on the victim */
function gash(x, y, z, color, angle, len = 1.5, delay = 0) {
  fx(.3 + delay, (_, __, ___, age) => {
    if (age < delay) return;
    const k = (age - delay) / .3, c = Math.cos(angle) * len, s = Math.sin(angle) * len, g = Math.min(1, k * 4);
    bill(STREAK, x, y, z, len * (.5 + g * .6), color, 1 - k * k, angle, .14);
    line(STREAK, x - c * .6, y - s * .6, z, x - c * .6 + c * 1.3 * g, y - s * .6 + s * 1.3 * g, z, .08 * (1 - k), C.white, 1 - k);
  });
}
function bolt(x1, y1, z1, to, color, life = .22) {
  const seed = rand(100);
  fx(life, (k, _, time) => {
    let px = x1, py = y1, pz = z1;
    for (let i = 1; i <= 9; i++) {
      const f = i / 9, j = i < 9 ? .55 : 0, h = Math.floor(time * 30) + seed;
      const nx = x1 + (to.x - x1) * f + Math.sin(h * 7 + i * 13) * j, ny = y1 + (2.1 + to.y - y1) * f + Math.sin(h * 11 + i * 5) * j, nz = z1 + (to.z - z1) * f + Math.cos(h * 5 + i * 9) * j;
      line(STREAK, px, py, pz, nx, ny, nz, .35 * (1 - k), color, 1);
      bill(GLOW, nx, ny, nz, .5, color, (1 - k) * .7);
      px = nx; py = ny; pz = nz;
    }
  });
}
/* a projectile that homes on the target and calls `land` when it arrives */
function missile(from, to, { speed = 55, lift = .3, side = 0, delay = 0, height = 2.1 }, render, land) {
  const x0 = from.x + Math.sin(from.facing) * .9, z0 = from.z + Math.cos(from.facing) * .9, y0 = from.y + 2;
  const d = Math.hypot(to.x - x0, to.z - z0), dur = Math.max(.12, Math.min(.5, d / speed));
  let px = x0, py = y0, pz = z0, landed = false;
  fx(dur + delay + .02, (_, dt, time, age) => {
    if (age < delay) return;
    const k = Math.min(1, (age - delay) / dur), bend = Math.sin(k * Math.PI);
    const dx = to.x - x0, dz = to.z - z0, len = Math.hypot(dx, dz) || 1;
    const x = x0 + dx * k - dz / len * side * bend, z = z0 + dz * k + dx / len * side * bend, y = y0 + (to.y + height - y0) * k + lift * bend;
    render(x, y, z, px, py, pz, time, dt, k);
    px = x; py = y; pz = z;
    if (k >= 1 && !landed) { landed = true; land?.(x, y, z); }
  });
}
function tail(x, y, z, px, py, pz, color, width, length = 6) {
  const dx = x - px, dy = y - py, dz = z - pz;
  line(STREAK, x - dx * length, y - dy * length, z - dz * length, x + dx * .5, y + dy * .5, z + dz * .5, width, color, .9);
}

/* ---------- impacts shared by several abilities ---------- */
function frostHit(x, y, z, big) {
  burst(x, y, z, C.frost, big ? 1.3 : .8);
  shards(x, y, z, big ? 16 : 7, C.ice, big ? 7 : 5);
  sparks(x, y, z, big ? 18 : 8, C.ice, 9);
  smoke(x, y - .5, z, big ? 9 : 4, [.45, .65, .85], 3, big ? 1.5 : .9, .8, .35);
  if (big) { decal(CRACK, x, z, 2.4, C.frost, 1.6, .9); decal(GLOW, x, z, 3, C.deep, 1.6, .7); }
}
function fireHit(x, z, y) {
  burst(x, y + 2, z, C.fire, 1.5);
  fx(.4, (k, dt, t) => {
    for (let i = 0; i < 3; i++) spawn(SMOKE, x + rand(-.6, .6), y + rand(0, .8), z + rand(-.6, .6), 0, rand(5, 11), 0, rand(.25, .45), 1, .2, Math.random() < .5 ? C.fire : C.ember, .9, 0, 2);
    line(STREAK, x, y + 6 * (1 - k) + 1, z, x, y, z, 1.5 * (1 - k), C.fire, 1 - k);
  });
  sparks(x, y + 1.6, z, 22, C.ember, 10, .1, 12, .8);
  smoke(x, y + 2.4, z, 6, C.smoke, 2, 1.5, 1.1, .6);
  shockwave(x, z, 3, C.fire, .35);
  decal(CRACK, x, z, 2.1, C.fire, 1.8, .8);
}
function bloodHit(x, y, z, n = 14) {
  for (let i = 0; i < n; i++) {
    const a = rand(TAU), s = rand(1, 5);
    spawn(DOT + SOLID, x, y + rand(-.3, .3), z, Math.sin(a) * s, rand(0, 4), Math.cos(a) * s, rand(.35, .8), rand(.08, .17), .03, C.blood, .95, 16, .5);
  }
  sparks(x, y, z, 6, C.red, 7);
}
function slam(x, z, radius, color) {
  shockwave(x, z, radius, color, .4);
  decal(CRACK, x, z, radius * .75, color, 1.4, .85);
  for (let i = 0; i < 18; i++) { const a = i / 18 * TAU;
    spawn(SMOKE + SOLID, x, .4, z, Math.sin(a) * radius * 3, rand(.2, 1), Math.cos(a) * radius * 3, rand(.5, .9), .5, 1.4, C.dust, .6, 0, 4); }
  shards(x, .3, z, 8, [.35, .27, .22], 5);
}

/* ---------- melee swings (auto attacks) ---------- */
let hand = 0;
export function swingArc(u) {
  hand ^= 1;
  if (u.form === 'cat') { for (let i = -1; i <= 1; i++) arc(u.x, u.y + 1.2 + i * .16, u.z, u.facing, { r: 2.3, width: .16, a0: hand ? -1 : 1, a1: hand ? .9 : -.9, tilt: hand ? -.5 : .5, color: C.yellow, life: .18 }); return; }
  if (u.form === 'bear') { arc(u.x, u.y + 1.5, u.z, u.facing, { r: 2.6, width: .9, a0: hand ? -1.4 : 1.4, a1: hand ? 1 : -1, tilt: hand ? -.9 : .9, color: C.amber, life: .26 }); return; }
  if (u.cls === 'rogue') arc(u.x, u.y + 1.7, u.z, u.facing, { r: 2, width: .5, a0: hand ? -1.4 : 1.4, a1: hand ? 1 : -1, tilt: hand ? -.5 : .4, color: C.steel, life: .2 });
  else arc(u.x, u.y + 1.9, u.z, u.facing, { r: 2.7, width: .8, a0: -1.7, a1: 1.3, tilt: hand ? -.9 : -.3, color: C.steel, life: .28 });
}

/* ---------- druid building blocks ---------- */
const LEAF = [.45, .85, .25], BLOOM = [1, .62, .82], MOON = [.72, .7, 1], BARK = [.45, .3, .16];
/* petals or leaves spiralling up around whoever is healed */
function spiral(u, color, n = 14, life = .8, radius = 1.2) {
  fx(life, k => { for (let i = 0; i < n; i++) {
    const f = i / n, a = f * TAU * 2 + k * 5, r = radius * (1 - f * .35);
    bill(SHARD, u.x + Math.sin(a) * r, u.y + .2 + f * 2 + k * 1.4, u.z + Math.cos(a) * r, .22, i % 3 ? color : C.white, (1 - k) * Math.min(1, k * 8), a * 2, 1.6);
  } });
}
/* a thread of green light from healer to patient */
function thread(s, t, color) {
  if (s === t) return;
  fx(.35, k => { let px = s.x, py = s.y + 2, pz = s.z;
    for (let i = 1; i <= 10; i++) { const f = i / 10, x = s.x + (t.x - s.x) * f, z = s.z + (t.z - s.z) * f, y = 2 + s.y + (t.y - s.y) * f + Math.sin(f * Math.PI) * 1.6;
      line(STREAK, px, py, pz, x, y, z, .16 * (1 - k), color, (1 - k) * Math.min(1, Math.max(0, k * 14 - i))); px = x; py = y; pz = z; } });
}
function mend(s, t, color, big) {
  thread(s, t, color); spiral(t, color, big ? 22 : 12, big ? 1 : .75);
  decal(RING, t.x, t.z, big ? 2.2 : 1.6, color, .6, .8);
  motes(t.x, t.y + 1.4, t.z, big ? 22 : 8, color, .8, 2.5, .16, .9);
  light(t.x, t.y + 2, t.z, color, 7, big ? 1.3 : .7, .45);
}
function claws(t, color, y, n = 3, len = 1.3) {
  for (let i = 0; i < n; i++) gash(t.x + (i - (n - 1) / 2) * .32, t.y + y, t.z, color, -1.05, len, i * .025);
}

/* ---------- abilities ---------- */
/* s: caster, t: target, from: where the caster was last frame */
const CAST = {
  lifebloom(s, t) { mend(s, t, BLOOM); fx(.45, k => bill(FLARE, t.x, t.y + 2.9, t.z, 1.4 * (1 - k), BLOOM, 1, k * 4)); },
  rejuvenation(s, t) { mend(s, t, LEAF); },
  regrowth(s, t) { mend(s, t, C.gold, true); shockwave(t.x, t.z, 2.4, LEAF, .45); },
  swiftmend(s, t) {
    mend(s, t, C.poison, true); burst(t.x, t.y + 2, t.z, C.poison, 1.4); shockwave(t.x, t.z, 3, C.poison, .35);
    fx(.4, k => { line(STREAK, t.x, t.y + 6 - k * 4, t.z, t.x, t.y, t.z, .9 * (1 - k), LEAF, 1 - k); });
  },
  naturesSwiftness(s) { spiral(s, C.cyan, 24, .7, 1.4); burst(s.x, s.y + 2.2, s.z, C.poison, 1.3); shockwave(s.x, s.z, 3.5, C.cyan, .35); },
  cyclone(s, t) {
    for (let i = 0; i < 46; i++) { const a = rand(TAU);
      spawn(SMOKE + SOLID, t.x + Math.sin(a) * 1.6, rand(0, 1), t.z + Math.cos(a) * 1.6, Math.cos(a) * 7, rand(2, 7), -Math.sin(a) * 7, rand(.4, .9), .4, 1, [.5, .66, .55], .5, 0, 2.4); }
    shockwave(t.x, t.z, 4, C.cyan, .45);
  },
  entanglingRoots(s, t) { decal(CRACK, t.x, t.z, 2.6, LEAF, 1.2, .9); shockwave(t.x, t.z, 2.4, BARK, .4); shards(t.x, .3, t.z, 12, BARK, 5); motes(t.x, .6, t.z, 14, LEAF, 1, 2.5); },
  moonfire(s, t) {
    fx(.4, k => {
      line(STREAK, t.x, t.y + 14, t.z, t.x, t.y, t.z, 1.3 * (1 - k), MOON, 1 - k);
      line(STREAK, t.x, t.y + 14, t.z, t.x, t.y, t.z, .4 * (1 - k), C.white, 1 - k);
      bill(RING, t.x, t.y + 2, t.z, .6 + k * 2.4, MOON, 1 - k);
    });
    burst(t.x, t.y + 2, t.z, MOON, 1.3); sparks(t.x, t.y + 1.8, t.z, 16, MOON, 8, .08, 4); decal(RUNE, t.x, t.z, 1.8, MOON, .8, .9, 0, -3);
  },
  barkskin(s) { shards(s.x, s.y + 1.6, s.z, 18, BARK, 4); decal(HEX, s.x, s.z, 2.2, C.amber, .7, .8); burst(s.x, s.y + 2, s.z, C.amber, .9); },
  bearForm() {}, catForm() {}, travelForm() {},   // the shift puff comes from the form changing
  claw(s, t) { claws(t, C.yellow, 1.8); bloodHit(t.x, t.y + 1.8, t.z, 8); burst(t.x, t.y + 1.8, t.z, C.amber, .6); },
  ferociousBite(s, t) {
    fx(.3, k => { const gap = (1 - Math.min(1, k * 2.5)) * 1.1 + .2; for (const d of [1, -1]) for (let i = -2; i <= 2; i++)
      bill(SHARD + SOLID, t.x + cam.rx * i * .3, t.y + 1.9 + d * gap, t.z + cam.rz * i * .3, .32, C.white, 1 - k * k, -d * 1.571); });
    bloodHit(t.x, t.y + 1.9, t.z, 26); burst(t.x, t.y + 1.9, t.z, C.red, 1.4); slam(t.x, t.z, 2, C.red); shake(.22);
  },
  mangle(s, t) { claws(t, C.red, 1.7, 3, 2); bloodHit(t.x, t.y + 1.7, t.z, 20); burst(t.x, t.y + 1.7, t.z, C.amber, 1.2); shockwave(t.x, t.z, 2.4, C.amber, .3); shake(.18); },
  bash(s, t) { burst(t.x, t.y + 2.8, t.z, C.gold, 1.6); slam(t.x, t.z, 3, C.amber); sparks(t.x, t.y + 2.8, t.z, 18, C.gold, 9); shake(.28); },
  rimeLance(s, t) {
    burst(s.x + Math.sin(s.facing), s.y + 2, s.z + Math.cos(s.facing), C.frost, .9);
    missile(s, t, { speed: 45, lift: .2 }, (x, y, z, px, py, pz, time) => {
      tail(x, y, z, px, py, pz, C.frost, .75, 7); tail(x, y, z, px, py, pz, C.ice, .28, 9);
      bill(GLOW, x, y, z, 1.6, C.deep, .9); bill(GLOW, x, y, z, .8, C.ice, 1); bill(FLARE, x, y, z, 1.3, C.ice, .8, time * 9);
      for (let i = 0; i < 3; i++) bill(SHARD + SOLID, x, y, z, .7, C.ice, .9, time * 14 + i * 1.047);
      for (let i = 0; i < 2; i++) spawn(DOT, x + rand(-.3, .3), y + rand(-.3, .3), z + rand(-.3, .3), 0, rand(-1, .3), 0, rand(.2, .5), .12, .02, C.ice);
      spawn(SMOKE + SOLID, x, y, z, 0, .2, 0, .5, .3, .9, [.4, .62, .9], .3);
      light(x, y, z, C.frost, 9, 1.2);
    }, (x, y, z) => { frostHit(x, y, z, true); shockwave(x, z, 2.6, C.frost, .3); });
  },
  shard(s, t) {
    for (let i = 0; i < 3; i++) missile(s, t, { speed: 85, side: (i - 1) * 1.1, delay: i * .035, lift: .1 }, (x, y, z, px, py, pz) => {
      tail(x, y, z, px, py, pz, C.frost, .3, 5);
      line(SHARD + SOLID, x - (x - px) * 1.2, y - (y - py) * 1.2, z - (z - pz) * 1.2, x + (x - px) * .4, y + (y - py) * .4, z + (z - pz) * .4, .2, C.ice, 1);
      bill(GLOW, x, y, z, .7, C.frost, 1);
    }, (x, y, z) => frostHit(x, y, z, false));
  },
  cinderSnap(s, t) {
    burst(s.x + Math.sin(s.facing), s.y + 2, s.z + Math.cos(s.facing), C.fire, .7);
    missile(s, t, { speed: 140, lift: 0 }, (x, y, z, px, py, pz) => { tail(x, y, z, px, py, pz, C.fire, .55, 8); bill(GLOW, x, y, z, 1.2, C.ember, 1); },
      () => { fireHit(t.x, t.z, t.y); shake(.12); });
  },
  glacialRing(s) {
    const { x, z } = s;
    shockwave(x, z, 10, C.frost, .5); shockwave(x, z, 7, C.ice, .4, .15);
    decal(RUNE, x, z, 4, C.frost, 1.2, .9, 0, 1.5);
    decal(CRACK, x, z, 9, C.frost, 2.2, .55); decal(GLOW, x, z, 11, C.deep, 2, .6);
    light(x, 2, z, C.frost, 16, 2, .7);
    for (let i = 0; i < 70; i++) { const a = i / 70 * TAU, v = rand(15, 24);
      spawn(STREAK, x, rand(.2, 1.4), z, Math.sin(a) * v, rand(-.5, 1.5), Math.cos(a) * v, rand(.3, .55), .16, .05, i % 3 ? C.frost : C.ice, 1, 0, 2.4, VEL); }
    for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; smoke(x + Math.sin(a) * 3, .4, z + Math.cos(a) * 3, 1, [.45, .66, .9], 4, 1.4, 1, .35); }
    shake(.12);
  },
  winterBreath(s) {
    const x = s.x, z = s.z, yaw = s.facing;
    fx(.45, () => {
      for (let i = 0; i < 4; i++) {
        const a = yaw + rand(-.75, .75), v = rand(14, 27), sx = x + Math.sin(yaw) * .8, sz = z + Math.cos(yaw) * .8;
        spawn(SMOKE, sx, rand(1.5, 2.2), sz, Math.sin(a) * v, rand(-3, 1.5), Math.cos(a) * v, rand(.3, .5), .2, 1.1, i % 3 ? C.deep : C.frost, .24, 0, 1.6);
        spawn(STREAK, sx, rand(1.3, 2.4), sz, Math.sin(a) * v, rand(-3, 1), Math.cos(a) * v, rand(.3, .45), .09, .04, C.ice, .9, 0, 1.6, VEL);
        if (i < 3) spawn(SHARD, sx, 1.9, sz, Math.sin(a) * v, rand(-2, 2), Math.cos(a) * v, rand(.25, .45), .3, .1, C.ice, 1, 3, 1, BILL, rand(TAU), rand(-12, 12));
      }
    });
    fx(1.3, k => { for (let i = 0; i < 26; i++) {
      const a = yaw + (i % 9 / 8 - .5) * 1.45, r = 2.5 + Math.floor(i / 9) * 3.2;
      flat(GLOW, x + Math.sin(a) * r, .07, z + Math.cos(a) * r, 2.1, C.deep, (1 - k) * .45);
      if (i % 3 === 0) flat(CRACK, x + Math.sin(a) * r, .08, z + Math.cos(a) * r, 1.6, C.frost, (1 - k) * .7, i);
    } });
    light(x + Math.sin(yaw) * 4, 2, z + Math.cos(yaw) * 4, C.frost, 13, 1.8, .6);
  },
  spellbreak(s, t) {
    bolt(s.x + Math.sin(s.facing), 2.1, s.z + Math.cos(s.facing), t, C.violet, .42);
    burst(t.x, t.y + 2.3, t.z, C.violet, 1.1);
    fx(.6, k => { bill(RUNE, t.x, t.y + 2.2, t.z, 2.4 * (1 - k * .7), C.violet, 1 - k, k * 5); bill(RING, t.x, t.y + 2.2, t.z, 3.2 * (1 - k), C.pink, 1); });
    sparks(t.x, t.y + 2.2, t.z, 14, C.violet, 9);
  },
  mooncalf(s, t) {
    missile(s, t, { speed: 40, lift: .8, height: 1.4 }, (x, y, z, px, py, pz, time) => {
      for (let i = 0; i < 3; i++) { const q = time * 16 + i * TAU / 3, ox = Math.sin(q) * .55, oy = Math.cos(q) * .55;
        bill(GLOW, x + ox, y + oy, z, .55, i % 2 ? C.pink : C.violet, 1);
        spawn(FLARE, x + ox, y + oy, z, 0, 0, 0, .35, .4, .05, C.pink, .9); }
      light(x, y, z, C.violet, 8, 1.1);
    }, () => poof(t.x, t.z, t.y));
  },
  flicker(s, t, from) {
    const ox = from.x, oz = from.z;
    burst(ox, s.y + 2, oz, C.violet, .6); burst(s.x, s.y + 2, s.z, C.ice, .7);
    fx(.2, k => line(STREAK, ox, 1.8, oz, s.x, 1.8, s.z, .35 * (1 - k), C.violet, 1 - k));
  },
  frostAegis(s) {
    decal(HEX, s.x, s.z, 2.4, C.frost, .7, 1, 0, 2);
    fx(.55, k => { for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + k * 5, r = 3 - k * 1.7;
      bill(SHARD, s.x + Math.sin(a) * r, s.y + .4 + k * 2.2 + (i % 2) * .5, s.z + Math.cos(a) * r, .4, C.ice, 1 - k * .5, 1.571); } });
    light(s.x, 2, s.z, C.frost, 9, 1.4, .5); motes(s.x, 1, s.z, 16, C.ice, 1.1, 3, .16);
  },
  deepFreeze(s, t) {
    burst(s.x + Math.sin(s.facing), s.y + 2, s.z + Math.cos(s.facing), C.ice, .8);
    frostHit(t.x, t.y + 2, t.z, true); shockwave(t.x, t.z, 3.5, C.ice, .35); shake(.15);
  },
  glacierTomb(s) { frostHit(s.x, s.y + 1.8, s.z, true); shockwave(s.x, s.z, 4, C.ice, .4); },
  cripplingStrike(s, t) {
    arc(s.x, s.y + 2.1, s.z, s.facing, { r: 3, width: 1.2, a0: -1.5, a1: 1.3, tilt: -1.6, color: C.red, life: .45 });
    arc(s.x, s.y + 2.1, s.z, s.facing, { r: 3.05, width: .35, a0: -1.5, a1: 1.3, tilt: -1.6, color: C.ember, life: .4 });
    gash(t.x, t.y + 2, t.z, C.red, -.75, 1.9, .08); bloodHit(t.x, t.y + 2, t.z, 22); burst(t.x, t.y + 2, t.z, C.red, 1); shake(.18);
  },
  severTendon(s, t) {
    arc(s.x, s.y + .6, s.z, s.facing, { r: 2.8, width: .6, a0: 1.5, a1: -1.3, color: C.amber, life: .4 });
    gash(t.x, t.y + .7, t.z, C.amber, .15, 1.3, .07); bloodHit(t.x, t.y + .7, t.z, 8); smoke(t.x, .3, t.z, 5, C.dust, 3, .8);
  },
  cycloneCleave(s) {
    for (let i = 0; i < 4; i++) arc(s.x, s.y + 1.2 + i * .35, s.z, s.facing + i * 1.9, { r: 3.4 - i * .25, width: 1, a0: 0, a1: TAU * 1.15, color: i % 2 ? C.amber : C.steel, life: .5, delay: i * .05 });
    shockwave(s.x, s.z, 8, C.amber, .45);
    for (let i = 0; i < 36; i++) { const a = i / 36 * TAU;
      spawn(SMOKE + SOLID, s.x + Math.sin(a) * 2, .4, s.z + Math.cos(a) * 2, Math.cos(a) * 9, rand(.5, 2), -Math.sin(a) * 9, rand(.5, .9), .5, 1.3, C.dust, .55, 0, 2.5); }
    light(s.x, 2, s.z, C.amber, 10, 1.3, .5); shake(.14);
  },
  headsman(s, t) {
    fx(.45, k => {
      const fall = Math.min(1, k * 4), top = t.y + 9 - 8.6 * fall;
      line(STREAK, t.x, top + 7, t.z, t.x, top, t.z, 1.5 * (1 - k), C.red, 1 - k * .5);
      line(STREAK, t.x, top + 5, t.z, t.x, top, t.z, .5 * (1 - k), C.ember, 1);
    });
    arc(s.x, s.y + 2.4, s.z, s.facing, { r: 3.2, width: 1.3, a0: -.5, a1: .5, tilt: -2.2, color: C.ember });
    gash(t.x, t.y + 2, t.z, C.red, -1.571, 2.4, .1); bloodHit(t.x, t.y + 2, t.z, 34); slam(t.x, t.z, 4, C.red);
    burst(t.x, t.y + 1.6, t.z, C.red, 2); shake(.35); flash(C.red, .18);
  },
  gagStrike(s, t) {
    burst(t.x, t.y + 2.4, t.z, C.amber, 1);
    fx(.3, k => { bill(RING, t.x, t.y + 2.4, t.z, .4 + k * 2, C.ember, 1 - k); bill(FLARE, t.x, t.y + 2.4, t.z, 2.2 * (1 - k), C.white, 1, .78); });
    sparks(t.x, t.y + 2.4, t.z, 14, C.ember, 9);
  },
  rush(s, t, from) {
    const ox = from.x, oz = from.z;
    for (let i = 0; i <= 14; i++) { const f = i / 14, x = ox + (t.x - ox) * f * .9, z = oz + (t.z - oz) * f * .9;
      spawn(SMOKE + SOLID, x, .4, z, rand(-1, 1), rand(.3, 1.4), rand(-1, 1), .5 + f * .6, .4, 1.5, C.dust, .6, 0, 2); }
    fx(.5, k => { for (const [h, w] of [[.6, .3], [1.6, .7], [2.5, .25]]) line(STREAK, ox, h, oz, s.x, h, s.z, w * (1 - k), C.amber, (1 - k) * .8); });
    fx(.35, (k, dt, _, age) => { if (age > .22) return; bill(GLOW, s.x, 1.7, s.z, 1.8, C.amber, .5); });
    fx(.2, (k, dt, _, age) => { if (age + dt >= .19) { burst(t.x, 2.6, t.z, C.gold, 1.2); shockwave(t.x, t.z, 2.5, C.amber, .3); shake(.14); } });
  },
  harrierLeap(s, t, from) {
    const ox = from.x, oz = from.z;
    let last = 0;
    fx(.55, (k, _, __, age) => {
      const g = Math.min(1, age / .22), N = 16;
      for (let i = 1; i <= N; i++) {
        const a = (i - 1) / N * g, b = i / N * g;
        line(STREAK, ox + (s.x - ox) * a, 1 + Math.sin(a * Math.PI) * 4, oz + (s.z - oz) * a, ox + (s.x - ox) * b, 1 + Math.sin(b * Math.PI) * 4, oz + (s.z - oz) * b, .65 * (1 - k) * (i / N), C.ember, 1 - k);
      }
      if (g >= 1 && !last) { last = 1; slam(t.x, t.z, 4, C.amber); burst(t.x, 1.5, t.z, C.gold, 1.4); shake(.25); }
    });
  },
  mirrorGuard(s) {
    fx(.6, k => { const x = s.x + Math.sin(s.facing) * 1.5, z = s.z + Math.cos(s.facing) * 1.5;
      bill(HEX, x, s.y + 1.9, z, 1.9 + k * .5, C.steel, 1 - k); bill(FLARE, x, s.y + 1.9, z, 2.6 * (1 - k), C.gold, 1); });
    decal(HEX, s.x, s.z, 2.3, C.gold, .7, .8);
  },
  redMist(s) {
    shockwave(s.x, s.z, 5, C.red, .4); burst(s.x, s.y + 2.2, s.z, C.red, 1.5); flash(C.red, .07);
    for (let i = 0; i < 30; i++) spawn(SMOKE, s.x + rand(-1, 1), rand(0, 1), s.z + rand(-1, 1), 0, rand(3, 8), 0, rand(.4, .8), .8, .15, C.red, .9, 0, 1.5);
    sparks(s.x, 2, s.z, 20, C.ember, 9, .08, 3);
  },
  dreadRoar(s) {
    const { x, z } = s;
    for (let i = 0; i < 3; i++) fx(.55 + i * .1, (k, _, __, age) => {
      const g = (age - i * .1) / .55; if (g < 0) return;
      flat(RING, x, .3 + i * .5, z, 1 + 8.5 * (1 - (1 - g) ** 2), C.purple, 1 - g);
      bill(RING, x + Math.sin(s.facing) * .6, 2.6, z + Math.cos(s.facing) * .6, .5 + g * 4, C.violet, (1 - g) * .6);
    });
    for (let i = 0; i < 40; i++) { const a = i / 40 * TAU;
      spawn(SMOKE + SOLID, x, rand(.5, 2.8), z, Math.sin(a) * 13, rand(-.5, .5), Math.cos(a) * 13, rand(.5, .8), .6, 1.8, C.purple, .55, 0, 2.2); }
    light(x, 2.5, z, C.violet, 13, 1.6, .6); shake(.2); flash(C.purple, .1);
  },
  trinket(s) {
    burst(s.x, s.y + 2, s.z, C.gold, 1.6); shockwave(s.x, s.z, 4, C.gold, .7); decal(RUNE, s.x, s.z, 2.2, C.gold, .9, 1, 0, 4);
    fx(.9, k => { for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + k * 3, x = s.x + Math.sin(a) * 1.1, z = s.z + Math.cos(a) * 1.1;
      line(STREAK, x, k * 2, z, x, 1.5 + k * 4.5, z, .22 * (1 - k), C.gold, 1); } });
    motes(s.x, 1.5, s.z, 22, C.gold, 1, 5, .16, 1, FLARE);
  },

  /* ----- rogue ----- */
  stealth(s) { smoke(s.x, 1.2, s.z, 14, C.shade, 1.5, 1.4, .9, .75); motes(s.x, 1.5, s.z, 8, C.purple, .8, 1.5); },
  cheapShot(s, t) {
    arc(s.x, s.y + 1.8, s.z, s.facing, { r: 2, width: .7, a0: 1, a1: -.5, tilt: .9, color: C.gold });
    burst(t.x, t.y + 3, t.z, C.gold, 1.2); smoke(t.x, 2, t.z, 7, C.shade, 3, 1, .6);
    fx(.35, k => { for (let i = 0; i < 3; i++) bill(FLARE, t.x + (i - 1) * .7, t.y + 3.2 + (i % 2) * .4, t.z, 1.1 * (1 - k), C.yellow, 1, k * 3); });
    shockwave(t.x, t.z, 2.5, C.gold, .3); shake(.16);
  },
  ambush(s, t) {
    for (const d of [1, -1]) arc(s.x, s.y + 2, s.z, s.facing, { r: 2.5, width: 1.1, a0: -1.3 * d, a1: 1.3 * d, tilt: -1.5, color: d > 0 ? C.red : C.purple, delay: d > 0 ? 0 : .06, life: .32 });
    gash(t.x, t.y + 2, t.z, C.red, .8, 1.8, .05); gash(t.x, t.y + 2, t.z, C.violet, 2.34, 1.8, .11);
    bloodHit(t.x, t.y + 2, t.z, 30); smoke(t.x, 1.5, t.z, 10, C.shade, 4, 1.4, .7); burst(t.x, t.y + 2, t.z, C.red, 1.5); shake(.3); flash(C.red, .12);
  },
  garrote(s, t) {
    fx(.6, k => { flat(RING, t.x, t.y + 2.6, t.z, 1.5 - k * .9, C.red, 1 - k * .5); flat(RING, t.x, t.y + 2.45, t.z, 1.7 - k * 1.1, C.steel, 1 - k); });
    bloodHit(t.x, t.y + 2.6, t.z, 18); arc(s.x, s.y + 2.5, s.z, s.facing, { r: 2, width: .25, a0: -1, a1: 1, color: C.red });
  },
  sap(s, t) {
    arc(s.x, s.y + 2.2, s.z, s.facing, { r: 2, width: .6, a0: -.3, a1: .3, tilt: -1.3, color: C.steel });
    burst(t.x, t.y + 3.1, t.z, C.steel, .8); smoke(t.x, 2.8, t.z, 8, [.25, .2, .3], 2.5, .9, .7);
    fx(.5, k => bill(RING, t.x, t.y + 3.1, t.z, .3 + k * 1.6, C.pink, 1 - k));
  },
  sinisterStrike(s, t) {
    const d = (hand ^= 1) ? 1 : -1;
    arc(s.x, s.y + 1.8, s.z, s.facing, { r: 2.3, width: .75, a0: -1.3 * d, a1: 1.1 * d, tilt: -.7 * d, color: C.yellow, life: .26 });
    gash(t.x, t.y + 1.9, t.z, C.yellow, d * .6, 1.3, .05); bloodHit(t.x, t.y + 1.9, t.z, 9); burst(t.x, t.y + 1.9, t.z, C.amber, .6);
  },
  backstab(s, t) {
    arc(s.x, s.y + 1.7, s.z, s.facing, { r: 2.2, width: .5, a0: .2, a1: -.2, tilt: -1.8, color: C.violet, life: .22 });
    gash(t.x, t.y + 2, t.z, C.red, 1.45, 2.1, .03); bloodHit(t.x, t.y + 2, t.z, 20); burst(t.x, t.y + 2, t.z, C.red, 1.1); shake(.2);
  },
  eviscerate(s, t) {
    arc(s.x, s.y + 1.9, s.z, s.facing, { r: 2.5, width: 1, a0: -1.6, a1: 1.4, tilt: -1.3, color: C.red, life: .3 });
    arc(s.x, s.y + 1.9, s.z, s.facing, { r: 2.3, width: .7, a0: 1.6, a1: -1.4, tilt: -1.3, color: C.yellow, delay: .07 });
    gash(t.x, t.y + 1.9, t.z, C.red, .7, 2, .05); gash(t.x, t.y + 1.9, t.z, C.ember, 2.44, 2, .12);
    bloodHit(t.x, t.y + 1.9, t.z, 26); burst(t.x, t.y + 1.9, t.z, C.red, 1.4); slam(t.x, t.z, 2, C.red); shake(.25);
  },
  kidneyShot(s, t) {
    arc(s.x, s.y + 1.3, s.z, s.facing, { r: 2, width: .5, a0: .9, a1: -.2, color: C.ember });
    burst(t.x, t.y + 1.5, t.z, C.amber, 1.1); shockwave(t.x, t.z, 2.8, C.gold, .35);
    fx(.3, k => bill(FLARE, t.x, t.y + 1.5, t.z, 2.6 * (1 - k), C.gold, 1, .5)); sparks(t.x, t.y + 1.5, t.z, 14, C.gold, 8); shake(.14);
  },
  sliceAndDice(s) {
    for (let i = 0; i < 3; i++) arc(s.x, s.y + .9 + i * .7, s.z, s.facing + i * 2.1, { r: 1.6, width: .4, a0: 0, a1: 5.5, color: i % 2 ? C.yellow : C.poison, delay: i * .08, life: .4 });
    motes(s.x, 1.5, s.z, 10, C.poison, .7, 3, .15);
  },
  rupture(s, t) {
    arc(s.x, s.y + 1.6, s.z, s.facing, { r: 2.3, width: .8, a0: -1, a1: 1, tilt: 1.4, color: C.red, life: .3 });
    gash(t.x, t.y + 1.8, t.z, C.red, 1.2, 1.9, .05); gash(t.x, t.y + 1.5, t.z, C.red, 1.2, 1.4, .1);
    bloodHit(t.x, t.y + 1.7, t.z, 30); decal(GLOW + SOLID, t.x, t.z, 1.5, C.blood, 3, .8);
  },
  deadlyThrow(s, t) {
    missile(s, t, { speed: 60, lift: .4 }, (x, y, z, px, py, pz, time) => {
      tail(x, y, z, px, py, pz, C.steel, .22, 7);
      for (let i = 0; i < 2; i++) bill(SHARD + SOLID, x, y, z, .75, C.steel, 1, time * 34 + i * 1.571);
      bill(FLARE, x, y, z, .9, C.poison, .9, time * 20);
      spawn(GLOW, x, y, z, 0, 0, 0, .25, .3, .05, C.poison, .7);
    }, (x, y, z) => { gash(x, y, z, C.steel, .5, 1.2); bloodHit(x, y, z, 14); burst(x, y, z, C.poison, .8); });
  },
  kick(s, t) {
    arc(s.x, s.y + 1.6, s.z, s.facing, { r: 2.4, width: .7, a0: 1.3, a1: -.4, tilt: .8, color: C.cyan });
    burst(t.x, t.y + 2.1, t.z, C.cyan, .9); fx(.28, k => bill(RING, t.x, t.y + 2.1, t.z, .3 + k * 2.2, C.ice, 1 - k)); sparks(t.x, t.y + 2.1, t.z, 12, C.ice, 9);
  },
  gouge(s, t) {
    arc(s.x, s.y + 2.5, s.z, s.facing, { r: 2, width: .35, a0: -.8, a1: .8, color: C.white, life: .2 });
    fx(.35, k => { bill(FLARE, t.x, t.y + 2.8, t.z, 2.4 * (1 - k), C.white, 1); bill(STREAK, t.x, t.y + 2.8, t.z, 1.8, C.yellow, 1 - k, 0, .12); });
    sparks(t.x, t.y + 2.8, t.z, 10, C.yellow, 7);
  },
  blind(s, t) {
    missile(s, t, { speed: 35, lift: 1.4, height: 2.7 }, (x, y, z, px, py, pz) => {
      for (let i = 0; i < 3; i++) spawn(DOT, x + rand(-.3, .3), y + rand(-.3, .3), z + rand(-.3, .3), rand(-1, 1), rand(-1, 1), rand(-1, 1), rand(.3, .6), .11, .02, C.yellow);
      spawn(SMOKE + SOLID, x, y, z, 0, 0, 0, .5, .4, 1, [.5, .45, .2], .6);
    }, (x, y, z) => { smoke(x, y, z, 14, [.55, .5, .25], 3.5, 1.3, 1, .65); motes(x, y, z, 24, C.yellow, .9, 1, .12, 1.2, DOT); burst(x, y, z, C.yellow, 1); });
  },
  shadowstep(s, t, from) {
    const ox = from.x, oz = from.z;
    smoke(ox, 1.5, oz, 14, C.shade, 2.5, 1.5, .8, .85); smoke(s.x, 1.5, s.z, 14, C.shade, 2.5, 1.5, .8, .85);
    decal(RUNE, s.x, s.z, 1.8, C.purple, .8, 1, 0, -5);
    fx(.4, k => { for (let i = 0; i < 4; i++) line(STREAK, ox, .5 + i * .6, oz, s.x, .5 + i * .6, s.z, .4 * (1 - k), i % 2 ? C.purple : C.violet, 1 - k); });
    for (let i = 0; i < 12; i++) { const f = i / 12; spawn(SMOKE + SOLID, ox + (s.x - ox) * f, 1.4, oz + (s.z - oz) * f, 0, .5, 0, .3 + f * .4, .8, .2, C.shade, .8); }
    burst(s.x, 2, s.z, C.purple, 1);
  },
  sprint(s) {
    shockwave(s.x, s.z, 3, C.yellow, .35);
    for (let i = 0; i < 20; i++) { const b = s.facing + Math.PI + rand(-.5, .5), v = rand(8, 16);
      spawn(STREAK, s.x, rand(.3, 2.6), s.z, Math.sin(b) * v, 0, Math.cos(b) * v, rand(.25, .5), .1, .03, C.yellow, 1, 0, 2, VEL); }
  },
  evasion(s) {
    for (let i = 0; i < 4; i++) arc(s.x, s.y + .6 + i * .65, s.z, i * 1.7, { r: 1.5, width: .35, a0: 0, a1: i % 2 ? 4 : -4, color: C.cyan, delay: i * .05, life: .45 });
    burst(s.x, s.y + 2, s.z, C.cyan, .8);
  },
  cloakOfShadows(s) {
    for (let i = 0; i < 26; i++) { const a = rand(TAU);
      spawn(SMOKE + SOLID, s.x + Math.sin(a) * 1.3, rand(0, .5), s.z + Math.cos(a) * 1.3, -Math.cos(a) * 3, rand(2, 5), Math.sin(a) * 3, rand(.5, .9), .7, 1.3, C.shade, .85, 0, 1.2); }
    shockwave(s.x, s.z, 3.5, C.purple, .4); burst(s.x, s.y + 2, s.z, C.violet, 1.2);
  },
  vanish(s) {
    smoke(s.x, 1.4, s.z, 34, [.13, .1, .17], 5, 2.2, 1.5, .9); sparks(s.x, 1.5, s.z, 16, C.violet, 8, .07, 5);
    shockwave(s.x, s.z, 4, C.purple, .4); burst(s.x, 1.6, s.z, C.violet, 1.2);
  },
  preparation(s) {
    decal(RUNE, s.x, s.z, 3, C.gold, 1, 1, 0, -7);
    fx(.9, k => { for (let i = 0; i < 12; i++) { const a = i / 12 * TAU - k * 6;
      bill(FLARE, s.x + Math.sin(a) * 1.5, s.y + 1.8, s.z + Math.cos(a) * 1.5, .45, i % 3 ? C.gold : C.white, (1 - k) * Math.min(1, k * 14 - i * .6)); } });
  },
};

function poof(x, z, y) {
  smoke(x, y + 1.4, z, 18, [.75, .5, .85], 3.5, 1.5, .8, .8); motes(x, y + 1.6, z, 18, C.pink, 1, 2.5, .25, 1, FLARE);
  shockwave(x, z, 2.5, C.pink, .35); burst(x, y + 1.6, z, C.pink, 1.2);
}
export function castEffect(key, s, t, from) {
  const f = CAST[key];
  if (f) f(s, t, from);
  else burst(s.x, s.y + 2, s.z, schoolColor(ABILITIES[key]?.school), 1);
}

/* ---------- reactions ---------- */
export function hitEffect(u, e) {
  const y = u.y + 1.9, big = e.crit || e.amount > 1800;
  if (e.absorbed) { fx(.3, k => bill(HEX, u.x, y, u.z, 1.4 + k * 1.4, C.ice, 1 - k)); sparks(u.x, y, u.z, 8, C.ice, 6); }
  if (!e.amount) return;
  if (e.periodic) { if (e.school === 'physical') bloodHit(u.x, y, u.z, 7); else motes(u.x, y, u.z, 6, schoolColor(e.school), .5, 1); return; }
  const c = e.school === 'physical' ? C.amber : schoolColor(e.school);
  sparks(u.x, y, u.z, big ? 18 : 7, c, big ? 12 : 8, big ? .13 : .09);
  fx(.18, k => bill(GLOW, u.x, y, u.z, 1 + k, c, (1 - k) * .8));
  if (e.name === 'Melee') { bloodHit(u.x, y, u.z, 5); gash(u.x, y, u.z, C.steel, rand(-.9, .9), .9); }
  if (big) { shockwave(u.x, u.z, 3, c, .3); burst(u.x, y, u.z, c, 1.1); shake(.2); if (e.crit) flash(c, .08); }
}
export function interruptEffect(u, color) {
  const y = u.y + 2.6;
  burst(u.x, y, u.z, color, 2); shake(.3); flash(C.white, .16); shockwave(u.x, u.z, 4, color, .4);
  fx(.55, k => { bill(RUNE, u.x, y + k * .5, u.z, 1.6 + k * 1.2, color, 1 - k); bill(STREAK, u.x, y, u.z, 2.8, C.red, 1 - k, .7, .13); bill(STREAK, u.x, y, u.z, 2.8, C.red, 1 - k, -.7, .13); });
  shards(u.x, y, u.z, 14, color, 7);
}
export function reflectEffect(u) {
  burst(u.x, u.y + 2, u.z, C.gold, 1.5); shake(.15);
  fx(.45, k => bill(HEX, u.x, 2, u.z, 2 + k * 2, C.gold, 1 - k));
}
export function dodgeEffect(u) {
  const s = rand() < .5 ? 1 : -1;
  arc(u.x, u.y + 1.7, u.z, u.facing, { r: 1.4, width: .5, a0: -2 * s, a1: 2 * s, color: C.cyan, life: .25 });
  smoke(u.x, 1.4, u.z, 4, [.3, .5, .6], 3, .8, .4, .5);
}
export function immuneEffect(u) { fx(.35, k => { bill(RING, u.x, u.y + 2, u.z, 1 + k * 1.4, C.white, 1 - k); bill(HEX, u.x, u.y + 2, u.z, 1.6, C.gold, 1 - k); }); }
export function auraEnd(u, kind, key) {
  if (key === 'lifebloom') { burst(u.x, u.y + 2.6, u.z, BLOOM, 1.2); spiral(u, BLOOM, 18, .7, 1.6); motes(u.x, u.y + 2.4, u.z, 16, BLOOM, .6, 3, .2, .8, FLARE); return; }
  if (key === 'entanglingRoots') { shards(u.x, .6, u.z, 14, BARK, 6); return; }
  if (key === 'cyclone') { smoke(u.x, 1.6, u.z, 12, [.5, .66, .55], 4, 1.2, .5, .6); return; }
  if (kind === 'absorb' || kind === 'tomb') { shards(u.x, 2, u.z, kind === 'tomb' ? 36 : 16, C.ice, 8); frostHit(u.x, 2, u.z, false); }
  else if (key === 'mooncalf') poof(u.x, u.z, u.y);
  else if (kind === 'root') { shards(u.x, .6, u.z, 14, C.ice, 6); sparks(u.x, .8, u.z, 10, C.ice, 7); }
  else if (kind === 'stealth') smoke(u.x, 1.4, u.z, 10, C.shade, 2.5, 1.3, .6, .8);
}
export function dashEffect(u) {
  const dx = u.roll?.dx ?? Math.sin(u.facing), dz = u.roll?.dz ?? Math.cos(u.facing);
  for (let i = 0; i < 4; i++) spawn(SMOKE + SOLID, u.x + rand(-.3, .3), .2, u.z + rand(-.3, .3),
    -dx * rand(1, 4), rand(.2, .7), -dz * rand(1, 4), rand(.2, .35), .25, .7, C.dust, .45, 0, 4);
}
export function perfectEffect(u) {
  fx(.5, k => {
    const e = 1 - (1 - k) ** 3;
    flat(RING, u.x, .15, u.z, .8 + e * 4.5, C.white, 1 - k); flat(WAVE, u.x, .14, u.z, .8 + e * 4, C.ice, (1 - k) * .7);
    bill(RING, u.x, u.y + 1.6, u.z, 1 + e * 2.6, C.ice, 1 - k);
  });
  burst(u.x, u.y + 1.6, u.z, C.ice, 1.3);
}
export function shiftPuff(u) {
  smoke(u.x, u.y + 1.2, u.z, 16, [.42, .55, .3], 3, 1.5, .7, .8);
  motes(u.x, u.y + 1.4, u.z, 16, LEAF, 1, 3, .22, .8, FLARE);
  shockwave(u.x, u.z, 2.6, C.poison, .3); burst(u.x, u.y + 1.6, u.z, C.poison, 1);
}
export function healEffect(u) { motes(u.x, u.y + 1.6, u.z, 3, LEAF, .6, 2, .13, .7); }
export function deathEffect(u) {
  burst(u.x, u.y + 2, u.z, C.ember, 2.5); slam(u.x, u.z, 6, C.ember); shake(.35); flash(C.ember, .2);
  motes(u.x, 1.4, u.z, 60, C.ember, 1, 5, .25, 2.2);
}
