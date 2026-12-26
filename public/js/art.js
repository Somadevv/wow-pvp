// Original class portraits, the game's emblem and the menu backdrop.
import { image } from './icons.js';

const svg = (w, h, defs, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w * 3}" height="${h * 3}" preserveAspectRatio="xMidYMid slice"><defs>${defs}</defs><g stroke-linejoin="round" stroke-linecap="round">${body}</g></svg>`;
const grad = (id, a, b, x2 = 0, y2 = 1) => `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
const glow = (id, c) => `<radialGradient id="${id}"><stop offset="0" stop-color="${c}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`;
const p = (d, fill, stroke = '#0a0610', w = 1.5) => `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${w}"/>`;
const c = (x, y, r, fill, o = 1) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" opacity="${o}"/>`;

const mage = svg(120, 140,
  grad('bg', '#1d4a86', '#070c22') + grad('robe', '#3f7ad0', '#101c48') + grad('hood', '#5a9ae8', '#172a62') + grad('ice', '#ffffff', '#3fb8ee') + grad('gold', '#ffe9a0', '#a8700c') + glow('gl', '#8fe4ff'),
  '<rect width="120" height="140" fill="url(#bg)"/>' + c(92, 34, 34, 'url(#gl)', .7) + c(60, 58, 52, 'url(#gl)', .25)
  // staff and crystal
  + p('M93 40l5 1-9 99h-6Z', '#4a3018') + p('M96 8l11 18-12 20-11-20Z', 'url(#ice)') + p('M96 8l-1 38M84 26h23', 'none', '#e8fcff', 1) + p('M85 36c2 9 6 11 10 11s10-3 11-10', 'none', 'url(#gold)', 3)
  // shoulders
  + p('M6 140c2-30 14-44 34-50h38c20 6 32 20 34 50Z', 'url(#robe)')
  + p('M10 116c4-18 14-28 30-28l-3 22c-9 0-19 2-27 6ZM110 116c-4-18-14-28-30-28l3 22c9 0 19 2 27 6Z', 'url(#hood)')
  + p('M10 116c8-4 18-6 27-6M110 116c-8-4-18-6-27-6', 'none', 'url(#gold)', 2.5)
  // hood
  + p('M59 10C36 20 30 40 31 62c1 18 8 28 16 36l13 8 13-8c8-8 15-18 16-36 1-22-7-42-30-52Z', 'url(#hood)')
  + p('M60 27c-16 6-21 20-20 34 1 15 10 28 20 32 10-4 19-17 20-32 1-14-4-28-20-34Z', '#080a1c')
  // face in shadow, bright eyes, pale beard
  + c(50, 55, 8, 'url(#gl)') + c(71, 55, 8, 'url(#gl)')
  + p('M45 54l11 2-3 3-7-1ZM76 54l-11 2 3 3 7-1Z', '#e8fdff', 'none', 0)
  + p('M46 70c6 3 9-2 14-2s8 5 14 2c-1 16-7 26-14 36-7-10-13-20-14-36Z', '#cfe4f4', '#2a3a5a', 1) + p('M54 76l3 18M66 76l-3 18', 'none', '#8aa4c4', 1)
  + p('M59 10C36 20 30 40 31 62M61 10c23 10 29 30 28 52', 'none', 'url(#gold)', 2)
  + p('M60 108l9 11-9 12-9-12Z', 'url(#ice)') + c(16, 40, 1.8, '#dff6ff') + c(26, 20, 1.2, '#dff6ff') + c(110, 70, 1.5, '#dff6ff') + c(18, 72, 1, '#dff6ff'));

