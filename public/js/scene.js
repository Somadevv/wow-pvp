// Draws the fight each frame: camera, characters and spell effects.
import { byKey, aura, ABILITIES, RUN_SPEED } from './sim.js';
import { draw, meshes, drawCharacter, beginFrame, endFrame, blend } from './render.js';
import { gl, U, setModel } from './gl.js';
import { bill, flat, line, screen, vignette, spawn, rand, updateParticles, cam, BILL, VEL,
  GLOW, DOT, RING, FLARE, RUNE, SMOKE, STREAK, SHARD, WAVE, HEX, CRACK, FILL, SOLID } from './particles.js';
import { arenaFx } from './arena.js';
import * as fx from './effects.js';
import { setLift } from './particles.js';
import { equippedFor } from './progress.js';

const { C } = fx;
const TAU = Math.PI * 2;
const M = new Float32Array(16);
const at = (x, y, z, ry, sx, sy, sz, rx) => setModel(M, x, y, z, ry, sx, sy, sz, rx);

/* per-match memory of what each unit looked like last frame */
const seen = new WeakMap();
const remember = u => ({ x: u.x, z: u.z, y: u.y, yaw: u.facing, form: u.form, flash: 0, flashColor: C.white, had: new Map(), now: new Set(), tick: 0 });
const freshAnim = u => ({ walk: 0, speed: 0, swing: 0, dead: 0, lx: u.x, lz: u.z });
function memory(game) {
  let m = seen.get(game);
  if (!m) {
    fx.reset();
    seen.set(game, m = game.match.units.map(remember));
    m.open = game.match.prep > 0 ? 0 : 10;   // seconds since the gates opened
  }
  const { units } = game.match;
  game.anim ??= [];
  for (let i = 0; i < units.length; i++) { m[i] ??= remember(units[i]); game.anim[i] ??= freshAnim(units[i]); }
  return m;
}
const stealth = u => !!aura(u, 'stealth');
/* stealthed enemies show only within 4 yards; your own side you can always make out */
const unseen = (game, u) => { const me = game.match.units[0]; return u.team !== me.team && stealth(u) && Math.hypot(u.x - me.x, u.z - me.z) > 4; };

export function onEvent(game, e) {
  const { units } = game.match;
  // Draw it on the floor of whoever it lands on.
  const h = (units[e.tgt] ?? units[e.src])?.h ?? 0;
  fx.setFloor(h);
  play(game, e, h);
  fx.setFloor(0);
}
function play(game, e, h) {
  game.hud.event(e);
  const mem = memory(game), { units } = game.match;
  const s = fx.relative(units[e.src], h), t = fx.relative(units[e.tgt], h);
  if (e.type === 'ability') {
    const a = ABILITIES[e.key], anim = game.anim[e.src];
    if (!a || !s) return;
    anim.spell = e.key;
    if (a.melee || a.spell || !a.self || e.key === 'cycloneCleave' || e.key === 'dreadRoar') anim.swing = 1;
    // Quiet buffs used from hiding must not give the hidden player away.
    if (!(a.self && a.keepStealth && e.key !== 'vanish' && e.key !== 'stealth' && unseen(game, s))) fx.castEffect(e.key, s, t, mem[e.src]);
  }
  if (e.type === 'swing') { game.anim[e.src].swing = 1; game.anim[e.src].spell = 'melee'; fx.swingArc(s); }
  if (e.type === 'damage' && t) {
    fx.hitEffect(t, e);
    if (e.amount && !e.periodic) { mem[e.tgt].flash = e.crit ? .75 : .45; mem[e.tgt].flashColor = e.school === 'physical' ? C.white : fx.schoolColor(e.school); }
  }
  if (e.type === 'interrupt') fx.interruptEffect(t, fx.schoolColor(e.school));
  if (e.type === 'reflect') fx.reflectEffect(s);
  if (e.type === 'dodge') fx.dodgeEffect(t);
  if (e.type === 'immune') fx.immuneEffect(t);
  if (e.type === 'death') fx.deathEffect(t);
  if (e.type === 'dash' && s && !unseen(game, s)) fx.dashEffect(s);
  if (e.type === 'perfectDodge' && s && !unseen(game, s)) fx.perfectEffect(s);
  if (e.type === 'heal' && t && !unseen(game, t)) fx.healEffect(t);
  if (e.type === 'gates') { fx.flash(C.gold, .1); for (const u of units) decalStart(u); }
}
function decalStart(u) { fx.burst(u.x, u.y + .5, u.z, C.gold, 1.5); }

