// What deserves a shout on screen. No DOM, so it runs in tests.
const CONTROL = ['stun', 'incap', 'fear', 'root'];

export function callout(e, you, duration = 0, mates = []) {
  const mine = e.src === you;
  if (e.type === 'interrupt' && (mine || e.tgt === you)) return mine ? { text: 'Interrupted!', sub: `${e.school} locked`, kind: 'good' } : { text: 'Kicked!', sub: `${e.school} locked`, kind: 'bad' };
  if (e.type === 'aura' && mine && e.tgt !== you && CONTROL.includes(e.kind)) return { text: `${e.name} · ${Math.round(duration)}s`, kind: 'cc' };
  if (e.type === 'death' && mates.includes(e.tgt)) return { text: 'Teammate down', kind: 'bad' };
  if (e.type === 'perfectDodge') return mine ? { text: 'Perfect dodge', sub: 'surge', kind: 'good' } : null;
  if (e.type === 'death') return e.tgt === you ? { text: 'Defeated', kind: 'bad' } : { text: 'Killing blow!', kind: 'kill' };
  return null;
}

export function hitClass(e) {
  if (e.crit) return e.amount >= 2500 ? 'crit huge' : 'crit';
  if (e.periodic || e.name === 'Melee') return 'small';
  return e.amount >= 1500 ? 'big' : '';
}

// Turns on under 30% and only off again above 35%, so it can't flicker.
export const lowHealth = (was, frac) => frac > 0 && frac < (was ? 0.35 : 0.3);
