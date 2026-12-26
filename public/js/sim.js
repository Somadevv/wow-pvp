// Combat rules. No DOM or graphics here, so it runs in the browser and in tests.

import { MAPS, ROOM, ARENA_R, EYE, collide, walkable, ground, lineClear } from './maps.js';

export { ARENA_R, ROOM };
export const PILLARS = MAPS.emberpit.pillars;
const spawn = (team, slot, size) => ({ x: (slot - (size - 1) / 2) * 3.5, z: (team ? 1 : -1) * 20, facing: team ? Math.PI : 0 });
export const RUN_SPEED = 7.5;
// Dash, carried over from the Gravetide movement rules and scaled to this arena.
export const DASH = { time: 0.3, speed: RUN_SPEED * 3.7, cooldown: 1.7, charges: 2, sprint: 0.8, surge: 2.5, buffer: 0.12 };
const MELEE = 5, REACH = 1;   // melee connects a little past its listed range
const QUEUE = 0.4;            // a press this early is held and fired on time
const JUMP = 0.6;
const MOVING = "Can't cast while moving";

export const CLASSES = {
  rimecaller: {
    name: 'Mage', color: '#4f9bff', hp: 17000, res: 'mana', maxRes: 10000,
    bar: ['rimeLance', 'shard', 'cinderSnap', 'glacialRing', 'deepFreeze', 'winterBreath', 'mooncalf', 'spellbreak', 'flicker', 'frostAegis', 'glacierTomb', 'trinket', 'icyVeins'],
  },
  rogue: {
    name: 'Rogue', color: '#f0dc50', hp: 15000, power: 1.3, res: 'energy', maxRes: 100,
    bar: ['stealth', 'cheapShot', 'ambush', 'garrote', 'sap', 'sinisterStrike', 'eviscerate', 'kidneyShot', 'sliceAndDice', 'rupture', 'deadlyThrow',
      'kick', 'gouge', 'blind', 'shadowstep', 'sprint', 'evasion', 'cloakOfShadows', 'vanish', 'preparation', 'trinket', 'shadowDance', 'backstab'],
  },
  druid: {
    name: 'Druid', healer: true, color: '#ff8a2a', hp: 16000, res: 'mana', maxRes: 10000,
    bar: ['lifebloom', 'rejuvenation', 'regrowth', 'swiftmend', 'naturesSwiftness', 'cyclone', 'entanglingRoots', 'moonfire', 'barkskin',
      'bearForm', 'catForm', 'travelForm', 'claw', 'ferociousBite', 'mangle', 'bash', 'trinket'],
  },
  ironsworn: {
    name: 'Warrior', power: 0.7, color: '#d08a55', hp: 18000, res: 'rage', maxRes: 100,
    bar: ['cripplingStrike', 'heroicStrike', 'cycloneCleave', 'headsman', 'rush', 'harrierLeap', 'severTendon', 'gagStrike', 'dreadRoar', 'mirrorGuard', 'redMist', 'trinket'],
  },
};

// Everything hits this much harder, so fights stay short and swingy.
const PACE = 1.25;

// ---------- helpers ----------
export const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const facingTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
export function isFacing(a, b) {
  return dist(a, b) < 0.5 || Math.sin(a.facing) * (b.x - a.x) + Math.cos(a.facing) * (b.z - a.z) > 0;
}
export const lineOfSight = (a, b, map = MAPS.emberpit) =>
  lineClear(map, a.x, (a.h ?? 0) + EYE, a.z, b.x, (b.h ?? 0) + EYE, b.z);
// A weapon cannot reach someone a floor above or below.
const sameFloor = (a, b) => Math.abs((a.h ?? 0) - (b.h ?? 0)) <= 2.5;
export const aura = (u, kind) => u.auras.find(a => a.kind === kind);
export const byKey = (u, key) => u.auras.find(a => a.key === key);
const CONTROL = ['stun', 'incap', 'fear'];
export const enemies = (m, u) => m.units.filter(q => q.team !== u.team && q.hp > 0);
export const allies = (m, u) => m.units.filter(q => q.team === u.team && q.hp > 0);
const nearest = (u, list) => list.reduce((a, b) => !a || dist(u, b) < dist(u, a) ? b : a, null);
// Who a press acts on: the chosen unit if it fits the spell, otherwise the obvious one.
export function targetFor(m, u, a, id = u.target) {
  const want = m.units[id];
  if (a?.ally) return want && want.team === u.team && want.hp > 0 ? want : u;
  return want && want.team !== u.team && want.hp > 0 && !a?.self ? want : nearest(u, enemies(m, u)) ?? u;
}
export const stealthed = u => u.auras.some(a => a.kind === 'stealth');
// A stealthed enemy is only visible up close.
export const hidden = (viewer, u) => stealthed(u) && dist(viewer, u) > 4;
// Bots must truly be behind. The player gets leeway: anywhere past their shoulder, or any side of a stunned target.
const behind = (u, t) => {
  const dot = Math.sin(t.facing) * (u.x - t.x) + Math.cos(t.facing) * (u.z - t.z);
  return u.assist ? !!controlled(t) || dot < 0.5 * dist(u, t) : dot < 0;
};
// Energy returned per second; a little quicker in the player's hands.
const regen = u => u.assist ? 14 : 11;
const unstealth = u => removeAuras(u, a => a.kind === 'stealth');
const hide = (m, u) => { u.combat = 0; addAura(m, u, u, { key: 'stealth', name: 'Stealth', kind: 'stealth', duration: 3600 }); };
const combo = (u, n) => { u.combo = Math.min(5, u.combo + n); };
export const controlled = u => u.auras.find(a => CONTROL.includes(a.kind));
const random = m => (m.seed = (m.seed * 16807) % 2147483647) / 2147483647;
const emit = (m, type, data) => m.events.push({ type, t: m.time, ...data });

function removeAuras(u, pred) { u.auras = u.auras.filter(a => !pred(a)); }