/* ---------- things that last as long as an aura or a cast ---------- */
/* how many particles to shed this frame at `rate` per second */
const shed = (rate, dt) => (rate * dt + Math.random()) | 0;
const has = (u, key) => !!byKey(u, key);

function casting(u, time, dt) {
  const key = u.cast.key, a = ABILITIES[key], color = fx.schoolColor(a.school), k = 1 - u.cast.left / u.cast.total;
  const sin = Math.sin(u.facing), cos = Math.cos(u.facing), y = u.y + (u.form ? 1.4 : 2);
  const sheep = key === 'mooncalf';
  for (let side = -1; side <= 1; side += 2) {
    const x = u.x + sin * .95 - cos * side * .72, z = u.z + cos * .95 + sin * side * .72;
    bill(GLOW, x, y, z, .55 + k * .9, color, .9);
    bill(FLARE, x, y, z, .5 + k * .8, sheep ? C.pink : C.ice, .9, time * 5 * side);
    for (let i = 0; i < 4; i++) { const q = time * 9 * side + i * TAU / 4, r = .45 - k * .15;
      bill(DOT, x + Math.sin(q) * r, y + Math.cos(q) * r, z + Math.sin(q + 1) * r * .5, .09, color, 1); }
    for (let i = shed(26, dt); i > 0; i--) {
      const ox = rand(-1.5, 1.5), oy = rand(-1.2, 1.5), oz = rand(-1.5, 1.5), life = .32;
      spawn(STREAK, x + ox, y + oy, z + oz, -ox / life, -oy / life, -oz / life, life, .06, .03, color, 1, 0, 0, VEL);
    }
  }
  const mx = u.x + sin * 1.2, mz = u.z + cos * 1.2;
  bill(GLOW, mx, y, mz, k * k * 1.3, color, k);
  if (a.school === 'frost') bill(SHARD, mx, y, mz, .2 + k * .65, C.ice, k, time * 3);
  flat(RUNE, u.x, .09, u.z, 2.4, color, .35 + k * .65, time * 1.3);
  flat(RING, u.x, .1, u.z, 3.4 - k * 1.2, color, k * .7);
  flat(GLOW, u.x, .08, u.z, 3, color, .3 + k * .3);
  for (let i = shed(14, dt); i > 0; i--) { const q = rand(TAU);
    spawn(DOT, u.x + Math.sin(q) * 1.6, .1, u.z + Math.cos(q) * 1.6, 0, rand(1.5, 3.5), 0, rand(.5, 1), .08, .02, color); }
  fx.light(mx, y, mz, color, 7 + k * 4, .6 + k);
}

