// Combat rules. No DOM or graphics here, so it runs in the browser and in tests.

export const ARENA_R = 27.5;
export const PILLARS = [
  { x: -10, z: -8, r: 2.5 }, { x: 10, z: -8, r: 2.5 },
  { x: -10, z: 9, r: 2.5 }, { x: 10, z: 9, r: 2.5 },
];
const SPAWNS = [{ x: 0, z: -18, facing: 0 }, { x: 0, z: 18, facing: Math.PI }];
export const RUN_SPEED = 7.5;
const MELEE = 5;

export const CLASSES = {
  rimecaller: {
    name: 'Mage', color: '#4f9bff', hp: 16000, res: 'mana', maxRes: 10000,
    bar: ['rimeLance', 'shard', 'cinderSnap', 'glacialRing', 'winterBreath', 'mooncalf', 'spellbreak', 'flicker', 'frostAegis', 'glacierTomb', 'trinket'],
  },
  ironsworn: {
    name: 'Warrior', color: '#d08a55', hp: 18000, res: 'rage', maxRes: 100,
    bar: ['cripplingStrike', 'cycloneCleave', 'headsman', 'rush', 'harrierLeap', 'severTendon', 'gagStrike', 'dreadRoar', 'mirrorGuard', 'redMist', 'trinket'],
  },
};

// ---------- helpers ----------
export const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const facingTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
export function isFacing(a, b) {
  return dist(a, b) < 0.5 || Math.sin(a.facing) * (b.x - a.x) + Math.cos(a.facing) * (b.z - a.z) > 0;
}
export function lineOfSight(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, len2 = dx * dx + dz * dz || 1;
  return PILLARS.every(p => {
    const k = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / len2));
    return Math.hypot(a.x + dx * k - p.x, a.z + dz * k - p.z) >= p.r;
  });
}
export const aura = (u, kind) => u.auras.find(a => a.kind === kind);
export const byKey = (u, key) => u.auras.find(a => a.key === key);
const CONTROL = ['stun', 'incap', 'fear'];
export const controlled = u => u.auras.find(a => CONTROL.includes(a.kind));
const random = m => (m.seed = (m.seed * 16807) % 2147483647) / 2147483647;
const emit = (m, type, data) => m.events.push({ type, t: m.time, ...data });

function removeAuras(u, pred) { u.auras = u.auras.filter(a => !pred(a)); }

// Crowd control of one category gets shorter each time it lands within 18s.
const DR_STEPS = [1, 0.5, 0.25, 0];
function addAura(m, src, tgt, spec) {
  if (byKey(tgt, 'glacierTomb') && spec.harmful) return false;
  let duration = spec.duration;
  if (spec.dr) {
    if (byKey(tgt, 'redMist') && (spec.kind === 'incap' || spec.kind === 'fear')) { emit(m, 'immune', { tgt: tgt.id }); return false; }
    const h = tgt.dr[spec.dr] ?? { n: 0, left: 0 };
    duration *= DR_STEPS[Math.min(h.n, 3)];
    if (!duration) { emit(m, 'immune', { tgt: tgt.id }); return false; }
    tgt.dr[spec.dr] = { n: h.n + 1, left: duration + 18 };
  }
  removeAuras(tgt, a => a.key === spec.key);
  tgt.auras.push({ ...spec, duration, left: duration, src: src.id, next: spec.tick });
  if (CONTROL.includes(spec.kind)) { tgt.cast = null; tgt.queued = null; tgt.fearDir = random(m) * 6.283; }
  emit(m, 'aura', { src: src.id, tgt: tgt.id, key: spec.key, name: spec.name, kind: spec.kind });
  return true;
}

