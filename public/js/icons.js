// Original pictograms, one per spell, drawn as SVG.
const svg = (bg, body) => `<svg viewBox="0 0 32 32"><rect width="32" height="32" fill="${bg}"/><g stroke-linecap="round" stroke-linejoin="round" fill="none" stroke="#fff" stroke-width="2.2">${body}</g></svg>`;
const flake = (x, y, r) => [0, 60, 120].map(a => { const c = Math.cos(a * Math.PI / 180) * r, s = Math.sin(a * Math.PI / 180) * r; return `<path d="M${x - c} ${y - s}L${x + c} ${y + s}"/>`; }).join('');
const person = (x, y) => `<circle cx="${x}" cy="${y}" r="2.6" fill="#fff"/><path d="M${x - 3} ${y + 10}l3-6 3 6"/>`;
const sword = '<path d="M7 25l4-4M9 19l4 4M12 20L25 7V5h-2L10 18" stroke="#fff"/>';

export const ICONS = {
  rimeLance: svg('#1c4f9c', `<path d="M4 28l11-11M5 20l6-2M12 27l2-6" stroke="#9fe0ff"/>${flake(21, 11, 8)}`),
  shard: svg('#1a7fb8', '<path d="M27 5L17 9 6 26l17-11z" fill="#dff6ff"/>'),
  cinderSnap: svg('#a8420c', '<path d="M16 4c2 6 9 9 8 16-1 6-6 8-8 8s-8-2-8-8c0-4 3-6 4-9 1 3 2 4 3 4 2-3 1-7 1-11z" fill="#ffd060" stroke="#fff0c0"/>'),
  glacialRing: svg('#14607f', `<ellipse cx="16" cy="22" rx="13" ry="6" stroke="#9fe8ff"/><path d="M7 22l2-10 3 10M14 22l2-16 3 16M21 22l3-10 2 10" fill="#dff6ff"/>`),
  winterBreath: svg('#2a6a9a', `<path d="M4 16L27 4M4 16L28 16M4 16l23 12"/>${flake(22, 10, 3)}${flake(22, 22, 3)}`),
  mooncalf: svg('#8a4a8c', '<circle cx="11" cy="14" r="5" fill="#fff"/><circle cx="17" cy="12" r="5" fill="#fff"/><circle cx="17" cy="18" r="5" fill="#fff"/><circle cx="24" cy="15" r="4" fill="#3a2030"/><path d="M12 22v5M19 22v5"/>'),
  spellbreak: svg('#5a2a96', '<circle cx="16" cy="16" r="11" stroke="#ff8a8a" stroke-width="3"/><path d="M8 8l16 16" stroke="#ff8a8a" stroke-width="3"/><path d="M12 20l8-8" stroke="#fff"/>'),
  flicker: svg('#8a7410', `${person(23, 10)}<path d="M3 11h11M5 16h11M3 21h11M14 12l5 4-5 4"/>`),
  frostAegis: svg('#2a7a96', '<path d="M16 4l11 4v8c0 7-5 11-11 13C10 27 5 23 5 16V8z" fill="#bfefff" fill-opacity=".45"/>'),
  glacierTomb: svg('#3a90b8', `<path d="M9 5h14l5 7-3 16H7L4 12z" fill="#dff6ff" fill-opacity=".55"/>${person(16, 12)}`),
  trinket: svg('#9a7408', '<circle cx="16" cy="16" r="6" fill="#fff0a0"/><path d="M16 3v4M16 25v4M3 16h4M25 16h4M7 7l3 3M22 22l3 3M25 7l-3 3M10 22l-3 3"/>'),
  cripplingStrike: svg('#8c2014', `${sword}<circle cx="24" cy="23" r="5" fill="#d83020" stroke="none"/><path d="M22 23h4" />`),
  cycloneCleave: svg('#6a5a20', '<path d="M27 13A12 12 0 0 0 6 10M5 19a12 12 0 0 0 21 3"/><path d="M6 4v7h7M26 28v-7h-7"/>'),
  headsman: svg('#4a0c0c', '<path d="M9 28L21 6"/><path d="M17 5c7-2 11 3 10 10-3-3-6-3-9-1z" fill="#fff"/>'),
  rush: svg('#9a5a10', `${person(24, 9)}<path d="M3 16h15M13 10l6 6-6 6" stroke-width="3"/>`),
  harrierLeap: svg('#6a6a14', '<path d="M4 25C8 6 20 4 25 20"/><path d="M19 18l6 4 3-7" /><path d="M3 28h26"/>'),
  severTendon: svg('#7a4a18', '<path d="M12 4v15l12 4v5H12l-3-4V4"/><path d="M5 20l18-9" stroke="#ff7060" stroke-width="3"/>'),
  gagStrike: svg('#96301c', '<path d="M8 14h4v-4h4v4h4v-3h4v12l-5 5H11l-5-6v-6z" fill="#fff"/><path d="M5 5l4 3M16 3v4M27 5l-4 3"/>'),
  dreadRoar: svg('#4a1c50', '<path d="M7 14a9 9 0 0 1 18 0c0 4-2 5-3 7v5H10v-5c-1-2-3-3-3-7z" fill="#fff"/><circle cx="12.5" cy="15" r="2.4" fill="#4a1c50" stroke="none"/><circle cx="19.5" cy="15" r="2.4" fill="#4a1c50" stroke="none"/>'),
  mirrorGuard: svg('#4a4a78', '<path d="M18 4l10 4v9c0 6-4 9-10 11z" fill="#c8c8ff" fill-opacity=".5"/><path d="M3 11h11l-3-4M14 11l-3 4M14 22H4l3-4M4 22l3 4"/>'),
  redMist: svg('#9c1010', '<circle cx="16" cy="18" r="9" fill="#fff"/><path d="M10 15l5 3M22 15l-5 3M12 23h8" stroke="#9c1010"/><path d="M7 7l3 4M16 3v5M25 7l-3 4"/>'),
};
