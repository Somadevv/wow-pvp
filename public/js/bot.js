// The bot only reacts to what it saw a reaction-time ago, so it can be juked. It moves and
// turns like a restless player: see docs/arena-play.md for the habits it copies.
import * as sim from './sim.js';
import { nextPoint, walkable, STEP } from './maps.js';

const { allies, enemies, ABILITIES, hidden, stealthed, use, stopCast, setMove, dist, facingTo, isFacing, lineOfSight, aura, byKey, controlled } = sim;

// react: seconds to notice. turn: radians per second. sloppy: how far off centre it looks.
// blunder: chance to fumble a decision. tempo: how long it holds a strafe, relative.
export const LEVELS = {
  easy: { react: [0.42, 0.65], kickChance: 0.6, fakes: 0.05, think: 0.4, turn: 9, sloppy: 0.6, blunder: 0.14, tempo: 1.4, peel: 0.3 },
  normal: { react: [0.28, 0.48], kickChance: 0.88, fakes: 0.25, think: 0.22, turn: 11.5, sloppy: 0.42, blunder: 0.07, tempo: 1, peel: 0.6 },
  hard: { react: [0.2, 0.34], kickChance: 0.96, fakes: 0.45, think: 0.12, turn: 13, sloppy: 0.3, blunder: 0.03, tempo: 0.85, peel: 0.8 },
};

const rand = b => (b.seed = (b.seed * 16807) % 2147483647) / 2147483647;
const between = (b, [lo, hi]) => lo + rand(b) * (hi - lo);
const sign = b => (rand(b) < 0.5 ? -1 : 1);
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const dir = a => [Math.sin(a), Math.cos(a)];

export function createBot(id, level = 'normal', seed = 1) {
  const b = { id, dashAt: 2, focus: null, focusUntil: 0, level: LEVELS[level], seed: seed * 7919 + 13, history: [], kickAt: null, seenCast: null, patience: 0,
    nextThink: 0, ccSince: null, react: 0.35, fakeAt: null, fakeRow: 0, myCast: null, want: null,
    strafe: 1, strafeAt: 0, flicks: 0, weave: 0, weaveAt: 0, offset: 0, offsetAt: 0, through: null, throughAt: 2,
    spin: 0, spinAt: 4, jumpAt: 1, haltAt: 3, haltUntil: 0, lookUntil: 0, blinkUntil: 0, heading: null,
    hide: null, hidden: 0, noHideUntil: 0, moodAt: 0, mood: null, jump: null,
    called: null, callAt: 0, peelAt: 0, peel: null, peelFrom: 0, peelUntil: 0 };
  for (let i = 0; i < 8; i++) rand(b); // nearby seeds start out alike otherwise
  return b;
}

// Habits drift: every few seconds it favours a different tempo, spacing and fidget rate.
function mood(m, b) {
  if (b.mood && m.time < b.moodAt) return b.mood;
  b.moodAt = m.time + between(b, [6, 14]);
  return (b.mood = { tempo: between(b, [0.75, 1.3]) * b.level.tempo, radius: between(b, [1.3, 3]),
    jumps: between(b, [0.7, 1.4]), range: between(b, [18, 26]), through: between(b, [0.7, 1.4]) });
}

// What the enemy was doing `ago` seconds ago.
function perceived(b, time, ago = b.react) {
  for (let i = b.history.length - 1; i >= 0; i--) if (b.history[i].t <= time - ago) return b.history[i];
  return null;
}

const CASTERS = ['rimecaller', 'druid'];
const KICKS = { druid: 'bash', rimecaller: 'spellbreak', ironsworn: 'gagStrike', rogue: 'kick' };