const warrior = svg(120, 140,
  grad('bg', '#8a3418', '#1c0705') + grad('steel', '#e4e8f0', '#4a5268', .4, 1) + grad('dark', '#7a8296', '#232838') + grad('gold', '#ffe0a0', '#985c10') + grad('red', '#e8432c', '#66100a') + glow('gl', '#ffae50'),
  '<rect width="120" height="140" fill="url(#bg)"/>' + c(60, 120, 70, 'url(#gl)', .55)
  // greatsword behind
  + p('M94 4l10 8-4 100-13-2Z', 'url(#steel)') + p('M97 12l-5 94', 'none', '#6a7288', 2)
  // crest
  + p('M60 6c14 0 30 8 33 30-10-9-19-10-27-6H54c-8-4-17-3-27 6C30 14 46 6 60 6Z', 'url(#red)')
  // pauldrons and chest
  + p('M22 140l6-44 32-10 32 10 6 44Z', 'url(#dark)')
  + p('M2 134c-2-28 10-46 34-44l8 22-6 24ZM118 134c2-28-10-46-34-44l-8 22 6 24Z', 'url(#steel)')
  + p('M5 114c10-8 22-10 34-6M115 114c-10-8-22-10-34-6', 'none', 'url(#gold)', 3)
  + p('M12 96l-7-18 17 11ZM108 96l7-18-17 11Z', 'url(#steel)')
  + p('M48 108l12 8 12-8 2 32H46Z', 'url(#steel)') + c(60, 126, 6, 'url(#gold)')
  // helm
  + p('M60 18c-22 0-32 16-32 36l3 30 13 20 16 6 16-6 13-20 3-30c0-20-10-36-32-36Z', 'url(#steel)', '#0a0610', 2)
  + p('M60 18l-4 16 4 8 4-8Z', 'url(#gold)')
  + p('M30 50l26 8 4-4 4 4 26-8-3 14-22 5v31l-5 4-5-4V69l-22-5Z', '#0c0608')
  + p('M38 58l13 4M82 58l-13 4', 'none', '#ffc060', 3) + c(44, 60, 7, 'url(#gl)') + c(76, 60, 7, 'url(#gl)')
  + p('M30 50l26 8 4-4 4 4 26-8', 'none', 'url(#gold)', 2.5)
  + p('M38 80v10M45 86v10M82 80v10M75 86v10', 'none', '#2a3040', 2.5) + p('M36 34c6-8 12-11 20-12', 'none', '#fff', 2));

const rogue = svg(120, 140,
  grad('bg', '#4a5a1c', '#0a0d06') + grad('hood', '#4a4c58', '#15151e') + grad('lea', '#8a6438', '#32200f') + grad('steel', '#f4f8ff', '#66708a', .5, 1) + grad('gold', '#fff0a0', '#a87c08') + glow('gl', '#d8ff60'),
  '<rect width="120" height="140" fill="url(#bg)"/>' + c(60, 56, 56, 'url(#gl)', .3)
  // crossed daggers over the back
  + p('M4 14l8-5 40 70-8 6Z', 'url(#steel)') + p('M116 14l-8-5-40 70 8 6Z', 'url(#steel)')
  // torso
  + p('M10 140c4-30 14-42 32-48h36c18 6 28 18 32 48Z', 'url(#lea)')
  + p('M28 102l60 38H68L24 112ZM92 102l-60 38h20l44-28Z', '#2a1c10') + c(60, 126, 5.5, 'url(#gold)')
  // hood
  + p('M62 8C40 12 28 32 28 56l-6 34c8 4 15 3 20 0l18 16 18-16c5 3 12 4 20 0l-6-34C92 30 82 14 62 8Z', 'url(#hood)', '#05040a', 2)
  + p('M60 26c-15 3-23 16-23 33v16l23 24 23-24V59c0-17-8-30-23-33Z', '#07060c')
  // brow and eyes
  + p('M42 52c10-6 26-6 36 0v12H42Z', '#b8845c', 'none', 0) + p('M42 52c10-6 26-6 36 0l-2 4c-10-3-22-3-32 0Z', '#3a2416', 'none', 0)
  + c(50, 59, 7, 'url(#gl)') + c(70, 59, 7, 'url(#gl)')
  + p('M45 58l11 2-4 3-6-1ZM75 58l-11 2 4 3 6-1Z', '#f4ffb0', 'none', 0)
  // mask
  + p('M40 65l20 4 20-4-2 14-18 20-18-20Z', '#7a1f24') + p('M46 74l14 6 14-6M51 84l9 5 9-5', 'none', '#4a0e14', 2)
  + p('M62 8C40 12 28 32 28 56l-6 34M62 8c20 6 30 22 30 48l6 34', 'none', '#8a8ea0', 1.5));