function damage(m, src, tgt, base, school, name, { periodic = false, canCrit = true } = {}) {
  if (m.winner !== null) return 0;
  if (byKey(tgt, 'glacierTomb')) { emit(m, 'immune', { tgt: tgt.id }); return 0; }
  const crit = canCrit && !periodic && random(m) < 0.16;
  let amount = base * (0.95 + random(m) * 0.1) * (crit ? 1.5 : 1);
  if (school === 'physical') amount *= byKey(src, 'bloodfrenzy') ? 0.84 : 0.7;
  else amount *= 1.2;
  amount = Math.round(amount);
  src.combat = tgt.combat = 5;
  let left = amount;
  for (const a of tgt.auras) if (a.kind === 'absorb' && left > 0) {
    const soak = Math.min(a.value, left);
    a.value -= soak; left -= soak;
  }
  removeAuras(tgt, a => a.kind === 'absorb' && a.value <= 0);
  tgt.hp = Math.max(0, tgt.hp - left);
  if (tgt.resType === 'rage') tgt.res = Math.min(100, tgt.res + left / 220);
  for (const a of tgt.auras) if (a.breakAt !== undefined) a.breakAt -= amount;
  removeAuras(tgt, a => a.breakAt !== undefined && a.breakAt < 0);
  emit(m, 'damage', { src: src.id, tgt: tgt.id, amount: left, absorbed: amount - left, crit, school, name, periodic });
  if (tgt.hp <= 0) {
    m.winner = src.team;
    tgt.cast = null; tgt.auras = [];
    emit(m, 'death', { tgt: tgt.id });
  }
  return amount;
}

function heal(m, tgt, amount, name) {
  if (byKey(tgt, 'crippled')) amount *= 0.5;
  amount = Math.round(Math.min(amount, tgt.maxHp - tgt.hp));
  tgt.hp += amount;
  if (amount) emit(m, 'heal', { tgt: tgt.id, amount, name });
}

const frozen = t => !!aura(t, 'root') && !!t.auras.find(a => a.kind === 'root' && a.school === 'frost');
const slow = (key, name, amount, duration, school) => ({ key, name, kind: 'slow', amount, duration, school, harmful: true });

function dash(u, t) {
  const d = dist(u, t), k = Math.max(0, d - 2.5) / (d || 1);
  u.dash = { x: u.x + (t.x - u.x) * k, z: u.z + (t.z - u.z) * k };
  u.facing = facingTo(u, t);
}

