// Who is targeted, and who a press lands on, with any number of units. No DOM, so it runs in tests.
import { ABILITIES, byKey, dist, hidden } from './sim.js';
import { use } from './commands.js';

export const visible = (m, me, u) => !!u && u.hp > 0 && (u.team === me.team || !hidden(me, u));
export const foesOf = (m, me) => m.units.filter(u => u.team !== me.team);
export const matesOf = (m, me) => m.units.filter(u => u.team === me.team && u !== me);
export const mateOf = (m, me) => matesOf(m, me)[0];
// The next living teammate after the one targeted; the first if none is.
export function cycleMate(m, me) {
  const list = matesOf(m, me).filter(u => u.hp > 0);
  return list.length ? list[(list.findIndex(u => u.id === me.target) + 1) % list.length].id : me.id;
}
const seenFoes = (m, me) => foesOf(m, me).filter(u => visible(m, me, u));
export const nearestFoe = (m, me) => seenFoes(m, me).sort((a, b) => dist(me, a) - dist(me, b))[0];

// The enemy you are fighting: your target if it is one you can see, otherwise the nearest.
export function focusFoe(m, me) {
  const t = m.units[me.target];
  return t && t.team !== me.team && visible(m, me, t) ? t : nearestFoe(m, me);
}

// Tab: the next living enemy you can see.
export function cycleEnemy(m, me) {
  const list = seenFoes(m, me);
  if (!list.length) return me.target;
  return list[(list.findIndex(u => u.id === me.target) + 1) % list.length].id;
}

// The id a press should act on. `over` is whoever the pointer rests on (mouseover casting).
export function castTarget(m, me, key, over = null) {
  const a = ABILITIES[key];
  if (a.ally) {
    for (const id of [over, me.target]) {
      const u = m.units[id];
      if (u && u.team === me.team && u.hp > 0) return u.id;
    }
    // An enemy (or nothing) is targeted: the heal goes to whoever on your side needs it most.
    let team = m.units.filter(u => u.team === me.team && u.hp > 0);
    if (a.needsHot) {
      const hot = team.filter(u => byKey(u, 'rejuvenation') || byKey(u, 'regrowth'));
      if (hot.length) team = hot;
    }
    const frac = u => u.hp / u.maxHp;
    return team.reduce((best, u) => !best || frac(u) < frac(best) || (frac(u) === frac(best) && u === me) ? u : best, null)?.id ?? me.id;
  }
  return focusFoe(m, me)?.id ?? me.target;
}

// ---------- Shift + a crowd-control key: the other enemy ----------
export const CC = new Set(['deepFreeze', 'mooncalf', 'spellbreak', 'rush', 'harrierLeap', 'gagStrike',
  'cheapShot', 'garrote', 'sap', 'kidneyShot', 'kick', 'gouge', 'blind', 'cyclone', 'entanglingRoots', 'bash']);

// The enemy you are not fighting: your focus if it is one, else one who is casting, else the nearest.
export function otherEnemy(m, me) {
  const main = focusFoe(m, me)?.id;
  const rest = seenFoes(m, me).filter(u => u.id !== main);
  return rest.find(u => u.id === me.focus) ?? rest.sort((a, b) => !!b.cast - !!a.cast || dist(me, a) - dist(me, b))[0] ?? null;
}
export function otherPress(m, me, key) {
  const u = otherEnemy(m, me);
  return u ? use(m, me.id, key, { target: u.id }) : { ok: false, reason: 'No other enemy to control' };
}

// ---------- focus: a second unit you can act on without leaving your target ----------
export const FOCUS_KICK = { rimecaller: 'spellbreak', ironsworn: 'gagStrike', rogue: 'kick', druid: 'cyclone' };
export const setFocus = (me, id) => me.focus = id === me.focus ? null : id;

// Use a spell on the focus. It never falls through to another unit.
export function focusPress(m, me, key) {
  const a = ABILITIES[key], u = m.units[me.focus];
  if (a.self) return use(m, me.id, key);
  if (!u) return { ok: false, reason: 'No focus target' };
  if (!visible(m, me, u)) return { ok: false, reason: u.hp > 0 ? 'You cannot see your focus' : 'Your focus is dead' };
  if (!!a.ally !== (u.team === me.team)) return { ok: false, reason: a.ally ? 'Your focus is an enemy' : 'Your focus is not an enemy' };
  return use(m, me.id, key, { target: u.id });
}
