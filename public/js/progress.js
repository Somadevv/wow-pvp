// Rating, marks and cosmetics. Looks only: nothing here ever touches a gameplay number.
// No DOM, so it runs in tests.
const KEY = 'emberpit-profile';
const START = 1500, FLOOR = 500;
const BOTS = { easy: 1100, normal: 1500, hard: 2100 };
const PAY = { easy: 20, normal: 30, hard: 45 }, CONSOLATION = 8;

const item = (kind, id, name, price, rating, desc, extra) => ({ id, kind, name, price, rating, desc, ...extra });
export const CATALOG = [
  item('enchant', 'blood', 'Bloodletter', 60, 0, 'The edge runs red and drips as you move.', { color: '#e0241c' }),
  item('enchant', 'frost', 'Rimebite', 80, 0, 'Splinters of black ice twinkle along the weapon.', { color: '#8fe6ff' }),
  item('enchant', 'ember', 'Cindertongue', 120, 1550, 'Little flames climb the weapon and never burn out.', { color: '#ff8a1c' }),
  item('enchant', 'shadow', 'Gloamfang', 180, 1650, 'Violet wisps curl off the steel.', { color: '#a95cff' }),
  item('enchant', 'dawn', 'Dawnbrand', 260, 1800, 'A crown of golden light circles the striking end.', { color: '#ffe27a' }),

  item('armour', 'starwright', 'Starwright Regalia', 150, 0, 'A tall star-chaser’s hat and a fanned collar.', { cls: 'rimecaller', color: '#b060e0' }),
  item('armour', 'glasswright', 'Glasswright Vestments', 300, 1750, 'A crown of cut crystal and prism shoulders.', { cls: 'rimecaller', color: '#d8fbff' }),
  item('armour', 'anvilborn', 'Anvilborn Plate', 150, 0, 'A flat great helm with twin fins and slab pauldrons.', { cls: 'ironsworn', color: '#c99a52' }),
  item('armour', 'cindercrown', 'Cindercrown Harness', 300, 1750, 'A crown of black spikes and smoking chimney pauldrons.', { cls: 'ironsworn', color: '#ff6a20' }),
  item('armour', 'magpie', 'Magpie’s Finery', 150, 0, 'A wide feathered hat and a sweep of coat tails.', { cls: 'rogue', color: '#36c6b4' }),
  item('armour', 'nightmoth', 'Nightmoth Shroud', 300, 1750, 'Feathery antennae and a mantle of folded wings.', { cls: 'rogue', color: '#cbb8f0' }),
  item('armour', 'mirecap', 'Mirecap Garb', 150, 0, 'A great toadstool hat; mushrooms grow on every form.', { cls: 'druid', color: '#e8542c' }),
  item('armour', 'blossom', 'Orchard Bloom', 300, 1750, 'A flower crown and petal ruff; every form is in bloom.', { cls: 'druid', color: '#ff9ac4' }),

  item('aura', 'aura-embers', 'Ember Drift', 100, 1550, 'Sparks circle your feet.', { color: '#ff9a3a' }),
  item('aura', 'aura-snow', 'Still Snow', 100, 1550, 'Slow flakes turn around you.', { color: '#dff4ff' }),
  item('aura', 'aura-moths', 'Lantern Moths', 200, 1900, 'Pale moths keep you company.', { color: '#d8ffb0' }),

  item('title', 'title-pitrunner', 'Pit Runner', 40, 0, 'You keep coming back.'),
  item('title', 'title-gatebreaker', 'Gatebreaker', 120, 1700, 'They open the gates a little warily.'),
  item('title', 'title-emberlord', 'Ember Sovereign', 300, 2000, 'The top of the pit.'),
];
export const ITEMS = Object.fromEntries(CATALOG.map(i => [i.id, i]));
const CLASS_IDS = ['rimecaller', 'ironsworn', 'rogue', 'druid'];
const SLOTS = ['enchant', 'armour', 'aura'];
const fits = (it, cls) => !it.cls || it.cls === cls;

/* ---------- storage: falls back to memory when the browser refuses ---------- */
let memory = null, unsaved = false; // memory only counts while the last write did not stick
const read = () => {
  try { return unsaved || !globalThis.localStorage ? memory : globalThis.localStorage.getItem(KEY); } catch { return memory; }
};
export function saveProfile(p) {
  memory = JSON.stringify(p);
  try { globalThis.localStorage.setItem(KEY, memory); unsaved = false; } catch { unsaved = true; }
}

