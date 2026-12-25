// Draws the fight each frame: camera, characters and spell effects.
import { byKey, aura, ABILITIES, RUN_SPEED } from './sim.js';
import { draw, meshes, drawCharacter, beginFrame, endFrame, blend } from './render.js';
import { gl, U, setModel } from './gl.js';
import { bill, flat, line, screen, spawn, rand, updateParticles, cam, BILL, VEL,
  GLOW, DOT, RING, FLARE, RUNE, SMOKE, STREAK, SHARD, WAVE, HEX, CRACK, FILL, SOLID } from './particles.js';
import { arenaFx } from './arena.js';
import * as fx from './effects.js';

const { C } = fx;
const TAU = Math.PI * 2;
const M = new Float32Array(16);
const at = (x, y, z, ry, sx, sy, sz, rx) => setModel(M, x, y, z, ry, sx, sy, sz, rx);

/* per-match memory of what each unit looked like last frame */
const seen = new WeakMap();
function memory(game) {
  let m = seen.get(game);
  if (!m) {
    fx.reset();
    seen.set(game, m = game.match.units.map(u => ({ x: u.x, z: u.z, flash: 0, flashColor: C.white, had: new Map(), now: new Set(), tick: 0 })));
  }
  return m;
}
const stealth = u => !!aura(u, 'stealth');
const unseen = (game, u) => { const me = game.match.units[0]; return u !== me && stealth(u) && Math.hypot(u.x - me.x, u.z - me.z) > 4; };

export function onEvent(game, e) {
  game.hud.event(e);
  const mem = memory(game), { units } = game.match;
  const s = units[e.src], t = units[e.tgt];
  if (e.type === 'ability') {
    const a = ABILITIES[e.key], anim = game.anim[e.src];
    anim.spell = e.key;
    if (a.melee || a.spell || !a.self || e.key === 'cycloneCleave' || e.key === 'dreadRoar') anim.swing = 1;
    // Quiet buffs used from hiding must not give the hidden player away.
    if (!(a.self && a.keepStealth && e.key !== 'vanish' && e.key !== 'stealth' && unseen(game, s))) fx.castEffect(e.key, s, t, mem[e.src]);
  }
  if (e.type === 'swing') { game.anim[e.src].swing = 1; game.anim[e.src].spell = 'melee'; fx.swingArc(s); }
  if (e.type === 'damage') {
    fx.hitEffect(t, e);
    if (e.amount && !e.periodic) { mem[e.tgt].flash = e.crit ? .75 : .45; mem[e.tgt].flashColor = e.school === 'physical' ? C.white : fx.schoolColor(e.school); }
  }
  if (e.type === 'interrupt') fx.interruptEffect(t, fx.schoolColor(e.school));
  if (e.type === 'reflect') fx.reflectEffect(s);
  if (e.type === 'dodge') fx.dodgeEffect(t);
  if (e.type === 'immune') fx.immuneEffect(t);
  if (e.type === 'death') fx.deathEffect(t);
  if (e.type === 'gates') { fx.flash(C.gold, .1); for (const u of units) decalStart(u); }
}
function decalStart(u) { fx.burst(u.x, .5, u.z, C.gold, 1.5); }

/* ---------- things that last as long as an aura or a cast ---------- */
/* how many particles to shed this frame at `rate` per second */
const shed = (rate, dt) => (rate * dt + Math.random()) | 0;
const has = (u, key) => !!byKey(u, key);