// ---------- abilities ----------
// cast/channel in seconds; school decides what an interrupt locks; `self` needs no target.
export const ABILITIES = {
  rimeLance: { name: 'Frostbolt', icon: '❄', color: '#2a6ac8', school: 'frost', cast: 2.5, cost: 600, range: 30, spell: true,
    desc: 'Heavy frost damage and slows the target.',
    hit: (m, u, t) => { damage(m, u, t, 1700, 'frost', 'Frostbolt'); addAura(m, u, t, slow('chilled', 'Chilled', 0.5, 6, 'frost')); } },
  shard: { name: 'Ice Lance', icon: '✧', color: '#4ab0e0', school: 'frost', cost: 250, range: 30, spell: true,
    desc: 'Instant. Triple damage against frozen targets.',
    hit: (m, u, t) => damage(m, u, t, frozen(t) ? 1650 : 550, 'frost', 'Ice Lance') },
  glacialRing: { name: 'Frost Nova', icon: '❉', color: '#3a80b0', school: 'frost', cost: 350, cd: 22, self: true,
    desc: 'Freezes a nearby enemy in place for up to 8 sec.',
    hit: (m, u, _, foe) => { if (dist(u, foe) <= 10 && lineOfSight(u, foe)) { damage(m, u, foe, 300, 'frost', 'Frost Nova', { canCrit: false });
      addAura(m, u, foe, { key: 'glacialRing', name: 'Frozen', kind: 'root', school: 'frost', duration: 8, dr: 'root', breakAt: 1500, harmful: true }); } } },
  winterBreath: { name: 'Cone of Cold', icon: '≋', color: '#5a9ad0', school: 'frost', cost: 700, cd: 10, self: true,
    desc: 'Cone of frost in front of you. Damage and heavy slow.',
    hit: (m, u, _, foe) => { if (dist(u, foe) <= 11 && isFacing(u, foe) && lineOfSight(u, foe)) { damage(m, u, foe, 700, 'frost', 'Cone of Cold');
      addAura(m, u, foe, slow('winterBreath', 'Deep Chill', 0.4, 8, 'frost')); } } },
  cinderSnap: { name: 'Fire Blast', icon: '✹', color: '#d86a1a', school: 'fire', cost: 500, cd: 8, range: 20, spell: true,
    desc: 'Instant fire damage. Usable while frost is locked.',
    hit: (m, u, t) => damage(m, u, t, 900, 'fire', 'Fire Blast') },
  spellbreak: { name: 'Counterspell', icon: '⊘', color: '#8a3ac0', school: 'arcane', cost: 300, cd: 24, range: 30, offGcd: true, kick: 8,
    desc: 'Interrupts a cast and locks that school for 8 sec.',
    hit: (m, u, t) => interrupt(m, u, t, 8, 'Counterspell') },
  mooncalf: { name: 'Polymorph', icon: '🐑', color: '#b06ab0', school: 'arcane', cast: 1.5, cost: 700, range: 30, spell: true,
    desc: 'Turns the enemy into a harmless animal that heals. Any damage breaks it.',
    hit: (m, u, t) => addAura(m, u, t, { key: 'mooncalf', name: 'Polymorph', kind: 'incap', school: 'arcane', duration: 10, dr: 'incap', breakAt: 0, tick: 1, harmful: true, magic: true }) },
  flicker: { name: 'Blink', icon: '➠', color: '#c0a020', school: 'arcane', cost: 400, cd: 15, self: true, offGcd: true, inStun: true,
    desc: 'Teleport 20 yards forward. Breaks stuns and roots.',
    hit: (m, u) => { removeAuras(u, a => a.kind === 'stun' || a.kind === 'root');
      for (let i = 0; i < 40; i++) { u.x += Math.sin(u.facing) * 0.5; u.z += Math.cos(u.facing) * 0.5; collide(u); } } },
  frostAegis: { name: 'Ice Barrier', icon: '⬡', color: '#60a0c0', school: 'frost', cost: 600, cd: 30, self: true,
    desc: 'Barrier that absorbs damage.',
    hit: (m, u) => addAura(m, u, u, { key: 'frostAegis', name: 'Ice Barrier', kind: 'absorb', value: 2600, duration: 30, magic: true }) },
  glacierTomb: { name: 'Ice Block', icon: '⬢', color: '#90d0f0', school: 'frost', cost: 100, cd: 300, self: true, offGcd: true, inStun: true, inIncap: true, inFear: true,
    desc: 'Immune to everything for 10 sec. You cannot move. Press again to leave.',
    hit: (m, u) => { removeAuras(u, a => a.harmful); addAura(m, u, u, { key: 'glacierTomb', name: 'Ice Block', kind: 'tomb', duration: 10 }); } },
  cripplingStrike: { name: 'Mortal Strike', icon: '⚔', color: '#a83a2a', school: 'physical', cost: 30, cd: 6, range: MELEE, melee: true,
    desc: 'Big weapon hit. Halves healing on the target.',
    hit: (m, u, t) => { damage(m, u, t, 2000, 'physical', 'Mortal Strike'); addAura(m, u, t, { key: 'crippled', name: 'Crippled', kind: 'debuff', duration: 10, harmful: true }); } },
  severTendon: { name: 'Hamstring', icon: '⌇', color: '#8a5a2a', school: 'physical', cost: 10, range: MELEE, melee: true,
    desc: 'Slows the target by half.',
    hit: (m, u, t) => { damage(m, u, t, 250, 'physical', 'Hamstring'); addAura(m, u, t, slow('severTendon', 'Severed Tendon', 0.5, 15, 'physical')); } },
  cycloneCleave: { name: 'Whirlwind', icon: '🌀', color: '#7a6a3a', school: 'physical', cost: 25, cd: 10, self: true,
    desc: 'Spin and strike all enemies within 8 yards.',
    hit: (m, u, _, foe) => { if (dist(u, foe) <= 8 && lineOfSight(u, foe)) damage(m, u, foe, 1500, 'physical', 'Whirlwind'); } },
  headsman: { name: 'Execute', icon: '🪓', color: '#6a1a1a', school: 'physical', cost: 15, range: MELEE, melee: true, below: 0.2,
    desc: 'Finisher. Only on targets under 20% health. Spends all rage.',
    hit: (m, u, t) => { const extra = u.res; u.res = 0; damage(m, u, t, 1400 + extra * 25, 'physical', 'Execute'); } },
  gagStrike: { name: 'Pummel', icon: '✊', color: '#a8402a', school: 'physical', cost: 10, cd: 10, range: MELEE, melee: true, offGcd: true, kick: 4,
    desc: 'Interrupts a cast and locks that school for 4 sec.',
    hit: (m, u, t) => { interrupt(m, u, t, 4, 'Pummel'); damage(m, u, t, 200, 'physical', 'Pummel'); } },
  rush: { name: 'Charge', icon: '➶', color: '#b07a2a', school: 'physical', cd: 15, range: 25, minRange: 8, melee: true, offGcd: true, peaceful: true,
    desc: 'Charge the enemy and stun. Only before you are in combat.',
    hit: (m, u, t) => { dash(u, t); u.res = Math.min(100, u.res + 25); u.combat = 5; addAura(m, u, t, { key: 'rush', name: 'Rushed', kind: 'stun', duration: 1.5, dr: 'charge', harmful: true }); } },
  harrierLeap: { name: 'Intercept', icon: '🦅', color: '#8a7a2a', school: 'physical', cost: 10, cd: 25, range: 25, minRange: 8, melee: true, offGcd: true,
    desc: 'Leap to the enemy and stun for 3 sec.',
    hit: (m, u, t) => { dash(u, t); damage(m, u, t, 350, 'physical', 'Intercept'); addAura(m, u, t, { key: 'harrierLeap', name: 'Stunned', kind: 'stun', duration: 3, dr: 'stun', harmful: true }); } },
  mirrorGuard: { name: 'Spell Reflection', icon: '◈', color: '#7a7a9a', school: 'physical', cost: 15, cd: 10, self: true, offGcd: true,
    desc: 'For 4 sec, reflects the next spell back at its caster.',
    hit: (m, u) => addAura(m, u, u, { key: 'mirrorGuard', name: 'Spell Reflection', kind: 'reflect', duration: 4 }) },
  redMist: { name: 'Berserker Rage', icon: '♨', color: '#c02a2a', school: 'physical', cd: 30, self: true, offGcd: true, inIncap: true, inFear: true,
    desc: 'Breaks fear and incapacitate, and prevents them for 10 sec.',
    hit: (m, u) => { removeAuras(u, a => a.kind === 'fear' || a.kind === 'incap'); addAura(m, u, u, { key: 'redMist', name: 'Berserker Rage', kind: 'buff', duration: 10 }); u.res = Math.min(100, u.res + 10); } },
  dreadRoar: { name: 'Intimidating Shout', icon: '☠', color: '#5a2a5a', school: 'physical', cost: 25, cd: 180, self: true,
    desc: 'Nearby enemy flees in fear for up to 8 sec.',
    hit: (m, u, _, foe) => { if (dist(u, foe) <= 8 && lineOfSight(u, foe)) addAura(m, u, foe, { key: 'dreadRoar', name: 'Terrified', kind: 'fear', duration: 8, dr: 'fear', breakAt: 1800, harmful: true }); } },
  trinket: { name: 'Trinket', icon: '✦', color: '#d8a820', school: 'none', cd: 120, self: true, offGcd: true, inStun: true, inIncap: true, inFear: true,
    desc: 'Breaks all stuns, fears, incapacitates, roots and slows.',
    hit: (m, u) => removeAuras(u, a => ['stun', 'incap', 'fear', 'root', 'slow'].includes(a.kind)) },
};

