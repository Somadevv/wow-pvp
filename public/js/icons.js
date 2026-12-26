// Original spell art: one painted SVG per ability on a 64px canvas.
// Each is a self-contained image (brush strokes, soft light, grain), so gradients never clash
// and the browser rasterises it once.

const uri = s => 'data:image/svg+xml,' + encodeURIComponent(s);
export const image = (svg, cls = '') => `<img alt="" draggable="false"${cls ? ` class="${cls}"` : ''} src="${uri(svg)}">`;

// Palettes: [shadow, body, light, spark]
const PAL = {
  frost: ['#030a24', '#0f4a9c', '#3fb4ff', '#d8f6ff'],
  ice: ['#021820', '#0c6e8c', '#52e0ee', '#f0ffff'],
  fire: ['#1c0200', '#9c1c02', '#ff7a10', '#fff0a0'],
  arcane: ['#10021e', '#541490', '#c04cf4', '#ffd8ff'],
  steel: ['#180403', '#6e140c', '#e04a24', '#ffd8b0'],
  bronze: ['#160802', '#74380a', '#e8901c', '#ffeaa8'],
  blood: ['#140004', '#62040f', '#d81830', '#ffb0a8'],
  shadow: ['#06030f', '#291660', '#7a50d8', '#e4d4ff'],
  venom: ['#040a01', '#2a5408', '#8ad018', '#f0ffa0'],
  amber: ['#140c00', '#7a5200', '#f0b818', '#fff6b8'],
  dusk: ['#04080f', '#1c3450', '#5c90bc', '#dcf0ff'],
  holy: ['#1c0e00', '#8a5400', '#ffcc30', '#ffffee'],
  leaf: ['#04120a', '#1d5c22', '#5fd03a', '#eaffc0'],
  moon: ['#060a20', '#2a2c80', '#8a9cff', '#eef0ff'],
  bloom: ['#140418', '#6a1a6a', '#e070c0', '#ffe0f4'],
};

// Materials: [lit, mid, shade]
const MAT = {
  steel: ['#f6faff', '#93a4be', '#2a3348'],
  dsteel: ['#aab6cc', '#4c566c', '#141a28'],
  ice: ['#ffffff', '#74d4fa', '#0e5aa4'],
  fire: ['#fffbd0', '#ffa018', '#c42400'],
  gold: ['#fff4ac', '#e0a218', '#6a3a00'],
  red: ['#ff8a74', '#c8101e', '#48000a'],
  violet: ['#fbe0ff', '#a248e4', '#2c0a5c'],
  cloth: ['#6a6292', '#2a2444', '#08060f'],
  leather: ['#d09c60', '#7c4a22', '#2c1608'],
  skin: ['#ffd8b0', '#c07c52', '#5a2a18'],
  wool: ['#ffffff', '#e4d8e8', '#7c6890'],
  bone: ['#fffbe8', '#cabf9c', '#5c5038'],
  poison: ['#f4ffb0', '#7cc814', '#1c4400'],
  fur: ['#b08058', '#6a4428', '#24140a'],
  pelt: ['#ffd070', '#d0801c', '#5a2c04'],
};

const INK = '#090409';
const n1 = v => Math.round(v * 10) / 10;

function rng(seed) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

// One tapered brush stroke centred on (x, y).
function dab(x, y, angle, len, w, color, o = 1) {
  const c = Math.cos(angle), s = Math.sin(angle), dx = c * len / 2, dy = s * len / 2;
  return `<path d="M${n1(x - dx)} ${n1(y - dy)}Q${n1(x - s * w)} ${n1(y + c * w)} ${n1(x + dx)} ${n1(y + dy)}Q${n1(x + s * w * .35)} ${n1(y - c * w * .35)} ${n1(x - dx)} ${n1(y - dy)}Z" fill="${color}" opacity="${n1(o)}"/>`;
}

// ---------- painting tools ----------
const mat = m => `url(#m-${m})`;
const form = (d, m, w = .8) => `<path d="${d}" fill="${mat(m)}" stroke="${INK}" stroke-width="${w}"/>`;
const flat = (d, color, o = 1) => `<path d="${d}" fill="${color}" opacity="${o}"/>`;
const line = (d, color, w = 2, o = 1) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" opacity="${o}"/>`;
// A streak of light: a soft halo, a coloured body and a white-hot core.
const beam = (d, color, w = 4, o = 1) => `<g opacity="${o}"><g filter="url(#blur)">${line(d, color, w * 2.2, .85)}</g>${line(d, color, w)}${line(d, '#fff', w * .32, .9)}</g>`;
const glow = (x, y, r, color, o = 1) => `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#g-${color.slice(1)})" opacity="${o}"/>`;
const ball = (x, y, r, m, w = 1.2) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${mat(m)}" stroke="${INK}" stroke-width="${w}"/>`;
const at = (x, y, angle, s, body) => `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${s})">${body}</g>`;

const burst = (x, y, r, color, points = 9, inner = .28, turn = 0) => {
  let d = '';
  for (let i = 0; i < points * 2; i++) {
    const a = i * Math.PI / points + turn, k = i % 2 ? inner : (i % 4 ? .68 : 1);
    d += `${i ? 'L' : 'M'}${n1(x + Math.cos(a) * r * k)} ${n1(y + Math.sin(a) * r * k)}`;
  }
  return glow(x, y, r * .9, color) + flat(d + 'Z', color) + `<g transform="translate(${x} ${y}) scale(.55) translate(${-x} ${-y})">${flat(d + 'Z', '#fff')}</g>`;
};

// Weapons point up with the grip at the origin; each blade has a lit and a shaded face.
const hilt = (guard = 'gold') => form('M-3 3h6v13h-6Z', 'leather') + line('M-3 7l6-2M-3 11l6-2M-3 15l6-2', INK, .9, .7)
  + form('M-12-1Q0 4 12-1L13 3Q0 9-13 3Z', guard) + ball(0, 19, 3.6, guard) + ball(0, 3, 2.2, 'red', .8);
const sword = () => form('M-6.5 1L-5.5-31 0-40 5.5-31 6.5 1Z', 'steel') + flat('M0-38L5-31 6 0H0Z', '#1c2438', .55)
  + line('M0-35V-2', '#fff', .9, .9) + line('M-5-30L-6-1', '#fff', .8, .8) + hilt();
const dagger = (blade = 'steel') => form('M-5.5 1C-8-12-5-24 2-34 4-24 8-14 5.5 1Z', blade) + flat('M2-33C4-24 7-14 5 0H0Z', INK, .42)
  + line('M2-31Q-1-16 0-1', '#fff', .9, .9) + hilt('dsteel');
const axeHead = () => form('M2-9C-6-10-12-16-15-24-27-12-27 10-15 22-12 14-6 8 2 7Z', 'steel', 1)
  + line('M-15-22C-24-11-24 9-15 20', '#fff', .9) + line('M-10-13C-15-5-15 5-10 12', INK, 1, .5);
const crystal = (x, y, angle, s, m = 'ice') => at(x, y, angle, s, form('M0-22L7-8 5 14 0 20-6 13-7-8Z', m)
  + flat('M0-22L7-8 5 14 0 20Z', '#032a60', .4) + line('M0-21V18M-6-8L0-3 6-8', '#fff', 1, .85));
const flame = (x, y, angle, s) => at(x, y, angle, s,
  flat('M2-30C4-18 20-12 19 6 18 20 9 26-1 26S-20 19-19 5C-18-4-12-7-11-16-7-9-5-6-2-6 3-12 0-21 2-30Z', mat('fire'))
  + flat('M1-12C3-3 13 0 12 11 11 19 6 22 0 22S-11 18-11 10C-10 3-4 2-4-6-1-1 0 1 2 1 4-3 2-8 1-12Z', '#ffd838')
  + flat('M0 4C2 9 7 11 6 16 5 20 3 21 0 21S-6 19-6 15C-5 10-1 10 0 4Z', '#fffbe0'));
