// What a spell costs and does, shared by the spell book and the action bar.
import { ABILITIES, CLASSES } from './sim.js';
import { CC } from './targets.js';

export function facts(key, cls) {
  const a = ABILITIES[key];
  return [
    a.cost ? `${a.cost} ${CLASSES[cls].res}` : null,
    a.cast ? `${a.cast}s cast` : a.channel ? 'channelled' : 'instant',
    a.cd ? `${a.cd >= 120 ? a.cd / 60 + ' min' : a.cd + 's'} cooldown` : null,
    a.self ? null : `${a.range} yd`,
    a.needStealth ? 'from stealth' : null, a.needBehind ? 'from behind' : null, a.finisher ? 'uses combo points' : null,
  ].filter(Boolean);
}
export const tooltip = (key, cls) => `<b>${ABILITIES[key].name}</b><span>${facts(key, cls).join(' · ')}</span><p>${ABILITIES[key].desc}</p>${CC.has(key) ? '<small>⇧ + its key casts it on the other enemy</small>' : ''}`;

// Show `html` next to `el`, kept inside the window.
export function showTip(tip, el, html) {
  tip.innerHTML = html;
  tip.style.display = 'block';
  const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
  tip.style.top = (r.top - h - 10 > 8 ? r.top - h - 10 : r.bottom + 10) + 'px';
}
export const hideTip = tip => tip.style.display = 'none';