function interrupt(m, u, t, lock, name) {
  if (!t.cast || byKey(t, 'glacierTomb')) return;
  const school = ABILITIES[t.cast.key].school;
  t.locks[school] = lock;
  t.cast = null; t.queued = null;
  emit(m, 'interrupt', { src: u.id, tgt: t.id, school, name });
}

// ---------- match ----------
export function createMatch({ classes, prep = 10, seed = Date.now() % 100000 + 1 }) {
  return {
    time: 0, prep, seed, winner: null, events: [],
    units: classes.map((cls, id) => {
      const c = CLASSES[cls];
      return { id, team: id, cls, ...SPAWNS[id], y: 0, hp: c.hp, maxHp: c.hp, resType: c.res, res: c.res === 'mana' ? c.maxRes : 0, maxRes: c.maxRes,
        cast: null, queued: null, gcd: 0, cooldowns: {}, locks: {}, auras: [], dr: {}, move: null, dash: null, swing: 0, combat: 0, moving: false };
    }),
  };
}

function check(m, u, key, t) {
  const a = ABILITIES[key];
  if (!a || !CLASSES[u.cls].bar.includes(key)) return 'Unknown ability';
  if (m.winner !== null) return 'The match is over';
  if (m.prep > 0) return 'The gates are still closed';
  if (byKey(u, 'glacierTomb') && key !== 'glacierTomb' && key !== 'trinket') return "Can't do that in the tomb";
  if (aura(u, 'stun') && !a.inStun) return "Can't do that while stunned";
  if (aura(u, 'incap') && !a.inIncap) return "Can't do that while incapacitated";
  if (aura(u, 'fear') && !a.inFear) return "Can't do that while fleeing";
  if ((u.cooldowns[key] ?? 0) > 0) return 'Not ready yet';
  if (u.locks[a.school] > 0 && (a.cast || a.channel || u.resType === 'mana')) return 'That school is locked';
  if ((a.cost ?? 0) > u.res) return `Not enough ${u.resType}`;
  if (a.melee && !a.kick && !a.minRange && aura(u, 'disarm')) return 'You are disarmed';
  if (a.peaceful && u.combat > 0) return "Can't do that in combat";
  if (a.minRange && aura(u, 'root')) return "Can't do that while rooted";
  if (!a.self) {
    if (dist(u, t) > a.range) return 'Out of range';
    if (a.minRange && dist(u, t) < a.minRange) return 'Too close';
    if (!lineOfSight(u, t)) return 'Target not in line of sight';
    if (!isFacing(u, t)) return 'You are facing the wrong way';
    if (a.below && t.hp / t.maxHp > a.below) return 'Target has too much health';
  }
  if ((a.cast || a.channel) && u.moving) return "Can't cast while moving";
  return null;
}