function interrupts(m, b, me, foe) {
  const kick = KICKS[me.cls];
  const see = perceived(b, m.time);
  const cast = see?.cast;
  if (cast && cast.id !== b.seenCast) {
    b.seenCast = cast.id;
    b.kickAt = null;
    if (rand(b) < b.level.kickChance) {
      // Aim somewhere into the cast; each time it gets faked it waits a bit longer.
      const depth = Math.min(0.85, 0.3 + b.patience + rand(b) * 0.45);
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
  b.patience = real ? Math.max(0, b.patience - 0.05) : Math.min(0.35, b.patience + 0.15);
  return true;
}

// Why the ability cannot go off, ignoring that we are still on the move.
function refusal(m, me, key, target) {
  const { moving, air } = me;
  me.moving = false; me.air = 0;
  const r = use(m, me.id, key, { dry: true, target });
  me.moving = moving; me.air = air;
  return r.ok ? null : r.reason;
}

// Press a button like a player: turn to the target first, and stop running to hard-cast.
function press(m, b, key, target) {
  const me = m.units[b.id], a = ABILITIES[key], why = refusal(m, me, key, target);
  if (why && why !== 'You are facing the wrong way') return false;
  const plant = !!(a.cast || a.channel);
  if (why || (plant && (me.moving || me.air > 0))) {
    b.want = { key, target, plant, until: m.time + 0.6 };
    b.lookUntil = m.time + 0.45;
    return true;
  }
  return use(m, me.id, key, { target }).ok;
}

const healer = u => !!sim.CLASSES[u.cls].healer;
const worthOf = (me, u) => u.hp / u.maxHp + dist(me, u) / 80 - (healer(u) ? 0.12 : 0) + (u.auras.some(a => a.breakAt === 0 || a.key === 'cyclone') ? 2 : 0);

// In 3v3 a side agrees on who to kill: the player's target if the player is on it, else the weakest.
// Each bot takes up a new call only after its own reaction time.
function teamCall(m, b, me, list) {
  let call = m.calls[me.team];
  const lead = m.units.find(u => u.team === me.team && u.assist && u.hp > 0);
  const led = lead && list.find(u => u.id === lead.target);
  if (!call || m.time >= call.until || !list.some(u => u.id === call.id) || (led && led.id !== call.id && m.time >= call.until - 3)) {
    const best = led ?? list.reduce((x, y) => worthOf(me, y) < worthOf(me, x) ? y : x);
    call = m.calls[me.team] = { id: best.id, until: m.time + between(b, [4, 6]) };
  }
  if (b.called !== call.id) {
    if (b.pending !== call.id) { b.pending = call.id; b.callAt = m.time + between(b, b.level.react) + rand(b) * 0.4; }
    if (m.time >= b.callAt) b.called = call.id;
  }
  return list.find(u => u.id === b.called) ?? null;   // not noticed yet: fight as you were
}

// Someone hitting our healer: now and then, after noticing, turn on them for a few seconds.
function peeling(m, b, me, list) {
  if (healer(me)) return null;
  const busy = list.find(u => u.id === b.peel);
  if (busy && m.time >= b.peelFrom && m.time < b.peelUntil) return busy;
  if (m.time < b.peelAt) return null;
  b.peelAt = m.time + between(b, [1, 2]);
  const hurt = allies(m, me).find(u => healer(u) && u.hp < u.maxHp * 0.8);
  const on = hurt && list.find(u => !CASTERS.includes(u.cls) && !stealthed(u) && dist(u, hurt) < 7);
  if (!on || rand(b) >= b.level.peel) return null;
  b.peel = on.id; b.peelFrom = m.time + between(b, b.level.react); b.peelUntil = b.peelFrom + 3.5;
  b.peelAt = b.peelUntil + between(b, [2, 4]);
  return null;
}

// Who to attack: stick with a choice for a while; go for whoever is closest to dying.
function pickTarget(m, b, me) {
  const list = enemies(m, me);
  if (!list.length) return m.units.find(u => u.team !== me.team);
  const threes = m.units.length >= 6 && m.prep <= 0;
  let best = threes ? peeling(m, b, me, list) ?? teamCall(m, b, me, list) : null;
  if (!best) {
    const now = list.find(u => u.id === b.focus);
    if (now && m.time < b.focusUntil) return now;
    best = list.reduce((x, y) => worthOf(me, y) < worthOf(me, x) ? y : x);
    b.focusUntil = m.time + 4;
  }
  if (best.id !== b.focus) { b.history.length = 0; b.seenCast = null; b.kickAt = null; }
  b.focus = best.id;
  return best;
}

// Restoration first, mischief second, and cat form when nothing needs doing.
function druidThink(m, b, me, foe, d) {
  const team = allies(m, me), low = team.reduce((x, y) => y.hp / y.maxHp < x.hp / x.maxHp ? y : x), hp = low.hp / low.maxHp, has = k => byKey(low, k);
  if (me.cast) return;
  if (me.hp < me.maxHp * 0.6 && press(m, b, 'barkskin')) return;
  const hurt = hp < 0.85;
  if (me.form === 'travel' && (hurt || d > 10) && !low.auras.length) return;
  if (hurt) {
    if (hp < 0.45 && press(m, b, 'swiftmend', low.id)) return;
    if (hp < 0.35 && press(m, b, 'naturesSwiftness') && press(m, b, 'regrowth', low.id)) return;
    if (!has('rejuvenation') && press(m, b, 'rejuvenation', low.id)) return;
    if (!has('lifebloom') && press(m, b, 'lifebloom', low.id)) return;
    if (hp < 0.65 && press(m, b, 'regrowth', low.id)) return;
    return;
  }
  if (me.form === 'cat') {
    me.target = foe.id;
    if (me.combo >= 4 && press(m, b, 'ferociousBite')) return;
    press(m, b, 'claw');
    return;
  }
  if (me.res > 4000 && foe.cls === 'druid' && press(m, b, 'cyclone', foe.id)) return;
  if (d < 8 && press(m, b, 'entanglingRoots', foe.id)) return;
  if (!byKey(foe, 'moonfire') && press(m, b, 'moonfire', foe.id)) return;
  const mate = team.find(u => u !== me);
  if (mate && !byKey(mate, 'lifebloom') && mate.hp < mate.maxHp * 0.98 && press(m, b, 'lifebloom', mate.id)) return;
  if (!mate && d < 20) { press(m, b, 'catForm'); return; }
  if (me.res > 5000) press(m, b, 'cyclone', foe.id);
}

// A third helping of the same crowd control barely lasts, so save it.
const worth = (foe, kind) => (foe.dr[kind]?.n ?? 0) < 2;

function mageThink(m, b, me, foe, d) {
  if (!me.cast && d > 12 && press(m, b, 'icyVeins')) return;
  if (!me.cast && worth(foe, 'stun') && press(m, b, 'deepFreeze')) return;
  if (byKey(me, 'shatterReady') && !me.cast && press(m, b, 'shard')) return;
  const hp = me.hp / me.maxHp, held = aura(foe, 'root') || aura(foe, 'stun');
  if (me.cast) return;
  if (hp < 0.22 && press(m, b, 'glacierTomb')) return;
  if (byKey(me, 'glacierTomb')) { if (hp > 0.22 && rand(b) < 0.05) press(m, b, 'glacierTomb'); return; }
  if (d < 9 && !held && worth(foe, 'root') && press(m, b, 'glacialRing')) return;
  if (d < 7 && !aura(me, 'root') && !held && me.cooldowns.glacialRing > 2 && rand(b) < 0.5 && !refusal(m, me, 'flicker')) {
    b.blinkUntil = m.time + 0.7; // turn away first, then blink
    return;
  }
  if (!me.auras.some(a => a.kind === 'absorb') && press(m, b, 'frostAegis')) return;
  if (byKey(foe, 'mooncalf')) return; // let the crowd control run while setting up
  if (aura(foe, 'root') && press(m, b, 'shard')) return;
  if (d < 11 && isFacing(me, foe) && press(m, b, 'winterBreath')) return;
  if ((d > 9 || held) && !aura(foe, 'reflect') && press(m, b, 'rimeLance')) return;
  if (press(m, b, 'cinderSnap')) return;
  press(m, b, 'shard');
}

function fighterThink(m, b, me, foe, d) {
  const see = perceived(b, m.time);
  // Reflect late in the cast, so it is not wasted on a fake.
  if (see?.cast && me.cooldowns.gagStrike > 0 && m.time - see.cast.start > see.cast.total * 0.55 && press(m, b, 'mirrorGuard')) return;
  if (press(m, b, 'rush')) return;
  if (!aura(foe, 'root') && worth(foe, 'stun') && press(m, b, 'harrierLeap')) return;
  if (press(m, b, 'headsman')) return;
  if (d < 5 && !(byKey(foe, 'severTendon')?.left > 3) && press(m, b, 'severTendon')) return;
  if (press(m, b, 'cripplingStrike')) return;
  if (see?.cast && me.cooldowns.gagStrike > 3 && worth(foe, 'fear') && press(m, b, 'dreadRoar')) return;
  if (d < 8 && press(m, b, 'cycloneCleave')) return;
  if (me.res > 45) press(m, b, 'heroicStrike');
}

function rogueThink(m, b, me, foe, d) {
  if (d < 6 && !stealthed(me) && me.res > 60 && press(m, b, 'shadowDance')) return;
  if (byKey(me, 'shadowDance') && me.combo < 4 && press(m, b, 'cheapShot')) return;
  const hp = me.hp / me.maxHp, see = perceived(b, m.time);
  if (stealthed(me)) {
    if (d > 14 && press(m, b, 'shadowstep')) return;
    if (foe.cls !== 'rogue' && rand(b) < 0.3 && !use(m, me.id, 'ambush', { dry: true }).reason && press(m, b, 'ambush')) return;
    press(m, b, 'cheapShot');
    return;
  }
  if (me.combat <= 0 && press(m, b, 'stealth')) return;
  if (hp < 0.3 && press(m, b, 'evasion')) return;
  if (hp < 0.25 && press(m, b, 'vanish')) return;
  if (aura(me, 'root') && press(m, b, 'cloakOfShadows')) return;
  if (see?.cast && d > 12 && press(m, b, 'cloakOfShadows')) return;
  if (d > 9 && press(m, b, 'shadowstep')) return;
  if (d > 12 && press(m, b, 'sprint')) return;
  if (me.cooldowns.vanish > 20 && me.cooldowns.sprint > 10) press(m, b, 'preparation');
  if (see?.cast && d > 5 && press(m, b, 'deadlyThrow')) return;
  if (see?.cast && me.cooldowns.kick > 0 && worth(foe, 'incap') && press(m, b, 'gouge')) return;
  if (hp < 0.45 && worth(foe, 'blind') && press(m, b, 'blind')) return;
  if (controlled(foe) && foe.auras.some(a => a.breakAt === 0)) return; // don't break our own control
  if (me.combo >= 4) {
    if (worth(foe, 'stun') && press(m, b, 'kidneyShot')) return;
    if (!byKey(me, 'sliceAndDice') && press(m, b, 'sliceAndDice')) return;
    if (!byKey(foe, 'rupture') && foe.hp > foe.maxHp * 0.5 && press(m, b, 'rupture')) return;
    if (press(m, b, 'eviscerate')) return;
    if (d > 5) press(m, b, 'deadlyThrow');
    return;
  }
  // Take the back when it is offered.
  if (rand(b) < 0.6 && press(m, b, 'backstab')) return;
  press(m, b, 'sinisterStrike');
}

// Free itself from crowd control, but only after noticing it.
function escape(m, b, me, foe, d) {
  const cc = controlled(me) ?? (d > 12 && !CASTERS.includes(me.cls) ? aura(me, 'root') : null);
  if (!cc) { b.ccSince = null; return; }
  if (b.ccSince === null) b.ccSince = m.time + (rand(b) < 0.05 ? between(b, [0.5, 1.5]) : 0); // now and then it dozes
  if (m.time - b.ccSince < b.react + 0.15 || cc.left < 2) return;
  if (me.cls === 'ironsworn' && press(m, b, 'redMist')) return;
  if (cc.kind === 'stun' && press(m, b, 'flicker')) return;
  if (me.hp / me.maxHp < (foe.cls === 'rogue' ? 0.9 : 0.65) || (me.cls === 'ironsworn' && d > 12)) press(m, b, 'trinket');
}

// The stonework that stands in the way of someone at this height.
const stones = (map, me) => map.pillars.filter(p => p.top > me.h + 0.5);

// The first pillar standing between two points, with room to walk past it.
function blocker(map, from, to) {
  const dx = to.x - from.x, dz = to.z - from.z, len2 = dx * dx + dz * dz || 1;
  let best = null, near = 2;
  for (const p of stones(map, from)) {
    const k = Math.max(0, Math.min(1, ((p.x - from.x) * dx + (p.z - from.z) * dz) / len2));
    if (k < near && Math.hypot(from.x + dx * k - p.x, from.z + dz * k - p.z) < p.r + 0.8) { best = p; near = k; }
  }
  return best;
}

// Head for a point: by way of ramps and arches if need be, going around whichever pillar is in the way.
function steer(map, me, end) {
  const goal = nextPoint(map, me, end);
  const p = blocker(map, me, goal);
  if (!p) return [goal.x - me.x, goal.z - me.z];
  // Go round the side the straight line already leans to, along the edge of the pillar.
  const to = facingTo(me, p), gap = Math.hypot(p.x - me.x, p.z - me.z), clear = p.r + 1.3;
  const side = Math.sin(facingTo(me, goal) - to) >= 0 ? 1 : -1;
  return dir(to + side * (gap > clear ? Math.asin(clear / gap) : Math.PI / 2 + 0.2));
}

// Head for a point, but never in a straight line.
function wander(m, b, me, goal) {
  const [x, z] = steer(m.map, me, goal);
  if (!x && !z) return [0, 0];
  const straight = lineOfSight(me, goal, m.map) && walkable(m.map, me, goal);
  return dir(Math.atan2(x, z) + (straight ? b.weave : b.weave * 0.2));
}

// Where to look for someone who has vanished: the middle, or round and round whatever stands there.
function search(m, me) {
  const big = m.map.pillars.find(p => p.r > 5);
  if (!big) return { x: 0, z: 0, h: 0 };
  const a = facingTo(big, me) + 0.7;
  return { x: big.x + Math.sin(a) * (big.r + 4), z: big.z + Math.cos(a) * (big.r + 4), h: 0 };
}

// Strafe legs: short, random, sometimes the same way twice, sometimes a quick double flick.
function fidget(m, b, me) {
  const { tempo } = mood(m, b);
  if (m.time >= b.strafeAt) {
    if (b.flicks > 0) { b.flicks--; b.strafe = -b.strafe; b.strafeAt = m.time + between(b, [0.15, 0.25]); } else {
      if (rand(b) > 0.2) b.strafe = -b.strafe;
      if (rand(b) < 0.12) b.flicks = 2;
      b.strafeAt = m.time + between(b, [0.3, 1.1]) * tempo;
    }
  }
  if (m.time >= b.weaveAt) { b.weaveAt = m.time + between(b, [0.25, 0.9]); b.weave = sign(b) * between(b, [0.2, 0.7]); }
  if (m.time >= b.haltAt) { b.haltAt = m.time + between(b, [2.5, 7]); b.haltUntil = m.time + between(b, [0.06, 0.2]) * tempo; }
}

// Whether to get a pillar between us, and where to stand if so. Never for long.
function hiding(m, b, me, foe, d, dt) {
  const hp = me.hp / me.maxHp, cast = perceived(b, m.time)?.cast;
  const mage = CASTERS.includes(me.cls);
  let why = false;
  if (mage && hp < 0.35 && !byKey(foe, 'mooncalf') && (me.locks.frost > 0 || !aura(foe, 'root'))) why = true;
  else if (!mage && hp < 0.3 && foe.cls === 'rimecaller' && d > 9) why = true;
  else if (foe.cls === 'rimecaller' && cast && cast.total >= 1.4 && d > 10 && (mage || me.cooldowns[KICKS[me.cls]] > 2)) why = 'cast';
  if (!why || m.time < b.noHideUntil || stealthed(me) || me.h > STEP) { b.hidden = Math.max(0, b.hidden - dt); b.hide = null; return null; }
  const spot = m.map.pillars.filter(p => p.top > 6).map(p => {
    const a = facingTo(foe, p);
    return { x: p.x + Math.sin(a) * (p.r + 1.3) + Math.cos(a) * b.strafe * 0.8, z: p.z + Math.cos(a) * (p.r + 1.3) - Math.sin(a) * b.strafe * 0.8, h: 0 };
  }).sort((a, c) => dist(me, a) - dist(me, c))[0];
  if (dist(me, spot) > (why === 'cast' ? 9 : 24)) return null;
  if ((b.hidden += dt) > 6) { b.hidden = 0; b.noHideUntil = m.time + between(b, [6, 10]); return null; }
  // Peek now and then rather than camping.
  if (!b.hide || m.time >= b.hide.until) {
    const peek = b.hide && !b.hide.peek && why !== 'cast';
    b.hide = { peek, until: m.time + between(b, peek ? [0.5, 1.4] : [1, 2.5]) };
  }
  return b.hide.peek ? null : spot;
}

function heading(m, b, me, foe, d, dt) {
  const zero = [0, 0];
  if (me.cast || byKey(me, 'glacierTomb') || b.want?.plant) return zero;
  if (me.queued && (ABILITIES[me.queued].cast || ABILITIES[me.queued].channel)) return zero;
  fidget(m, b, me);
  if (m.prep > 0) return [b.strafe, b.weave]; // bouncing about behind the gates
  if (hidden(me, foe)) { const at = search(m, me); return dist(me, at) > 3 ? wander(m, b, me, at) : dir(b.weave * 4); }

  const spot = hiding(m, b, me, foe, d, dt);
  if (spot) return dist(me, spot) > 0.7 ? steer(m.map, me, spot) : zero;
  // Melee must be able to walk there, not just see them.
  if (!lineOfSight(me, foe, m.map) || (!CASTERS.includes(me.cls) && !walkable(m.map, me, foe))) return wander(m, b, me, foe);

  const toFoe = facingTo(me, foe), style = mood(m, b);
  if (CASTERS.includes(me.cls)) {
    const rooted = aura(foe, 'root'), chased = foe.cls !== 'rimecaller';
    if (chased && d < (rooted ? 16 : style.range) && (d < 12 || rooted)) {
      // Kite at an angle, zigzagging, and curl along the wall instead of into it.
      let out = toFoe + Math.PI + b.strafe * between(b, [0.55, 0.75]);
      if (Math.hypot(me.x, me.z) > 20) out = toFoe + Math.PI + (Math.sin(toFoe + Math.PI - Math.atan2(me.x, me.z)) > 0 ? 1.7 : -1.7);
      return dir(out);
    }
    if (d > 28) return wander(m, b, me, foe);
    if (m.time < b.haltUntil) return zero;
    const drift = d > style.range + 3 ? 0.5 : d < style.range - 6 ? -0.5 : 0;
    const [sx, sz] = dir(toFoe + b.strafe * Math.PI / 2), [fx, fz] = dir(toFoe);
    return [sx + fx * drift, sz + fz * drift];
  }

  // Melee. Sneak and control: get round the back. Otherwise circle, cut through, strafe.
  const behind = { x: foe.x - Math.sin(foe.facing) * 2, z: foe.z - Math.cos(foe.facing) * 2, h: foe.h };
  if (stealthed(me)) return dist(me, behind) > 0.8 ? wander(m, b, me, behind) : zero;
  if (d > 4.6) return wander(m, b, me, foe);
  if (m.time >= b.throughAt) {
    b.throughAt = m.time + between(b, [2, 4.5]) * style.through;
    b.through = { a: toFoe + b.strafe * 0.25, until: m.time + between(b, [0.28, 0.45]) };
  }
  if (b.through && m.time < b.through.until && d < 3.5) return dir(b.through.a);
  if (m.time < b.haltUntil) return zero;
  const [sx, sz] = dir(toFoe + b.strafe * Math.PI / 2), [fx, fz] = dir(toFoe);
  const pull = Math.max(-0.7, Math.min(1.5, (d - style.radius) * 0.9));
  let x = sx + fx * pull, z = sz + fz * pull;
  if (me.cls === 'rogue' && controlled(foe) && dist(me, behind) > 1.5) {
    const l = dist(me, behind);
    x = x * 0.6 + (behind.x - me.x) / l; z = z * 0.6 + (behind.z - me.z) / l;
  }
  return [x, z];
}

function hops(m, b, me, foe, moving) {
  if (m.time < b.jumpAt) return;
  const busy = me.cast || b.want?.plant || ABILITIES[me.queued]?.cast || controlled(me) || aura(me, 'root') || byKey(me, 'glacierTomb') || stealthed(me);
  if (busy || (!moving && rand(b) < 0.7)) { b.jumpAt = m.time + between(b, [0.4, 1.2]); return; }
  const gap = m.prep > 0 ? [1, 2.8] : [1.5, 5.5];
  b.jumpAt = m.time + (rand(b) < 0.12 ? between(b, [0.65, 0.8]) : between(b, gap) * mood(m, b).jumps);
  if (b.jump) b.jump(); else sim.jump?.(m, me.id);
  if (rand(b) < 0.12 && b.kickAt === null && !b.want && dist(me, foe) > 2) b.spin = sign(b) * Math.PI * 2; // show-off spin
}

// Turn the character the way a mouse would: a quick swing that settles a little off target.
function aim(m, b, me, foe, dt) {
  if (controlled(me) || byKey(me, 'glacierTomb')) { b.spin = 0; return; }
  const max = b.level.turn * dt;
  if (b.spin && !me.cast && !b.want && b.kickAt === null) {
    const s = Math.sign(b.spin) * Math.min(Math.abs(b.spin), max);
    b.spin -= s; me.facing = wrap(me.facing + s);
    return;
  }
  b.spin = 0;
  if (m.time >= b.offsetAt) { b.offsetAt = m.time + between(b, [0.2, 0.8]); b.offset = sign(b) * between(b, [0.05, b.level.sloppy]); }
  // Where we believe they are: a moment out of date, so running through us buys time.
  const see = perceived(b, m.time, b.react * 0.6);
  const at = see?.x === undefined ? { x: 0, z: 0 } : see;
  let goal = facingTo(me, at) + b.offset;
  if (m.time < b.blinkUntil) goal = facingTo(at, me);
  else if (b.heading !== null && m.time >= b.lookUntil && !me.cast && CASTERS.includes(me.cls) && foe.cls !== 'rimecaller' && dist(me, foe) < 14) goal = b.heading; // look where we run
  // No backpedalling: running away means turning round, unless we have stopped to look back.
  if (b.heading !== null && !me.cast && Math.cos(b.heading - goal) < -0.3) goal = b.heading;
  const diff = wrap(goal - me.facing);
  me.facing = wrap(me.facing + Math.max(-max, Math.min(max, diff * Math.min(1, dt * 20))));
}

function move(m, b, me, foe, d, dt) {
  let [x, z] = heading(m, b, me, foe, d, dt);
  // Do not grind along the wall.
  const r = Math.hypot(me.x, me.z);
  if (r > 25 && x * me.x + z * me.z > 0) { x -= me.x / r * 1.2; z -= me.z / r * 1.2; }
  dashes(m, b, me, foe, d, x, z);
  const moving = Math.hypot(x, z) > 0.01;
  b.heading = moving ? Math.atan2(x, z) : null;
  // Wait for the turn rather than walk backwards.
  const behind = moving && Math.cos(b.heading - me.facing) < -0.3;
  setMove(m, me.id, behind ? 0 : x, behind ? 0 : z);
  hops(m, b, me, foe, moving);
}

// Dash like a player: through a spell about to land, to close a gap, or to get away. Never on the dot.
function dashes(m, b, me, foe, d, x, z) {
  if (m.prep > 0 || !me.charges || me.roll || m.time < b.dashAt) return;
  const cast = perceived(b, m.time)?.cast, melee = !CASTERS.includes(me.cls);
  const incoming = cast && cast.start + cast.total - m.time < 0.3 && cast.total > 1;
  const gap = melee && d > 11 && d < 24, flee = !melee && d < 6 && !CASTERS.includes(foe.cls);
  if (!incoming && !gap && !flee) return;
  b.dashAt = m.time + between(b, [1.2, 3.5]);
  if (rand(b) > (incoming ? b.level.kickChance * 0.6 : 0.5)) return;
  if (incoming) { const a = facingTo(me, foe) + sign(b) * Math.PI / 2; sim.dashMove(m, me.id, Math.sin(a), Math.cos(a)); }
  else sim.dashMove(m, me.id, x, z);
}

export function think(m, b, dt) {
  const me = m.units[b.id];
  if (me.hp <= 0) return setMove(m, me.id, 0, 0);
  const foe = pickTarget(m, b, me);
  me.target = foe.id;
  if (foe.cast && foe.cast !== b.lastSeenObj) { b.lastSeenObj = foe.cast; b.castId = (b.castId ?? 0) + 1; }
  const last = b.history[b.history.length - 1], unseen = hidden(me, foe);
  b.history.push({ t: m.time, x: unseen ? last?.x : foe.x, z: unseen ? last?.z : foe.z,
    cast: foe.cast ? { id: b.castId, key: foe.cast.key, total: foe.cast.total, start: m.time - (foe.cast.total - foe.cast.left) } : null });
  while (b.history.length > 2 && b.history[0].t < m.time - 1.5) b.history.shift();
  if (m.winner !== null) return setMove(m, me.id, 0, 0);
  const d = dist(me, foe);
  if (m.prep > 0) { move(m, b, me, foe, d, dt); return aim(m, b, me, foe, dt); }

  escape(m, b, me, foe, d);
  if (controlled(me)) { b.want = null; return setMove(m, me.id, 0, 0); }
  if (interrupts(m, b, me, foe)) return;

  // Fake their interrupt: sometimes stop our own cast early.
  if (me.cast && me.cast !== b.myCast) {
    b.myCast = me.cast;
    const threat = foe.cls === 'ironsworn' ? d < 14 && !(foe.cooldowns.gagStrike > 0) : d < 30 && !(foe.cooldowns[KICKS[foe.cls]] > 0);
    b.fakeAt = threat && b.fakeRow < 2 && rand(b) < b.level.fakes ? between(b, [0.25, 0.65]) : null;
    b.fakeRow = b.fakeAt === null ? 0 : b.fakeRow + 1;
  }
  if (me.cast && b.fakeAt !== null && 1 - me.cast.left / me.cast.total > b.fakeAt) {
    b.fakeAt = null; stopCast(m, me.id); b.nextThink = m.time + between(b, [0.2, 0.45]);
  }

  // Finish what we were turning or stopping for.
  if (b.want) {
    if (m.time > b.want.until) b.want = null;
    else if (!(b.want.plant && (me.moving || me.air > 0)) && use(m, me.id, b.want.key, { dry: true }).ok) { use(m, me.id, b.want.key, { target: b.want.target }); b.want = null; }
  }
  if (m.time < b.blinkUntil && Math.abs(wrap(facingTo(foe, me) - me.facing)) < 0.5 && use(m, me.id, 'flicker').ok) b.blinkUntil = 0;

  if (m.time >= b.spinAt) {
    b.spinAt = m.time + between(b, [5, 13]);
    if (!me.cast && !b.want && (d > 9 || controlled(foe) || hidden(me, foe))) b.spin = sign(b) * Math.PI * 2;
  }
  move(m, b, me, foe, d, dt);
  aim(m, b, me, foe, dt);
  // Cannot act against an enemy it cannot see.
  if (hidden(me, foe)) {
    if (me.cls === 'rogue') press(m, b, 'stealth');
    else if (CASTERS.includes(me.cls) && !press(m, b, 'frostAegis') && me.combat > 0 && rand(b) < dt * 2) { if (!press(m, b, 'glacialRing')) press(m, b, 'winterBreath'); }
    return;
  }
  if (m.time < b.nextThink || b.want) return;
  b.nextThink = m.time + b.level.think * between(b, [0.7, 1.3]);
  if (rand(b) < b.level.blunder) { b.nextThink += between(b, [0.2, 0.5]); return; } // a moment of dithering
  ({ druid: druidThink, rimecaller: mageThink, ironsworn: fighterThink, rogue: rogueThink })[me.cls](m, b, me, foe, d);
}