const lifted0 = u => { const c = byKey(u, 'cyclone'); return c.duration - c.left; };
function auras(game, u, mem, time, dt) {
  const x = u.x, y = u.y, z = u.z;
  if (byKey(u, 'cyclone')) funnel(x, z, time, dt);
  if (aura(u, 'stun') && !has(u, 'cyclone')) {
    flat(RING, x, y + 3.55, z, .95, C.gold, .8);
    for (let k = 0; k < 4; k++) { const q = time * 5 + k * TAU / 4;
      bill(FLARE, x + Math.sin(q) * .8, y + 3.6 + Math.sin(time * 7 + k) * .1, z + Math.cos(q) * .8, .42, C.yellow, 1, time * 4);
      bill(GLOW, x + Math.sin(q) * .8, y + 3.6, z + Math.cos(q) * .8, .4, C.amber, .8); }
  }
  if (aura(u, 'fear')) {
    for (let k = 0; k < 5; k++) { const q = -time * 7 + k * TAU / 5, px = x + Math.sin(q) * .9, pz = z + Math.cos(q) * .9, py = y + 3.5 + Math.sin(time * 9 + k * 2) * .35;
      bill(SMOKE + SOLID, px, py, pz, .55, C.purple, .9, q); bill(GLOW, px, py, pz, .3, C.violet, 1); }
    for (let i = shed(14, dt); i > 0; i--) spawn(SMOKE, x + rand(-.6, .6), rand(.3, 2), z + rand(-.6, .6), 0, rand(1, 2.5), 0, .7, .5, .1, C.purple, .8);
  }
  if (aura(u, 'incap') && !has(u, 'mooncalf')) {
    const c = has(u, 'blind') ? C.yellow : C.pink;
    for (let k = 0; k < 3; k++) { const q = time * 2.2 + k * TAU / 3;
      bill(RING, x + Math.sin(q) * .7, y + 3.5 + ((time * .5 + k / 3) % 1) * .7, z + Math.cos(q) * .7, .16 + ((time * .5 + k / 3) % 1) * .2, c, .9); }
    if (has(u, 'blind')) bill(SMOKE + SOLID, x, y + 2.8, z, .9, [.55, .5, .25], .6, time);
    else if (has(u, 'gouge')) for (let k = -1; k <= 1; k += 2) bill(STREAK, x + cam.rx * k * .3, y + 2.75, z + cam.rz * k * .3, .3, C.white, 1, time * 6, .25);
  }
  if (has(u, 'mooncalf')) {
    for (let k = 0; k < 4; k++) { const q = time * 2 + k * TAU / 4;
      bill(FLARE, x + Math.sin(q) * 1.1, y + 2.3 + Math.sin(time * 3 + k) * .25, z + Math.cos(q) * 1.1, .3, C.pink, 1, time); }
    flat(RUNE, x, .09, z, 1.7, C.pink, .5, -time);
    for (let i = shed(5, dt); i > 0; i--) spawn(DOT, x + rand(-.7, .7), 1.5, z + rand(-.7, .7), 0, rand(1, 2), 0, .8, .09, .02, C.poison);
  }
  const root = aura(u, 'root');
  if (root?.key === 'entanglingRoots') vines(x, z, root, time, dt);
  else if (root) {
    const grow = Math.min(1, (root.duration - root.left) * 9);
    gl.uniform4f(U.rim, .5, .8, 1, .8);
    for (let k = 0; k < 11; k++) { const q = k * TAU / 11 + .2, r = .8 + (k % 3) * .28, h = (.7 + ((k * 7) % 5) * .22) * grow;
      draw(meshes.spike, at(x + Math.sin(q) * r, u.h, z + Math.cos(q) * r, q, .5, h, .5, .38), .45); }
    gl.uniform4f(U.rim, 0, 0, 0, 0);
    flat(CRACK, x, .08, z, 2.6, C.frost, .9); flat(GLOW, x, .07, z, 2.8, C.deep, .7);
    for (let i = shed(8, dt); i > 0; i--) spawn(FLARE, x + rand(-1.2, 1.2), rand(.1, 1.6), z + rand(-1.2, 1.2), 0, .3, 0, .4, .2, .02, C.ice);
  }
  if (aura(u, 'slow') && !root) {
    const s = aura(u, 'slow'), c = s.school === 'frost' ? C.frost : s.school === 'nature' ? C.poison : C.amber;
    flat(RING, x, .1, z, 1.2, c, .45);
    for (let i = shed(12, dt); i > 0; i--) { const q = rand(TAU);
      spawn(GLOW, x + Math.sin(q) * .9, .25, z + Math.cos(q) * .9, 0, rand(.2, .9), 0, .6, .25, .05, c, .8); }
  }
  if (has(u, 'moonfire')) {
    flat(RING, x, .12, z, 1.05, MOON, .6); bill(GLOW, x, y + 1.9, z, 1.1 + Math.sin(time * 8) * .15, MOON, .35);
    for (let i = shed(10, dt); i > 0; i--) spawn(FLARE, x + rand(-.6, .6), y + rand(.8, 3), z + rand(-.6, .6), 0, rand(.4, 1.4), 0, .5, .26, .03, MOON, .9);
  }
  if (u.auras.some(a => a.kind === 'dot' && a.key !== 'moonfire')) {
    flat(RING, x, .11, z, .95 + Math.sin(time * 6) * .1, C.red, .8);
    for (let i = shed(22, dt); i > 0; i--) spawn(DOT + SOLID, x + rand(-.6, .6), y + rand(1.2, 2.6), z + rand(-.6, .6), 0, rand(1), 0, .7, .17, .07, C.red, 1, 9);
    for (let i = shed(5, dt); i > 0; i--) spawn(GLOW, x + rand(-.4, .4), y + rand(1, 2.4), z + rand(-.4, .4), 0, .5, 0, .4, .5, .1, C.red, .9);
  }
  if (has(u, 'crippled')) { bill(STREAK, x, y + 3.3, z, .5, C.red, .9, .8, .2); bill(STREAK, x, y + 3.3, z, .5, C.red, .9, -.8, .2); }
  if (has(u, 'sliceAndDice')) for (let k = 0; k < 2; k++) { const q = time * 6 + k * Math.PI;
    bill(SHARD, x + Math.sin(q) * 1.05, y + 1.3, z + Math.cos(q) * 1.05, .3, C.yellow, .9, q);
    line(STREAK, x + Math.sin(q - .8) * 1.05, y + 1.3, z + Math.cos(q - .8) * 1.05, x + Math.sin(q) * 1.05, y + 1.3, z + Math.cos(q) * 1.05, .07, C.poison, .8); }
  if (has(u, 'redMist')) {
    flat(GLOW, x, .09, z, 2.2, C.red, .6);
    for (let i = shed(26, dt); i > 0; i--) spawn(SMOKE, x + rand(-.7, .7), rand(.2, 2), z + rand(-.7, .7), 0, rand(1.5, 4), 0, rand(.3, .6), .55, .08, C.red, .7);
  }
  if (has(u, 'sprint')) for (let i = shed(u.moving ? 40 : 6, dt); i > 0; i--)
    spawn(STREAK, x + rand(-.5, .5), y + rand(.3, 2.4), z + rand(-.5, .5), Math.sin(u.facing) * 8, 0, Math.cos(u.facing) * 8, .22, .06, .02, C.yellow, .9, 0, 0, VEL);
  if (has(u, 'evasion')) for (let k = 0; k < 3; k++) { const q = time * 9 + k * TAU / 3;
    line(STREAK, x + Math.sin(q - 1) * 1.1, y + 1 + k * .6, z + Math.cos(q - 1) * 1.1, x + Math.sin(q) * 1.1, y + 1.1 + k * .6, z + Math.cos(q) * 1.1, .09, C.cyan, .8); }
  if (stealth(u)) {
    flat(RING, x, .09, z, 1.1, C.purple, .5);
    for (let i = shed(5, dt); i > 0; i--) spawn(SMOKE + SOLID, x + rand(-.5, .5), rand(.1, .7), z + rand(-.5, .5), 0, .5, 0, .9, .3, .8, C.shade, .4);
  }
  if (has(u, 'barkskin')) for (let k = 0; k < 7; k++) { const q = time * 1.6 + k * TAU / 7;
    bill(SHARD + SOLID, x + Math.sin(q) * 1.15, y + .8 + (k % 3) * .7, z + Math.cos(q) * 1.15, .38, BARK, .95, 1.571);
    bill(GLOW, x + Math.sin(q) * 1.15, y + .8 + (k % 3) * .7, z + Math.cos(q) * 1.15, .3, C.amber, .35); }
  if (has(u, 'swiftness')) { flat(RUNE, x, .1, z, 1.8, C.cyan, .7, time * 3);
    for (let i = shed(22, dt); i > 0; i--) { const q = rand(TAU); spawn(STREAK, x + Math.sin(q), rand(.2, 1.4), z + Math.cos(q), 0, rand(3, 6), 0, .3, .07, .02, C.cyan, .9, 0, 0, VEL); } }
  if (u.surge > 0) {
    const k = Math.min(1, u.surge * 3);
    flat(RING, x, .13, z, 1.45 + Math.sin(time * 14) * .12, C.ice, .85 * k); bill(GLOW, x, y + 1.5, z, 1.9, C.frost, .38 * k);
    for (let i = shed(24, dt); i > 0; i--) spawn(DOT, x + rand(-.7, .7), y + rand(.1, 2.4), z + rand(-.7, .7), 0, rand(1.5, 4), 0, .4, .1, .02, C.ice, 1);
  }
  if (u.roll) {
    /* pale blue wake, laid from where the unit was last frame */
    for (const [h, w] of [[.5, .3], [1.4, .55], [2.2, .22]]) spawn(STREAK, x, y + h, z, u.roll.dx * 14, 0, u.roll.dz * 14, .2, w, .04, C.ice, .75, 0, 8, VEL);
    line(STREAK, mem.x - (x - mem.x) * 2, y + 1.2, mem.z - (z - mem.z) * 2, x, y + 1.2, z, .9, C.frost, .5);
  }
  hots(u, time, dt);
  const rush = u.dash;
  if (rush) for (let i = shed(50, dt); i > 0; i--) spawn(GLOW, x + rand(-.5, .5), rand(.3, 2.4), z + rand(-.5, .5), 0, 0, 0, .25, .45, .05, C.amber, .7);
}

