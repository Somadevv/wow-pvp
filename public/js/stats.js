// Match statistics, built from the event stream. No DOM, so it runs in tests.
import { ABILITIES } from './sim.js';

const blank = () => ({ damage: 0, absorbed: 0, healing: 0, biggest: 0, kicks: 0, landed: 0, sources: {} });
export const createStats = () => [blank(), blank()];

export function track(stats, e) {
  if (e.type === 'damage') {
    const s = stats[e.src];
    s.damage += e.amount;
    stats[e.tgt].absorbed += e.absorbed ?? 0;
    s.biggest = Math.max(s.biggest, e.amount);
    s.sources[e.name] = (s.sources[e.name] ?? 0) + e.amount;
  } else if (e.type === 'heal') stats[e.tgt].healing += e.amount;
  else if (e.type === 'ability' && ABILITIES[e.key]?.kick) stats[e.src].kicks++;
  else if (e.type === 'interrupt') stats[e.src].landed++;
}

export const wasted = s => Math.max(0, s.kicks - s.landed);
export const top = (s, n = 4) => Object.entries(s.sources).sort((a, b) => b[1] - a[1]).slice(0, n);
export const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