const drop = (x, y, s, m = 'red') => at(x, y, 0, s, form('M0-13C5-5 9 0 9 5a9 9 0 0 1-18 0C-9 0-5-5 0-13Z', m, 1) + line('M-5 5q1 5 5 6', '#fff', 1.6, .75));
const skull = (x, y, s, m = 'bone', eye = '') => at(x, y, 0, s,
  form('M-19-1C-19-15-10-23 0-23S19-15 19-1C19 6 16 9 13 10L11 19H-11L-13 10C-16 9-19 6-19-1Z', m, .9)
  + flat('M-14-4Q-9-8-2-1-4 8-11 6-15 3-14-4ZM14-4Q9-8 2-1 4 8 11 6 15 3 14-4ZM0 4L4 12H-4Z', INK)
  + line('M-6 19v-6M0 19v-6M6 19v-6M-8-19l3 8-4 4', INK, 1.3, .8)
  + (eye ? glow(-8, 1, 8, eye) + glow(8, 1, 8, eye) + flat('M-10 0l5 1-2 3ZM10 0l-5 1 2 3Z', '#fff') : ''));
const boot = (m = 'leather') => form('M-12-28H7L9-4 22 4Q29 9 27 18H-4L-7 11H-13Q-9 2-10-8Z', m, .9)
  + form('M-6 17H27V22H-6ZM-13 11H-6V20H-13Z', 'cloth', 1) + form('M-13-28H8V-20H-13Z', 'gold', 1)
  + line('M-6-16L5-13M-6-9L6-6M-5-2L7 1', INK, 1.4, .8) + line('M-9-18Q-7-4-10 8', '#fff', 1.2, .5) + line('M16 4Q23 8 24 14', '#fff', 1.4, .6);
const hood = (m, eyes) => form('M0-28C-15-24-19-10-19 2L-30 30H30L19 2C19-10 15-24 0-28Z', m, .9)
  + flat('M0-20C-9-17-12-9-11 1L0 13 11 1C12-9 9-17 0-20Z', '#030207')
  + line('M-6 10L-14 29M7 10L12 29M0 14V29', INK, 1.6, .7) + line('M-2-26C-13-21-17-10-17 2L-25 26', '#fff', 1.1, .45)
  + (eyes ? glow(-5, -4, 7, eyes) + glow(5, -4, 7, eyes) + flat('M-8-6l6 2-3 2ZM8-6L2-4l3 2Z', '#fff') : '');
const leaf = (x, y, angle, s, m = 'poison') => at(x, y, angle, s, form('M0-20C12-12 13 4 0 18-13 4-12-12 0-20Z', m, 1)
  + line('M0-16V16M0-6L-6-11M0 1L7-5M0 7L-6 3', '#0c2a02', 1, .7));
const paw = (x, y, angle, s, m = 'fur') => at(x, y, angle, s, [[-15, -8, -28], [-6, -17, -9], [6, -17, 9], [15, -8, 28]].map(([px, py, a]) =>
  at(px, py, a, 1, form('M-2.4-6L0-15 2.4-6Z', 'bone', .8) + ball(0, 0, 5.4, m, 1))).join('')
  + form('M0-6C9-6 15 4 14 11 12 18 6 13 0 13S-12 18-14 11C-15 4-9-6 0-6Z', m, 1.1));
// Head and shoulders of a running or leaning figure, as one silhouette.
const runner = m => form('M4-15C-8-18-18-12-30-16-24-8-28-4-34-1-22 0-16 2-6-2Z', 'red')
  + form('M-1 6L-9 17-23 16-24 22-6 24 6 12Z', 'cloth') + form('M2-13C-6-10-8-3-11 7L1 12 9 2Z', m)
  + form('M5 8L17 13 14 27 24 28 25 24 20 23 25 9 11 0Z', m) + form('M2-11L12-2 23-6 22-12 14-9 6-17Z', m)
  + form('M9-29C2-28 0-21 3-14L13-12C18-17 18-27 9-29Z', m) + flat('M11-23Q16-22 15-16L10-15Q8-20 11-23Z', '#030207') + flat('M11-20l4 0-2 2Z', '#fff');