const MOON = [.72, .7, 1], LEAF = [.45, .85, .25], BLOOM = [1, .62, .82], BARK = [.45, .3, .16], VINE = [.24, .42, .14], WIND = [.55, .75, .62];
function funnel(x, z, time, dt) {
  for (let i = 0; i < 6; i++) flat(RING, x, .2 + i * .75, z, .7 + i * .24 + Math.sin(time * 9 + i) * .1, i % 2 ? WIND : C.cyan, .5, time * 6);
  for (let k = 0; k < 14; k++) { const f = k / 14, q = time * 11 + k * 1.9, r = .7 + f * 1.3;
    bill(SHARD + SOLID, x + Math.sin(q) * r, .3 + f * 4.2, z + Math.cos(q) * r, .2, k % 3 ? LEAF : WIND, .9, q); }
  for (let i = shed(26, dt); i > 0; i--) { const q = rand(TAU);
    spawn(SMOKE + SOLID, x + Math.sin(q), rand(.1, 3), z + Math.cos(q), Math.cos(q) * 6, rand(1, 3), -Math.sin(q) * 6, .45, .5, 1, WIND, .35, 0, 3); }
}
/* brambles twisting up round the legs */
function vines(x, z, root, time, dt) {
  const grow = Math.min(1, (root.duration - root.left) * 7);
  for (let k = 0; k < 7; k++) {
    let q = k * TAU / 7, px = x + Math.sin(q) * 1.45, py = 0, pz = z + Math.cos(q) * 1.45;
    for (let i = 1; i <= 5 * grow; i++) {
      const f = i / 5, r = 1.45 - f * .85, a = q + f * 2.1 + Math.sin(time * 3 + k) * .08;
      const nx = x + Math.sin(a) * r, ny = Math.sin(f * 2.2) * (1.2 + (k % 3) * .3), nz = z + Math.cos(a) * r;
      line(STREAK + SOLID, px, py, pz, nx, ny, nz, .2 * (1 - f * .6), VINE, 1);
      line(STREAK, px, py, pz, nx, ny, nz, .07, LEAF, .7);
      if (i % 2) bill(SHARD + SOLID, nx, ny, nz, .24, LEAF, 1, a * 2);
      px = nx; py = ny; pz = nz;
    }
  }
  flat(CRACK, x, .08, z, 2.6, LEAF, .8); flat(GLOW, x, .07, z, 2.4, VINE, .7);
  for (let i = shed(5, dt); i > 0; i--) spawn(DOT, x + rand(-1.2, 1.2), rand(.1, 1.2), z + rand(-1.2, 1.2), 0, .5, 0, .6, .09, .02, LEAF);
}
/* heal-over-time markers: a badge over the head for each, with a ring that closes as it runs out */
function hots(u, time, dt) {
  let count = 0;
  for (const a of u.auras) if (a.kind === 'hot') count++;
  if (!count) return;
  const top = u.y + (u.form === 'cat' ? 2.7 : u.form ? 3.3 : 4.15);
  let n = 0;
  for (const a of u.auras) {
    if (a.kind !== 'hot') continue;
    const off = (n++ - (count - 1) / 2) * .62, x = u.x + cam.rx * off, z = u.z + cam.rz * off, left = Math.max(0, a.left / a.duration);
    const color = a.key === 'lifebloom' ? BLOOM : a.key === 'regrowth' ? C.gold : LEAF;
    bill(GLOW + SOLID, x, top, z, .34, C.shade, .8);
    bill(RING, x, top, z, .2 + left * .14, color, .9);
    if (a.key === 'lifebloom') { for (let i = 0; i < 5; i++) { const q = i * TAU / 5 + time * 1.5;
      bill(DOT, x + cam.rx * Math.sin(q) * .12, top + Math.cos(q) * .12, z + cam.rz * Math.sin(q) * .12, .09, BLOOM, 1); } bill(DOT, x, top, z, .07, C.yellow, 1); }
    else if (a.key === 'regrowth') { bill(STREAK, x, top, z, .2, C.gold, 1, 1.571, .35); bill(STREAK, x, top, z, .2, C.gold, 1, 0, .35); }
    else bill(SHARD, x, top, z, .2, LEAF, 1, .8, 1.7);
  }
  if (has(u, 'rejuvenation')) for (let k = 0; k < 3; k++) { const q = time * 2.6 + k * TAU / 3, h = (time * .7 + k / 3) % 1;
    bill(SHARD, u.x + Math.sin(q) * .95, u.y + .2 + h * 2.4, u.z + Math.cos(q) * .95, .18, LEAF, Math.sin(h * Math.PI), q * 2, 1.6); }
  if (has(u, 'lifebloom')) flat(RING, u.x, .12, u.z, 1.2 + Math.sin(time * 5) * .08, BLOOM, .5);
  if (has(u, 'regrowth')) for (let i = shed(9, dt); i > 0; i--) spawn(FLARE, u.x + rand(-.8, .8), rand(.1, .8), u.z + rand(-.8, .8), 0, rand(.6, 1.6), 0, .7, .2, .03, C.gold, .9);
}