// Crowd control of one category gets shorter each time it lands within 18s.
const DR_STEPS = [1, 0.5, 0.25, 0];
function addAura(m, src, tgt, spec) {
  if (byKey(tgt, 'glacierTomb') && spec.harmful) return false;
  if (byKey(tgt, 'cyclone') && spec.kind !== 'form') return false;
  if (tgt.roll && spec.harmful) return false;
  if (spec.key === 'mooncalf' && tgt.form) { emit(m, 'immune', { tgt: tgt.id }); return false; }
  if (spec.harmful && spec.school && spec.school !== 'physical' && byKey(tgt, 'cloakOfShadows')) { emit(m, 'immune', { tgt: tgt.id }); return false; }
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
  if (m.winner !== null || tgt.hp <= 0) return 0;
  if (byKey(tgt, 'cyclone') || byKey(tgt, 'glacierTomb') || (school !== 'physical' && byKey(tgt, 'cloakOfShadows'))) { emit(m, 'immune', { tgt: tgt.id }); return 0; }
  if (school === 'physical' && !periodic && byKey(tgt, 'evasion') && random(m) < 0.5) { emit(m, 'dodge', { tgt: tgt.id }); return 0; }
  if (tgt.roll) { if (!periodic) perfectDodge(m, tgt); return 0; }
  unstealth(tgt);
  const crit = canCrit && !periodic && random(m) < 0.16;
  let amount = base * (0.95 + random(m) * 0.1) * (crit ? 1.5 : 1);
  if (school === 'physical') amount *= byKey(src, 'bloodfrenzy') ? 0.84 : 0.7;
  else amount *= 1.2;
  amount *= CLASSES[src.cls].power ?? 1;
  if (src.surge > 0) amount *= 1.25;
  if (byKey(tgt, 'barkskin')) amount *= 0.75;
  if (tgt.form === 'bear') amount *= 0.65;
  amount = Math.round(amount * PACE);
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
    leaveForm(tgt);
    tgt.cast = null; tgt.queued = null; tgt.move = null; tgt.auras = []; tgt.y = tgt.h; tgt.air = 0; tgt.fall = 0;
    emit(m, 'death', { tgt: tgt.id });
    if (!m.units.some(q => q.team === tgt.team && q.hp > 0)) {
      m.winner = src.team;
      for (const u of m.units) { u.y = u.h; u.air = 0; u.fall = 0; }
    }
  }
  return amount;
}

// A hit that would have landed mid-dash gives the charge back and a burst of power, once per dash.
function perfectDodge(m, u) {
  if (u.roll.perfect) return;
  u.roll.perfect = true;
  u.charges = Math.min(DASH.charges, u.charges + 1);
  u.surge = DASH.surge;
  emit(m, 'perfectDodge', { src: u.id });
}

export function dashMove(m, id, x, z) {
  const u = m.units[id];
  if (m.winner !== null || u.hp <= 0 || u.dash || controlled(u) || aura(u, 'root') || byKey(u, 'glacierTomb')) return false;
  if (u.roll) { u.rollWait = { x, z, left: DASH.buffer }; return u.charges > 0; }
  if (!u.charges) return false;
  const l = Math.hypot(x, z);
  const [dx, dz] = l > 0.1 ? [x / l, z / l] : u.last ?? [Math.sin(u.facing), Math.cos(u.facing)];
  if (u.cast) stopCast(m, id);
  if (u.charges === DASH.charges) u.recharge = DASH.cooldown;
  u.charges--;
  u.roll = { left: DASH.time, dx, dz, perfect: false };
  u.slip = DASH.time + DASH.sprint;
  u.last = [dx, dz];
  emit(m, 'dash', { src: id });
  return true;
}

