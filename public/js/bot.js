// The bot only reacts to what it saw a reaction-time ago, so it can be juked.
import { ABILITIES, PILLARS, use, stopCast, setMove, dist, facingTo, lineOfSight, aura, byKey, controlled } from './sim.js';

export const LEVELS = {
  easy: { react: [0.42, 0.65], kickChance: 0.6, fakes: 0.05, think: 0.4 },
  normal: { react: [0.28, 0.48], kickChance: 0.88, fakes: 0.25, think: 0.22 },
  hard: { react: [0.2, 0.34], kickChance: 0.96, fakes: 0.45, think: 0.12 },
};

export function createBot(id, level = 'normal', seed = 1) {
  return { id, level: LEVELS[level], seed: seed * 7919 + 13, history: [], kickAt: null, seenCast: null, patience: 0,
    nextThink: 0, ccSince: null, react: 0.35, fakeAt: null, myCast: null, strafe: 1, strafeFor: 0, pressedKick: false };
}

const rand = b => (b.seed = (b.seed * 16807) % 2147483647) / 2147483647;
const between = (b, [lo, hi]) => lo + rand(b) * (hi - lo);

// What the enemy was doing `react` seconds ago.
function perceived(b, time) {
  for (let i = b.history.length - 1; i >= 0; i--) if (b.history[i].t <= time - b.react) return b.history[i];
  return null;
}

function interrupts(m, b, me, foe) {
  const kick = me.cls === 'rimecaller' ? 'spellbreak' : 'gagStrike';
  const see = perceived(b, m.time);
  const cast = see?.cast;
  if (cast && cast.id !== b.seenCast) {
    b.seenCast = cast.id;
    b.kickAt = null;
    if (rand(b) < b.level.kickChance) {
      // Aim somewhere into the cast; each time it gets faked it waits a bit longer.
      const depth = Math.min(0.85, 0.28 + b.patience + rand(b) * 0.45);
      b.kickAt = Math.max(cast.start + b.react, Math.min(cast.start + cast.total - 0.12, cast.start + cast.total * depth));
      b.react = between(b, b.level.react);
    }
  }
  if (b.kickAt === null || m.time < b.kickAt) return false;
  if (!cast) { b.kickAt = null; return false; }
  if (!use(m, me.id, kick, { dry: true }).ok) {
    if (m.time > cast.start + cast.total) b.kickAt = null;
    return false;
  }
  b.kickAt = null;
  const real = !!foe.cast;
  use(m, me.id, kick);
  b.patience = real ? Math.max(0, b.patience - 0.05) : Math.min(0.35, b.patience + 0.12);
  return true;
}

const press = (m, b, key) => use(m, b.id, key).ok;

function mageThink(m, b, me, foe, d) {
  const hp = me.hp / me.maxHp, held = aura(foe, 'root') || aura(foe, 'stun');
  if (me.cast) return;
  if (hp < 0.22 && press(m, b, 'glacierTomb')) return;
  if (byKey(me, 'glacierTomb')) { if (hp > 0.22 && rand(b) < 0.05) press(m, b, 'glacierTomb'); return; }
  if (d < 9 && !held && press(m, b, 'glacialRing')) return;
  if (d < 7 && aura(me, 'root') === undefined && !held && me.cooldowns.glacialRing > 2 && rand(b) < 0.5) {
    me.facing = facingTo(foe, me);
    if (press(m, b, 'flicker')) return;
  }
  if (!me.auras.some(a => a.kind === 'absorb') && press(m, b, 'frostAegis')) return;
  me.facing = facingTo(me, foe);
  if (byKey(foe, 'mooncalf')) {
    return; // let the crowd control run while setting up
  }
  if (aura(foe, 'root') && press(m, b, 'shard')) return;
  if (d < 11 && press(m, b, 'winterBreath')) return;
  if ((d > 9 || held) && press(m, b, 'rimeLance')) return;
  if (press(m, b, 'cinderSnap')) return;
  press(m, b, 'shard');
}

function fighterThink(m, b, me, foe, d) {
  const hp = me.hp / me.maxHp, see = perceived(b, m.time);
  me.facing = facingTo(me, foe);
  if (see?.cast && me.cooldowns.gagStrike > 0 && rand(b) < 0.6 && press(m, b, 'mirrorGuard')) return;
  if (press(m, b, 'rush')) return;
  if ((aura(foe, 'root') === undefined) && press(m, b, 'harrierLeap')) return;
  if (press(m, b, 'headsman')) return;
  if (d < 5 && !byKey(foe, 'severTendon') && press(m, b, 'severTendon')) return;
  if (press(m, b, 'cripplingStrike')) return;
  if (see?.cast && me.cooldowns.gagStrike > 3 && press(m, b, 'dreadRoar')) return;
  if (press(m, b, 'cycloneCleave')) return;
}