/* translucent things are drawn after everything solid */
function shells(u, time, base) {
  const x = u.x, y = u.y, z = u.z, Y = base + y;
  const absorb = aura(u, 'absorb'), reflect = aura(u, 'reflect'), cloak = has(u, 'cloakOfShadows'), tomb = has(u, 'glacierTomb');
  if (!(absorb || reflect || cloak || tomb)) return;
  gl.enable(gl.BLEND); gl.depthMask(false);
  gl.blendFunc(gl.ONE, gl.ONE);
  if (absorb) { gl.uniform1f(U.fres, 1); draw(meshes.ball, at(x, Y + 1.7, z, time * .6, 1.75, 2.05, 1.75), 1, .75 + Math.sin(time * 4) * .08); }
  if (reflect) { gl.uniform1f(U.fres, 1.5); draw(meshes.ballGold, at(x, Y + 1.7, z, -time * 2, 1.9, 2.1, 1.9), 1, .9); }
  if (cloak) { gl.uniform1f(U.fres, .5); draw(meshes.ballShadow, at(x, Y + 1.7, z, time * 3, 1.5, 2, 1.5), 1, .9); }
  if (tomb) { gl.uniform1f(U.fres, .7); draw(meshes.ball, at(x, Y + 1.8, z, .4, 1.9, 2.4, 1.9), 1, .55); }
  gl.uniform1f(U.fres, 0);
  if (tomb) {
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform4f(U.rim, .7, .9, 1, 1);
    draw(meshes.spike, at(x, Y, z, .3, 2.5, 4.6, 2.5), .35, .42);
    for (let k = 0; k < 6; k++) { const q = k * TAU / 6; draw(meshes.spike, at(x + Math.sin(q) * 1.15, base, z + Math.cos(q) * 1.15, q, 1.1, 1.7 + (k % 3) * .6, 1.1, .3), .35, .5); }
    gl.uniform4f(U.rim, 0, 0, 0, 0);
    bill(GLOW, x, y + 2, z, 3, C.frost, .3);
    for (let k = 0; k < 4; k++) bill(FLARE, x + Math.sin(k * 2.2) * 1.3, y + 1 + k * .8, z + Math.cos(k * 2.2) * 1.3, .45 * Math.max(0, Math.sin(time * 3 + k * 2)), C.white, 1);
    flat(CRACK, x, .08, z, 3, C.frost, .8); flat(GLOW, x, .07, z, 3.4, C.deep, .7);
  }
  gl.depthMask(true); gl.disable(gl.BLEND);
  if (absorb) {
    for (let k = 0; k < 5; k++) { const q = time * 1.8 + k * TAU / 5;
      bill(SHARD, x + Math.sin(q) * 1.75, y + 1.7 + Math.sin(q * 2 + k) * .6, z + Math.cos(q) * 1.75, .28, C.ice, .9, 1.571); }
    flat(HEX, x, .09, z, 2, C.frost, .5, time * .5);
  }
  if (reflect) bill(HEX, x + Math.sin(u.facing) * 1.6, y + 2, z + Math.cos(u.facing) * 1.6, 1.2, C.gold, .7);
}

