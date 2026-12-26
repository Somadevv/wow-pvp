// Match statistics, built from the event stream. No DOM, so it runs in tests.
import { ABILITIES } from './sim.js';

const blank = () => ({ damage: 0, absorbed: 0, healing: 0, biggest: 0, kicks: 0, landed: 0, sources: {}, taken: {} });
export const createStats = (n = 2) => Array.from({ length: n }, blank);

export function track(stats, e) {
  if (e.type === 'damage') {
    const s = stats[e.src];
    s.damage += e.amount;
    const t = stats[e.tgt];
    t.absorbed += e.absorbed ?? 0;
    (t.taken ??= {})[e.name] = (t.taken[e.name] ?? 0) + e.amount;
    s.biggest = Math.max(s.biggest, e.amount);
    s.sources[e.name] = (s.sources[e.name] ?? 0) + e.amount;
  } else if (e.type === 'heal') stats[e.tgt].healing += e.amount;
  else if (e.type === 'ability' && ABILITIES[e.key]?.kick) stats[e.src].kicks++;
  else if (e.type === 'interrupt') stats[e.src].landed++;
}

export const wasted = s => Math.max(0, s.kicks - s.landed);
export const top = (s, n = 4, from = 'sources') => Object.entries(s[from]).sort((a, b) => b[1] - a[1]).slice(0, n);
export const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