function heal(m, tgt, amount, name) {
  if (tgt.hp <= 0 || byKey(tgt, 'cyclone')) return;
  if (byKey(tgt, 'crippled')) amount *= 0.5;
  // Long fights slowly smother healing, so they end.
  amount *= Math.max(0.15, 1 - Math.max(0, m.time - 45) / 90);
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

// Melee damage that can be dodged; returns false if it missed, so no points or effects.
const strike = (m, u, t, amount, name) => damage(m, u, t, amount, 'physical', name) > 0;

// ---------- shapeshifting ----------
const FORM_KEY = { bear: 'bearForm', cat: 'catForm', travel: 'travelForm' };
function leaveForm(u) {
  if (!u.form) return;
  if (u.form !== 'travel') { u.resType = 'mana'; u.res = u.mana; u.maxRes = CLASSES[u.cls].maxRes; u.combo = 0; }
  u.form = null;
  removeAuras(u, a => a.kind === 'form');
}
function shift(m, u, form, name) {
  const was = u.form;
  leaveForm(u);
  removeAuras(u, a => a.kind === 'root' || a.kind === 'slow' || a.key === 'mooncalf');
  if (was === form) return;
  u.form = form;
  if (form !== 'travel') {
    u.mana = u.res; u.maxRes = 100;
    u.resType = form === 'cat' ? 'energy' : 'rage';
    u.res = form === 'cat' ? 100 : 20;
  }
  addAura(m, u, u, { key: FORM_KEY[form], name, kind: 'form', duration: 3600 });
}
const hot = (key, name, duration, tick, amount, extra) => ({ key, name, kind: 'hot', duration, tick, amount, magic: true, ...extra });

// ---------- abilities ----------
// cast/channel in seconds; school decides what an interrupt locks; `self` needs no target.
export const ABILITIES = {
  rimeLance: { name: 'Frostbolt', icon: '❄', color: '#2a6ac8', school: 'frost', cast: 1.8, cost: 600, range: 30, spell: true,
    desc: 'Heavy frost damage and slows the target.',
    hit: (m, u, t) => { damage(m, u, t, 1800, 'frost', 'Frostbolt'); addAura(m, u, t, slow('chilled', 'Chilled', 0.5, 6, 'frost'));
      if (random(m) < 0.3) addAura(m, u, u, { key: 'shatterReady', name: 'Shatter!', kind: 'buff', duration: 8 }); } },
  shard: { name: 'Ice Lance', icon: '✧', color: '#4ab0e0', school: 'frost', cost: 250, range: 30, spell: true,
    desc: 'Instant. Triple damage against frozen targets.',
    hit: (m, u, t) => { const ready = frozen(t) || byKey(u, 'shatterReady'); removeAuras(u, a => a.key === 'shatterReady');
      damage(m, u, t, ready ? 1650 : 550, 'frost', 'Ice Lance'); } },
  glacialRing: { aoe: true, name: 'Frost Nova', icon: '❉', color: '#3a80b0', school: 'frost', cost: 350, cd: 18, self: true,
    desc: 'Freezes a nearby enemy in place for up to 8 sec.',
    hit: (m, u, _, foe) => { if (dist(u, foe) <= 10 && lineOfSight(u, foe, m.map)) { damage(m, u, foe, 300, 'frost', 'Frost Nova', { canCrit: false });
      addAura(m, u, foe, { key: 'glacialRing', name: 'Frozen', kind: 'root', school: 'frost', duration: 8, dr: 'root', breakAt: 1900, harmful: true }); } } },
  winterBreath: { aoe: true, aim: true, name: 'Cone of Cold', icon: '≋', color: '#5a9ad0', school: 'frost', cost: 700, cd: 8, self: true,
    desc: 'Cone of frost in front of you. Damage and heavy slow.',
    hit: (m, u, _, foe) => { if (dist(u, foe) <= 11 && isFacing(u, foe) && lineOfSight(u, foe, m.map)) { damage(m, u, foe, 700, 'frost', 'Cone of Cold');
      addAura(m, u, foe, slow('winterBreath', 'Deep Chill', 0.4, 8, 'frost')); } } },
  cinderSnap: { name: 'Fire Blast', icon: '✹', color: '#d86a1a', school: 'fire', cost: 500, cd: 6, range: 20, spell: true,
    desc: 'Instant fire damage. Usable while frost is locked.',
    hit: (m, u, t) => damage(m, u, t, 900, 'fire', 'Fire Blast') },
  spellbreak: { name: 'Counterspell', icon: '⊘', color: '#8a3ac0', school: 'arcane', cost: 300, cd: 18, range: 30, offGcd: true, kick: 8,
    desc: 'Interrupts a cast and locks that school for 8 sec.',
    hit: (m, u, t) => interrupt(m, u, t, 8, 'Counterspell') },
  mooncalf: { name: 'Polymorph', icon: '🐑', color: '#b06ab0', school: 'arcane', cast: 1.5, cost: 700, range: 30, spell: true,
    desc: 'Turns the enemy into a harmless animal that heals. Any damage breaks it.',
    hit: (m, u, t) => addAura(m, u, t, { key: 'mooncalf', name: 'Polymorph', kind: 'incap', school: 'arcane', duration: 10, dr: 'incap', breakAt: 0, tick: 1, harmful: true, magic: true }) },
  flicker: { name: 'Blink', icon: '➠', color: '#c0a020', school: 'arcane', cost: 400, cd: 12, self: true, offGcd: true, inStun: true,
    desc: 'Teleport 20 yards forward. Breaks stuns and roots.',
    hit: (m, u) => { removeAuras(u, a => a.kind === 'stun' || a.kind === 'root');
      for (let i = 0; i < 40; i++) { const from = { x: u.x, z: u.z }; u.x += Math.sin(u.facing) * 0.5; u.z += Math.cos(u.facing) * 0.5; collide(m.map, u, from, true); } } },
  frostAegis: { name: 'Ice Barrier', icon: '⬡', color: '#60a0c0', school: 'frost', cost: 600, cd: 20, self: true,
    desc: 'Barrier that absorbs damage.',
    hit: (m, u) => addAura(m, u, u, { key: 'frostAegis', name: 'Ice Barrier', kind: 'absorb', value: 2600, duration: 30, magic: true }) },
  glacierTomb: { name: 'Ice Block', icon: '⬢', color: '#90d0f0', school: 'frost', cost: 100, cd: 60, self: true, offGcd: true, inStun: true, inIncap: true, inFear: true,
    desc: 'Immune to everything for 10 sec. You cannot move. Press again to leave.',
    hit: (m, u) => { removeAuras(u, a => a.harmful); addAura(m, u, u, { key: 'glacierTomb', name: 'Ice Block', kind: 'tomb', duration: 10 }); } },
  cripplingStrike: { name: 'Mortal Strike', icon: '⚔', color: '#a83a2a', school: 'physical', cost: 30, cd: 6, range: MELEE, melee: true,
    desc: 'Big weapon hit. Halves healing on the target.',
    hit: (m, u, t) => { damage(m, u, t, 2000, 'physical', 'Mortal Strike'); addAura(m, u, t, { key: 'crippled', name: 'Crippled', kind: 'debuff', duration: 10, harmful: true }); } },
  severTendon: { name: 'Hamstring', icon: '⌇', color: '#8a5a2a', school: 'physical', cost: 10, range: MELEE, melee: true,
    desc: 'Slows the target by half.',
    hit: (m, u, t) => { damage(m, u, t, 250, 'physical', 'Hamstring'); addAura(m, u, t, slow('severTendon', 'Severed Tendon', 0.5, 15, 'physical')); } },
  cycloneCleave: { aoe: true, name: 'Whirlwind', icon: '🌀', color: '#7a6a3a', school: 'physical', cost: 25, cd: 10, self: true,
    desc: 'Spin and strike all enemies within 8 yards.',
    hit: (m, u, _, foe) => { if (dist(u, foe) <= 8 && lineOfSight(u, foe, m.map)) damage(m, u, foe, 1500, 'physical', 'Whirlwind'); } },
  headsman: { name: 'Execute', icon: '🪓', color: '#6a1a1a', school: 'physical', cost: 15, range: MELEE, melee: true, below: 0.2,
    desc: 'Finisher. Only on targets under 20% health. Spends all rage.',
    hit: (m, u, t) => { const extra = u.res; u.res = 0; removeAuras(u, a => a.key === 'suddenDeath'); damage(m, u, t, 1400 + extra * 25, 'physical', 'Execute'); } },
  gagStrike: { name: 'Pummel', icon: '✊', color: '#a8402a', school: 'physical', cost: 10, cd: 10, range: MELEE, melee: true, offGcd: true, kick: 4,
    desc: 'Interrupts a cast and locks that school for 4 sec.',
    hit: (m, u, t) => { interrupt(m, u, t, 4, 'Pummel'); damage(m, u, t, 200, 'physical', 'Pummel'); } },
  rush: { name: 'Charge', icon: '➶', color: '#b07a2a', school: 'physical', cd: 12, range: 25, minRange: 8, melee: true, offGcd: true, peaceful: true,
    desc: 'Charge the enemy and stun. Only before you are in combat.',
    hit: (m, u, t) => { dash(u, t); u.res = Math.min(100, u.res + 18); u.combat = 5; addAura(m, u, t, { key: 'rush', name: 'Rushed', kind: 'stun', duration: 1.5, dr: 'charge', harmful: true }); } },
  harrierLeap: { name: 'Intercept', icon: '🦅', color: '#8a7a2a', school: 'physical', cost: 10, cd: 18, range: 25, minRange: 8, melee: true, offGcd: true,
    desc: 'Leap to the enemy and stun for 3 sec.',
    hit: (m, u, t) => { dash(u, t); damage(m, u, t, 350, 'physical', 'Intercept'); addAura(m, u, t, { key: 'harrierLeap', name: 'Stunned', kind: 'stun', duration: 3, dr: 'stun', harmful: true }); } },
  mirrorGuard: { name: 'Spell Reflection', icon: '◈', color: '#7a7a9a', school: 'physical', cost: 15, cd: 10, self: true, offGcd: true,
    desc: 'For 4 sec, reflects the next spell back at its caster.',
    hit: (m, u) => addAura(m, u, u, { key: 'mirrorGuard', name: 'Spell Reflection', kind: 'reflect', duration: 4 }) },
  redMist: { name: 'Berserker Rage', icon: '♨', color: '#c02a2a', school: 'physical', cd: 25, self: true, offGcd: true, inIncap: true, inFear: true,
    desc: 'Breaks fear and incapacitate, and prevents them for 10 sec.',
    hit: (m, u) => { removeAuras(u, a => a.kind === 'fear' || a.kind === 'incap'); addAura(m, u, u, { key: 'redMist', name: 'Berserker Rage', kind: 'buff', duration: 10 }); u.res = Math.min(100, u.res + 10); } },
  dreadRoar: { aoe: true, name: 'Intimidating Shout', icon: '☠', color: '#5a2a5a', school: 'physical', cost: 25, cd: 45, self: true,
    desc: 'Nearby enemy flees in fear for up to 8 sec.',
    hit: (m, u, _, foe) => { if (dist(u, foe) <= 8 && lineOfSight(u, foe, m.map)) addAura(m, u, foe, { key: 'dreadRoar', name: 'Terrified', kind: 'fear', duration: 8, dr: 'fear', breakAt: 2250, harmful: true }); } },
  heroicStrike: { name: 'Heroic Strike', school: 'physical', cost: 15, range: MELEE, melee: true,
    desc: 'Your spammable attack.',
    hit: (m, u, t) => damage(m, u, t, 600, 'physical', 'Heroic Strike') },

  lifebloom: { name: 'Lifebloom', school: 'nature', ally: true, cost: 400, range: 40,
    desc: 'Heals over 7 sec, then blooms for a burst.',
    hit: (m, u, t) => addAura(m, u, t, hot('lifebloom', 'Lifebloom', 7, 1, 380, { bloom: 1500 })) },
  rejuvenation: { name: 'Rejuvenation', school: 'nature', ally: true, cost: 550, range: 40,
    desc: 'Instant heal over 12 sec.',
    hit: (m, u, t) => addAura(m, u, t, hot('rejuvenation', 'Rejuvenation', 12, 2, 750)) },
  regrowth: { name: 'Regrowth', school: 'nature', ally: true, cast: 2, cost: 900, range: 40,
    desc: 'A big heal with a little more over time.',
    hit: (m, u, t) => { heal(m, t, 3000, 'Regrowth'); addAura(m, u, t, hot('regrowth', 'Regrowth', 9, 3, 400)); } },
  swiftmend: { name: 'Swiftmend', school: 'nature', ally: true, cost: 600, cd: 12, range: 40, needsHot: true,
    desc: 'Consume Rejuvenation or Regrowth for an instant heal.',
    hit: (m, u, t) => { const h = byKey(t, 'rejuvenation') ?? byKey(t, 'regrowth'); removeAuras(t, a => a === h); heal(m, t, 3600, 'Swiftmend'); } },
  naturesSwiftness: { name: "Nature's Swiftness", school: 'nature', cd: 45, self: true, offGcd: true,
    desc: 'Your next spell with a cast time is instant.',
    hit: (m, u) => addAura(m, u, u, { key: 'swiftness', name: "Nature's Swiftness", kind: 'buff', duration: 15, magic: true }) },
  cyclone: { name: 'Cyclone', school: 'nature', cast: 1.5, cost: 800, range: 25, spell: true,
    desc: 'Lifts an enemy for 6 sec. They cannot act, and cannot be hurt or healed.',
    hit: (m, u, t) => addAura(m, u, t, { key: 'cyclone', name: 'Cyclone', kind: 'stun', school: 'nature', duration: 6, dr: 'cyclone', harmful: true }) },
  entanglingRoots: { name: 'Entangling Roots', school: 'nature', cast: 1.5, cost: 500, range: 30, spell: true,
    desc: 'Roots an enemy in place.',
    hit: (m, u, t) => addAura(m, u, t, { key: 'entanglingRoots', name: 'Rooted', kind: 'root', school: 'nature', duration: 8, dr: 'root', breakAt: 1900, harmful: true, magic: true }) },
  moonfire: { name: 'Moonfire', school: 'arcane', cost: 500, range: 30, spell: true,
    desc: 'Instant damage that keeps burning.',
    hit: (m, u, t) => { damage(m, u, t, 450, 'arcane', 'Moonfire'); addAura(m, u, t, { key: 'moonfire', name: 'Moonfire', kind: 'dot', school: 'arcane', duration: 12, tick: 3, amount: 220, harmful: true, magic: true }); } },
  barkskin: { name: 'Barkskin', school: 'nature', cd: 40, self: true, offGcd: true, inStun: true, inIncap: true, inFear: true, form: 'any',
    desc: 'Take 25% less damage for 12 sec. Usable while stunned.',
    hit: (m, u) => addAura(m, u, u, { key: 'barkskin', name: 'Barkskin', kind: 'buff', duration: 12 }) },
  bearForm: { name: 'Bear Form', school: 'physical', self: true, form: 'any', cost: 300,
    desc: 'Tough to kill. Press again to leave.', hit: (m, u) => shift(m, u, 'bear', 'Bear Form') },
  catForm: { name: 'Cat Form', school: 'physical', self: true, form: 'any', cost: 300,
    desc: 'Fast melee attacks. Press again to leave.', hit: (m, u) => shift(m, u, 'cat', 'Cat Form') },
  travelForm: { name: 'Travel Form', school: 'physical', self: true, form: 'any', cost: 300,
    desc: 'Run 60% faster. Press again to leave.', hit: (m, u) => shift(m, u, 'travel', 'Travel Form') },
  claw: { name: 'Claw', school: 'physical', cost: 40, range: MELEE, melee: true, form: 'cat',
    desc: 'Cat attack. 1 combo point.',
    hit: (m, u, t) => { if (strike(m, u, t, 900, 'Claw')) combo(u, 1); } },
  ferociousBite: { name: 'Ferocious Bite', school: 'physical', cost: 35, range: MELEE, melee: true, finisher: true, form: 'cat',
    desc: 'Cat finisher. More damage per combo point.',
    hit: (m, u, t, _, cp) => strike(m, u, t, 400 + cp * 450, 'Ferocious Bite') },
  mangle: { name: 'Mangle', school: 'physical', cost: 15, cd: 6, range: MELEE, melee: true, form: 'bear',
    desc: 'Bear attack.', hit: (m, u, t) => strike(m, u, t, 1300, 'Mangle') },
  bash: { name: 'Bash', school: 'physical', cost: 10, cd: 30, range: MELEE, melee: true, form: 'bear',
    desc: 'Bear stun for 4 sec.',
    hit: (m, u, t) => addAura(m, u, t, { key: 'bash', name: 'Bash', kind: 'stun', duration: 4, dr: 'stun', harmful: true }) },

  deepFreeze: { name: 'Deep Freeze', school: 'frost', cost: 400, cd: 30, range: 30, spell: true, needsFrozen: true,
    desc: 'Stuns a frozen enemy for 5 sec. Also usable on a Shatter proc.',
    hit: (m, u, t) => { removeAuras(u, a => a.key === 'shatterReady'); damage(m, u, t, 900, 'frost', 'Deep Freeze');
      addAura(m, u, t, { key: 'deepFreeze', name: 'Deep Freeze', kind: 'stun', school: 'frost', duration: 5, dr: 'stun', harmful: true }); } },

  icyVeins: { name: 'Icy Veins', school: 'frost', cost: 200, cd: 60, self: true, offGcd: true,
    desc: 'Cast 30% faster for 20 sec.',
    hit: (m, u) => addAura(m, u, u, { key: 'icyVeins', name: 'Icy Veins', kind: 'buff', duration: 20, magic: true }) },
  shadowDance: { name: 'Shadow Dance', school: 'physical', cd: 45, self: true, offGcd: true,
    desc: 'For 6 sec, use your stealth openers without stealth.',
    hit: (m, u) => addAura(m, u, u, { key: 'shadowDance', name: 'Shadow Dance', kind: 'buff', duration: 6 }) },

  trinket: { name: 'Trinket', form: 'any', icon: '✦', color: '#d8a820', school: 'none', cd: 60, self: true, offGcd: true, inStun: true, inIncap: true, inFear: true,
    desc: 'Breaks all stuns, fears, incapacitates, roots and slows.',
    hit: (m, u) => removeAuras(u, a => ['stun', 'incap', 'fear', 'root', 'slow'].includes(a.kind)) },

  stealth: { name: 'Stealth', school: 'physical', cd: 10, self: true, offGcd: true, peaceful: true, keepStealth: true,
    desc: 'Hide from sight. You move slower. Only out of combat.',
    hit: (m, u) => hide(m, u) },
  cheapShot: { name: 'Cheap Shot', school: 'physical', cost: 60, range: MELEE, melee: true, needStealth: true,
    desc: 'Opener. Stuns for 4 sec. 2 combo points.',
    hit: (m, u, t) => { combo(u, 2); addAura(m, u, t, { key: 'cheapShot', name: 'Cheap Shot', kind: 'stun', duration: 4, dr: 'opener', harmful: true }); } },
  ambush: { name: 'Ambush', school: 'physical', cost: 60, range: MELEE, melee: true, needStealth: true, needBehind: true,
    desc: 'Opener from behind. Very heavy damage.',
    hit: (m, u, t) => { if (strike(m, u, t, 2800, 'Ambush')) combo(u, 2); } },
  garrote: { name: 'Garrote', school: 'physical', cost: 50, range: MELEE, melee: true, needStealth: true, needBehind: true,
    desc: 'Opener from behind. Bleed and 3 sec silence.',
    hit: (m, u, t) => { combo(u, 1); if (t.cast) { t.cast = null; t.queued = null; }
      for (const s of ['frost', 'fire', 'arcane', 'nature']) t.locks[s] = Math.max(t.locks[s] ?? 0, 3);
      addAura(m, u, t, { key: 'garrote', name: 'Garrote', kind: 'dot', duration: 18, tick: 3, amount: 240, harmful: true }); } },
  sap: { name: 'Sap', school: 'physical', cost: 65, range: MELEE, melee: true, needStealth: true, keepStealth: true, sap: true,
    desc: 'From stealth, on a target out of combat: incapacitate for 10 sec.',
    hit: (m, u, t) => addAura(m, u, t, { key: 'sap', name: 'Sap', kind: 'incap', duration: 10, dr: 'incap', breakAt: 0, harmful: true }) },
  sinisterStrike: { name: 'Sinister Strike', school: 'physical', cost: 40, range: MELEE, melee: true,
    desc: 'Your main attack. 1 combo point.',
    hit: (m, u, t) => { if (strike(m, u, t, 1050, 'Sinister Strike')) combo(u, 1); } },
  backstab: { name: 'Backstab', school: 'physical', cost: 35, range: MELEE, melee: true, needBehind: true,
    desc: 'From behind, or on a stunned enemy. Heavy damage, 1 combo point.',
    hit: (m, u, t) => { if (strike(m, u, t, 1700, 'Backstab')) combo(u, 1); } },
  eviscerate: { name: 'Eviscerate', school: 'physical', cost: 35, range: MELEE, melee: true, finisher: true,
    desc: 'Finisher. More damage per combo point.',
    hit: (m, u, t, _, cp) => strike(m, u, t, 400 + cp * 500, 'Eviscerate') },
  kidneyShot: { name: 'Kidney Shot', school: 'physical', cost: 25, cd: 20, range: MELEE, melee: true, finisher: true,
    desc: 'Finisher. Stuns for 1 sec plus 1 per combo point.',
    hit: (m, u, t, _, cp) => addAura(m, u, t, { key: 'kidneyShot', name: 'Kidney Shot', kind: 'stun', duration: 1 + cp, dr: 'stun', harmful: true }) },
  sliceAndDice: { name: 'Slice and Dice', school: 'physical', cost: 25, self: true, finisher: true,
    desc: 'Finisher. Attack 30% faster.',
    hit: (m, u, t, _, cp) => addAura(m, u, u, { key: 'sliceAndDice', name: 'Slice and Dice', kind: 'buff', duration: 6 + cp * 3 }) },
  rupture: { name: 'Rupture', school: 'physical', cost: 25, range: MELEE, melee: true, finisher: true,
    desc: 'Finisher. Bleed that lasts longer per combo point.',
    hit: (m, u, t, _, cp) => addAura(m, u, t, { key: 'rupture', name: 'Rupture', kind: 'dot', duration: 6 + cp * 2, tick: 2, amount: 220, harmful: true }) },
  deadlyThrow: { name: 'Deadly Throw', school: 'physical', cost: 35, range: 30, finisher: true,
    desc: 'Finisher. Thrown blade that slows.',
    hit: (m, u, t, _, cp) => { if (strike(m, u, t, 300 + cp * 350, 'Deadly Throw')) addAura(m, u, t, slow('deadlyThrow', 'Deadly Throw', 0.5, 6, 'physical')); } },
  kick: { name: 'Kick', school: 'physical', cost: 25, cd: 10, range: MELEE, melee: true, offGcd: true, kick: 5,
    desc: 'Interrupts a cast and locks that school for 5 sec.',
    hit: (m, u, t) => { interrupt(m, u, t, 5, 'Kick'); strike(m, u, t, 200, 'Kick'); } },
  gouge: { name: 'Gouge', school: 'physical', cost: 45, cd: 10, range: MELEE, melee: true,
    desc: 'Incapacitates for 4 sec. Any damage breaks it. 1 combo point.',
    hit: (m, u, t) => { combo(u, 1); addAura(m, u, t, { key: 'gouge', name: 'Gouge', kind: 'incap', duration: 4, dr: 'incap', breakAt: 0, harmful: true });
      removeAuras(t, a => a.kind === 'dot'); } },
  blind: { name: 'Blind', school: 'physical', cost: 30, cd: 45, range: 10,
    desc: 'Disorients for 10 sec. Any damage breaks it.',
    hit: (m, u, t) => { removeAuras(t, a => a.kind === 'dot'); addAura(m, u, t, { key: 'blind', name: 'Blind', kind: 'incap', duration: 10, dr: 'blind', breakAt: 0, harmful: true }); } },
  shadowstep: { name: 'Shadowstep', school: 'physical', cost: 10, cd: 20, range: 25, self: false, offGcd: true, keepStealth: true, anyFacing: true,
    desc: 'Step through shadow to appear behind the target.',
    hit: (m, u, t) => {
      u.h = t.h; u.x = t.x - Math.sin(t.facing) * 2.5; u.z = t.z - Math.cos(t.facing) * 2.5; u.facing = t.facing;
      // With nothing to stand on behind them (a ledge), arrive right beside them.
      const g = ground(m.map, u.x, u.z, t.h);
      if (g === null || g < t.h - 1) { u.x = t.x; u.z = t.z; }
      collide(m.map, u);
    } },
  sprint: { name: 'Sprint', school: 'physical', cd: 30, self: true, offGcd: true, keepStealth: true,
    desc: 'Run 70% faster for 15 sec.',
    hit: (m, u) => addAura(m, u, u, { key: 'sprint', name: 'Sprint', kind: 'buff', duration: 15 }) },
  evasion: { name: 'Evasion', school: 'physical', cd: 45, self: true, offGcd: true,
    desc: 'Dodge half of weapon attacks for 15 sec.',
    hit: (m, u) => addAura(m, u, u, { key: 'evasion', name: 'Evasion', kind: 'buff', duration: 15 }) },
  cloakOfShadows: { name: 'Cloak of Shadows', school: 'physical', cd: 30, self: true, offGcd: true, inStun: true,
    desc: 'Remove magic effects and ignore spells for 5 sec.',
    hit: (m, u) => { removeAuras(u, a => a.harmful && a.school && a.school !== 'physical'); addAura(m, u, u, { key: 'cloakOfShadows', name: 'Cloak of Shadows', kind: 'buff', duration: 5 }); } },
  vanish: { name: 'Vanish', school: 'physical', cd: 45, self: true, offGcd: true, keepStealth: true,
    desc: 'Disappear into stealth, even in combat. Breaks roots and slows.',
    hit: (m, u) => { removeAuras(u, a => a.kind === 'root' || a.kind === 'slow'); hide(m, u); } },
  preparation: { name: 'Preparation', school: 'physical', cd: 60, self: true, offGcd: true, keepStealth: true,
    desc: 'Resets Sprint, Evasion, Vanish and Shadowstep.',
    hit: (m, u) => { for (const k of ['sprint', 'evasion', 'vanish', 'shadowstep']) delete u.cooldowns[k]; } },
};

function interrupt(m, u, t, lock, name) {
  if (!t.cast || byKey(t, 'glacierTomb')) return;
  const school = ABILITIES[t.cast.key].school;
  t.locks[school] = lock;
  t.cast = null; t.queued = null;
  emit(m, 'interrupt', { src: u.id, tgt: t.id, school, name });
}

// ---------- match ----------
export function createMatch({ classes, prep = 10, seed = Date.now() % 100000 + 1, map = 'emberpit' }) {
  const size = classes.length / 2;
  const m = {
    time: 0, prep, seed, map: MAPS[map], winner: null, events: [], calls: [],
    units: classes.map((cls, id) => {
      const c = CLASSES[cls], team = id < size ? 0 : 1;
      return { id, team, cls, home: spawn(team, id % size, size), ...spawn(team, id % size, size), y: 0, h: 0, fall: 0, focus: null, hp: c.hp, maxHp: c.hp, resType: c.res, res: c.res === 'rage' ? 0 : c.maxRes, combo: 0, maxRes: c.maxRes,
        form: null, mana: 0, target: null, cast: null, queued: null, queuedTarget: null, gcd: 0, gcdMax: 1.5, cooldowns: {}, locks: {}, auras: [], dr: {}, move: null, dash: null, swing: 0, combat: 0, moving: false, air: 0, roll: null, rollWait: null, charges: DASH.charges, recharge: 0, slip: 0, surge: 0, last: null, assist: false, queueLeft: 0 };
    }),
  };
  for (const u of m.units) u.target = enemies(m, u)[0].id;
  return m;
}

function check(m, u, key, t) {
  const a = ABILITIES[key];
  if (!a || !CLASSES[u.cls].bar.includes(key)) return 'Unknown ability';
  if (m.winner !== null) return 'The match is over';
  if (u.hp <= 0) return 'You are dead';
  if (m.prep > 0) return 'The gates are still closed';
  if (byKey(u, 'glacierTomb') && key !== 'glacierTomb' && key !== 'trinket') return "Can't do that in the tomb";
  if (aura(u, 'stun') && !a.inStun) return "Can't do that while stunned";
  if (aura(u, 'incap') && !a.inIncap) return "Can't do that while incapacitated";
  if (aura(u, 'fear') && !a.inFear) return "Can't do that while fleeing";
  if ((u.cooldowns[key] ?? 0) > QUEUE) return 'Not ready yet';
  if (u.locks[a.school] > 0 && (a.cast || a.channel || u.resType === 'mana')) return 'That school is locked';
  // Energy that is about to arrive counts for an assisted player.
  if (a.form && a.form !== 'any' && u.form !== a.form) return `Requires ${a.form === 'cat' ? 'Cat' : 'Bear'} Form`;
  const shifted = u.form && u.form !== 'travel' && (!a.form || a.form === 'any');   // paid for with stored mana
  if ((a.cost ?? 0) > (shifted ? u.mana : u.res + (u.assist && u.resType === 'energy' ? regen(u) * QUEUE : 0))) return `Not enough ${shifted ? 'mana' : u.resType}`;
  if (a.melee && !a.kick && !a.minRange && aura(u, 'disarm')) return 'You are disarmed';
  if (a.peaceful && u.combat > 0) return "Can't do that in combat";
  if (a.minRange && aura(u, 'root')) return "Can't do that while rooted";
  if (a.needStealth && !stealthed(u) && !byKey(u, 'shadowDance')) return 'You must be stealthed';
  if (a.finisher && !u.combo) return 'Needs combo points';
  if (a.needsHot && !byKey(t, 'rejuvenation') && !byKey(t, 'regrowth')) return 'Needs Rejuvenation or Regrowth';
  if (!a.self && a.ally) {
    if (dist(u, t) > a.range) return 'Out of range';
    if (!lineOfSight(u, t, m.map)) return 'Target not in line of sight';
  } else if (!a.self) {
    if (hidden(u, t)) return 'You cannot see the target';
    if (a.sap && t.combat > 0) return 'Target is in combat';
    if (a.needBehind && !behind(u, t)) return 'You must be behind the target';
    if (dist(u, t) > a.range + (a.melee && !a.minRange ? REACH : 0)) return 'Out of range';
    if (a.minRange && dist(u, t) < a.minRange) return 'Too close';
    if (a.melee && !a.minRange && !sameFloor(u, t)) return 'Out of range';
    if (!lineOfSight(u, t, m.map)) return 'Target not in line of sight';
    if (a.melee && a.minRange && !walkable(m.map, u, t)) return 'No path to the target';
    if (!a.anyFacing && !u.assist && !isFacing(u, t)) return 'You are facing the wrong way';
    if (a.needsFrozen && !frozen(t) && !byKey(u, 'shatterReady')) return 'Target is not frozen';
    if (a.below && !byKey(u, 'suddenDeath') && t.hp / t.maxHp > a.below) return 'Target has too much health';
  }
  if ((a.cast || a.channel) && (u.moving || u.air > 0)) return MOVING;
  return null;
}

// An assisted unit (the player) turns to whatever they aim at, so facing never eats a press.
function autoFace(u, t, a) {
  if (u.assist && t !== u && !a.ally && (!a.self || a.aim) && !controlled(u) && !byKey(u, 'glacierTomb') && !hidden(u, t)) u.facing = facingTo(u, t);
}
// How long until the unit could start this, ignoring things that depend on where it stands.
function waitFor(u, a, key) {
  const short = a.form === 'any' ? 0 : (a.cost ?? 0) - u.res;   // shifting is paid in mana, not energy
  return Math.max(u.cooldowns[key] ?? 0, a.offGcd ? 0 : Math.max(u.gcd, u.cast ? u.cast.left : 0), short > 0 && u.resType === 'energy' ? short / regen(u) : 0);
}
function hold(u, key, t) { u.queuedTarget = t.id; u.queued = key; u.queueLeft = QUEUE; return { ok: true, queued: true }; }

export function use(m, id, key, { dry = false, ignoreGcd = false, target } = {}) {
  const u = m.units[id], a = ABILITIES[key];
  if (key === 'glacierTomb' && byKey(u, 'glacierTomb')) { if (!dry) removeAuras(u, q => q.key === 'glacierTomb'); return { ok: true }; }
  const t = targetFor(m, u, a, target ?? u.target);
  const reason = check(m, u, key, t);
  if (reason === MOVING && u.assist && !dry && waitFor(u, a, key) <= QUEUE) return hold(u, key, t);
  if (reason) return { ok: false, reason };
  const wait = ignoreGcd ? u.cooldowns[key] ?? 0 : waitFor(u, a, key);
  if (wait > QUEUE) return { ok: false, reason: u.cast ? 'Already casting' : 'Not ready yet' };
  if (dry) return { ok: true };
  autoFace(u, t, a);
  if (wait > 0) return hold(u, key, t);
  if (!a.form) leaveForm(u);
  if (!a.offGcd) u.gcd = u.gcdMax = u.cls === 'rogue' || u.form === 'cat' ? 1 : 1.5;
  const swift = a.cast && byKey(u, 'swiftness');
  if (swift) removeAuras(u, q => q === swift);
  if ((a.cast && !swift) || a.channel) {
    const haste = byKey(u, 'icyVeins') ? 0.7 : 1;
    const total = (a.cast ?? a.channel) * haste;
    u.cast = { key, target: t.id, left: total, total, channel: !!a.channel, next: a.tickEvery };
    if (a.channel) { u.res -= a.cost ?? 0; u.cooldowns[key] = a.cd ?? 0; }
    emit(m, 'castStart', { src: id, key });
  } else {
    if (a.offGcd && u.cast && (a.inStun || key === 'trinket')) u.cast = null;
    resolve(m, u, t, key);
  }
  return { ok: true };
}

// Fire the held press as soon as it can go. An assisted player gets a moment to stop moving or close in.
function fireQueued(m, u, dt) {
  const key = u.queued, a = key && ABILITIES[key], t = a && targetFor(m, u, a, u.queuedTarget);
  if (!a || waitFor(u, a, key) > 0) return;
  const reason = check(m, u, key, t);
  if (reason && u.assist && (u.queueLeft -= dt) > 0) return;
  u.queued = null;
  if (!reason) use(m, u.id, key, { target: t.id });
  else if (u.assist) emit(m, 'fail', { src: u.id, reason });
}

export function jump(m, id) {
  const u = m.units[id];
  if (m.winner !== null || u.hp <= 0 || u.air > 0 || u.dash || controlled(u) || aura(u, 'root') || byKey(u, 'glacierTomb')) return false;
  if (u.cast && !nearlyDone(u)) stopCast(m, id);
  u.air = JUMP;
  emit(m, 'jump', { src: id });
  return true;
}
const nearlyDone = u => u.assist && !u.cast.channel && u.cast.left <= 0.2;

function resolve(m, u, t, key) {
  const a = ABILITIES[key];
  // Shifting is paid from the mana put aside while in another form.
  if (a.form === 'any' && u.form && u.form !== 'travel') u.mana -= a.cost ?? 0; else u.res -= a.cost ?? 0;
  u.cooldowns[key] = a.cd ?? 0;
  if (!a.self && !a.keepStealth && !a.ally) u.combat = 5;
  if (!a.keepStealth) unstealth(u);
  const points = u.combo;
  if (a.finisher) u.combo = 0;
  autoFace(u, t, a);
  emit(m, 'ability', { src: u.id, tgt: a.self ? u.id : t.id, key });
  if (a.spell && byKey(t, 'mirrorGuard') && !a.kick) {
    removeAuras(t, q => q.key === 'mirrorGuard');
    emit(m, 'reflect', { src: t.id, tgt: u.id });
    a.hit(m, t, u, t);
  } else if (a.aoe) for (const q of enemies(m, u)) a.hit(m, u, q, q, points);
  else a.hit?.(m, u, t, t, points);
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

function movement(m, u, dt) {
  u.moving = false;
  u.slip = Math.max(0, u.slip - dt); u.surge = Math.max(0, u.surge - dt);
  if (u.charges < DASH.charges && (u.recharge -= dt) <= 0) { u.charges++; u.recharge = u.charges < DASH.charges ? DASH.cooldown : 0; }
  if (u.rollWait && (u.rollWait.left -= dt) < 0) u.rollWait = null;
  if (u.roll && (controlled(u) || aura(u, 'root'))) u.roll = null;
  if (u.roll) {
    const r = u.roll, t = Math.min(dt, r.left), from = { x: u.x, z: u.z };
    u.x += r.dx * DASH.speed * t; u.z += r.dz * DASH.speed * t;
    u.moving = true; collide(m.map, u, from, u.air > 0); confine(m, u);
    if ((r.left -= dt) <= 1e-9) {
      u.roll = null;
      const next = u.rollWait; u.rollWait = null;
      if (next) dashMove(m, u.id, next.x, next.z);
    }
    return;
  }
  if (u.dash) {
    const dx = u.dash.x - u.x, dz = u.dash.z - u.z, d = Math.hypot(dx, dz), s = 55 * dt, from = { x: u.x, z: u.z };
    if (d <= s) { u.x = u.dash.x; u.z = u.dash.z; u.dash = null; } else { u.x += dx / d * s; u.z += dz / d * s; }
    collide(m.map, u, from, true); u.moving = true; return;
  }
  let v = u.move;
  if (aura(u, 'fear')) {
    u.facing = u.fearDir + Math.sin(m.time * 2) * 0.8;
    v = { x: Math.sin(u.facing), z: Math.cos(u.facing), speed: 0.8 };
  } else if (aura(u, 'stun') || aura(u, 'incap') || byKey(u, 'glacierTomb')) return;
  if (!v || aura(u, 'root')) return;
  if (u.cast && !nearlyDone(u)) stopCast(m, u.id);
  const slowest = Math.min(1, ...u.auras.filter(a => a.kind === 'slow').map(a => a.amount));
  const pace = RUN_SPEED * v.speed * slowest * (byKey(u, 'sprint') ? 1.7 : 1) * (u.form === 'travel' ? 1.6 : u.form === 'cat' ? 1.15 : 1) * (stealthed(u) ? 0.75 : 1) * (u.slip > 0 ? 1.28 : 1) * (u.surge > 0 ? 1.12 : 1);
  const from = { x: u.x, z: u.z };
  u.x += v.x * pace * dt;
  u.z += v.z * pace * dt;
  u.moving = true;
  u.last = [v.x, v.z];
  collide(m.map, u, from, u.air > 0);
  confine(m, u);
}
function confine(m, u) {
  if (m.prep <= 0) return;
  const side = Math.sign(u.home.z);
  u.x = Math.max(-ROOM.halfWidth, Math.min(ROOM.halfWidth, u.x));
  u.z = side * Math.max(ROOM.gate, Math.min(ROOM.back, u.z * side));
}

function autoAttack(m, u, t, dt) {
  u.swing = Math.max(0, u.swing - dt);
  const rogue = u.cls === 'rogue', beast = u.form === 'cat' || u.form === 'bear';
  if (t === u || (!rogue && !beast && u.cls !== 'ironsworn') || u.swing > 0 || controlled(u) || aura(u, 'disarm') || stealthed(u) || stealthed(t)) return;
  // An assisted player keeps swinging unless the enemy is well behind them.
  const front = u.assist ? Math.cos(u.facing - facingTo(u, t)) > -0.5 : isFacing(u, t);
  if (dist(u, t) > MELEE + REACH || !front || !sameFloor(u, t) || !lineOfSight(u, t, m.map)) return;
  if (t.auras.some(a => a.breakAt === 0)) return; // don't swing into an incapacitate
  u.swing = rogue ? (byKey(u, 'sliceAndDice') ? 1.1 : 1.45) : u.form === 'cat' ? 1.2 : u.form === 'bear' ? 2 : 2.6;
  emit(m, 'swing', { src: u.id });
  const landed = damage(m, u, t, rogue || u.form === 'cat' ? 340 : u.form === 'bear' ? 500 : 800, 'physical', 'Melee');
  if (beast) { if (u.form === 'bear') u.res = Math.min(100, u.res + 15); return; }
  if (!rogue) u.res = Math.min(100, u.res + 25);
  if (!rogue && landed && random(m) < 0.25) addAura(m, u, u, { key: 'suddenDeath', name: 'Sudden Death!', kind: 'buff', duration: 8 });
  else if (landed && random(m) < 0.35) addAura(m, u, t, slow('cripplingPoison', 'Crippling Poison', 0.5, 8, 'nature'));
}

export function step(m, dt) {
  if (m.winner !== null) return;
  m.time += dt;
  if (m.prep > 0) {
    m.prep = Math.max(0, m.prep - dt);
    if (!m.prep) emit(m, 'gates', {});
  }
  for (const u of m.units) {
    if (u.hp <= 0) continue;
    movement(m, u, dt);
    u.air = Math.max(0, u.air - dt);
    u.fall = Math.max(0, u.fall - 16 * dt);
    u.y = u.h + u.fall + (u.air ? Math.sin((1 - u.air / JUMP) * Math.PI) * 1.3 : 0);
    u.gcd = Math.max(0, u.gcd - dt);
    u.combat = Math.max(0, u.combat - dt);
    for (const bag of [u.cooldowns, u.locks]) for (const k in bag) bag[k] = Math.max(0, bag[k] - dt);
    for (const k in u.dr) if ((u.dr[k].left -= dt) <= 0) delete u.dr[k];
    if (u.form === 'cat' || u.form === 'bear') u.mana = Math.min(CLASSES[u.cls].maxRes, u.mana + CLASSES[u.cls].maxRes * 0.02 * dt);
    if (u.resType === 'energy') u.res = Math.min(100, u.res + regen(u) * dt);
    else if (u.resType === 'mana') u.res = Math.min(u.maxRes, u.res + u.maxRes * (u.cast ? 0.008 : 0.022) * dt);
    else if (u.combat <= 0) u.res = Math.max(0, u.res - 3 * dt);

    for (const a of [...u.auras]) {
      a.left -= dt;
      if (a.tick && (a.next -= dt) <= 1e-6 && u.auras.includes(a)) {
        a.next += a.tick;
        if (a.kind === 'dot') damage(m, m.units[a.src], u, a.amount, a.school ?? 'physical', a.name, { periodic: true });
        else if (a.kind === 'hot') heal(m, u, a.amount, a.name);
        else if (a.key === 'mooncalf') heal(m, u, u.maxHp * 0.06, a.name);
      }
    }
    for (const a of u.auras) if (a.bloom && a.left <= 0) heal(m, u, a.bloom, a.name);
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
        const t = m.units[c.target];
        const fail = !a.self && (t.hp <= 0 ? 'Target is dead' : dist(u, t) > a.range + 3 ? 'Out of range' : !lineOfSight(u, t, m.map) ? 'Target not in line of sight' : hidden(u, t) ? 'You cannot see the target' : null);
        if (fail) emit(m, 'fail', { src: u.id, reason: fail });
        else resolve(m, u, t, c.key);
      }
    }
    fireQueued(m, u, dt);
    autoAttack(m, u, targetFor(m, u, null), dt);
  }
}

export function run(m, seconds, dt = 1 / 60) {
  for (let t = 0; t < seconds - 1e-9; t += dt) step(m, dt);
}