const druid = svg(120, 140,
  grad('bg', '#2a6a34', '#06140a') + grad('hood', '#6a8a3a', '#1c2c12') + grad('fur', '#b08058', '#3a2210') + grad('horn', '#fff2d0', '#9a7c4c') + grad('gold', '#ffe9a0', '#a8700c') + glow('gl', '#c8ff70') + glow('sun', '#ffb040'),
  '<rect width="120" height="140" fill="url(#bg)"/>' + c(60, 52, 60, 'url(#gl)', .35) + c(96, 24, 30, 'url(#sun)', .5)
  // antlers
  + p('M44 34C32 32 20 26 16 4l7 9 3-11 5 17 12 9ZM76 34c12-2 24-8 28-30l-7 9-3-11-5 17-12 9Z', 'url(#horn)')
  // fur mantle
  + p('M6 140c2-30 12-44 32-50l-6 14 14-10-2 14 16-12 16 12-2-14 14 10-6-14c20 6 30 20 32 50Z', 'url(#fur)')
  + p('M10 114q14-10 24-8M110 114q-14-10-24-8', 'none', '#e0b080', 2)
  // hood
  + p('M60 20C38 26 30 44 30 66c0 18 10 28 18 34l12 8 12-8c8-6 18-16 18-34 0-22-8-40-30-46Z', 'url(#hood)')
  + p('M60 36c-14 4-19 16-18 30 2 16 9 26 18 32 9-6 16-16 18-32 1-14-4-26-18-30Z', '#0a1408')
  + c(50, 62, 8, 'url(#gl)') + c(70, 62, 8, 'url(#gl)')
  + p('M45 61l11 2-4 3-6-1ZM75 61l-11 2 4 3 6-1Z', '#f4ffc0', 'none', 0)
  // braided beard and leaf clasp
  + p('M48 76c6 3 8-1 12-1s6 4 12 1c-1 12-5 20-12 30-7-10-11-18-12-30Z', '#8a6a48', '#2a1a0a', 1) + p('M55 82l5 20 5-20', 'none', '#4a3018', 1.2)
  + p('M60 106c10 4 12 14 0 24-12-10-10-20 0-24Z', '#6ac838') + p('M60 108v20', 'none', '#1c4400', 1.2)
  + p('M30 66c0-22 8-40 30-46 22 6 30 24 30 46', 'none', 'url(#gold)', 2));

export const PORTRAITS = { druid: image(druid, 'portrait-art'), rimecaller: image(mage, 'portrait-art'), ironsworn: image(warrior, 'portrait-art'), rogue: image(rogue, 'portrait-art') };

// Class badges for unit frames: a shield in the class colour with one bold emblem.
const badge = (light, dark, body) => image(svg(64, 64, grad('b', light, dark) + grad('st', '#ffffff', '#8c96ac') + grad('wd', '#a06c38', '#4a2a10'),
  p('M32 2L60 13V38C57 51 46 58 32 63 18 58 7 51 4 38V13Z', 'url(#b)', '#0a0610', 3) + body), 'portrait-art');
export const BADGES = {
  // two crossed axes
  ironsworn: badge('#d8925c', '#5a2410', p('M15 49L43 17l5 4-28 32Z', 'url(#wd)') + p('M49 49L21 17l-5 4 28 32Z', 'url(#wd)')
    + p('M36 10c10-1 18 6 19 16-6-3-10-2-13 2l-10-9Z', 'url(#st)') + p('M28 10c-10-1-18 6-19 16 6-3 10-2 13 2l10-9Z', 'url(#st)')),
  // a snow star
  rimecaller: badge('#6ac0ff', '#0c2a68', p('M32 8l5 15 14-8-8 14 15 5-15 5 8 14-14-8-5 13-5-13-14 8 8-14-15-5 15-5-8-14 14 8Z', 'url(#st)') + c(32, 34, 6, '#2a8ae0')),
  // a masked hood over two blades
  rogue: badge('#f4e070', '#6a5408', p('M8 52l20-18 4 4-18 20ZM56 52L36 34l-4 4 18 20Z', 'url(#st)')
    + p('M32 7C19 10 14 22 15 37l17 12 17-12c1-15-4-27-17-30Z', '#22202c') + p('M22 26h20v8H22Z', '#e8b890') + p('M24 34h16l-8 11Z', '#8a2028')
    + c(27, 29, 2, '#141018') + c(37, 29, 2, '#141018')),
  // antlers around a leaf
  druid: badge('#ffb04a', '#7a3400', p('M27 34C16 32 9 24 9 10l5 8 3-9 3 12 9 8ZM37 34c11-2 18-10 18-24l-5 8-3-9-3 12-9 8Z', '#fff0cc')
    + p('M32 24c14 8 15 24 0 35-15-11-14-27 0-35Z', '#52b830') + p('M32 30v24', 'none', '#1c5008', 2)),
};