// Free itself from crowd control, but only after noticing it.
function escape(m, b, me, foe, d) {
  const cc = controlled(me) ?? (d > 12 && me.cls === 'ironsworn' ? aura(me, 'root') : null);
  if (!cc) { b.ccSince = null; return; }
  b.ccSince ??= m.time;
  if (m.time - b.ccSince < b.react + 0.15 || cc.left < 2) return;
  if (me.cls === 'ironsworn' && press(m, b, 'redMist')) return;
  if (cc.kind === 'stun' && press(m, b, 'flicker')) return;
  if (me.hp / me.maxHp < 0.65 || (me.cls === 'ironsworn' && d > 12)) press(m, b, 'trinket');
}

// Head for a point, going around whichever pillar is in the way.
function steer(me, goal) {
  if (!lineOfSight(me, goal)) {
    const p = PILLARS.filter(q => !lineOfSight(me, goal) && Math.hypot(q.x - me.x, q.z - me.z) < dist(me, goal))
      .sort((a, c) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(c.x - me.x, c.z - me.z))[0];
    if (p) {
      const a = facingTo(me, goal), side = Math.sin(a) * (p.z - me.z) - Math.cos(a) * (p.x - me.x) > 0 ? 1 : -1;
      const to = facingTo(me, { x: p.x + Math.cos(a) * side * (p.r + 2), z: p.z - Math.sin(a) * side * (p.r + 2) });
      return [Math.sin(to), Math.cos(to)];
    }
  }
  return [goal.x - me.x, goal.z - me.z];
}

function move(m, b, me, foe, d, dt) {
  if (me.cast || byKey(me, 'glacierTomb')) return setMove(m, me.id, 0, 0);
  if ((b.strafeFor -= dt) <= 0) { b.strafe = rand(b) < 0.5 ? -1 : 1; b.strafeFor = 0.8 + rand(b) * 1.8; }
  let v = [0, 0];
  if (m.prep > 0) v = [0, 0];
  else if (me.cls === 'ironsworn') { if (d > 3.2 || !lineOfSight(me, foe)) v = steer(me, foe); }
  else {
    const hurt = me.hp / me.maxHp < 0.35;
    const want = aura(foe, 'root') ? 16 : 22;
    const away = facingTo(foe, me);
    if (hurt && !byKey(foe, 'mooncalf') && (me.locks.frost > 0 || (d < 10 && !aura(foe, 'root')))) {
      // Put a pillar between us.
      const spot = PILLARS.map(p => { const a = facingTo(foe, p); return { x: p.x + Math.sin(a) * (p.r + 1.5), z: p.z + Math.cos(a) * (p.r + 1.5) }; })
        .sort((a, c) => dist(me, a) - dist(me, c))[0];
      if (dist(me, spot) > 1) v = steer(me, spot);
    } else if (!lineOfSight(me, foe)) v = steer(me, foe);
    else if (d < want && (d < 12 || aura(foe, 'root'))) {
      // Kite in a circle so we do not get pinned against the wall.
      const out = away + b.strafe * (Math.hypot(me.x, me.z) > 20 ? 1.6 : 0.35);
      v = [Math.sin(out), Math.cos(out)];
    } else if (d > 28) v = steer(me, foe);
    if (v[0] || v[1]) me.facing = Math.atan2(v[0], v[1]);
  }
  setMove(m, me.id, v[0], v[1]);
}

export function think(m, b, dt) {
  const me = m.units[b.id], foe = m.units[1 - b.id];
  if (foe.cast && foe.cast !== b.lastSeenObj) { b.lastSeenObj = foe.cast; b.castId = (b.castId ?? 0) + 1; }
  b.history.push({ t: m.time, cast: foe.cast ? { id: b.castId, key: foe.cast.key, total: foe.cast.total, start: m.time - (foe.cast.total - foe.cast.left) } : null });
  while (b.history.length > 2 && b.history[0].t < m.time - 1.5) b.history.shift();
  if (m.winner !== null || m.prep > 0) return setMove(m, me.id, 0, 0);
  const d = dist(me, foe);

  escape(m, b, me, foe, d);
  if (controlled(me)) return setMove(m, me.id, 0, 0);
  if (interrupts(m, b, me, foe)) return;

  // Fake their interrupt: sometimes stop our own cast early.
  if (me.cast && me.cast !== b.myCast) {
    b.myCast = me.cast;
    const threat = foe.cls === 'ironsworn' ? d < 6 && !(foe.cooldowns.gagStrike > 0) : d < 30 && !(foe.cooldowns.spellbreak > 0);
    b.fakeAt = threat && rand(b) < b.level.fakes ? 0.25 + rand(b) * 0.45 : null;
  }
  if (me.cast && b.fakeAt !== null && 1 - me.cast.left / me.cast.total > b.fakeAt) { b.fakeAt = null; stopCast(m, me.id); b.nextThink = m.time + 0.15; }

  move(m, b, me, foe, d, dt);
  if (m.time < b.nextThink) return;
  b.nextThink = m.time + b.level.think * (0.7 + rand(b) * 0.6);
  (me.cls === 'rimecaller' ? mageThink : fighterThink)(m, b, me, foe, d);
}