export function use(m, id, key, { dry = false, ignoreGcd = false } = {}) {
  const u = m.units[id], t = m.units[1 - id], a = ABILITIES[key];
  if (key === 'glacierTomb' && byKey(u, 'glacierTomb')) { if (!dry) removeAuras(u, q => q.key === 'glacierTomb'); return { ok: true }; }
  const reason = check(m, u, key, t);
  if (reason) return { ok: false, reason };
  // A press just before the global cooldown or cast ends is held and fired on time.
  const wait = a.offGcd || ignoreGcd ? 0 : Math.max(u.gcd, u.cast ? u.cast.left : 0);
  if (wait > 0.35) return { ok: false, reason: u.cast ? 'Already casting' : 'Not ready yet' };
  if (dry) return { ok: true };
  if (wait > 0) { u.queued = key; return { ok: true, queued: true }; }
  if (!a.offGcd) u.gcd = a.school === 'physical' ? 1.5 : byKey(u, 'quickenedVeins') ? 1.2 : 1.5;
  if (a.cast || a.channel) {
    const haste = byKey(u, 'quickenedVeins') ? 0.8 : 1;
    const total = (a.cast ?? a.channel) * haste;
    u.cast = { key, left: total, total, channel: !!a.channel, next: a.tickEvery };
    if (a.channel) { u.res -= a.cost ?? 0; u.cooldowns[key] = a.cd ?? 0; }
    emit(m, 'castStart', { src: id, key });
  } else {
    if (a.offGcd && u.cast && (a.inStun || key === 'trinket')) u.cast = null;
    resolve(m, u, t, key);
  }
  return { ok: true };
}

function resolve(m, u, t, key) {
  const a = ABILITIES[key];
  u.res -= a.cost ?? 0;
  u.cooldowns[key] = a.cd ?? 0;
  if (!a.self) u.combat = 5;
  emit(m, 'ability', { src: u.id, tgt: a.self ? u.id : t.id, key });
  if (a.spell && byKey(t, 'mirrorGuard') && !a.kick) {
    removeAuras(t, q => q.key === 'mirrorGuard');
    emit(m, 'reflect', { src: t.id, tgt: u.id });
    a.hit(m, t, u, t);
  } else a.hit?.(m, u, t, t);
}

export function stopCast(m, id) {
  const u = m.units[id];
  u.queued = null;
  if (!u.cast) return false;
  if (!u.cast.channel) u.gcd = 0;
  u.cast = null;
  emit(m, 'castStop', { src: id });
  return true;
}

export function setMove(m, id, x, z, speed = 1) {
  const l = Math.hypot(x, z);
  m.units[id].move = l > 0.01 ? { x: x / l, z: z / l, speed } : null;
}

function collide(u) {
  for (const p of PILLARS) {
    const dx = u.x - p.x, dz = u.z - p.z, d = Math.hypot(dx, dz), min = p.r + 0.6;
    if (d < min) { u.x = p.x + (dx / (d || 1)) * min; u.z = p.z + (dz / (d || 1)) * min; }
  }
  const d = Math.hypot(u.x, u.z);
  if (d > ARENA_R) { u.x *= ARENA_R / d; u.z *= ARENA_R / d; }
}