function unit(game, u, i, mem, time, dt) {
  const a = game.anim[i], m = mem[i], me = game.match.units[0], ally = u.team === me.team;
  // models turn smoothly; where the unit really faces changes at once
  m.yaw += Math.atan2(Math.sin(u.facing - m.yaw), Math.cos(u.facing - m.yaw)) * Math.min(1, dt * 16);
  const dx = u.x - a.lx, dz = u.z - a.lz, step = Math.max(dt, 1e-3);
  const moved = Math.hypot(dx, dz) / step;
  a.lx = u.x; a.lz = u.z;
  // velocity in the character's own frame, for leaning and strafing
  const sin = Math.sin(u.facing), cos = Math.cos(u.facing), jumpy = moved > 80;
  const fwd = jumpy ? 0 : Math.max(-1, Math.min(1, (dx * sin + dz * cos) / step / RUN_SPEED));
  const side = jumpy ? 0 : Math.max(-1, Math.min(1, (-dx * cos + dz * sin) / step / RUN_SPEED));
  const ease = Math.min(1, dt * 12);
  a.fwd = (a.fwd ?? 0) + (fwd - (a.fwd ?? 0)) * ease;
  a.side = (a.side ?? 0) + (side - (a.side ?? 0)) * ease;
  a.speed += ((moved > 1 ? 1 : 0) - a.speed) * ease;
  a.walk += Math.min(moved, 9) * dt * 1.5;
  a.swing = Math.max(0, a.swing - dt * 3);
  a.dead = u.hp <= 0 ? Math.min(1, a.dead + dt * 3) : 0;
  m.flash = Math.max(0, m.flash - dt * 4);
  if (u.form !== m.form) { m.form = u.form; if (u.hp > 0 && !unseen(game, u)) fx.shiftPuff(u); }
  if (moved > 2 && !jumpy && !u.air && !stealth(u) && (m.tick += dt) > .16) {
    m.tick = 0;
    spawn(SMOKE + SOLID, u.x - dx / step * .05, u.h + .2, u.z - dz / step * .05, rand(-.5, .5), rand(.2, .7), rand(-.5, .5), .55, .25, .85, C.dust, .45, 0, 2);
  }

  // auras that just ended get a parting effect
  m.now.clear();
  for (const q of u.auras) m.now.add(q.key);
  for (const [key, kind] of m.had) if (!m.now.has(key)) { m.had.delete(key); if (u.hp > 0 && !(kind === 'stealth' && unseen(game, u))) fx.auraEnd(u, kind, key); }
  for (const q of u.auras) m.had.set(q.key, q.kind);

  if (unseen(game, u)) return false;

  const faded = stealth(u);
  const lifted = byKey(u, 'cyclone') ? Math.min(1, (lifted0(u)) * 4) : 0;
  const y = u.y + lifted * 1.5 + Math.sin(time * 4) * .2 * lifted, yaw = m.yaw + lifted * time * 6;
  flat(GLOW + SOLID, u.x, u.h + .03, u.z, faded ? .9 : 1.35, C.shade, faded ? .35 : .9);
  gl.uniform4f(U.tint, m.flashColor[0], m.flashColor[1], m.flashColor[2], m.flash);
  if (ally) gl.uniform4f(U.rim, .45, .9, .7, .55); else gl.uniform4f(U.rim, 1, .35, .25, .65);
  if (u.surge > 0) gl.uniform4f(U.rim, .7, .9, 1, 1.3);
  if (has(u, 'redMist')) gl.uniform4f(U.rim, 1, .1, .05, 1);
  if (aura(u, 'root')?.school === 'frost' || has(u, 'chilled') || has(u, 'winterBreath')) gl.uniform4f(U.rim, .4, .8, 1, 1);

  if (has(u, 'mooncalf')) draw(meshes.calf, at(u.x, u.h + Math.abs(Math.sin(time * 3)) * .08, u.z, m.yaw));
  else {
    const pose = { id: i, team: u.team, form: u.form, roll: u.roll, walk: a.walk, speed: a.speed, swing: a.swing, dead: a.dead, cast: !!u.cast, air: u.air > 0 || lifted > 0, skin: i === 0 ? equippedFor(u.cls) : undefined, t: time, fwd: a.fwd, side: a.side, spell: a.spell };
    if (faded) {
      // depth first, so a see-through body does not show its own insides
      gl.colorMask(false, false, false, false);
      drawCharacter(u.cls, u.x, y, u.z, yaw, pose, 1);
      gl.colorMask(true, true, true, true);
      gl.uniform4f(U.rim, .55, .3, 1, 1);
      blend(true); drawCharacter(u.cls, u.x, y, u.z, yaw, pose, .48); blend(false);
    } else drawCharacter(u.cls, u.x, y, u.z, yaw, pose, 1);
  }
  gl.uniform4f(U.tint, 0, 0, 0, 0); gl.uniform4f(U.rim, 0, 0, 0, 0);
  return true;
}