const count = (v, fallback = 0) => Number.isFinite(v) && v >= 0 ? Math.round(v) : fallback;
export function loadProfile() {
  let raw = {};
  try { raw = JSON.parse(read() ?? '{}') ?? {}; } catch { /* start afresh */ }
  const owned = [...new Set(Array.isArray(raw.owned) ? raw.owned : [])].filter(id => Object.hasOwn(ITEMS, id));
  const rating = Math.max(FLOOR, count(raw.rating, START));
  const equipped = {};
  for (const cls of CLASS_IDS) {
    equipped[cls] = {};
    for (const slot of SLOTS) {
      const id = raw.equipped?.[cls]?.[slot];
      if (owned.includes(id) && ITEMS[id].kind === slot && fits(ITEMS[id], cls)) equipped[cls][slot] = id;
    }
  }
  return {
    rating, best: Math.max(rating, count(raw.best, rating)), marks: count(raw.marks),
    wins: count(raw.wins), losses: count(raw.losses), owned, equipped,
    title: owned.includes(raw.title) && ITEMS[raw.title].kind === 'title' ? raw.title : null,
  };
}

/* ---------- matches ---------- */
// Elo against the bots you faced: pass `opponent` (their average rating) or `level`.
export function recordResult({ won, level, opponent }) {
  const p = loadProfile();
  const them = Number.isFinite(opponent) ? opponent : BOTS[level] ?? p.rating;
  const expected = 1 / (1 + 10 ** ((them - p.rating) / 400));
  const k = p.wins + p.losses < 10 ? 48 : 32; // settle in faster at first
  let delta = Math.round(k * ((won ? 1 : 0) - expected));
  // Easy bots teach you little: far past their level a win rounds to nothing.
  if (!won) delta = Math.min(-1, delta);
  const rating = Math.max(FLOOR, p.rating + delta);
  const marks = won ? PAY[level] ?? PAY.normal : CONSOLATION;
  delta = rating - p.rating;
  p.rating = rating;
  p.best = Math.max(p.best, rating);
  p.marks += marks;
  p[won ? 'wins' : 'losses']++;
  saveProfile(p);
  return { rating, delta, marks, balance: p.marks };
}

/* ---------- the vendor ---------- */
export function itemStatus(id, cls, p = loadProfile()) {
  const it = ITEMS[id], owned = p.owned.includes(id);
  return {
    owned,
    equipped: it.kind === 'title' ? p.title === id : p.equipped[cls]?.[it.kind] === id,
    locked: !owned && p.best < it.rating,
    affordable: p.marks >= it.price,
  };
}
const no = reason => ({ ok: false, reason });
export function buy(id) {
  if (!Object.hasOwn(ITEMS, id)) return no('No such item');
  const p = loadProfile(), it = ITEMS[id], s = itemStatus(id, undefined, p);
  if (s.owned) return no('Already owned');
  if (s.locked) return no(`Needs ${it.rating} rating`);
  if (!s.affordable) return no(`Needs ${it.price - p.marks} more marks`);
  p.marks -= it.price;
  p.owned.push(id);
  saveProfile(p);
  return { ok: true };
}
export function equip(id, cls) {
  if (!Object.hasOwn(ITEMS, id)) return no('No such item');
  const p = loadProfile(), it = ITEMS[id];
  if (!p.owned.includes(id)) return no('Not owned');
  if (it.kind === 'title') p.title = id;
  else {
    if (!CLASS_IDS.includes(cls) || !fits(it, cls)) return no('That class cannot wear it');
    p.equipped[cls][it.kind] = id;
  }
  saveProfile(p);
  return { ok: true };
}
export function unequip(kind, cls) {
  const p = loadProfile();
  if (kind === 'title') p.title = null;
  else delete p.equipped[cls]?.[kind];
  saveProfile(p);
}

// What a class is wearing. Safe to call every frame: parsed again only when the save changes.
let seen, skins = {};
export function equippedFor(cls) {
  const raw = read();
  if (raw !== seen) { seen = raw; skins = {}; }
  if (!skins[cls]) {
    const p = loadProfile(), worn = p.equipped[cls] ?? {};
    skins[cls] = Object.freeze({ enchant: worn.enchant ?? null, armour: worn.armour ?? null, aura: worn.aura ?? null, title: p.title ? ITEMS[p.title].name : null });
  }
  return skins[cls];
}
