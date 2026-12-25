// Draws the fight each frame: camera, characters and spell effects.
import { byKey, aura, lineOfSight, ABILITIES } from './sim.js';
import { draw, model, meshes, drawCharacter, beginFrame, blend } from './render.js';

// ---------- effects ----------
const COLOR = { frost: 'orb', fire: 'fire', arcane: 'arcane', physical: 'gold', none: 'gold' };
export function onEvent(game, e) {
  game.hud.event(e);
  const u = game.match.units[e.src ?? e.tgt];
  if (e.type === 'ability' || e.type === 'reflect' || e.type === 'petShot') {
    const a = ABILITIES[e.key] ?? { school: 'frost', spell: true };
    if (a.melee) game.anim[e.src].swing = 1;
    if ((a.spell || e.type !== 'ability') && e.src !== e.tgt) game.fx.push({ type: 'bolt', mesh: COLOR[a.school], from: e.src, to: e.tgt, age: 0, life: 0.22, size: e.type === 'petShot' ? 0.35 : 0.7 });
    if (e.key === 'glacialRing') game.fx.push({ type: 'ring', mesh: 'iceRing', x: u.x, z: u.z, age: 0, life: 0.5, size: 7 });
    if (['arcaneBurst', 'winterBreath'].includes(e.key)) game.fx.push({ type: 'ring', mesh: 'iceRing', x: u.x, z: u.z, age: 0, life: 0.35, size: 7 });
    if (['cycloneCleave', 'thunderStomp', 'dreadRoar'].includes(e.key)) game.fx.push({ type: 'ring', mesh: 'goldRing', x: u.x, z: u.z, age: 0, life: 0.35, size: 6 });
    if (e.key === 'flicker') game.fx.push({ type: 'burst', mesh: 'arcane', x: u.x, z: u.z, age: 0, life: 0.4 });
  }
  if (e.type === 'swing') game.anim[e.src].swing = 1;
  if (e.type === 'damage' && !e.periodic) {
    const t = game.match.units[e.tgt];
    game.fx.push({ type: 'burst', mesh: e.school === 'physical' ? 'blood' : COLOR[e.school], x: t.x, z: t.z, age: 0, life: 0.3 });
  }
}

export function drawScene(game, time, dt) {
  const { match, anim } = game;
  const [me, foe] = match.units;
  // Pull the camera in when a pillar is between it and the character.
  let d = game.dist;
  const camAt = k => ({ x: me.x - Math.sin(game.camYaw) * Math.cos(game.pitch) * k, z: me.z - Math.cos(game.camYaw) * Math.cos(game.pitch) * k });
  const outside = k => Math.hypot(camAt(k).x, camAt(k).z) > 27;
  while (d > 3 && (outside(d) || (game.pitch < 0.6 && !lineOfSight(me, camAt(d))))) d -= 0.5;
  const c = camAt(d);
  beginFrame([c.x, 2.6 + Math.sin(game.pitch) * game.dist, c.z], [me.x, 2.6, me.z], time);

  blend(true);
  for (const u of match.units) draw(meshes.shadow, model(u.x, 0.03, u.z), 1, 0.35);
  draw(meshes.greenRing, model(me.x, 0.06, me.z), 1, 0.8);
  if (game.target) draw(meshes.redRing, model(foe.x, 0.07, foe.z, time, 1.1, 1, 1.1), 1, 0.9);
  blend(false);

  match.units.forEach((u, i) => {
    const a = anim[i];
    const moved = Math.hypot(u.x - a.lx, u.z - a.lz) / Math.max(dt, 1e-3);
    a.lx = u.x; a.lz = u.z;
    a.speed += ((moved > 1 ? 1 : 0) - a.speed) * Math.min(1, dt * 12);
    a.walk += Math.min(moved, 9) * dt * 1.5;
    a.swing = Math.max(0, a.swing - dt * 3);
    a.dead = u.hp <= 0 ? Math.min(1, a.dead + dt * 3) : 0;
    if (byKey(u, 'mooncalf')) draw(meshes.calf, model(u.x, Math.abs(Math.sin(time * 3)) * 0.08, u.z, u.facing));
    else drawCharacter(u.cls, u.x, u.y, u.z, u.facing, { walk: a.walk, speed: a.speed, swing: a.swing, dead: a.dead, cast: !!u.cast && u.cls === 'rimecaller', air: u.y > 0, t: time });
    if (u.cast) for (let k = 0; k < 9; k++) {
      const q = time * 5 + k * 0.7, h = 0.4 + ((time * 1.4 + k / 9) % 1) * 2.6;
      draw(meshes[COLOR[ABILITIES[u.cast.key].school]], model(u.x + Math.sin(q) * 1.2, h, u.z + Math.cos(q) * 1.2, q, 0.2, 0.3, 0.2), 1);
    }
    if (aura(u, 'stun')) for (let k = 0; k < 4; k++) { const q = time * 6 + k * 1.571; draw(meshes.gold, model(u.x + Math.sin(q) * 0.6, 4.1, u.z + Math.cos(q) * 0.6, q, 0.22, 0.22, 0.22), 1); }
    if (aura(u, 'fear')) draw(meshes.arcane, model(u.x, 4.3, u.z, time * 8, 0.6, 0.6, 0.6), 1);
    if (aura(u, 'root')) for (let k = 0; k < 9; k++) { const q = k * 0.698; draw(meshes.orb, model(u.x + Math.sin(q), 0.4, u.z + Math.cos(q), q, 0.5, 1.3 + (k % 3) * 0.4, 0.5), 0.6); }
    if (u.auras.some(x => x.kind === 'absorb' || x.kind === 'reflect')) for (let k = 0; k < 8; k++) {
      const q = time * 2 + k * 0.785; draw(meshes[aura(u, 'reflect') ? 'gold' : 'orb'], model(u.x + Math.sin(q) * 1.4, 1.8 + Math.sin(q * 2) * 0.5, u.z + Math.cos(q) * 1.4, q, 0.18, 0.55, 0.18), 1);
    }
  });

  game.fx = game.fx.filter(f => {
    f.age += dt;
    const k = f.age / f.life;
    if (k >= 1) return false;
    if (f.type === 'bolt') {
      const a = match.units[f.from], b = match.units[f.to];
      for (let i = 0; i < 5; i++) { const q = Math.max(0, k - i * 0.06), s = f.size - i * f.size * 0.15;
        draw(meshes[f.mesh], model(a.x + (b.x - a.x) * q, 2 + Math.sin(q * 3.14) * 0.4, a.z + (b.z - a.z) * q, time * 9 + i, s, s, s), 1); }
    } else if (f.type === 'ring') draw(meshes[f.mesh], model(f.x, 0.15, f.z, 0, 0.5 + k * f.size, 1, 0.5 + k * f.size), 1);
    else for (let i = 0; i < 8; i++) { const a = i * 0.785, s = 0.3 * (1 - k);
      draw(meshes[f.mesh], model(f.x + Math.sin(a) * k * 2, 2 + Math.sin(i * 2) * k, f.z + Math.cos(a) * k * 2, a, s, s * 1.6, s), 1); }
    return true;
  });

  // Solid ice is drawn last so it can be seen through.
  blend(true);
  for (const u of match.units) if (byKey(u, 'glacierTomb')) draw(meshes.orb, model(u.x, 2, u.z, 0.4, 3, 4.6, 3), 1, 0.55);
  blend(false);
}