function casting(u, time, dt) {
  const key = u.cast.key, a = ABILITIES[key], color = fx.schoolColor(a.school), k = 1 - u.cast.left / u.cast.total;
  const sin = Math.sin(u.facing), cos = Math.cos(u.facing), y = u.y + 2;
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

function auras(game, u, mem, time, dt) {
  const x = u.x, y = u.y, z = u.z;
  if (aura(u, 'stun')) {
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
  if (root) {
    const grow = Math.min(1, (root.duration - root.left) * 9);
    gl.uniform4f(U.rim, .5, .8, 1, .8);
    for (let k = 0; k < 11; k++) { const q = k * TAU / 11 + .2, r = .8 + (k % 3) * .28, h = (.7 + ((k * 7) % 5) * .22) * grow;
      draw(meshes.spike, at(x + Math.sin(q) * r, 0, z + Math.cos(q) * r, q, .5, h, .5, .38), .45); }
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
  if (aura(u, 'dot')) {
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
  const rush = u.dash;
  if (rush) for (let i = shed(50, dt); i > 0; i--) spawn(GLOW, x + rand(-.5, .5), rand(.3, 2.4), z + rand(-.5, .5), 0, 0, 0, .25, .45, .05, C.amber, .7);
}

/* translucent things are drawn after everything solid */
function shells(u, time) {
  const x = u.x, y = u.y, z = u.z;
  const absorb = aura(u, 'absorb'), reflect = aura(u, 'reflect'), cloak = has(u, 'cloakOfShadows'), tomb = has(u, 'glacierTomb');
  if (!(absorb || reflect || cloak || tomb)) return;
  gl.enable(gl.BLEND); gl.depthMask(false);
  gl.blendFunc(gl.ONE, gl.ONE);
  if (absorb) { gl.uniform1f(U.fres, 1); draw(meshes.ball, at(x, y + 1.7, z, time * .6, 1.75, 2.05, 1.75), 1, .75 + Math.sin(time * 4) * .08); }
  if (reflect) { gl.uniform1f(U.fres, 1.5); draw(meshes.ballGold, at(x, y + 1.7, z, -time * 2, 1.9, 2.1, 1.9), 1, .9); }
  if (cloak) { gl.uniform1f(U.fres, .5); draw(meshes.ballShadow, at(x, y + 1.7, z, time * 3, 1.5, 2, 1.5), 1, .9); }
  if (tomb) { gl.uniform1f(U.fres, .7); draw(meshes.ball, at(x, y + 1.8, z, .4, 1.9, 2.4, 1.9), 1, .55); }
  gl.uniform1f(U.fres, 0);
  if (tomb) {
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform4f(U.rim, .7, .9, 1, 1);
    draw(meshes.spike, at(x, y, z, .3, 2.5, 4.6, 2.5), .35, .42);
    for (let k = 0; k < 6; k++) { const q = k * TAU / 6; draw(meshes.spike, at(x + Math.sin(q) * 1.15, 0, z + Math.cos(q) * 1.15, q, 1.1, 1.7 + (k % 3) * .6, 1.1, .3), .35, .5); }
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
  const a = game.anim[i], m = mem[i];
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
  if (moved > 2 && !jumpy && u.y === 0 && !stealth(u) && (m.tick += dt) > .16) {
    m.tick = 0;
    spawn(SMOKE + SOLID, u.x - dx / step * .05, .2, u.z - dz / step * .05, rand(-.5, .5), rand(.2, .7), rand(-.5, .5), .55, .25, .85, C.dust, .45, 0, 2);
  }

  // auras that just ended get a parting effect
  m.now.clear();
  for (const q of u.auras) m.now.add(q.key);
  for (const [key, kind] of m.had) if (!m.now.has(key)) { m.had.delete(key); if (u.hp > 0 && !(kind === 'stealth' && unseen(game, u))) fx.auraEnd(u, kind, key); }
  for (const q of u.auras) m.had.set(q.key, q.kind);
  m.x = u.x; m.z = u.z;

  if (unseen(game, u)) return false;

  const faded = stealth(u);
  flat(GLOW + SOLID, u.x, .03, u.z, faded ? .9 : 1.35, C.shade, faded ? .35 : .9);
  gl.uniform4f(U.tint, m.flashColor[0], m.flashColor[1], m.flashColor[2], m.flash);
  if (i === 0) gl.uniform4f(U.rim, .45, .65, 1, .55); else gl.uniform4f(U.rim, 1, .35, .25, .65);
  if (has(u, 'redMist')) gl.uniform4f(U.rim, 1, .1, .05, 1);
  if (aura(u, 'root')?.school === 'frost' || has(u, 'chilled') || has(u, 'winterBreath')) gl.uniform4f(U.rim, .4, .8, 1, 1);

  if (has(u, 'mooncalf')) draw(meshes.calf, at(u.x, Math.abs(Math.sin(time * 3)) * .08, u.z, u.facing));
  else {
    const pose = { walk: a.walk, speed: a.speed, swing: a.swing, dead: a.dead, cast: !!u.cast, air: u.y > 0, t: time, fwd: a.fwd, side: a.side, spell: a.spell };
    if (faded) {
      // depth first, so a see-through body does not show its own insides
      gl.colorMask(false, false, false, false);
      drawCharacter(u.cls, u.x, u.y, u.z, u.facing, pose, 1);
      gl.colorMask(true, true, true, true);
      gl.uniform4f(U.rim, .55, .3, 1, 1);
      blend(true); drawCharacter(u.cls, u.x, u.y, u.z, u.facing, pose, .48); blend(false);
    } else drawCharacter(u.cls, u.x, u.y, u.z, u.facing, pose, 1);
  }
  gl.uniform4f(U.tint, 0, 0, 0, 0); gl.uniform4f(U.rim, 0, 0, 0, 0);
  return true;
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

const camNear = { x: 0, z: 0 };
export function drawScene(game, time, dt) {
  const { match } = game, [me, foe] = match.units, mem = memory(game);
  // controls.js pulls the boom in for pillars and walls; height shrinks with it so the angle stays put.
  const camAt = k => { camNear.x = me.x - Math.sin(game.camYaw) * Math.cos(game.pitch) * k; camNear.z = me.z - Math.cos(game.camYaw) * Math.cos(game.pitch) * k; return camNear; };
  const d = game.boom ?? game.dist, c = camAt(d);
  const s = fx.view.shake * fx.view.shake * 2.2, sx = Math.sin(time * 71) * s, sy = Math.sin(time * 93 + 1) * s;
  fx.view.shake = Math.max(0, fx.view.shake - dt * 1.4);
  beginFrame([c.x + sx * Math.cos(game.camYaw), 2.6 + Math.sin(game.pitch) * d + sy, c.z - sx * Math.sin(game.camYaw)], [me.x + sx * .5, 2.6 + sy * .5, me.z], time);

  // who is who, under their feet
  flat(RING, me.x, .06, me.z, 1.35, [.3, 1, .45], .55);
  if (game.target && !unseen(game, foe)) {
    flat(RING, foe.x, .07, foe.z, 1.55, C.red, .95);
    for (let k = 0; k < 4; k++) { const q = time * 1.5 + k * TAU / 4;
      flat(SHARD, foe.x + Math.sin(q) * 1.7, .08, foe.z + Math.cos(q) * 1.7, .4, C.red, 1, q + Math.PI / 2); }
  }

  match.units.forEach((u, i) => {
    if (!unit(game, u, i, mem, time, dt)) return;
    if (u.cast) casting(u, time, dt);
    auras(game, u, mem, time, dt);
  });
  for (const u of match.units) if (!unseen(game, u)) shells(u, time);

  fx.updateEffects(dt, time);
  arenaFx(time, dt);
  updateParticles(dt);
  if (fx.view.flash > .004) { screen(fx.view.flashColor, fx.view.flash); fx.view.flash *= Math.exp(-dt * 11); }
  // the world darkens at the edges, and reddens when you are close to death
  const low = me.hp > 0 && me.hp / me.maxHp < .35;
  screen(low ? C.blood : C.shade, low ? .55 + Math.sin(time * 5) * .15 : .42, 13 + SOLID);
  lights(dt);
  endFrame();
}