function movement(m, u, dt) {
  u.moving = false;
  if (u.dash) {
    const dx = u.dash.x - u.x, dz = u.dash.z - u.z, d = Math.hypot(dx, dz), s = 55 * dt;
    if (d <= s) { u.x = u.dash.x; u.z = u.dash.z; u.dash = null; } else { u.x += dx / d * s; u.z += dz / d * s; }
    collide(u); u.moving = true; return;
  }
  let v = u.move;
  if (aura(u, 'fear')) {
    u.facing = u.fearDir + Math.sin(m.time * 2) * 0.8;
    v = { x: Math.sin(u.facing), z: Math.cos(u.facing), speed: 0.8 };
  } else if (aura(u, 'stun') || aura(u, 'incap') || byKey(u, 'glacierTomb')) return;
  if (!v || aura(u, 'root')) return;
  if (u.cast) stopCast(m, u.id);
  const slowest = Math.min(1, ...u.auras.filter(a => a.kind === 'slow').map(a => a.amount));
  u.x += v.x * RUN_SPEED * v.speed * slowest * dt;
  u.z += v.z * RUN_SPEED * v.speed * slowest * dt;
  u.moving = true;
  collide(u);
  if (m.prep > 0) {
    const s = SPAWNS[u.id], d = dist(u, s);
    if (d > 4.5) { u.x = s.x + (u.x - s.x) * 4.5 / d; u.z = s.z + (u.z - s.z) * 4.5 / d; }
  }
}

function autoAttack(m, u, t, dt) {
  u.swing = Math.max(0, u.swing - dt);
  if (u.cls !== 'ironsworn' || u.swing > 0 || controlled(u) || aura(u, 'disarm')) return;
  if (dist(u, t) > MELEE || !isFacing(u, t) || !lineOfSight(u, t)) return;
  if (t.auras.some(a => a.breakAt === 0)) return; // don't swing into an incapacitate
  u.swing = 2.6;
  emit(m, 'swing', { src: u.id });
  damage(m, u, t, 800, 'physical', 'Melee');
  u.res = Math.min(100, u.res + 18);
}

export function step(m, dt) {
  if (m.winner !== null) return;
  m.time += dt;
  if (m.prep > 0) {
    m.prep = Math.max(0, m.prep - dt);
    if (!m.prep) emit(m, 'gates', {});
  }
  for (const u of m.units) {
    const t = m.units[1 - u.id];
    movement(m, u, dt);
    u.gcd = Math.max(0, u.gcd - dt);
    u.combat = Math.max(0, u.combat - dt);
    for (const bag of [u.cooldowns, u.locks]) for (const k in bag) bag[k] = Math.max(0, bag[k] - dt);
    for (const k in u.dr) if ((u.dr[k].left -= dt) <= 0) delete u.dr[k];
    if (u.resType === 'mana') u.res = Math.min(u.maxRes, u.res + u.maxRes * (u.cast ? 0.008 : 0.022) * dt);
    else if (u.combat <= 0) u.res = Math.max(0, u.res - 3 * dt);

    for (const a of [...u.auras]) {
      a.left -= dt;
      if (a.tick && (a.next -= dt) <= 1e-6 && u.auras.includes(a)) {
        a.next += a.tick;
        if (a.kind === 'dot') damage(m, m.units[a.src], u, a.amount, 'physical', a.name, { periodic: true });
        else if (a.kind === 'hot') heal(m, u, a.amount, a.name);
        else if (a.key === 'mooncalf') heal(m, u, u.maxHp * 0.06, a.name);
      }
    }
    removeAuras(u, a => a.left <= 0);

    const c = u.cast;
    if (c) {
      c.left -= dt;
      const a = ABILITIES[c.key];
      if (c.channel) {
        if ((c.next -= dt) <= 1e-6) { c.next += a.tickEvery; a.tick(m, u); }
        if (c.left <= 0) u.cast = null;
      } else if (c.left <= 0) {
        u.cast = null;
        const fail = !a.self && (dist(u, t) > a.range + 3 ? 'Out of range' : !lineOfSight(u, t) ? 'Target not in line of sight' : null);
        if (fail) emit(m, 'fail', { src: u.id, reason: fail });
        else resolve(m, u, t, c.key);
      }
    }
    if (u.queued && u.gcd <= 0 && !u.cast) { const key = u.queued; u.queued = null; use(m, u.id, key); }
    autoAttack(m, u, t, dt);
  }
}

export function run(m, seconds, dt = 1 / 60) {
  for (let t = 0; t < seconds - 1e-9; t += dt) step(m, dt);
}