// The Emberpit emblem: a flame rising out of an eight-sided pit.
export const EMBLEM = image(svg(100, 100,
  grad('gold', '#ffe6a0', '#8a5208') + grad('fire', '#fff4b0', '#e83c08') + glow('gl', '#ff7a20'),
  c(50, 50, 50, 'url(#gl)', .6)
  + p('M33 8h34l25 25v34L67 92H33L8 67V33Z', '#1a0c0a', 'url(#gold)', 5)
  + p('M36 16h28l20 20v28L64 84H36L16 64V36Z', 'none', '#c8721c', 1.2)
  + p('M51 17c2 14 21 21 20 40-1 13-10 20-21 20S29 70 29 58c0-11 8-15 11-24 2 7 5 11 8 12 6-9 4-18 3-29Z', 'url(#fire)', '#4a0e00', 2)
  + p('M50 47c1 8 9 11 9 19a9 9 0 0 1-18 0c0-6 6-8 6-13 1 2 2 3 3 3 1-2 0-5 0-9Z', '#fff8d8', 'none', 0)
  + p('M22 70l10 4h36l10-4-6 12H28Z', 'url(#gold)')), 'emblem');

// Night sky, tiers of an arena and burning braziers behind the menu.
let tiers = '';
for (let i = 0; i < 24; i++) tiers += `M${i * 60 + 12} 640v-34a18 18 0 0 1 36 0v34Z`;
export const BACKDROP = `data:image/svg+xml,${encodeURIComponent(svg(1440, 900,
  grad('sky', '#0a0816', '#3a1220') + grad('far', '#2a1020', '#140810') + grad('floor', '#2a1408', '#080403') + glow('gl', '#ff7a1c') + glow('moon', '#ffb070'),
  '<rect width="1440" height="900" fill="url(#sky)"/>' + c(720, 560, 560, 'url(#moon)', .32)
  + p('M0 520L180 470 330 505 520 430 640 480 800 440 930 500 1100 420 1260 490 1440 450V700H0Z', 'url(#far)', 'none', 0)
  + p('M0 560h1440v160H0Z', '#160a0e', 'none', 0) + p(tiers, '#06030a', '#4a2418', 2) + p('M0 560h1440M0 650h1440', 'none', '#5a2c18', 3)
  + '<rect y="650" width="1440" height="250" fill="url(#floor)"/>' + c(720, 930, 520, 'url(#gl)', .35)
  + [40, 1400].map(x => c(x, 470, 190, 'url(#gl)', .7) + p(`M${x - 46} 500h92l-20 40h-52Z`, '#1a0c08', '#8a4a18', 3) + p(`M${x - 14} 540h28l12 200h-52Z`, '#120806', '#4a2410', 2)
    + p(`M${x} 408c6 30 40 46 36 68-4 18-20 26-36 26s-32-8-36-26c-2-20 16-26 20-42 4 10 8 16 12 16 8-14 6-28 4-42Z`, '#ff8a20', 'none', 0)
    + p(`M${x} 452c4 14 18 18 18 34a18 18 0 0 1-36 0c0-12 10-16 12-24 2 4 4 6 6 6 2-4 1-10 0-16Z`, '#ffe68a', 'none', 0)).join('')))}`;