/* who is who: green under your side, red under theirs, and clear marks on your target and partner */
const MINE = [.3, 1, .45], MATE = [.2, 1, .75];
function markers(game, time) {
  const { units } = game.match, me = units[0];
  const target = game.target === false ? null : units[me.target];
  for (const u of units) {
    if (u.hp <= 0 || unseen(game, u)) continue;
    const ally = u.team === me.team;
    setLift(u.h);
    const y = u.y - u.h;
    if (u.id === me.focus && u !== me) {
      // your focus: a gold triangle turning at their feet
      for (let k = 0; k < 3; k++) { const q = -time * 1.2 + k * TAU / 3;
        flat(SHARD, u.x + Math.sin(q) * 2.3, .085, u.z + Math.cos(q) * 2.3, .42, C.gold, 1, q - Math.PI / 2); }
    }
    flat(RING, u.x, .06, u.z, u === me ? 1.35 : 1.45, ally ? MINE : C.red, u === me ? .6 : .85);
    if (u === me) flat(SHARD, u.x + Math.sin(u.facing) * 1.65, .07, u.z + Math.cos(u.facing) * 1.65, .34, MINE, .9, u.facing - Math.PI / 2);
    else if (ally) {
      flat(RING, u.x, .065, u.z, 1.78, MATE, .5);
      // a small diamond over your partner, visible through pillars' worth of chaos
      const h = y + (u.form === 'cat' ? 3.3 : 4.75);
      bill(SHARD + SOLID, u.x, h, u.z, .34, MATE, .95, 1.571, 1.7); bill(GLOW, u.x, h, u.z, .7, MATE, .5);
    }
    if (u === target && u !== me) {
      const color = ally ? MATE : C.red;
      for (let k = 0; k < 4; k++) { const q = time * 1.5 + k * TAU / 4;
        flat(SHARD, u.x + Math.sin(q) * 1.95, .08, u.z + Math.cos(q) * 1.95, .5, color, 1, q + Math.PI / 2); }
      if (!ally) {
        const h = y + (u.form === 'cat' ? 3.5 : 4.95) + Math.sin(time * 5) * .16;
        for (const d of [-1, 1]) line(STREAK, u.x + cam.rx * d * .45, h + .45, u.z + cam.rz * d * .45, u.x, h, u.z, .17, color, 1);
        bill(GLOW, u.x, h + .2, u.z, .75, color, .55);
      }
    }
  }
  setLift(0);
}