function icon(key, pal, art, o = {}) {
  const [c0, c1, c2, spark] = PAL[pal];
  const r = rng(key), [fx, fy] = o.focus ?? [30, 27], flow = o.flow ?? 'burst';
  let paint = '';
  for (let i = 0; i < 70; i++) {
    const x = r() * 76 - 6, y = r() * 76 - 6, d = Math.hypot(x - fx, y - fy), out = Math.atan2(y - fy, x - fx);
    const angle = (flow === 'swirl' ? out + 1.45 : flow === 'burst' ? out : flow) + (r() - .5) * .35;
    const near = 1 - Math.min(1, d / 40), pick = r() + near * .55;
    paint += dab(x, y, angle, 10 + r() * 24, 2 + r() * 6, pick > 1.15 ? c2 : pick > .55 ? c1 : c0, .3 + r() * .5);
  }
  let motes = '';
  for (let i = 0; i < 11; i++) {
    const x = 3 + r() * 58, y = 3 + r() * 58, s = .35 + r() * r() * 1.3;
    motes += `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(s * 2.4)}" fill="${spark}" opacity=".18"/><circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(s * .8)}" fill="${spark}" opacity=".9"/>`;
  }
  const body = `${o.back ?? ''}<g filter="url(#paint)"><g filter="url(#lift)">${art}</g></g>${o.front ?? ''}`;
  const all = paint + body;
  const mats = Object.entries(MAT).filter(([id]) => all.includes(`url(#m-${id})`))
    .map(([id, [a, b, c]]) => `<linearGradient id="m-${id}" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".48" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>`).join('');
  const glows = [...new Set([...all.matchAll(/url\(#g-([0-9a-f]+)\)/g)].map(m => m[1])), c2.slice(1), spark.slice(1)];
  const lights = [...new Set(glows)].map(h => `<radialGradient id="g-${h}"><stop offset="0" stop-color="#${h}"/><stop offset=".4" stop-color="#${h}" stop-opacity=".6"/><stop offset="1" stop-color="#${h}" stop-opacity="0"/></radialGradient>`).join('');
  return image(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="128" height="128"><defs>${mats}${lights}
<radialGradient id="vg" cx=".46" cy=".42" r=".75"><stop offset=".5" stop-color="#000" stop-opacity="0"/><stop offset=".8" stop-color="#000" stop-opacity=".42"/><stop offset="1" stop-color="#000" stop-opacity=".88"/></radialGradient>
<linearGradient id="bv" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset=".45" stop-color="${c2}" stop-opacity=".55"/><stop offset="1" stop-color="#000" stop-opacity=".9"/></linearGradient>
<filter id="blur" filterUnits="userSpaceOnUse" x="-12" y="-12" width="88" height="88"><feGaussianBlur stdDeviation="2.2"/></filter>
<filter id="paint" filterUnits="userSpaceOnUse" x="-8" y="-8" width="80" height="80" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".11" numOctaves="3" seed="${1 + Math.floor(r() * 90)}"/><feDisplacementMap in="SourceGraphic" scale="1.7" xChannelSelector="R" yChannelSelector="G"/></filter>
<filter id="lift" filterUnits="userSpaceOnUse" x="-12" y="-12" width="88" height="88" color-interpolation-filters="sRGB">
<feTurbulence type="fractalNoise" baseFrequency=".07 .17" numOctaves="3" seed="${1 + Math.floor(r() * 90)}" result="noise"/><feColorMatrix in="noise" type="matrix" values="1.5 0 0 0 -.25  1.5 0 0 0 -.25  1.5 0 0 0 -.25  0 0 0 0 1" result="daubs"/>
<feComposite in="SourceGraphic" in2="daubs" operator="arithmetic" k1=".8" k2=".62" result="tex"/><feComposite in="tex" in2="SourceAlpha" operator="in" result="paint"/>
<feOffset in="SourceAlpha" dx="-2.2" dy="-2.8"/><feGaussianBlur stdDeviation="1.5" result="o1"/><feFlood flood-color="${c0}" flood-opacity=".8"/><feComposite in2="o1" operator="out"/><feComposite in2="SourceAlpha" operator="in" result="core"/>
<feOffset in="SourceAlpha" dx="1.4" dy="1.7"/><feGaussianBlur stdDeviation=".8" result="o2"/><feFlood flood-color="${spark}" flood-opacity=".85"/><feComposite in2="o2" operator="out"/><feComposite in2="SourceAlpha" operator="in" result="rim"/>
<feDropShadow in="SourceAlpha" dx="1.6" dy="2.4" stdDeviation="2" flood-opacity=".85" result="shade"/>
<feMerge><feMergeNode in="shade"/><feMergeNode in="paint"/><feMergeNode in="core"/><feMergeNode in="rim"/></feMerge></filter>
<filter id="grain" filterUnits="userSpaceOnUse" x="0" y="0" width="64" height="64"><feTurbulence type="fractalNoise" baseFrequency=".22 .34" numOctaves="3" seed="7"/><feColorMatrix type="matrix" values="1.6 0 0 0 -.3  1.6 0 0 0 -.3  1.6 0 0 0 -.3  0 0 0 0 1"/></filter></defs>
<rect width="64" height="64" fill="${c0}"/>${glow(fx, fy, 44, c2, .75)}<g filter="url(#paint)">${paint}</g>${glow(fx, fy, 26, c2, .7)}${glow(fx, fy, 13, spark, .45)}
<g stroke-linecap="round" stroke-linejoin="round">${body}</g>${motes}
<rect width="64" height="64" filter="url(#grain)" opacity=".42" style="mix-blend-mode:soft-light"/>
<rect width="64" height="64" fill="url(#vg)"/>
<rect x="1.6" y="1.6" width="60.8" height="60.8" rx="2" fill="none" stroke="url(#bv)" stroke-width="1.6"/><rect x=".5" y=".5" width="63" height="63" rx="3" fill="none" stroke="#000" stroke-width="1.4"/></svg>`);
}

// ---------- the spells ----------
// Each entry: palette, painted subject, then light behind (back) and in front (front).
const SPELLS = {
  // Mage
  rimeLance: ['frost', crystal(41, 23, 45, 1.3) + crystal(27, 22, 62, .55) + crystal(43, 39, 30, .55),
    { flow: -.78, focus: [42, 22], back: beam('M-2 66Q18 48 34 30', '#48c8ff', 9) + beam('M-2 46L22 30', '#8fe0ff', 2.5, .8) + beam('M18 66L36 44', '#8fe0ff', 2.5, .8), front: burst(51, 13, 10, '#c8f4ff', 6, .2, .3) }],
  shard: ['ice', at(34, 30, 52, 1, form('M0-36L7-10 3 30 0 36-4 28-7-10Z', 'ice', 1.5) + flat('M0-36L7-10 3 30 0 36Z', '#043860', .45) + line('M0-33V32', '#fff', .9))
    + crystal(15, 24, 52, .42) + crystal(44, 50, 52, .5),
    { flow: -.9, focus: [46, 20], back: beam('M-4 56L30 30', '#60f0ff', 3) + beam('M10 68L42 42', '#60f0ff', 2.5) + beam('M-2 38L20 20', '#60f0ff', 1.6, .8), front: burst(61, 9, 9, '#e0ffff', 4, .15) }],
  cinderSnap: ['fire', flame(31, 35, -8, 1.12) + flame(51, 22, 30, .36) + flame(11, 26, -38, .32),
    { focus: [31, 42], back: burst(31, 40, 36, '#ff8a10', 11, .3, .2), front: glow(31, 49, 9, '#fff8c0') }],
  glacialRing: ['frost', crystal(9, 38, -42, .9) + crystal(55, 38, 42, .9) + crystal(18, 28, -20, 1.05) + crystal(46, 29, 22, 1.05) + crystal(32, 23, 0, 1.2) + crystal(21, 50, -62, .6) + crystal(44, 50, 62, .6),
    { focus: [32, 46], back: beam('M3 46a29 12 0 1 0 58 0a29 12 0 1 0-58 0', '#6cdcff', 3.5), front: burst(32, 49, 17, '#d8faff', 10, .22) + beam('M4 49C14 62 50 62 60 49', '#a8ecff', 2) }],
  deepFreeze: ['frost', crystal(32, 8, 0, .8) + crystal(11, 20, -65, .8) + crystal(53, 20, 65, .8) + crystal(11, 46, -115, .8) + crystal(53, 46, 115, .8) + crystal(32, 56, 180, .8) + at(32, 36, 0, .7, hood('cloth')) + ball(32, 34, 15, 'ice', .5),
    { focus: [32, 34], front: burst(32, 34, 26, '#eafcff', 6, .1) }],
  icyVeins: ['ice', crystal(32, 34, 0, 1.25) + crystal(18, 44, -35, .8) + crystal(46, 44, 35, .8) + beam('M10 58C22 40 22 24 32 6', '#a8ecff', 3) + beam('M54 58C42 40 42 24 32 6', '#a8ecff', 3),
    { focus: [32, 30], front: burst(32, 14, 14, '#eafcff', 8, .2) }],
  shadowDance: ['dusk', at(20, 36, -12, .7, hood('cloth')) + at(44, 30, 12, .8, hood('cloth')) + beam('M6 54C20 62 46 60 58 44', '#c890ff', 4) + beam('M10 14C24 4 46 6 56 18', '#c890ff', 3),
    { focus: [32, 32], front: burst(32, 52, 10, '#ecd8ff', 7, .2) }],
  winterBreath: ['ice', crystal(46, 14, 58, .75) + crystal(52, 34, 90, .85) + crystal(44, 51, 124, .7) + form('M-4 22C8 22 14 25 18 30L20 36C14 40 8 43-4 43Z', 'dsteel', .9),
    { flow: 'burst', focus: [14, 33], back: flat('M17 33L62-4Q74 32 62 68Z', '#bff6ff', .22) + beam('M18 31Q40 16 66 4', '#a0f4ff', 5) + beam('M19 33Q44 30 68 35', '#e0ffff', 6) + beam('M18 36Q38 52 62 62', '#a0f4ff', 5), front: glow(19, 33, 12, '#ffffff') + line('M30 25q10-1 9 7t-9 3M37 45q9 4 14-2', '#fff', 1.4, .8) }],
  mooncalf: ['arcane', [[20, 18, 9], [32, 14, 10], [44, 18, 9], [14, 30, 8], [50, 30, 8]].map(([x, y, q]) => ball(x, y, q, 'wool')).join('')
    + form('M16 27C4 22 1 34 6 39 12 39 17 36 21 33ZM48 27C60 22 63 34 58 39 52 39 47 36 43 33Z', 'skin')
    + form('M32 18C20 18 17 28 19 38L25 54Q32 61 39 54L45 38C47 28 44 18 32 18Z', 'cloth', .9) + ball(32, 19, 8, 'wool') + ball(25, 21, 5, 'wool', .8) + ball(39, 21, 5, 'wool', .8)
    + glow(25, 35, 6, '#ff8aff') + glow(39, 35, 6, '#ff8aff') + flat('M21 35q4-4 8 0-4 4-8 0ZM35 35q4-4 8 0-4 4-8 0Z', '#fff') + flat('M24 33h2v4h-2ZM38 33h2v4h-2Z', INK)
    + line('M28 49l4 3 4-3M32 52v4', '#d8a8c8', .9),
    { flow: 'swirl', focus: [32, 32], back: beam('M8 50C-4 26 14 2 38 4S66 30 56 50', '#e060ff', 3), front: beam('M10 52C22 66 50 62 58 46', '#f0a0ff', 2.2) + burst(54, 11, 7, '#ffd0ff', 4, .15) }],
  spellbreak: ['arcane', at(32, 32, 0, 1, form('M-6-18L4-20-2-4 9-6-7 21-3 3-13 5Z', 'violet')),
    { flow: 'swirl', focus: [32, 32], back: beam('M8 32a24 24 0 1 0 48 0a24 24 0 1 0-48 0', '#c850ff', 3.5), front: line('M13 13L51 51', INK, 12) + beam('M13 13L51 51', '#ff3050', 7) + burst(32, 32, 15, '#ffc0e0', 8, .2, .39) }],
  flicker: ['arcane', at(42, 34, 22, .95, runner('violet')),
    { flow: 0, focus: [44, 30], back: `<g opacity=".25">${at(14, 37, 22, .9, runner('violet'))}</g><g opacity=".5">${at(27, 36, 22, .92, runner('violet'))}</g>` + beam('M-2 20H28', '#e070ff', 3) + beam('M-2 34H20', '#e070ff', 4.5) + beam('M-2 50H26', '#e070ff', 2.5), front: burst(56, 14, 11, '#f0c0ff', 6, .18) }],
  frostAegis: ['ice', form('M32 4L55 13C57 34 50 50 32 61 14 50 7 34 9 13Z', 'ice', 1) + flat('M32 4L55 13C57 34 50 50 32 61Z', '#043c70', .42)
    + form('M32 13L47 19C48 33 43 44 32 51 21 44 16 33 17 19Z', 'ice', 1) + line('M32 14V50M18 26L32 33 46 26M22 43L32 33 42 43', '#fff', 1.5, .9) + crystal(32, 30, 0, .55),
    { focus: [32, 30], back: beam('M4 32C4 -6 60 -6 60 32S4 70 4 32', '#60e8ff', 2.5), front: burst(20, 16, 9, '#f0ffff', 4, .12) }],
  glacierTomb: ['frost', at(32, 36, 0, .82, hood('cloth')) + `<g opacity=".68">${form('M18 5L40 2 55 18 58 52 44 62H17L6 49 10 17Z', 'ice', 1)}</g>`
    + flat('M40 2L55 18 58 52 44 62 42 22Z', '#032c66', .5) + line('M18 5L22 22 17 62M22 22L42 22 40 2M42 22L55 18M42 22L44 62M22 22L10 17', '#e8fcff', 1.3, .9) + line('M13 45L20 26M28 18L36 8M46 52L53 40', '#fff', 2.6, .75),
    { focus: [32, 30], front: burst(19, 15, 10, '#ffffff', 4, .12) + crystal(7, 55, -28, .6) + crystal(58, 56, 30, .55) }],
  trinket: ['holy', [[9, 47, 30], [17, 55, 62], [55, 17, 30], [47, 9, 62]].map(([x, y, a]) => at(x, y, a, 1, `<ellipse rx="6.5" ry="3.8" fill="none" stroke="${INK}" stroke-width="5"/><ellipse rx="6.5" ry="3.8" fill="none" stroke="${mat('steel')}" stroke-width="2.6"/>`)).join('')
    + ball(32, 32, 17, 'gold', .9) + ball(32, 32, 12, 'leather', 1) + form('M32 21L41 32 32 43 23 32Z', 'ice') + flat('M32 21L41 32 32 43Z', '#043c70', .4) + line('M32 23V41M25 32H39', '#fff', 1),
    { focus: [32, 32], back: burst(32, 32, 38, '#ffd838', 12, .3), front: burst(27, 27, 9, '#ffffff', 4, .12) }],

  // Warrior
  cripplingStrike: ['blood', at(24, 40, 42, 1.05, sword()),
    { flow: .5, focus: [42, 24], back: beam('M2 10Q46 6 56 58', '#ff2030', 6), front: line('M36 40L62 18', INK, 7) + beam('M34 42L63 16', '#ff1828', 4) + burst(47, 31, 13, '#ffb090', 8, .2) + drop(52, 48, .65) + drop(42, 55, .4) }],
  heroicStrike: ['bronze', at(22, 46, 48, 1.12, sword()),
    { flow: 'swirl', focus: [44, 22], back: beam('M4 30C10 2 46 -4 62 22', '#ffb020', 7) + beam('M14 40C22 20 42 14 56 30', '#ffd860', 2.5), front: burst(50, 19, 17, '#fff080', 7, .2, .4) }],
  cycloneCleave: ['bronze', [0, 120, 240].map(a => at(32, 32, a + 14, 1, form('M1-7C6-22 20-29 30-17 20-18 14-12 12 0 9-6 5-8 1-7Z', 'steel', 1.3) + line('M4-11C10-21 19-25 27-19', '#fff', 1.2) + line('M2-3L8-9', INK, 4) + line('M2-3L8-9', mat('leather'), 2.4))).join('') + ball(32, 32, 7.5, 'gold') + ball(32, 32, 3, 'red', .8),
    { flow: 'swirl', focus: [32, 32], back: beam('M6 40C0 14 26 -2 48 10', '#ffc040', 4, .9) + beam('M58 26C62 52 36 66 16 54', '#ffc040', 4, .9), front: line('M10 22C16 10 28 6 38 8M54 42C48 54 36 58 26 56', '#fff', 1.3, .85) }],
  headsman: ['blood', skull(22, 49, .62) + at(37, 25, 24, 1, form('M-2.5-22h5v62h-5Z', 'leather') + at(1, -3, 0, 1.08, axeHead()) + form('M2-10L12-4 2 4Z', 'dsteel') + form('M-4-14h8v5h-8ZM-4 5h8v5h-8Z', 'gold', .9)),
    { flow: 1.9, focus: [24, 22], back: beam('M50 -2C20 2 6 16 6 42', '#ff3038', 4, .9), front: drop(14, 33, .5) + drop(9, 44, .35) }],
  rush: ['bronze', form('M14 12C36 14 52 22 63 34 50 46 36 52 14 52 26 42 26 22 14 12Z', 'steel', .9) + flat('M63 34C50 46 36 52 14 52 26 44 27 38 27 34Z', INK, .42)
    + form('M20 24L44 28 52 34 42 40 20 42 27 33Z', 'gold', 1.2) + form('M30 20C24 6 14 4 6 6 16 10 18 16 20 24ZM30 46C24 58 14 60 6 59 16 54 18 49 20 42Z', 'bone', 1.3) + flat('M38 30l8 2-8 2ZM38 37l7-1-8 3Z', '#fff'),
    { flow: 0, focus: [46, 34], back: beam('M-4 18H20', '#ffb030', 3) + beam('M-4 32H24', '#ffe070', 5) + beam('M-4 46H20', '#ffb030', 3), front: burst(60, 34, 12, '#fff0a0', 7, .2) }],
  harrierLeap: ['amber', at(41, 29, 145, 1, sword()),
    { flow: 1.1, focus: [44, 46], back: beam('M2 54C4 14 30 -2 46 10', '#ffcc20', 6) + beam('M12 56C16 28 28 16 40 16', '#fff080', 2), front: burst(32, 57, 18, '#ffe060', 9, .22) + flat('M14 62l5-9 5 6 6-10 5 8 7-5 3 10Z', '#2c1a04') + line('M30 56L18 46M36 55l12-9', '#fff6c0', .9) }],
  severTendon: ['steel', at(30, 32, -6, 1.02, boot()),
    { flow: -.55, focus: [26, 34], front: line('M2 52L60 20', INK, 7) + beam('M2 52L60 20', '#ff2820', 4.5) + burst(22, 41, 10, '#ffc0a0', 6, .18) + drop(17, 55, .5) + drop(29, 51, .35) }],
  gagStrike: ['steel', at(31, 35, 14, 1, form('M-16-8C-16-15-8-15-8-9V-13C-8-20 1-20 1-13V-15C1-22 10-21 10-14V-11C11-17 19-15 19-8L20 6C20 14 15 17 13 20V32H-9V21C-15 17-19 8-16-8Z', 'dsteel', .9)
    + line('M-8-9V4M1-13V3M10-14V4', INK, 1) + line('M-14 3Q-2-3 8 7Q4 14-5 10', INK, 1) + form('M-11 21H15V28H-11Z', 'gold', 1.2) + line('M-13-10q2-3 4 0M-5-15q3-3 4 0M4-17q3-2 4 0', '#fff', .9)),
    { focus: [30, 20], back: burst(30, 18, 30, '#ff7020', 11, .3), front: beam('M50 8l10-7M55 24l11-1M12 10L3 3', '#ffd080', 2.5) }],
  dreadRoar: ['shadow', skull(32, 27, 1.18, 'bone', '#b060ff') + form('M18 42Q32 36 46 42L42 58Q32 66 22 58Z', 'cloth') + flat('M22 42l4 8 3-7 3 8 3-8 3 7 4-8ZM24 57l4-6 4 6 4-6 4 6Z', '#f4ecd0'),
    { flow: 'burst', focus: [32, 48], back: beam('M12 18C0 30 0 46 10 58', '#a060ff', 3) + beam('M52 18c12 12 12 28 2 40', '#a060ff', 3) + beam('M4 8C-8 26-6 48 3 62M60 8c12 18 10 40 1 54', '#7040d0', 2), front: glow(32, 50, 10, '#c890ff', .75) }],
  mirrorGuard: ['dusk', at(27, 36, -10, 1, form('M-18-24L18-24C21 0 14 18 0 28-14 18-21 0-18-24Z', 'steel', 1) + form('M-12-18H12C14-1 9 11 0 19-9 11-14-1-12-18Z', 'violet', 1) + line('M-9-4L6-19M-5 7L10-8', '#fff', 2.6, .7) + [[-14, -20], [14, -20], [0, 23]].map(([x, y]) => ball(x, y, 2, 'gold', .6)).join('')),
    { flow: .8, focus: [42, 24], front: beam('M64 -2L42 22', '#e060ff', 5) + beam('M42 22L64 46', '#e060ff', 5) + burst(42, 22, 14, '#ffd0ff', 8, .18) }],
  redMist: ['blood', form('M5 8L20 17C24 12 28 11 32 11S40 12 44 17L59 8 52 27C55 34 52 40 48 44L40 57 32 62 24 57 16 44C12 40 9 34 12 27Z', 'red', 1)
    + flat('M14 25L30 33 27 38 18 35ZM50 25L34 33 37 38 46 35Z', INK) + glow(22, 33, 10, '#ffd020') + glow(42, 33, 10, '#ffd020') + flat('M19 31l9 4-7 1ZM45 31l-9 4 7 1Z', '#fff8c0')
    + flat('M20 45Q32 39 44 45L38 55Q32 58 26 55Z', '#160004') + flat('M22 45l4 8 3-9ZM42 45l-4 8-3-9ZM27 55l3-6 2 6 2-6 3 6Z', '#fff2e0') + line('M32 14v12M12 12l12 12M52 12L40 24', INK, 1.3, .7),
    { focus: [32, 34], back: flame(11, 30, -30, .85) + flame(53, 30, 30, .85) + flame(32, 18, 0, .7) }],

  // Druid
  lifebloom: ['bloom', [0, 60, 120, 180, 240, 300].map(a => at(32, 31, a, 1, form('M0-4C-10-9-11-22 0-27 11-22 10-9 0-4Z', 'wool', .9) + line('M0-7V-21', '#c04890', 1.2, .8))).join('') + ball(32, 31, 8, 'gold', 1) + ball(32, 31, 3, 'fire', 0),
    { flow: 'swirl', focus: [32, 31], back: leaf(10, 52, -128, .7) + leaf(55, 51, 128, .7), front: burst(32, 31, 9, '#fff8c0', 6, .2) + burst(52, 11, 7, '#ffd0f0', 4, .12) }],
  rejuvenation: ['leaf', [0, 90, 180, 270].map(a => at(32, 32, a, 1, leaf(3, -17, 72, .72))).join('') + form('M32 19C39 29 43 33 43 39a11 11 0 0 1-22 0C21 33 25 29 32 19Z', 'ice', 1) + line('M26 40q1 6 7 7', '#fff', 2, .8),
    { flow: 'swirl', focus: [32, 34], back: beam('M7 32a25 25 0 1 0 50 0a25 25 0 1 0-50 0', '#70f040', 3), front: glow(32, 37, 10, '#eaffc0', .8) }],
  regrowth: ['leaf', line('M32 62C30 48 33 36 32 22', INK, 7) + line('M32 62C30 48 33 36 32 22', mat('poison'), 4.4) + leaf(18, 34, -58, 1.05) + leaf(47, 27, 52, 1.1) + leaf(32, 14, 4, .75)
    + form('M8 62Q20 50 32 55 44 50 56 62Z', 'leather', 1),
    { flow: -1.57, focus: [32, 22], back: burst(32, 22, 34, '#c8ff60', 12, .35), front: beam('M10 56C4 40 8 24 18 16', '#d0ff80', 1.8, .8) + beam('M54 52C62 40 60 24 50 14', '#d0ff80', 1.8, .8) + burst(32, 10, 7, '#ffffff', 4, .12) }],
  swiftmend: ['leaf', leaf(34, 32, 45, 1.75),
    { flow: -.75, focus: [38, 28], back: beam('M-4 52L26 34', '#90ff50', 4) + beam('M4 64L32 46', '#d8ffa0', 2.5) + beam('M-4 36L14 26', '#d8ffa0', 2), front: form('M28 18h9v10h10v9h-10v10h-9v-10h-10v-9h10Z', 'gold', 1.2) + burst(51, 13, 9, '#f8ffd0', 4, .15) }],
  naturesSwiftness: ['leaf', leaf(14, 42, -38, .95) + leaf(50, 24, 38, .95) + form('M38 2L14 36H29L22 62 52 25H35L46 2Z', 'gold', 1.2) + line('M38 6L21 32', '#fff', 1.4, .9),
    { flow: 'burst', focus: [32, 32], back: burst(32, 32, 36, '#90ff40', 10, .3), front: burst(48, 49, 8, '#f8ffd0', 4, .15) }],
  cyclone: ['dusk', [[32, 11, 27, 7], [34, 21, 22, 6], [30, 30, 18, 5.5], [34, 39, 13, 4.5], [30, 47, 9, 3.5], [33, 55, 5, 2.5]].map(([x, y, rx, ry], i) =>
    beam(`M${x - rx} ${y}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0`, i % 2 ? '#a0e8d8' : '#d8f4ff', 3.4 - i * .3)).join('') + leaf(9, 30, -60, .38) + leaf(55, 42, 50, .42),
    { flow: 'swirl', focus: [32, 30], back: glow(32, 30, 30, '#c8f0ff', .6), front: line('M5 14q8 8 25 8M58 17q-6 10-22 11', '#fff', 1.4, .8) }],
  entanglingRoots: ['leaf', line('M8 66C8 44 46 48 44 32S16 30 20 16 40 8 46 -2M58 66C58 46 16 46 20 32S50 26 46 14 28 8 20-2', INK, 9)
    + line('M8 66C8 44 46 48 44 32S16 30 20 16 40 8 46 -2', mat('leather'), 6) + line('M58 66C58 46 16 46 20 32S50 26 46 14 28 8 20-2', mat('fur'), 6)
    + [[12, 46, -60], [50, 40, 70], [16, 24, -100], [48, 20, 60]].map(([x, y, a]) => at(x, y, a, 1, form('M-3 3L0-9 3 3Z', 'bone', .8))).join('') + leaf(54, 56, 130, .55) + leaf(10, 10, -40, .5),
    { flow: -1.57, focus: [32, 44], front: burst(32, 58, 12, '#e8ffb0', 9, .25) }],
  moonfire: ['moon', form('M28 4C8 8 2 28 12 42 20 54 38 54 48 44 30 46 20 36 20 24 20 16 23 9 28 4Z', 'wool', 1.1),
    { flow: 1.57, focus: [44, 40], back: glow(22, 26, 28, '#c8d0ff', .8) + beam('M46-6L44 46', '#8070ff', 9) + beam('M55-4L50 40', '#c0b0ff', 2.5, .8), front: burst(44, 50, 18, '#c8b8ff', 10, .25) + burst(13, 12, 6, '#ffffff', 4, .12) }],
  barkskin: ['bronze', form('M32 3L55 12C57 34 50 50 32 62 14 50 7 34 9 12Z', 'fur', 1.4) + flat('M32 3L55 12C57 34 50 50 32 62Z', '#1c0c02', .4)
    + line('M19 14C16 26 22 34 18 46M29 8C33 20 25 30 30 40S27 52 31 58M43 12C39 22 47 30 42 42S44 48 40 53M51 18Q48 26 52 34', INK, 2.4, .85) + line('M22 15Q20 25 24 31M35 14Q37 20 33 26M46 16l-1 8', '#f0c890', 1.2, .7),
    { focus: [32, 30], back: beam('M4 32C4 -6 60 -6 60 32S4 70 4 32', '#80e040', 2.5), front: leaf(13, 52, -132, .6) + leaf(52, 11, 48, .6) }],
  bearForm: ['bronze', ball(14, 17, 9, 'fur', 1.2) + ball(50, 17, 9, 'fur', 1.2) + ball(14, 17, 4, 'leather', 0) + ball(50, 17, 4, 'leather', 0)
    + form('M32 10C14 10 8 24 9 36 11 52 22 62 32 62S53 52 55 36C56 24 50 10 32 10Z', 'fur', 1.2) + form('M32 34C22 34 19 44 20 49 22 57 28 58 32 58S42 57 44 49C45 44 42 34 32 34Z', 'leather', 1)
    + form('M25 38Q32 34 39 38 38 44 32 46 26 44 25 38Z', 'cloth', 1) + line('M32 46v6M24 53q8 5 16 0', INK, 1.6)
    + flat('M17 26l10 3-2 5-7-2ZM47 26l-10 3 2 5 7-2Z', '#ffd040') + flat('M22 29h2v3h-2ZM40 29h2v3h-2Z', INK),
    { focus: [32, 30], back: burst(32, 32, 36, '#ff9020', 13, .5) }],
  catForm: ['amber', form('M8 4L26 18H38L56 4 56 28C60 40 48 46 44 52L32 62 20 52C16 46 4 40 8 28Z', 'pelt', 1.2) + flat('M12 11L23 20 13 27ZM52 11L41 20 51 27Z', '#3a1400')
    + flat('M14 30Q22 26 29 34 20 38 14 30ZM50 30Q42 26 35 34 44 38 50 30Z', '#eaff60') + flat('M22 29q2 4 0 7-2-3 0-7ZM42 29q2 4 0 7-2-3 0-7Z', INK)
    + form('M27 43H37L32 49Z', 'cloth', 1) + line('M32 49v4M32 53q-5 5-10 1M32 53q5 5 10 1M28 16l1 8M36 16l-1 8M32 14v11', INK, 1.5, .8) + line('M18 46L2 44M18 49L4 54M46 46l16-2M46 49l14 5', '#fff', 1, .85),
    { flow: 'burst', focus: [32, 32], back: burst(32, 32, 34, '#ffc820', 11, .4) }],
  travelForm: ['leaf', line('M27 26C20 20 12 18 10 4M18 18L4 16M16 12L20 2M37 26C44 20 52 18 54 4M46 18L60 16M48 12L44 2', INK, 6.5) + line('M27 26C20 20 12 18 10 4M18 18L4 16M16 12L20 2M37 26C44 20 52 18 54 4M46 18L60 16M48 12L44 2', mat('bone'), 3.6)
    + form('M25 28L10 26 20 37ZM39 28L54 26 44 37Z', 'fur', 1) + form('M32 22C24 22 20 28 22 38L27 54Q32 64 37 54L42 38C44 28 40 22 32 22Z', 'fur', 1.2) + ball(32, 55, 4.5, 'cloth', 0)
    + flat('M24 34l6 3-5 2ZM40 34l-6 3 5 2Z', '#c8ff80') + line('M32 26v18', '#f0d0a0', 2, .6),
    { flow: 0, focus: [32, 34], back: beam('M-4 40H16', '#a0ff60', 3) + beam('M-4 52H18', '#e0ffb0', 2) + beam('M48 40H68', '#a0ff60', 3) + beam('M46 52H68', '#e0ffb0', 2) }],
  claw: ['blood', paw(17, 49, 40, .82, 'pelt'),
    { flow: -.75, focus: [42, 22], front: line('M20 30L52 2M28 40L60 12M38 48L66 24', INK, 6) + beam('M20 30L52 2', '#ff5020', 3.6) + beam('M28 40L60 12', '#ff5020', 3.6) + beam('M38 48L66 24', '#ff5020', 3.6) + drop(52, 48, .5) }],
  ferociousBite: ['blood', form('M4 6Q32-4 60 6L56 24 49 14 44 34 38 16 32 22 26 16 20 34 15 14 8 24Z', 'bone', 1.2) + form('M8 60Q32 68 56 60L53 44 47 54 42 38 37 52 32 46 27 52 22 38 17 54 11 44Z', 'bone', 1.2),
    { focus: [32, 32], back: burst(32, 33, 34, '#ff2030', 12, .35), front: drop(20, 40, .45) + drop(44, 41, .4) + burst(32, 33, 8, '#ffc0a0', 6, .2) }],
  mangle: ['bronze', paw(34, 34, -24, 1.55),
    { flow: .8, focus: [40, 36], back: beam('M-2 10C26 4 52 16 62 44', '#ff8020', 8) + beam('M-4 26C18 22 36 30 46 54', '#ffc060', 3.5), front: burst(53, 52, 11, '#ffd080', 8, .2) }],
  bash: ['amber', paw(28, 39, 34, 1.3),
    { focus: [44, 20], back: burst(45, 18, 28, '#ffc820', 10, .3), front: form(starPath(49, 12, 9, 5, .46), 'gold', .9) + form(starPath(57, 33, 6, 5, .46), 'gold', .9) + form(starPath(29, 9, 6, 5, .46), 'gold', .9) + burst(42, 24, 9, '#ffffff', 5, .3) }],

  // Rogue
  stealth: ['shadow', `<g opacity=".92">${at(32, 34, 0, 1.08, hood('cloth', '#b890ff'))}</g>`,
    { flow: 'swirl', focus: [46, 16], back: ball(46, 15, 9, 'wool', 0) + glow(46, 15, 20, '#c8b0ff', .8), front: beam('M-4 52C14 42 26 62 44 52S60 46 68 50', '#6a48c0', 6, .65) + beam('M-4 62C18 56 40 66 68 56', '#9a78e8', 4, .5) }],
  cheapShot: ['amber', at(22, 45, 48, 1.1, form('M-3.5-18h7v36h-7Z', 'leather') + line('M-3.5 4l7-3M-3.5 9l7-3M-3.5 14l7-3', INK, .9, .8) + ball(0, 19, 4, 'gold')
    + form('M-4-44L0-52 4-44ZM-10-37L-19-32-10-27ZM10-37L19-32 10-27Z', 'steel') + ball(0, -32, 12.5, 'dsteel') + form('M-13-35H13V-29H-13ZM-6-21H6V-16H-6Z', 'gold', .7) + ball(-5, -38, 2, 'steel', .5) + ball(5, -26, 2, 'steel', .5)),
    { focus: [45, 21], back: burst(46, 21, 28, '#ffc820', 9, .3) + beam('M10 12C28-4 50 0 60 14', '#ffd030', 3), front: burst(14, 14, 7, '#ffffff', 5, .42) + burst(55, 45, 8, '#fff070', 5, .42) + burst(40, 57, 5, '#fff8c0', 5, .42) }],
  ambush: ['blood', at(22, 29, -6, .95, hood('cloth', '#ff3030')) + at(43, 25, 196, 1.05, dagger()),
    { flow: 1.75, focus: [38, 46], back: beam('M54 -4L40 40', '#ff4048', 5, .9), front: burst(36, 58, 14, '#ff7060', 8, .2) + drop(52, 48, .45) }],
  garrote: ['blood', [[13, 40, -14, 1], [51, 24, -14, -1]].map(([x, y, a, side]) => `<g transform="translate(${x} ${y}) rotate(${a}) scale(${side * 1.12} 1.12)">`
    + form('M-26-4L-8-8-6 12-26 18Z', 'cloth') + form('M-10-9L-4-10-2 13-8 14Z', 'gold', .7)
    + form('M-5-9C2-13 12-11 13-5 16-3 15 2 12 3 15 5 13 10 10 10 11 14 6 16 2 14L-3 12Z', 'leather') + line('M12-4L4-3M12 3L4 3M10 10L3 9', INK, 1.1) + line('M-2-8Q5-11 10-7', '#fff', 1, .7) + '</g>').join(''),
    { flow: -.3, focus: [32, 33], front: line('M20 38Q32 37 44 27', INK, 4.6) + line('M20 38Q32 37 44 27', mat('steel'), 2.4) + line('M21 37Q32 36 43 27', '#fff', .7)
      + burst(32, 34, 9, '#ff6050', 8, .2) + drop(30, 47, .55) + drop(35, 57, .38) + drop(23, 55, .28) }],
  sap: ['dusk', at(29, 44, 46, 1.05, form('M-4-18h8v34h-8Z', 'leather') + form('M-11-37Q0-44 11-37L9-15Q0-11-9-15Z', 'cloth', 1.5) + line('M-10-29Q0-24 10-29M-9-20Q0-15 9-20', mat('leather'), 3) + line('M-7-37Q-9-29-7-20', '#fff', 1.4, .6)),
    { flow: 'swirl', focus: [44, 20], back: glow(45, 20, 20, '#a8d8ff', .8), front: beam('M34 8h13L34 21h13', '#c8e8ff', 2.8) + beam('M51 26h10L51 37h10', '#90c0f0', 2.2) + burst(20, 17, 8, '#e8f8ff', 5, .4) }],
  sinisterStrike: ['amber', at(23, 46, 46, 1.25, dagger()),
    { flow: -.75, focus: [44, 22], back: beam('M2 16C34 -4 62 16 62 52', '#ffb818', 8) + beam('M14 28C34 18 48 30 48 48', '#fff0a0', 2.5), front: burst(50, 17, 10, '#fff8c0', 4, .15) }],
  backstab: ['shadow', at(26, 34, -8, 1.05, hood('cloth', '#c890ff')) + at(46, 30, 214, 1.3, dagger()),
    { flow: -.9, focus: [38, 40], back: beam('M62 4C48 14 40 26 36 40', '#b070ff', 7), front: burst(33, 46, 11, '#ffd0c0', 6, .18) + drop(30, 55, .6) }],
  eviscerate: ['blood', at(14, 50, 45, 1.02, dagger()) + at(50, 50, -45, 1.02, dagger()),
    { focus: [32, 30], back: line('M2 2L62 62M62 2L2 62', INK, 10) + beam('M3 3L61 61', '#ff1020', 7) + beam('M61 3L3 61', '#ff1020', 7), front: burst(32, 31, 16, '#ffb0a0', 8, .2) + drop(32, 52, .65) + drop(53, 32, .45) + drop(11, 30, .35) }],
  kidneyShot: ['bronze', at(29, 29, 222, 1.2, dagger()),
    { flow: 'burst', focus: [42, 44], back: burst(45, 47, 30, '#ffc820', 11, .3, .2) + beam('M2 30C4 10 20 0 40 2', '#ffe080', 3.5) + beam('M8 44C6 28 14 18 24 14', '#fff4b0', 1.6),
      front: burst(44, 46, 13, '#fff6a0', 8, .22, .1) + line('M54 56l7 7M58 45l7 1M45 58l1 7', '#fff4b0', 2.2) }],
  sliceAndDice: ['venom', at(22, 41, -34, 1.08, dagger()) + at(42, 41, 34, 1.08, dagger()),
    { flow: 'swirl', focus: [32, 30], back: beam('M6 34C4 4 44 -6 58 18', '#a8ff20', 4) + beam('M58 36C56 62 24 68 8 48', '#a8ff20', 4), front: flat('M60 22L49 16 59 8ZM6 45l11 6-10 8Z', '#f4ffb0') + burst(32, 27, 9, '#f8ffd0', 4, .15) }],
  rupture: ['blood', drop(30, 34, 2.5),
    { focus: [30, 30], back: burst(30, 36, 33, '#c80c20', 13, .5), front: line('M36 2L26 24 39 33 24 62', INK, 6.5) + beam('M36 2L26 24 39 33 24 62', '#ff9080', 2.4) + drop(52, 48, .7) + drop(10, 50, .45) + drop(53, 18, .35) }],
  deadlyThrow: ['venom', at(39, 27, 52, 1.12, dagger()) + at(52, 50, 52, .42, dagger()) + at(19, 17, 52, .4, dagger()),
    { flow: -.66, focus: [46, 22], back: beam('M-4 58L28 36', '#90f010', 5) + beam('M6 68L34 48', '#d0ff60', 2) + beam('M-6 40L18 24', '#d0ff60', 2), front: drop(46, 47, .4, 'poison') + burst(60, 11, 9, '#f0ffa0', 4, .15) }],
  kick: ['bronze', at(27, 31, -28, 1.03, boot()),
    { flow: -.5, focus: [48, 30], back: beam('M-2 34C6 54 26 62 46 52', '#ffb020', 5), front: burst(53, 29, 17, '#ffe860', 8, .22) + beam('M52 8l6-10M62 46l6 6', '#fff0a0', 2) }],
  gouge: ['shadow', form('M-2 32C14 8 50 8 66 32 50 56 14 56-2 32Z', 'skin', .9) + flat('M6 32C18 17 46 17 58 32 46 47 18 47 6 32Z', '#f4ece0') + ball(30, 32, 12, 'violet') + flat('M30 25q4 7 0 14-4-7 0-14Z', INK) + ball(25, 27, 2.6, 'wool', 0) + line('M2 27C16 9 46 7 62 26', INK, 3.5),
    { focus: [32, 32], front: line('M57 2L12 62', INK, 9) + beam('M57 2L12 62', '#ff1830', 6) + burst(38, 27, 9, '#ffb0c0', 7, .2) + drop(14, 52, .5) }],
  blind: ['dusk', skull(32, 31, 1.02, 'skin') + form('M6 21Q32 11 58 21L57 33Q32 25 7 33Z', 'leather') + line('M11 24Q32 17 53 24', '#fff', 1, .5) + form('M55 24l8 13-6 0 3 11-12-16Z', 'leather'),
    { flow: 'burst', focus: [30, 26], back: burst(32, 28, 36, '#f0e0b0', 14, .45),
      front: [[7, 48, 15], [20, 58, 13], [52, 54, 14], [61, 14, 11], [5, 12, 10]].map(([x, y, q]) => glow(x, y, q, '#f4e8c0', .8)).join('') + [[9, 44], [15, 52], [21, 46], [47, 49], [54, 43], [57, 55], [44, 58], [8, 15], [56, 10], [13, 8], [30, 56]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${1 + i % 3 * .6}" fill="#fff4c8"/>`).join('') + burst(14, 30, 8, '#ffffff', 4, .12) }],
  shadowstep: ['shadow', at(42, 34, 8, 1.02, hood('cloth', '#e0a0ff')),
    { flow: 0, focus: [42, 30], back: `<g opacity=".35">${at(13, 39, -6, .72, hood('violet'))}</g>` + beam('M4 26C14 0 40 -2 52 8', '#a060ff', 4), front: beam('M2 56C20 66 40 60 52 52', '#8a50e8', 5, .75) + flat('M57 12l-12 1 7-9Z', '#f0e0ff') }],
  sprint: ['amber', at(35, 32, 12, 1.18, runner('leather')),
    { flow: 0, focus: [44, 24], back: beam('M-4 14H24', '#ffc820', 3) + beam('M-4 28H18', '#fff080', 4.5) + beam('M-4 44H10', '#ffc820', 3) + beam('M0 60H60', '#ffc820', 2, .8), front: beam('M2 54L14 50', '#fff0a0', 2) }],
  evasion: ['venom', at(36, 34, 14, 1.08, runner('cloth')),
    { flow: 'swirl', focus: [34, 30], back: `<g opacity=".3">${at(18, 36, -22, 1, runner('poison'))}</g><g opacity=".45">${at(28, 34, -4, 1.04, runner('poison'))}</g>`, front: beam('M52 4C66 22 66 44 52 60', '#a8ff20', 3.5) + beam('M12 4C0 18-2 36 8 52', '#a8ff20', 2.5) + at(9, 17, 118, .42, dagger()) + burst(16, 14, 7, '#f8ffd0', 4, .15) }],
  cloakOfShadows: ['arcane', at(32, 35, 0, 1.02, hood('violet', '#ffffff')),
    { flow: 'swirl', focus: [32, 32], back: beam('M3 32a29 29 0 1 0 58 0a29 29 0 1 0-58 0', '#b038ff', 4), front: `<circle cx="32" cy="32" r="28" fill="url(#g-c04cf4)" opacity=".28"/>` + beam('M5 22C14 4 40 -2 56 16', '#f0b0ff', 2.6) + beam('M59 44C48 62 20 66 8 46', '#f0b0ff', 2.6) + burst(53, 13, 8, '#ffe0ff', 4, .15) }],
  vanish: ['dusk', `<g opacity=".85">${at(32, 27, 0, .95, hood('cloth', '#a0d8ff'))}</g>`,
    { flow: 'swirl', focus: [32, 48], front: [[8, 54, 17], [24, 49, 15], [55, 52, 17], [42, 50, 15], [32, 60, 19], [14, 62, 13], [52, 63, 13]].map(([x, y, q]) => glow(x, y, q, '#e4f2ff', .95)).join('') + line('M10 52q2-10 12-8t5 9q-2 5-7 3M37 52q0-10 10-9t7 10q-2 5-7 2M24 60q4-7 12-4', '#fff', 1.5, .8) + beam('M10 34C2 22 8 8 18 7M54 36c9-10 4-26-7-29', '#b0d8ff', 1.8, .85) }],
  preparation: ['dusk', form('M18 14H46C46 26 36 27 36 32S46 38 46 50H18C18 38 28 37 28 32S18 26 18 14Z', 'ice', .9) + flat('M22 22H42C39 26 34 28 32 31 30 28 25 26 22 22ZM21 49C24 43 28 41 32 39 36 41 40 43 43 49Z', '#ffc820') + line('M32 31V40', '#ffe060', 1.2)
    + form('M13 6H51V14H13ZM13 50H51V58H13Z', 'gold', .9) + line('M15 14V50M49 14V50', INK, 4) + line('M15 14V50M49 14V50', mat('gold'), 2.2) + line('M22 17q0 8 7 12M22 47q0-6 5-9', '#fff', 1.6, .8),
    { flow: 'swirl', focus: [32, 32], back: beam('M9 44C0 24 10 6 26 3', '#ffd040', 2.8) + beam('M55 20C64 40 54 58 38 61', '#ffd040', 2.8), front: flat('M32 2L22-2 23 9ZM32 62l10 4-1-11Z', '#fff0a0') + burst(32, 32, 7, '#fff8c0', 4, .15) }],

  // Effects with no spell of their own
  stun: ['amber', form(starPath(32, 35, 20, 5, .46), 'gold', .9) + form(starPath(12, 16, 10, 5, .46), 'gold') + form(starPath(52, 15, 9, 5, .46), 'gold'),
    { flow: 'swirl', focus: [32, 34], front: beam('M6 44C12 62 52 62 58 44', '#fff080', 2.6) + burst(27, 29, 8, '#ffffff', 4, .15) }],
  incap: ['arcane', line('M11 15h22L11 38h22', INK, 11) + line('M11 15h22L11 38h22', mat('wool'), 6.5) + line('M35 34h19L35 54h19', INK, 9) + line('M35 34h19L35 54h19', mat('violet'), 5),
    { flow: 'swirl', focus: [32, 32], back: glow(46, 16, 16, '#f0b0ff'), front: burst(48, 16, 9, '#ffe0ff', 4, .15) }],
  fear: ['shadow', skull(32, 31, 1.3, 'bone', '#c060ff'),
    { flow: 'burst', focus: [32, 34], back: beam('M8 62C-2 44 14 34 4 16M56 62c10-18-6-28 4-46', '#8040e0', 4) }],
  root: ['frost', line('M32 64C30 46 10 44 14 30S34 26 30 14M32 64c2-16 24-18 20-36S34 24 40 8', INK, 8) + line('M32 64C30 46 10 44 14 30S34 26 30 14M32 64c2-16 24-18 20-36S34 24 40 8', mat('ice'), 4.6)
    + crystal(12, 50, -34, .8) + crystal(52, 50, 34, .8) + crystal(32, 46, 0, .85),
    { flow: -1.57, focus: [32, 48], front: burst(32, 57, 13, '#d8f8ff', 9, .25) }],
  slow: ['dusk', form('M8 8L32 26 56 8V21L32 40 8 21Z', 'ice', .9) + form('M14 31L32 45 50 31V42L32 57 14 42Z', 'steel', .9),
    { flow: 1.57, focus: [32, 44], back: beam('M6 2v26M58 2v26', '#80c8ff', 2, .7) }],
  dot: ['venom', drop(30, 34, 2.2, 'poison') + drop(50, 19, .7, 'poison') + drop(52, 48, .5, 'poison'),
    { focus: [30, 40], front: skull(30, 40, .5, 'bone') }],
  lock: ['dusk', line('M20 32V20a12 12 0 0 1 24 0v12', INK, 10) + line('M20 32V20a12 12 0 0 1 24 0v12', mat('steel'), 5.5) + form('M11 28H53V58H11Z', 'gold', 1) + line('M14 31H50', '#fff', 1.4, .7)
    + ball(32, 40, 5, 'cloth', 0) + flat('M29 42h6l2 11h-10Z', '#06040a'),
    { focus: [32, 24] }],
  buff: ['holy', form('M32 5L56 32H43V58H21V32H8Z', 'gold', 1) + flat('M32 5L56 32H43V58H32Z', '#5a2c00', .35) + line('M32 9L13 31M24 34V55', '#fff', 1.6, .85),
    { flow: -1.57, focus: [32, 28], back: burst(32, 30, 34, '#ffd838', 10, .3), front: burst(46, 14, 8, '#ffffff', 4, .12) }],
  debuff: ['blood', form('M32 59L8 32H21V6H43V32H56Z', 'red', 1) + flat('M32 59L56 32H43V6H32Z', '#200004', .42) + line('M24 9V35H14', '#fff', 1.5, .75),
    { flow: 1.57, focus: [32, 36], front: drop(52, 49, .45) }],
};

function starPath(x, y, r, points, inner) {
  let d = '';
  for (let i = 0; i < points * 2; i++) {
    const a = i * Math.PI / points - Math.PI / 2, k = i % 2 ? inner : 1;
    d += `${i ? 'L' : 'M'}${n1(x + Math.cos(a) * r * k)} ${n1(y + Math.sin(a) * r * k)}`;
  }
  return d + 'Z';
}

export const ICONS = Object.fromEntries(Object.entries(SPELLS).map(([k, [pal, art, o]]) => [k, icon(k, pal, art, o)]));

// Browsers can redraw an SVG's filters whenever it is shown, so bake each picture to a PNG once
// and swap it in, both in the maps and in anything already on screen.
export async function bake(maps) {
  for (const map of maps) for (const key in map) {
    const src = /src="([^"]+)"/.exec(map[key])[1], img = new Image();
    try {
      img.src = src;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      c.getContext('2d').drawImage(img, 0, 0);
      const blob = await new Promise(done => c.toBlob(done));
      if (!blob) continue;
      const png = URL.createObjectURL(blob);
      map[key] = map[key].replace(src, png);
      for (const el of document.images) if (el.getAttribute('src') === src) el.src = png;
    } catch { /* keep the SVG */ }
  }
}