/* the four brightest lights this frame go to the shader */
const lp = new Float32Array(16), lc = new Float32Array(12);
function lights(dt) {
  const L = fx.view.lights;
  lp.fill(1); lc.fill(0);
  for (const l of L) l.power = l.strength * (l.life ? Math.max(0, 1 - l.age / l.life) : 1);
  L.sort((a, b) => b.power - a.power);
  for (let i = 0; i < Math.min(4, L.length); i++) {
    const l = L[i];
    lp[i * 4] = l.x; lp[i * 4 + 1] = l.y; lp[i * 4 + 2] = l.z; lp[i * 4 + 3] = l.radius;
    for (let k = 0; k < 3; k++) lc[i * 3 + k] = l.color[k] * l.power;
  }
  gl.uniform4fv(U.lp, lp); gl.uniform3fv(U.lc, lc);
  // continuous lights are re-added every frame; flashes age out
  let j = 0;
  for (const l of L) { l.age += dt; if (l.age < l.life) L[j++] = l; }
  L.length = j;
}

export function drawScene(game, time, dt) {
  const { match } = game, me = match.units[0], mem = memory(game);
  mem.open = match.prep > 0 ? 0 : Math.min(10, mem.open + dt);
  const s = fx.view.shake * fx.view.shake * 2.2, sx = Math.sin(time * 71) * s, sy = Math.sin(time * 93 + 1) * s;
  fx.view.shake = Math.max(0, fx.view.shake - dt * (game.fixed ? 1.5 : 1.4));
  const d = game.boom ?? game.dist, flat = Math.cos(game.pitch) * d, sin = Math.sin(game.camYaw), cos = Math.cos(game.camYaw);
  // The fixed view looks at its own eased point; the follow view at the character (with its boom pulled in by controls.js).
  const at = game.fixed ? game.at : me, up = (game.fixed ? 1 : 2.6) + at.y;
  const eye = [at.x - sin * flat + sx * cos, up + Math.sin(game.pitch) * d + sy, at.z - cos * flat - sx * sin];
  // Whoever must stay in sight: stonework in front of them is drawn faint.
  const keep = (game.fixed ? match.units.filter(u => u.hp > 0 && !unseen(game, u)) : [me]).map(u => [u.x, u.y + 2, u.z]);
  beginFrame(eye, [at.x + sx * .5, up + sy * .5, at.z], time, mem.open, match.map, keep);

  markers(game, time);

  match.units.forEach((u, i) => {
    if (!unit(game, u, i, mem, time, dt)) { mem[i].x = u.x; mem[i].z = u.z; return; }
    // ground effects are written for a flat floor: raise them to this unit's
    fx.setFloor(u.h);
    const v = fx.relative(u, u.h);
    if (u.cast) casting(v, time, dt);
    auras(game, v, mem[i], time, dt);
    fx.setFloor(0);
    mem[i].x = u.x; mem[i].z = u.z;
  });
  for (const u of match.units) if (!unseen(game, u)) { fx.setFloor(u.h); shells(fx.relative(u, u.h), time, u.h); }
  fx.setFloor(0);

  fx.updateEffects(dt, time);
  arenaFx(time, dt);
  updateParticles(dt);
  if (fx.view.flash > .004) { screen(fx.view.flashColor, fx.view.flash); fx.view.flash *= Math.exp(-dt * 11); }
  // the world darkens at the edges, and reddens when you are close to death
  const low = me.hp > 0 && me.hp / me.maxHp < .35;
  vignette(low ? C.blood : C.shade, low ? .55 + Math.sin(time * 5) * .15 : .42, 13 + SOLID);
  lights(dt);
  endFrame();
}
